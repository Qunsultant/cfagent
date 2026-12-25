import { describe, expect, it, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));
import worker from "../src/server";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";
import { seedD1Session } from "./d1-session-seed";
import { DEFAULT_SCREENER_PRESETS } from "../src/supra/suprareg/catalogue/screenerPresets";
const SESSION_ID = "0d9a6853-1c2b-4e3f-8a5b-000000000001";

async function createTestEnv(): Promise<{ env: Env; forwarded: string[] }> {
  const forwarded: string[] = [];
  const doNamespace = {
    idFromName: (name: string) => ({ name }),
    get: () => ({
      fetch: async (req: Request) => {
        forwarded.push(new URL(req.url).pathname);
        return Response.json({ ok: true });
      },
    }),
  };

  const presets = new Map<string, Record<string, unknown>>();
  const mockD1 = {
    prepare: (sql: string) => {
      const bind = (...args: unknown[]) => ({
        raw: async () => {
          if (sql.includes('from "mas_screener_presets"')) {
            return Array.from(presets.values()).map((r) => [
              r.id,
              r.user_login,
              r.name,
              r.asset_class,
              r.criteria_json,
              r.created_at,
              r.updated_at,
            ]);
          }
          return [];
        },
        all: async <T>() => {
          if (sql.includes("mas_screener_presets")) {
            return { results: Array.from(presets.values()) as T[] };
          }
          return { results: [] as T[] };
        },
        run: async () => {
          if (sql.includes('insert into "mas_screener_presets"')) {
            const [id, user_login, name, asset_class, criteria_json, created_at, updated_at] =
              args as string[];
            presets.set(id, {
              id,
              user_login,
              name,
              asset_class,
              criteria_json,
              created_at,
              updated_at,
            });
          } else if (sql.includes('delete from "mas_screener_presets"')) {
            const [id] = args as [string];
            const r = presets.get(id);
            presets.delete(id);
            return { results: r ? [r] : [], meta: { changes: r ? 1 : 0 } };
          }
          return { results: [], meta: { changes: 1 } };
        },
      });
      return {
        bind,
        raw: async () => bind().raw(),
        all: async <T>() => bind().all<T>(),
        run: async () => bind().run(),
      };
    },
    batch: async () => [],
  };

  // #6989: sessions live on D1 now. The presets hand-stub above only
  // understands mas_screener_presets SQL, so AGENT_DB composites it
  // with a real MockD1Database: preset SQL goes to the stub, session
  // (and all other) SQL goes to the real D1, which seedD1Session fills.
  const sessionD1 = new MockD1Database();
  await seedD1Session(sessionD1 as unknown as D1Database, SESSION_ID, {
    githubLogin: "alice",
    userLogin: "alice",
  });
  const agentDb = {
    prepare: (sql: string) =>
      sql.includes("mas_screener_presets") ? mockD1.prepare(sql) : sessionD1.prepare(sql),
    batch: async (statements: any[]) => sessionD1.batch(statements),
  };
  const env = {
    ORCHESTRATOR_AGENT: doNamespace,
    AGENT_DB: agentDb,
    SERVICE_API_TOKEN: "test-token-6883",
    SERVICE_API_TOKEN_USER: "alice",
  } as unknown as Env;

  return { env, forwarded };
}

function authedReq(path: string, method = "GET", body?: unknown): Request {
  return new Request(`https://app.example.com${path}`, {
    method,
    headers: {
      Cookie: `session_id=${SESSION_ID}; csrf_token=csrf-test-token`,
      "X-CSRF-Token": "csrf-test-token",
      "Content-Type": "application/json",
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("Worker Broker / Screener / Watchlists / ETrade API routes (#6883)", () => {
  it("rejects unauthenticated requests before DO forwarding", async () => {
    const { env, forwarded } = await createTestEnv();
    const res = await worker.fetch(
      new Request("https://app.example.com/api/v2/screener/presets"),
      env,
    );
    expect(res.status).toBe(401);
    expect(forwarded).toHaveLength(0);
  });

  it("handles /api/v2/screener/presets CRUD in Worker + D1 with zero DO forwards", async () => {
    const { env, forwarded } = await createTestEnv();

    const createRes = await worker.fetch(
      authedReq("/api/v2/screener/presets", "POST", {
        name: "Growth",
        assetClass: "stocks",
        criteria: { minMarketCap: 1000000000 },
      }),
      env,
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { preset: { id: string } };

    const listRes = await worker.fetch(authedReq("/api/v2/screener/presets"), env);
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { presets: Array<{ id: string }> };
    // #8015: the list carries the user's preset plus the seeded
    // system-scope default set from the SupraReg catalogue.
    expect(listBody.presets).toHaveLength(1 + DEFAULT_SCREENER_PRESETS.length);
    expect(listBody.presets.some((p) => p.id === created.preset.id)).toBe(true);

    const delRes = await worker.fetch(
      authedReq(`/api/v2/screener/presets/${created.preset.id}`, "DELETE"),
      env,
    );
    expect(delRes.status).toBe(200);

    expect(forwarded).toHaveLength(0);
  });
});

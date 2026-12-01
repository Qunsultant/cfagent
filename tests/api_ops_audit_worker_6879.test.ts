import { describe, expect, it, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));
import worker from "../src/server";
import type { Env } from "../src/types";
import { makeFakeSessionStore } from "./fake-session-store";
import { MockD1Database } from "./mock-d1";
import { seedD1Session } from "./d1-session-seed";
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

  const memoryRows = new Map<string, { key: string; value: string; updated_at: string }>();
  // #6989: sessions live on D1, so the auth session must be seeded
  // there — the DO fake's session rows are never read. The
  // hand-rolled mock below still serves the mas_memory routes;
  // session-family SQL (iaaa_* tables + the _migrations marker
  // the session schema-ensure writes) delegates to a real
  // in-memory D1, where the session adapter creates its schema.
  const realD1 = new MockD1Database();
  await seedD1Session(realD1, SESSION_ID, {
    githubLogin: "alice",
    githubName: "alice",
  });
  const mockD1 = {
    prepare: (sql: string) => {
      if (sql.includes("iaaa_") || sql.includes("_migrations")) {
        return realD1.prepare(sql);
      }
      const bind = (...args: unknown[]) => ({
        raw: async () => {
          if (sql.includes("from \"mas_memory\"")) {
            return Array.from(memoryRows.values()).map((r) => [r.key, r.value, r.updated_at]);
          }
          return [];
        },
        first: async <T,>() => {
          if (sql.includes("COUNT(*)")) return { n: 0 } as T;
          return null as T | null;
        },
        all: async <T,>() => {
          if (sql.includes("mas_memory")) {
            return { results: Array.from(memoryRows.values()).map((r) => ({ key: r.key, value: r.value, updatedAt: r.updated_at })) as T[] };
          }
          return { results: [] as T[] };
        },
        run: async () => {
          if (sql.includes("insert into \"mas_memory\"")) {
            const [key, value, updated_at] = args as [string, string, string];
            memoryRows.set(key, { key, value, updated_at });
          } else if (sql.includes("delete from \"mas_memory\" where")) {
            const [key] = args as [string];
            const r = memoryRows.get(key);
            memoryRows.delete(key);
            return { results: r ? [r] : [], meta: { changes: r ? 1 : 0 } };
          } else if (sql.includes("delete from \"mas_memory\"")) {
            memoryRows.clear();
          }
          return { results: [], meta: { changes: 1 } };
        },
      });
      return {
        bind,
        raw: async () => bind().raw(),
        first: async <T,>() => bind().first<T>(),
        all: async <T,>() => bind().all<T>(),
        run: async () => bind().run(),
      };
    },
    batch: async () => [],
  };

  const { namespace: sessionStoreNs } = makeFakeSessionStore();
  // #6989: no DO session seed — the session lives on the real D1
  // above (seedD1Session); the namespace stays bound because
  // memberships still live there (their slice follows).
  const env = {
    SESSION_STORE: sessionStoreNs,
    ORCHESTRATOR_AGENT: doNamespace,
    AGENT_DB: mockD1,
    SERVICE_API_TOKEN: "test-token-6879",
    SERVICE_API_TOKEN_USER: "alice",
  } as unknown as Env;

  return { env, forwarded };
}

function authedReq(path: string, method = "GET", body?: unknown): Request {
  return new Request(`https://app.example.com${path}`, {
    method,
    headers: {
      Origin: "https://app.example.com",
      Cookie: `session_id=${SESSION_ID}; csrf_token=csrf-test-token`,
      "X-CSRF-Token": "csrf-test-token",
      "Content-Type": "application/json",
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("Worker Ops/Audit/Schema/Memory/IdResolve API routes (#6879)", () => {
  it("rejects unauthenticated requests before DO forwarding", async () => {
    const { env, forwarded } = await createTestEnv();
    const res = await worker.fetch(new Request("https://app.example.com/api/ids/resolve?id=run_1"), env);
    expect(res.status).toBe(401);
    expect(forwarded).toHaveLength(0);
  });

  it("handles GET /api/ids/resolve, GET /api/audit/chain-verification, and GET /api/schema/tables in Worker with zero DO forwards", async () => {
    const { env, forwarded } = await createTestEnv();

    const idRes = await worker.fetch(authedReq("/api/ids/resolve?id=unknown-run"), env);
    expect(idRes.status).toBe(200);
    expect(await idRes.json()).toMatchObject({ found: false });

    const chainRes = await worker.fetch(authedReq("/api/audit/chain-verification"), env);
    expect(chainRes.status).toBe(200);
    expect(await chainRes.json()).toMatchObject({ verified: false });

    const schemaRes = await worker.fetch(authedReq("/api/schema/tables"), env);
    expect(schemaRes.status).toBe(200);
    const schemaBody = (await schemaRes.json()) as { count: number };
    expect(schemaBody.count).toBeGreaterThan(0);

    expect(forwarded).toHaveLength(0);
  });

  it("handles /api/memory GET, POST, DELETE in Worker + D1 with zero DO forwards", async () => {
    const { env, forwarded } = await createTestEnv();

    const postRes = await worker.fetch(authedReq("/api/memory", "POST", { key: "risk", value: "low" }), env);
    expect(postRes.status).toBe(200);

    const listRes = await worker.fetch(authedReq("/api/memory"), env);
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { count: number; memories: Array<{ key: string }> };
    expect(listBody.count).toBe(1);
    expect(listBody.memories[0].key).toBe("risk");

    const delRes = await worker.fetch(authedReq("/api/memory?key=risk", "DELETE"), env);
    expect(delRes.status).toBe(200);

    expect(forwarded).toHaveLength(0);
  });
});

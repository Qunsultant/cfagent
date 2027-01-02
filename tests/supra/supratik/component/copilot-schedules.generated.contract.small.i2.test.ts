import { describe, expect, it, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));
import worker from "../../../src/server";
import type { Env } from "../../../src/types";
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

  // #6989: sessions live on D1 now — seed the fixed session id there
  // (the DO fake's session rows are never read) and bind AGENT_DB.
  const d1 = new MockD1Database();
  await seedD1Session(d1 as unknown as D1Database, SESSION_ID, {
    githubLogin: "alice",
    userLogin: "alice",
  });
  const env = {
    AGENT_DB: d1 as unknown as D1Database,
    ORCHESTRATOR_AGENT: doNamespace,
    SERVICE_API_TOKEN: "test-token-6885",
    SERVICE_API_TOKEN_USER: "alice",
  } as unknown as Env;

  return { env, forwarded };
}

function authedReq(path: string, method = "GET"): Request {
  return new Request(`https://app.example.com${path}`, {
    method,
    headers: {
      Cookie: `session_id=${SESSION_ID}; csrf_token=csrf-test-token`,
      "X-CSRF-Token": "csrf-test-token",
      "Content-Type": "application/json",
    },
  });
}

describe("Worker Reports / Schedules / Copilot / SearchHub API routes (#6885)", () => {
  it("rejects unauthenticated requests before DO forwarding", async () => {
    const { env, forwarded } = await createTestEnv();
    const res = await worker.fetch(
      new Request("https://app.example.com/api/copilot-channels"),
      env,
    );
    expect(res.status).toBe(401);
    expect(forwarded).toHaveLength(0);
  });

  it("handles GET /api/copilot-channels in Worker with zero DO forwards", async () => {
    const { env, forwarded } = await createTestEnv();
    const res = await worker.fetch(authedReq("/api/copilot-channels?registration=general"), env);
    expect(res.status).toBe(200);
    expect(forwarded).toHaveLength(0);
  });
});

// Capability residency (#7665): supratik consumers resolve privacy,
// observability and breaker code from the new SupraPri/SupraObs/
// SupraBrk homes, never the archived pre-home locations.
import { readFileSync as readResidencyFile7665 } from "node:fs";
import {
  describe as describeResidency7665,
  expect as expectResidency7665,
  it as itResidency7665,
} from "vitest";

describeResidency7665("supratik capability residency (#7665)", () => {
  itResidency7665("consumers import from the new capability homes", () => {
    const consumers = [
      "src/supra/supratik/adapters/createChainSchedulePorts.ts",
      "src/supra/supratik/config/host.ts",
      "src/supra/supratik/core/alarmInventory.ts",
      "src/supra/supratik/core/asyncJobAlarmRetirement.ts",
      "src/supra/supratik/core/chainScheduleProjection.ts",
      "src/supra/supratik/core/goalExecution.ts",
      "src/supra/supratik/core/retention.ts",
      "src/supra/supratik/core/scheduleCallbackRunRecords.ts",
      "src/supra/supratik/core/scheduleMaintenance.ts",
      "src/supra/supratik/doors/schedulesHandler.ts",
    ];
    expectResidency7665(consumers.length).toBeGreaterThan(0);
    for (const file of consumers) {
      const text = readResidencyFile7665(file, "utf8");
      expectResidency7665(
        /supra(obs|pri|brk)\//.test(text) || /@supra\/(obs|pri|brk)/.test(text),
        file,
      ).toBe(true);
      expectResidency7665(text.includes("src/observability/"), file).toBe(false);
      expectResidency7665(text.includes("src/telemetry/"), file).toBe(false);
      expectResidency7665(text.includes("src/privacy/"), file).toBe(false);
      expectResidency7665(text.includes("src/breakers/"), file).toBe(false);
    }
  });
});

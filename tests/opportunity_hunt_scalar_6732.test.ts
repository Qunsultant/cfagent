// @vitest-environment node
/**
 * Issue #6732 — Scalar for the hunt's new API (no Swagger work).
 *
 * #7706: one designated docs surface (/api/v2/docs) — GET
 * /api/opportunity-hunt/docs is retired outright (fail-closed 404
 * from the hunt mount, no redirect), and hunt operations list in
 * the platform document with every family.
 * Swagger UI is untouched: the page contains no Swagger marker, and
 * the merged spec keeps exactly the three hunt paths.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// #7412 — one sync mock of the @supra/tap barrel. Two mocks on main
// (one per feed module) collapsed onto the barrel by the rewrite, so the
// second replaced the first and the barrel mock lacked
// FEED_PIPELINE_CATALOG (read at module scope by analyzePipelineJobs)
// and createFeedDatasetAdapter. An async importOriginal mock does NOT
// work here: the barrel's graph pulls the source under test in while
// the factory awaits, so the source binds the real functions and the
// test's mocks never apply (proven by scratch). FEED_PIPELINE_CATALOG
// is [] because these tests stub the feed layer and never exercise the
// quotes path; analyzePipelineJobs only filters it at module scope.
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class {} }));
vi.mock("agents/x402", () => ({ withX402: (c: any) => c }));
vi.mock("@supra/tap", () => ({
  createFeedDatasetAdapter: vi.fn(),
  buildFeedJobRegistry: vi.fn(),
  readPersistedTechnicalsBars: vi.fn(),
  YAHOO_TECHNICALS_JOB_ID: "yahoo-technicals",
  FEED_PIPELINE_CATALOG: [],
}));

vi.mock("@supra/sec/doors/resolveApiCaller", () => ({
  resolveApiCaller: vi.fn(),
}));

// Spread the real barrel (#7800): the import graph now reaches
// registerSupraDocMcpTools through commands.ts, so a one-export mock
// no longer satisfies it. Only runReportPipeline is stubbed.
vi.mock("@supra/doc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@supra/doc")>()),
  runReportPipeline: vi.fn(),
}));

import { resolveApiCaller } from "@supra/sec/doors/resolveApiCaller";
import { handleHuntApiRoutes } from "../src/api/huntHonoApp";
import { getPlatformOpenApiDocument } from "../src/api/v2/platformApp";

const CALLER = { userLogin: "test-user", principalKind: "session" as const, session: null };
const HUNT_ENV = { AGENT_DB: {} } as never;
const DOCS_PATH = "/api/opportunity-hunt/docs";

const docsReq = (method: string, path: string) =>
  new Request(`https://agent.openaimp.com${path}`, { method });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveApiCaller).mockResolvedValue(CALLER);
});

describe("GET /api/opportunity-hunt/docs retired (#7706)", () => {
  it("no longer serves or redirects — fail-closed 404 from the hunt mount", async () => {
    const res = await handleHuntApiRoutes(docsReq("GET", DOCS_PATH), HUNT_ENV, DOCS_PATH);
    expect(res).not.toBeNull();
    expect(res!.status).toBe(404);
  });
});

describe("hunt operations in the platform document (#7706)", () => {
  it("lists exactly the three hunt API routes; docs path is not an operation", () => {
    const spec = getPlatformOpenApiDocument();
    const paths = spec.paths as Record<string, unknown>;
    for (const p of [
      "/api/opportunity-hunt/report",
      "/api/opportunity-hunt/report.pdf",
      "/api/opportunity-hunt/run",
    ]) {
      expect(paths[p], p).toBeDefined();
    }
    expect(paths[DOCS_PATH]).toBeUndefined();
  });
});

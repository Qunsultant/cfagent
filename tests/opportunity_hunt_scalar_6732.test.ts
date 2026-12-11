/**
 * Issue #6732 — Scalar for the hunt's new API (no Swagger work).
 *
 * The Scalar docs page is one mount on the hunt's Hono app, served
 * by the Worker: GET /api/opportunity-hunt/docs renders the Scalar
 * client with the hunt's chanfana document inline (huntScalarDocument),
 * so it documents the hunt's routes and nothing else. The page is
 * gated by the same caller resolution as the hunt routes (401 without
 * a caller; 405 for a non-GET method, the /api/docs branch's order).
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
vi.mock("@supra/tap", () => ({
  createFeedDatasetAdapter: vi.fn(),
  buildFeedJobRegistry: vi.fn(),
  readPersistedTechnicalsBars: vi.fn(),
  YAHOO_NASDAQ100_TECHNICALS_JOB_ID: "yahoo-nasdaq100-technicals",
  FEED_PIPELINE_CATALOG: [],
}));

vi.mock("../src/server/resolveApiCaller", () => ({
  resolveApiCaller: vi.fn(),
}));

vi.mock("../src/services/unifiedReportPipeline", () => ({
  runReportPipeline: vi.fn(),
}));

vi.mock("../src/agents/report-asset-agent.deprecated", () => ({
  getPdfAsset: vi.fn(),
}));

import { resolveApiCaller } from "../src/server/resolveApiCaller";
import {
  handleHuntApiRoutes,
  huntScalarDocument,
} from "../src/api/huntHonoApp";
import { handleCoreLateRoutes } from "../src/server/routes/core";
import { buildOpenApiSpec, HUNT_SPEC_PATHS } from "../src/security/openapiSpec";

const CALLER = { userLogin: "test-user", principalKind: "session" as const, session: null };
const HUNT_ENV = { AGENT_DB: {} } as never;
const DOCS_PATH = "/api/opportunity-hunt/docs";

const docsReq = (method: string, path: string) =>
  new Request(`https://agent.openaimp.com${path}`, { method });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveApiCaller).mockResolvedValue(CALLER);
});

describe("GET /api/opportunity-hunt/docs (Scalar, issue #6732)", () => {
  it("serves the Scalar page with the hunt's document inline", async () => {
    const res = await handleHuntApiRoutes(
      docsReq("GET", DOCS_PATH),
      HUNT_ENV,
      DOCS_PATH,
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    expect(res!.headers.get("content-type")).toContain("text/html");
    const html = await res!.text();
    expect(html).toContain("<title>Opportunity Hunt API</title>");
    expect(html).toContain("createApiReference");
    // The embedded spec documents the hunt's routes and nothing else.
    for (const p of [
      "/api/opportunity-hunt/run",
      "/api/opportunity-hunt/report",
      "/api/opportunity-hunt/report.pdf",
    ]) {
      expect(html).toContain(p);
    }
    expect(html).not.toContain("/api/me");
    expect(html).not.toContain("/api/docs");
    expect(html.toLowerCase()).not.toContain("swagger");
  });

  it("answers 401 with the hunt code when no caller resolves", async () => {
    vi.mocked(resolveApiCaller).mockResolvedValue(null);
    const res = await handleHuntApiRoutes(
      docsReq("GET", DOCS_PATH),
      HUNT_ENV,
      DOCS_PATH,
    );
    expect(res!.status).toBe(401);
    expect(await res!.json()).toEqual({
      ok: false,
      code: "unauthenticated",
      error: expect.stringContaining("user login"),
    });
  });

  it("answers 405 for a non-GET method, after the auth check", async () => {
    const res = await handleHuntApiRoutes(
      docsReq("POST", DOCS_PATH),
      HUNT_ENV,
      DOCS_PATH,
    );
    expect(res!.status).toBe(405);
    const body = await res!.json();
    expect(body.ok).toBe(false);
    expect(body.code).toBe("method_not_allowed");
  });

  it("answers 401 before the method check when unauthenticated", async () => {
    vi.mocked(resolveApiCaller).mockResolvedValue(null);
    const res = await handleHuntApiRoutes(
      docsReq("POST", DOCS_PATH),
      HUNT_ENV,
      DOCS_PATH,
    );
    expect(res!.status).toBe(401);
    expect((await res!.json()).code).toBe("unauthenticated");
  });

  it("is claimed by the Worker mount before the DO fallthrough", async () => {
    const res = await handleCoreLateRoutes(
      docsReq("GET", DOCS_PATH),
      { ENVIRONMENT: "TEST" } as never,
      new URL(`https://agent.openaimp.com${DOCS_PATH}`),
      DOCS_PATH,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(await res.text()).toContain("<title>Opportunity Hunt API</title>");
  });
});

describe("huntScalarDocument (issue #6732)", () => {
  it("is the hunt's chanfana document with a hunt-scoped info block", () => {
    const doc = huntScalarDocument() as {
      openapi: string;
      info: { title: string; version: string };
      paths: Record<string, unknown>;
      components?: { schemas?: Record<string, unknown> };
    };
    expect(doc.openapi).toBe("3.0.3");
    expect(doc.info).toEqual({
      title: "Opportunity Hunt API",
      version: "1.0.0",
    });
    expect(Object.keys(doc.paths).sort()).toEqual([
      "/api/opportunity-hunt/report",
      "/api/opportunity-hunt/report.pdf",
      "/api/opportunity-hunt/run",
    ]);
    // Chanfana inlines the zod schemas into the operations (no
    // named components are registered): the run operation carries
    // its request/response schemas inline.
    const run = doc.paths["/api/opportunity-hunt/run"] as Record<
      string,
      Record<string, unknown>
    >;
    const requestSchema = (
      (
        (run.post.requestBody as Record<string, unknown>).content as Record<
          string,
          Record<string, unknown>
        >
      )["application/json"].schema as Record<string, unknown>
    ).properties as Record<string, Record<string, unknown>>;
    expect(requestSchema.executionMode.enum).toEqual(["sync", "async"]);
    expect(
      (
        (
          (run.post.responses as Record<string, unknown>)["200"] as Record<
            string,
            unknown
          >
        ).content as Record<string, Record<string, unknown>>
      )["application/json"].schema,
    ).toBeDefined();
  });

  it("keeps the merged spec's hunt set at exactly the three API routes", () => {
    expect([...HUNT_SPEC_PATHS].sort()).toEqual([
      "/api/opportunity-hunt/report",
      "/api/opportunity-hunt/report.pdf",
      "/api/opportunity-hunt/run",
    ]);
    const spec = buildOpenApiSpec();
    const paths = spec.paths as Record<string, unknown>;
    expect(paths[DOCS_PATH]).toBeUndefined();
  });
});

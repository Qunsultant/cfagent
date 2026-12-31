/**
 * Issue #2860 (15-factor re-audit, Factor 15 AuthN/AuthZ) — negative
 * tests for workflow-tenant mismatch and cross-owner replay, on BOTH
 * surfaces: the replay API (POST /api/reports/replay) and the MCP
 * replay path (get_report_asset / list_report_assets through the
 * SupraDoc report-asset door, owner-scoped #7214), plus the workflow
 * read-back the mesh screen door replays a run from (readJobHistory).
 *
 * What already existed: cross-owner report-read denial is
 * negative-tested (tests/scheduled_report_by_id.test.ts). What was
 * missing (the re-audit's remaining Factor 15 gap): no negative
 * test for workflow tenant mismatch or cross-owner replay.
 *
 * Seams probed:
 *  - Replay API: the row lookup (getScheduledReportById /
 *    getScheduledReportByRunId / listScheduledReports, owner-scoped
 *    #584 EP-003) is the enforcement point; buildReplayFromRecord
 *    itself carries userLogin only as a record field ("owner scoping
 *    is enforced by the row lookup, not here").
 *  - MCP replay path: the SupraDoc seam — the D1 read projection
 *    (agentdb.reports.list, filtered by the acting login) for list,
 *    and the one SupraDoc fetch behind a D1-row owner check for get.
 *    Another user's key must fail the owner check, never serve the
 *    owner's bytes; the DO is never touched.
 *  - Workflow read-back: readJobHistory(env, tenantId, chainId)
 *    filters by tenant at the D1 adapter (eq tenantId) — a chain
 *    recorded under tenant A must not read back under tenant B.
 */
import { describe, it, expect, vi } from "vitest";
import { MockSqlStorage } from "./mock-sql";
import { MockD1Database } from "./mock-d1";
import { makeFakeR2Bucket } from "./helpers/fakeR2";
import {
  ensureScheduledReportsTable,
  storeReportAtGeneration,
} from "../src/services/scheduledReports";
import { handleReportsRoutes, type ReportsRouteDeps } from "../src/server/routes/handlers/reports";
import { executeSupraDocTool } from "../src/supra/supradoc/doors/mcpTools";
const reportCtx = (env: any, login: any) =>
  ({ env, actingLogin: () => login, audit: () => {} }) as any;
const listReportAssetsViaGateway = async (env: any, login: any) => {
  const r: any = await executeSupraDocTool("mcp_doc_list_report_assets", {}, reportCtx(env, login));
  if (!r.ok) throw Object.assign(new Error(r.error), { code: r.code });
  return r;
};
const getReportAssetViaGateway = async (env: any, login: any, key: string) => {
  const r: any = await executeSupraDocTool(
    "mcp_doc_get_report_asset",
    { key },
    reportCtx(env, login),
  );
  if (!r.ok)
    throw Object.assign(new Error(r.error), {
      code: r.code === "SUPRADOC_ASSET_NOT_FOUND" ? "asset_not_found" : r.code,
    });
  return { key, fileName: r.fileName, byteLength: r.byteLength, bytesBase64: r.base64 };
};
import { MeshDoorError } from "@supra/via/door-identity";
import { readJobHistory   } from "@supra/flo/data/ports/createShardJobPorts";
import {
  createD1ShardJobDb,
  D1ShardJobAdapter,
  ensureShardJobSchema  } from "@supra/flo/data/adapters/d1ShardJobAdapter";

const SCREENER_BODY = {
  timestamp: "2026-10-30T09:30:00.000Z",
  universe: "TECH",
  sector: "ALL",
  provider: "etrade",
  trigger: "manual",
  success: true,
  totalScanned: 2,
  matchedCount: 1,
  criteria: { sector: "ALL", minPrice: 5 },
  opportunities: [{ symbol: "AAPL" }],
  allStocks: [{ symbol: "AAPL" }, { symbol: "MSFT" }],
  pdfKey: "reports/a.pdf",
};

// #6101 step 8: the replay API reads D1 agent_reports through
// ctx.env, so the seed stores through the async D1 seam into a
// fresh MockD1Database (the DO mas_reports table is frozen and
// receives no new writes). The DO sql handle stays for the route
// context's ensureTables (confirmations etc.).
async function seedReports() {
  const sql = new MockSqlStorage();
  ensureScheduledReportsTable(sql as any);
  const mock = new MockD1Database();
  const env = { AGENT_DB: mock as unknown as never };
  const aliceStored = await storeReportAtGeneration(
    {
      runId: "screener:alice-1",
      title: "Alice screen",
      source: "screener",
      summary: "alice run",
      body: SCREENER_BODY,
      userLogin: "alice",
      createdAt: "2026-10-30T09:30:00.000Z",
    } as any,
    env,
  );
  const aliceId = aliceStored!.reportId;
  const bobStored = await storeReportAtGeneration(
    {
      runId: "screener:bob-1",
      title: "Bob screen",
      source: "screener",
      summary: "bob run",
      body: SCREENER_BODY,
      userLogin: "bob",
      createdAt: "2026-10-30T09:31:00.000Z",
    } as any,
    env,
  );
  const bobId = bobStored!.reportId;
  const bobResearchStored = await storeReportAtGeneration(
    {
      runId: "research:bob-1",
      title: "Bob research",
      source: "research_report",
      summary: "bob research",
      body: { symbol: "MSFT", ideas: ["buy MSFT"] },
      userLogin: "bob",
      createdAt: "2026-10-30T09:32:00.000Z",
    } as any,
    env,
  );
  const bobResearchId = bobResearchStored!.reportId;
  return { sql, env, aliceId, bobId, bobResearchId };
}

function replayCtx(sql: MockSqlStorage, env: unknown): ReportsRouteDeps {
  return {
    ensureTables: () => sql as any,
    env: env as any,
    getScreenerDoors: () => ({ getHistory: async () => [] }) as any,
    getScreenerExecutionContext: async () => undefined,
    getReportDispatchHitl: () => false,
    setReportDispatchHitl: vi.fn(),
    getReportConfirmation: vi.fn(() => null),
    decideReportConfirmation: vi.fn(),
    createReportConfirmation: vi.fn(() => "conf-1"),
    confirmationDeliveryMeta: vi.fn(() => ({})),
    deliverStoredReportEmail: vi.fn(async () => "sent" as const),
    deliverStoredReportWebhook: vi.fn(async () => ({
      outcome: "sent" as const,
      result: { success: true, status: 200 },
    })),
    sendReportEmail: vi.fn(async () => true),
    sendReportWebhook: vi.fn(async () => ({ success: true, status: 200 })),
    storeResearchReportCanonicalAsync: vi.fn(async () => ({ reportId: "r1", generationId: "g1" })),
    audit: vi.fn(),
    reportConfirmationTtlMs: () => 24 * 60 * 60 * 1000,
  } as unknown as ReportsRouteDeps;
}

function replayReq(login: string | null, body: unknown) {
  return new Request("https://agent.internal/api/reports/replay", {
    method: "POST",
    body: JSON.stringify(body),
    headers: {
      "content-type": "application/json",
      ...(login ? { "x-user-login": login } : {}),
    },
  });
}

async function postReplay(sql: MockSqlStorage, env: unknown, login: string | null, body: unknown) {
  const res = (await handleReportsRoutes(
    undefined,
    undefined,
    replayCtx(sql, env),
    replayReq(login, body),
    new URL("https://agent.internal/api/reports/replay"),
    "/api/reports/replay",
    "sess",
  ))!;
  return { status: res.status, json: (await res.json()) as Record<string, any> };
}

describe("cross-owner replay refused on the replay API (#2860 Factor 15)", () => {
  it("refuses another owner's report by reportId (404, never the envelope)", async () => {
    const { sql, env, bobId } = await seedReports();
    const { status, json } = await postReplay(sql, env, "alice", { reportId: bobId });
    expect(status).toBe(404);
    expect(json.error).toMatch(/not owned|not found/i);
    expect(json).not.toHaveProperty("replay");
  });

  it("refuses another owner's run by runId (404)", async () => {
    const { sql, env } = await seedReports();
    const { status, json } = await postReplay(sql, env, "alice", { runId: "screener:bob-1" });
    expect(status).toBe(404);
    expect(json).not.toHaveProperty("replay");
  });

  it("refuses another owner's research report by symbol (404)", async () => {
    const { sql, env } = await seedReports();
    const { status, json } = await postReplay(sql, env, "alice", { symbol: "MSFT" });
    expect(status).toBe(404);
    expect(json).not.toHaveProperty("replay");
  });

  it("replays the caller's own report by reportId (200, replay provenance)", async () => {
    const { sql, env, aliceId } = await seedReports();
    const { status, json } = await postReplay(sql, env, "alice", { reportId: aliceId });
    expect(status).toBe(200);
    expect(json.replay.kind).toBe("replay");
    expect(json.replay.originalRunId).toBe("screener:alice-1");
    expect(json.replay.charged).toBe(false);
    expect(json.replay.liveFetch).toBe(false);
  });

  it("replays the caller's own run by runId (200)", async () => {
    const { sql, env } = await seedReports();
    const { status, json } = await postReplay(sql, env, "alice", { runId: "screener:alice-1" });
    expect(status).toBe(200);
    expect(json.replay.originalRunId).toBe("screener:alice-1");
  });

  it("refuses an unauthenticated replay (401) — no anonymous owner to scope by", async () => {
    const { sql, env, aliceId } = await seedReports();
    const { status } = await postReplay(sql, env, null, { reportId: aliceId });
    expect(status).toBe(401);
  });
});

// ---------------------------------------------------------------------------
// MCP replay path: the SupraDoc seam (D1 projection + R2, owner-scoped)
// ---------------------------------------------------------------------------
// #7214: the deprecated ReportAssetAgent's per-user instances are gone.
// The door now reads the D1 read projection — rows whose body carries
// the writer's formats array — filtered by the acting login, and get
// requires the canonical row's userLogin to match the caller. The env
// below carries no REPORT_ASSET_AGENT binding at all: the DO is never
// touched, and the pin's assertions are unchanged.

const BOB_KEY = "report:pdf:screener:bob-1";
const ALICE_KEY = "report:pdf:screener:alice-1";
const BOB_BYTES = new Uint8Array([37, 80, 68, 70, 45, 66]); // "%PDF-B"
const ALICE_BYTES = new Uint8Array([37, 80, 68, 70, 45, 65]); // "%PDF-A"

function reportAssetBody(generationId: string, key: string, fileName: string) {
  return {
    generationId,
    type: "screener",
    title: `${generationId} screen`,
    summary: `${generationId} run`,
    formats: [{ format: "pdf", status: "generated", key, fileName }],
  };
}

async function seedMcpReportAssets() {
  const mock = new MockD1Database();
  const env = {
    AGENT_DB: mock as unknown as never,
    SERVICE_USER_LOGIN: "svc-background",
  };
  await storeReportAtGeneration(
    {
      runId: "screener:alice-1",
      generationId: "alice-1",
      title: "Alice screen",
      source: "screener",
      summary: "alice run",
      body: reportAssetBody("alice-1", ALICE_KEY, "alice-report.pdf"),
      userLogin: "alice",
      createdAt: "2026-10-30T09:30:00.000Z",
    } as any,
    env,
  );
  await storeReportAtGeneration(
    {
      runId: "screener:bob-1",
      generationId: "bob-1",
      title: "Bob screen",
      source: "screener",
      summary: "bob run",
      body: reportAssetBody("bob-1", BOB_KEY, "bob-report.pdf"),
      userLogin: "bob",
      createdAt: "2026-10-30T09:31:00.000Z",
    } as any,
    env,
  );
  const bucket = makeFakeR2Bucket();
  await bucket.put(ALICE_KEY, ALICE_BYTES, {
    customMetadata: { fileName: "alice-report.pdf" },
  });
  await bucket.put(BOB_KEY, BOB_BYTES, {
    customMetadata: { fileName: "bob-report.pdf" },
  });
  return { env: { ...env, REPORTS_BUCKET: bucket as unknown as never } };
}

describe("cross-owner replay refused on the MCP replay path (#2860 Factor 15)", () => {
  it("refuses another owner's asset by key (asset_not_found — the D1 row's owner must match the caller)", async () => {
    const { env } = await seedMcpReportAssets();
    await expect(getReportAssetViaGateway(env, "alice", BOB_KEY)).rejects.toMatchObject({
      code: "asset_not_found",
    });
  });

  it("returns the caller's own asset by key", async () => {
    const { env } = await seedMcpReportAssets();
    const result = await getReportAssetViaGateway(env, "alice", ALICE_KEY);
    expect(result.fileName).toBe("alice-report.pdf");
    expect(result.byteLength).toBe(ALICE_BYTES.length);
  });

  it("lists only the caller's own assets (no cross-owner keys leak through list)", async () => {
    const { env } = await seedMcpReportAssets();
    const { assets } = await listReportAssetsViaGateway(env, "alice");
    expect(assets.map((a) => a.key)).toEqual([ALICE_KEY]);
  });

  it("refuses without an acting identity (fail-closed before any store read)", async () => {
    const { env } = await seedMcpReportAssets();
    await expect(getReportAssetViaGateway(env, undefined, ALICE_KEY)).rejects.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Workflow-tenant mismatch: the workflow read-back surface
// ---------------------------------------------------------------------------

describe("workflow-tenant mismatch refused on the workflow read-back (#2860 Factor 15)", () => {
  it("a chain recorded under tenant A does not read back under tenant B", async () => {
    const mock = new MockD1Database();
    const db = createD1ShardJobDb(mock as unknown as never);
    await ensureShardJobSchema(db);
    const adapter = new D1ShardJobAdapter(db);
    await adapter.recordJob({
      tenantId: "tenant-a",
      workspaceId: "ws-a",
      chainId: "chain-1",
      jobKey: "job-1",
      version: 1,
      status: "completed",
      stage: "serve",
      capabilityId: "screen",
      detail: "",
      resultJson: JSON.stringify({ ok: true }),
      createdAtMs: 1_000_000,
      updatedAtMs: 1_000_001,
      provenanceWriter: "test",
      provenanceSourceDo: "ScreenerAgent",
      provenanceSourceVersion: "1",
      workflowRunId: null,
    } as any);
    const env = { AGENT_DB: mock };
    const underA = await readJobHistory(env as any, "tenant-a", "chain-1");
    expect(underA).not.toBeNull();
    expect(underA).toHaveLength(1);
    expect(underA![0].chainId).toBe("chain-1");
    const underB = await readJobHistory(env as any, "tenant-b", "chain-1");
    expect(underB).toEqual([]);
  });

  it("an unbound store reads nothing (null — the door treats it as no history, never another tenant's)", async () => {
    expect(await readJobHistory({} as any, "tenant-a", "chain-1")).toBeNull();
  });
});

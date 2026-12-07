// @vitest-environment node
/**
 * Issue #6892 Phase 2 — workflow-resident research stage services
 * (`src/services/researchWorkflowStageServices.ts`): the six stage
 * bodies (feed / enrich / analyze / generate / deliver / evaluate)
 * compute through D1 ports with every agent namespace poisoned —
 * no ResearchAgent / Orchestrator DO stub is ever reached.
 *
 * Pinned contracts:
 *  - The factory returns the six `ResearchStepDeps` fns with
 *    `requireStageInputs: true`; the evaluate fn persists its own
 *    row, so no sync `evaluationStore` is composed (the engine
 *    handler must not double-save).
 *  - Config loads from D1 `research_settings` per stage call,
 *    mirroring `ResearchConfigService.load()` (stored overrides
 *    over defaults; fail-closed to defaults on corrupt config).
 *  - The provider builds from the D1 provider-config / capture
 *    ports (#2303); when the ports cannot resolve a dep the stage
 *    degrades honestly (#1331: null technicals, empty universe),
 *    never a direct fetch, never a throw.
 *  - The task ledger lives on the D1 task port with the ledger's
 *    exact key scheme (`task:<id>`, `idem:<key>`) and JSON shape:
 *    analyze creates + begins, deliver completes with path
 *    "workflow"; a stage throw fails the task (warn-continue).
 *  - Generate invokes the SupraDoc `generate.apply` stage body
 *    directly; without R2 it still renders all three formats and
 *    writes the canonical row (the writer's inline path) — only
 *    serving the PDF bytes back needs the bucket.
 *  - Deliver reuses `deliverResearchReport` over a D1 agent
 *    surface (D1 config, D1 provider refresh, R2 PDF read, D1
 *    confirmations). The HITL toggle is DO-settings-backed with
 *    no D1 port yet, so workflow residency holds by the documented
 *    default ON (#1144) unless the factory is told otherwise.
 */
import { describe, it, expect } from "vitest";
import { FakeD1Database } from "./helpers/fakeD1";
import { makeFakeR2Bucket } from "./helpers/fakeR2";
import type { Env } from "../src/types";
import { createResearchStorePortsFromD1 } from "../src/data/createResearchStoreD1Ports";
import { createD1ResearchStoreDb } from "../src/data/d1ResearchStoreAdapter";
import {
  MIGRATION_0004_AGENT_AUDIT_REPORTS,
  MIGRATION_0110_REPORT_CONFIRMATIONS,
  MIGRATION_0115_RESEARCH_STORES,
  applyMigrations,
} from "../src/data/migrationRunner";
import { createProviderConfigAdapter, ensureProviderConfigTables } from "../src/data/createProviderConfigPorts";
import { createProviderCaptureAdapter, ensureProviderCaptureTables } from "../src/data/createProviderCapturePorts";
import { RESEARCH_SETTING_PREFIX } from "../src/services/researchConfig";
import { createWorkflowResearchStageServices } from "../src/services/researchWorkflowStageServices";
import type {
  ResearchDataProvider,
  ResearchReport,
} from "../src/services/researchPipeline";

const LOGIN = "owner@example.com";

function poisonedNamespace(name: string): unknown {
  const boom = (): never => {
    throw new Error(`POISONED_NAMESPACE_TOUCHED: ${name} was reached from workflow residency`);
  };
  return { idFromName: boom, idFromString: boom, get: boom };
}

function stubProvider(symbols: string[] = ["AAA", "BBB"]): ResearchDataProvider {
  return {
    getRegime: async () => ({ regime: "bullish", notes: [], asOf: Date.now() }),
    getUniverseSymbols: async () => symbols,
    getQuote: async (symbol: string) => ({
      symbol,
      price: symbol === "AAA" ? 105 : symbol === "BBB" ? 95 : 100,
      timestamp: Date.now(),
      quoteStatus: "ok",
      source: "stub",
    }),
    getTechnicals: async () => null,
    getCatalysts: async () => [],
    getChain: async (symbol: string) => ({
      symbol,
      underlyingPrice: 100,
      asOf: Date.now(),
      provenance: "unavailable" as const,
      failureReason: "stub: no chain in test",
      expiries: [],
    }),
  };
}

async function makeHarness(opts: {
  withR2?: boolean;
  provider?: ResearchDataProvider;
  reportDispatchHitl?: boolean;
} = {}) {
  const fake = new FakeD1Database();
  const db = createD1ResearchStoreDb(fake as any);
  await applyMigrations(db as any, [
    MIGRATION_0004_AGENT_AUDIT_REPORTS,
    MIGRATION_0110_REPORT_CONFIRMATIONS,
    MIGRATION_0115_RESEARCH_STORES,
  ]);
  const stores = createResearchStorePortsFromD1({ AGENT_DB: fake as any })!;
  // Ensure the provider-config / capture tables, then seed the
  // provider configs enabled so the D1 provider build skips live
  // verification (production has enabled providers).
  const configPort = createProviderConfigAdapter({ AGENT_DB: fake as any })!;
  await ensureProviderConfigTables(configPort);
  const capturePort = createProviderCaptureAdapter({ AGENT_DB: fake as any })!;
  await ensureProviderCaptureTables(capturePort);
  await configPort.bootstrapDataProviders();
  for (const name of ["yahoo", "nasdaq"]) {
    await configPort.setProviderLifecycleState(name, "enabled");
    await configPort.setProviderEnabled(name, true);
  }
  const bucket = makeFakeR2Bucket();
  const env = {
    AGENT_DB: fake as any,
    ...(opts.withR2 ? { REPORTS_BUCKET: bucket as any } : {}),
    APP_BASE_URL: "https://agent.openaimp.com",
    ORCHESTRATOR_AGENT: poisonedNamespace("ORCHESTRATOR_AGENT"),
    SCREENER_AGENT: poisonedNamespace("SCREENER_AGENT"),
    RESEARCH_AGENT: poisonedNamespace("RESEARCH_AGENT"),
    REPORT_ASSET_AGENT: poisonedNamespace("REPORT_ASSET_AGENT"),
  } as unknown as Env;
  const services = createWorkflowResearchStageServices({
    stores,
    env,
    ...(opts.provider ? { provider: opts.provider } : {}),
    ...(opts.reportDispatchHitl !== undefined
      ? { reportDispatchHitl: opts.reportDispatchHitl }
      : {}),
  });
  return { fake, stores, env, bucket, services };
}

async function runToReport(
  services: ReturnType<typeof createWorkflowResearchStageServices>,
  runId: string,
) {
  const feed = await services.runFeedStage!({
    runId,
    userLogin: LOGIN,
    trigger: "manual",
  });
  const enrich = await services.runEnrichStage!({
    runId,
    userLogin: LOGIN,
    trigger: "manual",
    feed,
  });
  const report = (await services.runOodaAnalysis!({
    runId,
    userLogin: LOGIN,
    trigger: "manual",
    feed,
    enrich,
    deferPublication: true,
  })) as ResearchReport;
  return { feed, enrich, report };
}

describe("research workflow stage services (#6892 Phase 2)", () => {
  it("exposes all six stage fns with requireStageInputs and no sync evaluation store", async () => {
    const { services } = await makeHarness({ provider: stubProvider() });
    expect(services.requireStageInputs).toBe(true);
    expect(typeof services.runFeedStage).toBe("function");
    expect(typeof services.runEnrichStage).toBe("function");
    expect(typeof services.runOodaAnalysis).toBe("function");
    expect(typeof services.runGenerateStage).toBe("function");
    expect(typeof services.runDeliverStage).toBe("function");
    expect(typeof services.runEvaluateStage).toBe("function");
    // The D1 evaluate fn persists its own row; composing the sync
    // DO port would make the engine handler double-save.
    expect(services.evaluationStore).toBeUndefined();
  });

  it("feed computes through the D1 provider build with poisoned namespaces", async () => {
    const { services } = await makeHarness();
    const feed = await services.runFeedStage!({
      runId: "run-d1-1",
      userLogin: LOGIN,
      trigger: "manual",
    });
    expect(feed.runId).toBe("run-d1-1");
    expect(Array.isArray(feed.quotes)).toBe(true);
    // No live universe is resolvable in this harness: the feed
    // degrades honestly to an empty universe, never a throw.
    expect(feed.universeSize).toBe(0);
    expect(feed.quotesRetrieved).toBe(0);
  });

  it("enrich consumes the feed output over D1 doubles", async () => {
    const { services } = await makeHarness({ provider: stubProvider() });
    const feed = await services.runFeedStage!({
      runId: "run-stub-1",
      userLogin: LOGIN,
      trigger: "manual",
    });
    expect(feed.quotesRetrieved).toBe(2);
    const enrich = await services.runEnrichStage!({
      runId: "run-stub-1",
      userLogin: LOGIN,
      trigger: "manual",
      feed,
    });
    expect(Object.keys(enrich.bySymbol).sort()).toEqual(["AAA", "BBB"]);
    expect(enrich.bySymbol.AAA.technicals).toBeNull();
    expect(enrich.bySymbol.AAA.catalysts).toEqual([]);
  });

  it("feed respects the D1 config override and fails closed to defaults on corrupt config", async () => {
    // Ten symbols so the cap is observable: the feed screens
    // maxCandidates × 3 (candidatePreScreenMultiplier) symbols.
    const symbols = Array.from({ length: 10 }, (_, i) => `S${i}`);
    const { stores, services } = await makeHarness({ provider: stubProvider(symbols) });
    await stores.settings.set(`${RESEARCH_SETTING_PREFIX}maxCandidates`, "1");
    const capped = await services.runFeedStage!({
      runId: "run-cfg-1",
      userLogin: LOGIN,
      trigger: "manual",
    });
    expect(capped.quotes).toHaveLength(3);
    await stores.settings.set(`${RESEARCH_SETTING_PREFIX}maxCandidates`, "not-a-number");
    const defaults = await services.runFeedStage!({
      runId: "run-cfg-2",
      userLogin: LOGIN,
      trigger: "manual",
    });
    expect(defaults.quotes).toHaveLength(10);
  });

  it("analyze persists the report and opens the task record on the D1 ledger", async () => {
    const { fake, stores, services } = await makeHarness({ provider: stubProvider() });
    const { report } = await runToReport(services, "run-task-1");
    expect(Array.isArray(report.ideas)).toBe(true);
    expect(report.runId).toBe("run-task-1");

    const stored = await stores.runs.getReportJsonValue("run-task-1");
    expect(typeof stored).toBe("string");
    expect((JSON.parse(stored as string) as ResearchReport).runId).toBe("run-task-1");

    const tasks = await stores.tasks.list("task:");
    expect(tasks).toHaveLength(1);
    const task = JSON.parse(tasks[0].value) as {
      id: string;
      status: string;
      idempotencyKey: string;
    };
    expect(task.status).toBe("running");
    expect(task.idempotencyKey).toBe(`research:manual:${LOGIN}:none`);
    const idem = await stores.tasks.get(
      `idem:research:manual:${LOGIN}:none`,
    );
    expect(idem).toBe(task.id);
    expect(fake.sqlite
      .prepare("SELECT COUNT(*) AS n FROM research_runs WHERE run_id = ?")
      .all("run-task-1")).toBeTruthy();
  });

  it("analyze failure fails the task record and rethrows", async () => {
    const { stores, services } = await makeHarness({ provider: stubProvider() });
    await expect(
      services.runOodaAnalysis!({
        runId: "run-fail-1",
        userLogin: LOGIN,
        trigger: "manual",
        // Corrupt stage input: no regime — the pipeline fails
        // closed instead of running on a vacuous feed.
        feed: { runId: "run-fail-1" } as never,
        deferPublication: true,
      }),
    ).rejects.toThrow();
    const tasks = await stores.tasks.list("task:");
    expect(tasks).toHaveLength(1);
    const task = JSON.parse(tasks[0].value) as { status: string; error?: string };
    expect(task.status).toBe("failed");
    expect(typeof task.error).toBe("string");
  });

  it("generate renders + writes the canonical row without R2", async () => {
    // Observed SupraDoc behavior: without REPORTS_BUCKET the
    // generate step still renders all three formats and writes
    // the canonical row (the writer's inline path); only serving
    // the PDF bytes back needs the bucket (deliver then reports
    // pdfAttached false). The stage never throws here.
    const { fake, services } = await makeHarness({ provider: stubProvider() });
    const { report } = await runToReport(services, "run-gen-1");
    const publication = (await services.runGenerateStage!({
      runId: "run-gen-1",
      userLogin: LOGIN,
      trigger: "manual",
      report,
    })) as {
      reportId: string | null;
      created: boolean;
      artifacts: { pdfStatus: string; xlsxStatus: string; csvStatus: string };
    };
    expect(publication.reportId).toBeTruthy();
    expect(publication.created).toBe(true);
    expect(publication.artifacts.pdfStatus).toBe("generated");
    expect(publication.artifacts.xlsxStatus).toBe("generated");
    expect(publication.artifacts.csvStatus).toBe("generated");
    const canon = fake.sqlite
      .prepare("SELECT report_id FROM agent_reports WHERE report_id = ?")
      .all(publication.reportId as string) as unknown[];
    expect(canon).toHaveLength(1);
  });

  it("generate renders + stores with R2, deliver holds by default and completes the task", async () => {
    const { fake, bucket, stores, services } = await makeHarness({
      provider: stubProvider(),
      withR2: true,
    });
    const { report } = await runToReport(services, "run-full-1");
    const publication = (await services.runGenerateStage!({
      runId: "run-full-1",
      userLogin: LOGIN,
      trigger: "manual",
      report,
    })) as {
      reportId: string | null;
      created: boolean;
      artifacts: { pdfStatus: string; xlsxStatus: string; csvStatus: string };
    };
    expect(publication.reportId).toBeTruthy();
    expect(publication.artifacts.pdfStatus).toBe("generated");
    expect(
      bucket.puts.some(
        (p) =>
          (p.options as { httpMetadata?: { contentType?: string } } | undefined)
            ?.httpMetadata?.contentType === "application/pdf",
      ),
    ).toBe(true);
    const canon = fake.sqlite
      .prepare("SELECT report_id FROM agent_reports WHERE report_id = ?")
      .all(publication.reportId as string) as unknown[];
    expect(canon).toHaveLength(1);

    const delivery = (await services.runDeliverStage!({
      runId: "run-full-1",
      userLogin: LOGIN,
      trigger: "manual",
      report,
      publication,
    })) as {
      held: boolean;
      confirmationId?: string;
      emailed: boolean;
      slack: boolean;
      webhook: boolean;
    };
    // HITL holds by the documented default ON: nothing is sent.
    expect(delivery.held).toBe(true);
    expect(typeof delivery.confirmationId).toBe("string");
    expect(delivery.emailed).toBe(false);
    expect(delivery.slack).toBe(false);
    expect(delivery.webhook).toBe(false);
    const holds = fake.sqlite
      .prepare("SELECT * FROM mas_report_confirmations WHERE id = ?")
      .all(delivery.confirmationId as string) as Record<string, unknown>[];
    expect(holds).toHaveLength(1);
    expect(Object.values(holds[0]).join(" ")).toContain("run-full-1");

    const tasks = await stores.tasks.list("task:");
    expect(tasks).toHaveLength(1);
    const task = JSON.parse(tasks[0].value) as {
      status: string;
      path?: string;
      reportRunId?: string;
      evaluation?: { checks: Array<{ name: string; ok: boolean }> };
    };
    expect(task.status).toBe("completed");
    expect(task.path).toBe("workflow");
    expect(task.reportRunId).toBe("run-full-1");
    expect(
      task.evaluation?.checks.find((c) => c.name === "report_present")?.ok,
    ).toBe(true);
  });

  it("deliver with HITL off runs the legs and records named reasons", async () => {
    const { stores, services } = await makeHarness({
      provider: stubProvider(),
      withR2: true,
      reportDispatchHitl: false,
    });
    const { report } = await runToReport(services, "run-del-1");
    const publication = await services.runGenerateStage!({
      runId: "run-del-1",
      userLogin: LOGIN,
      trigger: "manual",
      report,
    });
    const delivery = (await services.runDeliverStage!({
      runId: "run-del-1",
      userLogin: LOGIN,
      trigger: "manual",
      report,
      publication,
    })) as {
      held: boolean;
      emailed: boolean;
      slack: boolean;
      webhook: boolean;
      pdfAttached: boolean;
      reasons?: { slack?: string; email?: string; webhook?: string };
    };
    expect(delivery.held).toBe(false);
    expect(delivery.pdfAttached).toBe(true);
    expect(delivery.emailed).toBe(false);
    expect(delivery.slack).toBe(false);
    expect(delivery.webhook).toBe(false);
    expect(typeof delivery.reasons?.slack).toBe("string");
    expect(delivery.reasons?.email).toBe("email opt-in off");

    const tasks = await stores.tasks.list("task:");
    expect(tasks).toHaveLength(1);
    const task = JSON.parse(tasks[0].value) as {
      status: string;
      path?: string;
      reportRunId?: string;
      evaluation?: { checks: Array<{ name: string; ok: boolean }> };
    };
    expect(task.status).toBe("completed");
    expect(task.path).toBe("workflow");
    expect(task.reportRunId).toBe("run-del-1");
    expect(
      task.evaluation?.checks.find((c) => c.name === "report_present")?.ok,
    ).toBe(true);
  });

  it("evaluate reads the D1 report and writes the evaluation row", async () => {
    const { fake, stores, services } = await makeHarness({ provider: stubProvider() });
    const seeded = {
      runId: "run-eval-1",
      trigger: "manual",
      userLogin: LOGIN,
      createdAt: "2026-12-06T10:00:00.000Z",
      rulesVersion: "1.0.0",
      ideas: [
        {
          symbol: "AAA",
          structure: "bull-call-spread",
          legs: [
            { optionType: "call", strike: 100, quantity: 1, bid: 2, ask: 2.2 },
          ],
          economics: { breakevens: [102] },
          thesis: "stub thesis",
          invalidation: "spot under 100",
          entrySpot: 100,
          quoteTimestamp: Date.now(),
          outlook: "bullish",
        },
        {
          symbol: "BBB",
          structure: "bear-put-spread",
          legs: [
            { optionType: "put", strike: 90, quantity: 1, bid: 1.5, ask: 1.7 },
          ],
          economics: { breakevens: [88] },
          thesis: "stub thesis",
          invalidation: "spot over 95",
          entrySpot: 100,
          quoteTimestamp: Date.now(),
          outlook: "bearish",
        },
      ],
    };
    await stores.runs.replaceRun({
      runId: "run-eval-1",
      trigger: "manual",
      userLogin: LOGIN,
      createdAt: "2026-12-06T10:00:00.000Z",
      rulesVersion: "1.0.0",
      status: "published",
      ideasCount: 2,
      reportJson: JSON.stringify(seeded),
    });
    const evaluation = await services.runEvaluateStage!({
      runId: "run-eval-1",
      userLogin: LOGIN,
    });
    expect(evaluation).not.toBeNull();
    expect(evaluation?.aggregates.evaluated).toBe(2);
    const rows = fake.sqlite
      .prepare("SELECT evaluation_json FROM research_evaluations WHERE run_id = ?")
      .all("run-eval-1") as { evaluation_json: string }[];
    expect(rows).toHaveLength(1);
    expect(
      (JSON.parse(rows[0].evaluation_json) as { runId: string }).runId,
    ).toBe("run-eval-1");
  });

  it("evaluate returns null when the run has no stored report", async () => {
    const { services } = await makeHarness({ provider: stubProvider() });
    await expect(
      services.runEvaluateStage!({ runId: "run-missing", userLogin: LOGIN }),
    ).resolves.toBeNull();
  });
});

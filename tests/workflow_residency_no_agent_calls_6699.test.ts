// @vitest-environment node
/**
 * Issue #6699 — R2 (workflow residency) never wanders to a Durable
 * Object: every workflow-resident step deps builder across the
 * whole pipeline registry computes through services/ports on D1.
 *
 * Two proofs:
 * 1. Source conformance: no workflow-resident builder (the nine
 *    family slots createJobPipelineWorkflowDeps composes into
 *    createPipelineStepRegistry, plus the workflow-only modules
 *    those builders reach) wires an agent stub — no
 *    actorGateway.stub, no namespace idFromName/get, no
 *    orchestrator/screener door builders.
 * 2. Runtime: the workflow deps build and their wired seams
 *    (claims suppressor, screener stage services, canonical
 *    record, store/deliver services, research six-stage compute)
 *    execute against a D1 double with every agent namespace
 *    poisoned — any stub touch throws.
 */
import { describe, expect, it } from "vitest";
import { FakeD1Database } from "./helpers/fakeD1";
import { seedD1LoginAlias } from "./d1-session-seed";
import { makeFakeR2Bucket } from "./helpers/fakeR2";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Env } from "../src/types";
import {
  createJobPipelineWorkflowDeps,
  createWorkflowDeliveryClaimsSuppressor,
  feedStepDepsForWorkflow,
  generateStepDepsForWorkflow,
} from "../src/supra/supraflo/adapters/jobPipelineWorkflow";
import { screenerStepDepsForWorkflow } from "../src/supra/supraflo/adapters/screenerPipelineJobs";
import { createWorkflowResearchStepDeps } from "../src/supra/supraflo/adapters/researchWorkflowStageDeps";
import { createJobPipelineStoresFromD1 } from "../src/data/createJobPipelinePorts";
import { createD1ResearchStoreDb } from "../src/data/d1ResearchStoreAdapter";
import { applyMigrations } from "../src/data/migrationRunner";
import { createProviderConfigAdapter, ensureProviderConfigTables } from "@supra/tap";
import { createProviderCaptureAdapter, ensureProviderCaptureTables } from "@supra/tap";
import { createBuiltinStepRegistry } from "../src/supra/supraflo/core/jobPipelineSteps";
import { registerResearchSteps } from "../src/supra/supraflo/adapters/researchPipelineJobs";
import type { ResearchFeedStageOutput } from "../src/services/researchFeedHandoff";
import type { ResearchEnrichStageOutput } from "../src/services/researchEnrichHandoff";
import type { ResearchReport } from "../src/services/researchPipeline";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");

function readSrc(rel: string): string {
  return readFileSync(join(ROOT, rel), "utf8");
}

/** Extract one exported function's body (brace-matched) from a module. */
function functionBody(source: string, name: string): string {
  const start = source.indexOf(`function ${name}(`);
  if (start === -1) throw new Error(`function ${name} not found`);
  const signature = new RegExp(`function ${name}\\([\\s\\S]*?\\)\\s*(?::[^{]+)?\\{`).exec(
    source.slice(start),
  );
  if (!signature) throw new Error(`function ${name} signature not found`);
  const open = start + signature.index + signature[0].length - 1;
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`function ${name} body not closed`);
}

const FORBIDDEN: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /actorGateway\.stub/, label: "actorGateway.stub" },
  { pattern: /\.idFromName\(/, label: "namespace idFromName" },
  { pattern: /screenerAgentStub\(/, label: "screenerAgentStub" },
  { pattern: /orchestratorDoor\(/, label: "orchestratorDoor" },
  { pattern: /buildStoreDoor\(/, label: "buildStoreDoor" },
  { pattern: /buildDeliverDoor\(/, label: "buildDeliverDoor" },
  { pattern: /generatePdfAsset/, label: "ReportAssetAgent PDF delegation" },
];

function expectNoStubWiring(label: string, text: string): void {
  for (const { pattern, label: name } of FORBIDDEN) {
    expect(pattern.test(text), `${label} must not wire ${name}`).toBe(false);
  }
}

describe("#6699 workflow-resident builders wire no agent stub (source)", () => {
  it("jobPipelineWorkflow module (feed/generate/options/suppressor/deps builders)", () => {
    expectNoStubWiring(
      "src/supra/supraflo/adapters/jobPipelineWorkflow.ts",
      readSrc("src/supra/supraflo/adapters/jobPipelineWorkflow.ts"),
    );
  });

  it("screenerStepDepsForWorkflow body", () => {
    expectNoStubWiring(
      "screenerStepDepsForWorkflow",
      functionBody(
        readSrc("src/supra/supraflo/adapters/screenerPipelineJobs.ts"),
        "screenerStepDepsForWorkflow",
      ),
    );
  });

  it("optionsChainStepDepsForWorkflow body", () => {
    expectNoStubWiring(
      "optionsChainStepDepsForWorkflow",
      functionBody(
        readSrc("src/supra/supraflo/adapters/optionsChainPipelineJobs.ts"),
        "optionsChainStepDepsForWorkflow",
      ),
    );
  });

  it("createWorkflowResearchStepDeps body", () => {
    expectNoStubWiring(
      "createWorkflowResearchStepDeps",
      functionBody(
        readSrc("src/supra/supraflo/adapters/researchWorkflowStageDeps.ts"),
        "createWorkflowResearchStepDeps",
      ),
    );
  });

  it("createManualOptionsCanonicalLeg body", () => {
    expectNoStubWiring(
      "createManualOptionsCanonicalLeg",
      functionBody(
        readSrc("src/workflows/optionsCanonicalLeg.ts"),
        "createManualOptionsCanonicalLeg",
      ),
    );
  });

  it("feed run-settled observer wiring module", () => {
    expectNoStubWiring(
      "src/supra/supratap/feed/pipeline/feedRunSettledObserverWiring.ts",
      readSrc("src/supra/supratap/feed/pipeline/feedRunSettledObserverWiring.ts"),
    );
  });

  it("manual options residency module", () => {
    expectNoStubWiring(
      "src/workflows/manualOptionsResidency.ts",
      readSrc("src/workflows/manualOptionsResidency.ts"),
    );
  });

  it("options step-port rebuild module (options family, per-invocation)", () => {
    expectNoStubWiring(
      "src/workflows/optionsStepPorts.ts",
      readSrc("src/workflows/optionsStepPorts.ts"),
    );
  });

  it("workflow-resident service modules the builders delegate to", () => {
    for (const rel of [
      "src/services/screenerStageServices.ts",
      "src/supra/suprapub/adapters/workflowScreenDelivery.ts",
      "src/supra/suprapub/adapters/followupChainServices.ts",
      "src/services/researchWorkflowStageServices.ts",
      "src/supra/suprapub/core/researchPublication.ts",
      "src/supra/suprapub/adapters/d1DeliveryClaimsAdapter.ts",
      "src/supra/suprasec/adapters/d1UserRequestQuotaAdapter.ts",
    ]) {
      expectNoStubWiring(rel, readSrc(rel));
    }
  });

  it("registry completeness: every family slot of the workflow composition is covered", () => {
    const depsBody = functionBody(
      readSrc("src/supra/supraflo/adapters/jobPipelineWorkflow.ts"),
      "createJobPipelineWorkflowDeps",
    );
    for (const builder of [
      "feedStepDepsForWorkflow",
      "generateStepDepsForWorkflow",
      "createWorkflowDeliveryClaimsSuppressor",
      "screenerStepDepsForWorkflow",
      "optionsStepDepsForWorkflow",
      "optionsChainStepDepsForWorkflow",
      "createWorkflowResearchStepDeps",
    ]) {
      expect(depsBody.includes(builder), `workflow deps compose ${builder}`).toBe(true);
    }
    expect(depsBody.includes("createPipelineStepRegistry")).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* Runtime proof over a D1 double with poisoned agent namespaces       */
/* ------------------------------------------------------------------ */

function poisonedNamespace(name: string): unknown {
  const boom = (): never => {
    throw new Error(`POISONED_NAMESPACE_TOUCHED: ${name} was reached from workflow residency`);
  };
  return { idFromName: boom, idFromString: boom, get: boom };
}

function makeEnv(): {
  env: Env;
  d1: FakeD1Database;
  r2: Map<string, { bytes: Uint8Array; customMetadata?: Record<string, string> }>;
} {
  const d1 = new FakeD1Database();
  const r2 = new Map<string, { bytes: Uint8Array; customMetadata?: Record<string, string> }>();
  const env = {
    AGENT_DB: d1,
    REPORTS_BUCKET: {
      put: async (
        key: string,
        value: Uint8Array,
        opts?: { customMetadata?: Record<string, string> },
      ) => {
        r2.set(key, { bytes: value, customMetadata: opts?.customMetadata });
      },
      get: async (key: string) => {
        const found = r2.get(key);
        if (!found) return null;
        return {
          customMetadata: found.customMetadata ?? {},
          arrayBuffer: async () =>
            found.bytes.buffer.slice(
              found.bytes.byteOffset,
              found.bytes.byteOffset + found.bytes.byteLength,
            ),
        };
      },
    },
    ORCHESTRATOR_AGENT: poisonedNamespace("ORCHESTRATOR_AGENT"),
    SCREENER_AGENT: poisonedNamespace("SCREENER_AGENT"),
    RESEARCH_AGENT: poisonedNamespace("RESEARCH_AGENT"),
    REPORT_ASSET_AGENT: poisonedNamespace("REPORT_ASSET_AGENT"),
    SERVICE_USER_LOGIN: "owner@example.com",
    USER_REQUEST_QUOTA_DAILY: "1",
  } as unknown as Env;
  return { env, d1, r2 };
}

describe("#6699 workflow deps execute without touching an agent namespace (runtime)", () => {
  it("builds the full workflow deps with poisoned namespaces", () => {
    const { env } = makeEnv();
    const deps = createJobPipelineWorkflowDeps(env, { userLogin: "owner@example.com" });
    expect(deps.steps).toBeDefined();
  });

  it("claims suppressor claims durably through D1", async () => {
    const { env } = makeEnv();
    const suppressor = createWorkflowDeliveryClaimsSuppressor(env);
    await expect(suppressor.tryClaim("run-1", "slack:#ops")).resolves.toBe(true);
    await expect(suppressor.tryClaim("run-1", "slack:#ops")).resolves.toBe(false);
    await expect(suppressor.wasClaimed("run-1", "slack:#ops")).resolves.toBe(true);
    await suppressor.release("run-1", "slack:#ops");
    await expect(suppressor.tryClaim("run-1", "slack:#ops")).resolves.toBe(true);
  });

  it("screener stage services run the goal feed stage and quota over D1", async () => {
    const { env } = makeEnv();
    await seedD1LoginAlias(env.AGENT_DB as D1Database, "owner@example.com");
    const stores = createJobPipelineStoresFromD1(env.AGENT_DB as never);
    const feedDeps = feedStepDepsForWorkflow(env, stores, "owner@example.com");
    const deps = screenerStepDepsForWorkflow(env, feedDeps) as unknown as {
      stageServices?: (userLogin: string) => {
        screenFeedStage: (runId: string, input: unknown) => Promise<{ goalSymbols?: string[] }>;
        chargeGoalScreenQuota: (input: { userLogin: string; runId: string }) => Promise<void>;
      };
    };
    expect(
      deps.stageServices,
      "workflow screener deps bind stage services, not an agent",
    ).toBeDefined();
    const stage = deps.stageServices!("owner@example.com");
    const feed = await stage.screenFeedStage("run-goal-1", {
      request: { trigger: "manual", userLogin: "owner@example.com", provider: "yahoo" },
      symbols: [],
      timestamp: "2026-11-29T00:00:00.000Z",
      goalScreen: { symbols: ["AAPL", "MSFT"] },
    });
    expect(feed.goalSymbols).toEqual(["AAPL", "MSFT"]);
    await stage.chargeGoalScreenQuota({
      userLogin: "owner@example.com",
      runId: "goalScreen:run-goal-1",
    });
    // Same run id re-charges idempotently; a second run exceeds the daily limit of 1.
    await stage.chargeGoalScreenQuota({
      userLogin: "owner@example.com",
      runId: "goalScreen:run-goal-1",
    });
    await expect(
      stage.chargeGoalScreenQuota({
        userLogin: "owner@example.com",
        runId: "goalScreen:run-goal-2",
      }),
    ).rejects.toThrow(/quota/i);
  });

  it("canonical record writes the D1 row without the orchestrator door", async () => {
    const { env, d1 } = makeEnv();
    const stores = createJobPipelineStoresFromD1(env.AGENT_DB as never);
    const generateDeps = generateStepDepsForWorkflow(env, stores);
    const stored = await generateDeps.canonicalReportStore.store({
      runId: "run-canon-1",
      generationId: "run-canon-1",
      title: "Pin report",
      source: "screener",
      summary: "pin",
      body: { ok: true },
      createdAt: "2026-11-29T00:00:00.000Z",
      userLogin: "owner@example.com",
    } as never);
    expect(stored?.reportId).toBeTruthy();
    const rows = d1.sqlite
      .prepare("SELECT generation_id FROM agent_reports WHERE generation_id = ?")
      .all("run-canon-1") as unknown[];
    expect(rows.length).toBe(1);
  });

  it("research stages compute all six stages in workflow residency over D1 (#6892)", async () => {
    // The full OODA sequence through the registered steps, with
    // every agent namespace poisoned: feed degrades honestly to
    // an empty universe (no live provider resolves in the
    // harness), analyze produces a 0-idea report, generate
    // renders + writes the canonical row, deliver holds by the
    // documented default, evaluate records a 0-evaluated row.
    const d1 = new FakeD1Database();
    const db = createD1ResearchStoreDb(d1 as any);
    await applyMigrations(db as any);
    const configPort = createProviderConfigAdapter({ AGENT_DB: d1 as any })!;
    await ensureProviderConfigTables(configPort);
    const capturePort = createProviderCaptureAdapter({ AGENT_DB: d1 as any })!;
    await ensureProviderCaptureTables(capturePort);
    await configPort.bootstrapDataProviders();
    for (const name of ["yahoo", "nasdaq"]) {
      await configPort.setProviderLifecycleState(name, "enabled");
      await configPort.setProviderEnabled(name, true);
    }
    const bucket = makeFakeR2Bucket();
    const env = {
      AGENT_DB: d1 as any,
      REPORTS_BUCKET: bucket as any,
      APP_BASE_URL: "https://agent.openaimp.com",
      ORCHESTRATOR_AGENT: poisonedNamespace("ORCHESTRATOR_AGENT"),
      SCREENER_AGENT: poisonedNamespace("SCREENER_AGENT"),
      RESEARCH_AGENT: poisonedNamespace("RESEARCH_AGENT"),
      REPORT_ASSET_AGENT: poisonedNamespace("REPORT_ASSET_AGENT"),
    } as unknown as Env;
    const deps = createWorkflowResearchStepDeps(env);
    const registry = registerResearchSteps(createBuiltinStepRegistry(), deps);
    const params = { runId: "run-r-1", userLogin: "owner@example.com", trigger: "manual" };
    const baseCtx = {
      jobId: "research:run-r-1",
      runId: "run-r-1",
      nodePath: "",
      kind: "feed",
      stepIndex: 0,
      item: null,
      itemIndex: null,
      items: [],
      shardKey: null,
      params,
      input: null,
      now: "2026-12-06T00:00:00.000Z",
      trigger: "manual",
      runKind: "original",
    } as never;
    const feedOut = (await registry.resolve("research.feed")(baseCtx))
      .output as ResearchFeedStageOutput;
    expect(feedOut.universeSize).toBeGreaterThan(0); // #7838 labeled curated catalogue, never silent-empty
    expect(feedOut.quotesRetrieved).toBe(0);
    const enrichOut = (
      await registry.resolve("research.enrich")({ ...baseCtx, kind: "enrich", input: feedOut })
    ).output as ResearchEnrichStageOutput;
    expect(enrichOut.bySymbol).toEqual({});
    const report = (
      await registry.resolve("analyze.ooda")({ ...baseCtx, kind: "analysis", input: enrichOut })
    ).output as ResearchReport;
    expect(report.runId).toBe("run-r-1");
    expect(report.ideas).toEqual([]);
    const genOut = (
      await registry.resolve("research.generate")({ ...baseCtx, kind: "generate", input: report })
    ).output as {
      report: ResearchReport;
      publication: { reportId: string | null; created: boolean };
    };
    expect(genOut.publication.reportId).toBeTruthy();
    expect(genOut.publication.created).toBe(true);
    const delivery = (
      await registry.resolve("research.deliver")({
        ...baseCtx,
        kind: "deliver",
        input: { report, publication: genOut.publication },
      })
    ).output as { held: boolean; confirmationId?: string };
    expect(delivery.held).toBe(true);
    expect(typeof delivery.confirmationId).toBe("string");
    const evaluation = (await registry.resolve("evaluate.apply")({ ...baseCtx, kind: "evaluate" }))
      .output as { aggregates: { evaluated: number } } | null;
    expect(evaluation?.aggregates.evaluated).toBe(0);
    const evalRows = d1.sqlite
      .prepare("SELECT run_id FROM research_evaluations WHERE run_id = ?")
      .all("run-r-1") as unknown[];
    expect(evalRows).toHaveLength(1);
  });
});

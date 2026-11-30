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
 *    record, store/deliver services, research refusal) execute
 *    against a D1 double with every agent namespace poisoned —
 *    any stub touch throws.
 */
import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Env } from "../src/types";
import {
  createJobPipelineWorkflowDeps,
  createWorkflowDeliveryClaimsSuppressor,
  feedStepDepsForWorkflow,
  generateStepDepsForWorkflow,
} from "../src/workflows/jobPipelineWorkflow";
import { screenerStepDepsForWorkflow } from "../src/services/screenerPipelineJobs";
import { createWorkflowResearchStepDeps } from "../src/workflows/researchWorkflowStageDeps";
import { createJobPipelineStoresFromD1 } from "../src/data/createJobPipelinePorts";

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
      "src/workflows/jobPipelineWorkflow.ts",
      readSrc("src/workflows/jobPipelineWorkflow.ts"),
    );
  });

  it("screenerStepDepsForWorkflow body", () => {
    expectNoStubWiring(
      "screenerStepDepsForWorkflow",
      functionBody(readSrc("src/services/screenerPipelineJobs.ts"), "screenerStepDepsForWorkflow"),
    );
  });

  it("optionsChainStepDepsForWorkflow body", () => {
    expectNoStubWiring(
      "optionsChainStepDepsForWorkflow",
      functionBody(
        readSrc("src/services/optionsChainPipelineJobs.ts"),
        "optionsChainStepDepsForWorkflow",
      ),
    );
  });

  it("createWorkflowResearchStepDeps body", () => {
    expectNoStubWiring(
      "createWorkflowResearchStepDeps",
      functionBody(readSrc("src/workflows/researchWorkflowStageDeps.ts"), "createWorkflowResearchStepDeps"),
    );
  });

  it("createManualOptionsCanonicalLeg body", () => {
    expectNoStubWiring(
      "createManualOptionsCanonicalLeg",
      functionBody(readSrc("src/workflows/optionsCanonicalLeg.ts"), "createManualOptionsCanonicalLeg"),
    );
  });

  it("feed run-settled observer wiring module", () => {
    expectNoStubWiring(
      "src/services/feedRunSettledObserverWiring.ts",
      readSrc("src/services/feedRunSettledObserverWiring.ts"),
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
      "src/services/workflowScreenDelivery.ts",
      "src/services/followupChainServices.ts",
      "src/data/d1DeliveryClaimsAdapter.ts",
      "src/data/d1UserRequestQuotaAdapter.ts",
    ]) {
      expectNoStubWiring(rel, readSrc(rel));
    }
  });

  it("registry completeness: every family slot of the workflow composition is covered", () => {
    const depsBody = functionBody(
      readSrc("src/workflows/jobPipelineWorkflow.ts"),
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

class FakeD1Statement {
  readonly #sqlite: DatabaseSync;
  readonly #sql: string;
  readonly #params: unknown[];
  constructor(sqlite: DatabaseSync, sql: string, params: unknown[] = []) {
    this.#sqlite = sqlite;
    this.#sql = sql;
    this.#params = params;
  }
  bind(...params: unknown[]): FakeD1Statement {
    return new FakeD1Statement(this.#sqlite, this.#sql, params);
  }
  async run(): Promise<{ success: boolean; meta: Record<string, unknown>; results: unknown[] }> {
    const info = this.#sqlite.prepare(this.#sql).run(...(this.#params as never[]));
    return { success: true, meta: { changes: info.changes, last_row_id: info.lastInsertRowid }, results: [] };
  }
  async all(): Promise<{ success: boolean; meta: Record<string, unknown>; results: unknown[] }> {
    const rows = this.#sqlite.prepare(this.#sql).all(...(this.#params as never[])) as unknown[];
    return { success: true, meta: {}, results: rows };
  }
  async first<T = unknown>(colName?: string): Promise<T | null> {
    const rows = this.#sqlite.prepare(this.#sql).all(...(this.#params as never[])) as Record<string, unknown>[];
    if (rows.length === 0) return null;
    const row = rows[0] as Record<string, unknown>;
    return (colName === undefined ? row : row[colName]) as T;
  }
  async raw<T = unknown>(): Promise<T[]> {
    const rows = this.#sqlite.prepare(this.#sql).all(...(this.#params as never[])) as Record<string, unknown>[];
    return rows.map((row) => Object.values(row)) as T[];
  }
}

class FakeD1Database {
  readonly sqlite = new DatabaseSync(":memory:");
  prepare(sql: string): FakeD1Statement {
    return new FakeD1Statement(this.sqlite, sql);
  }
  async batch(statements: FakeD1Statement[]): Promise<unknown[]> {
    const results: unknown[] = [];
    this.sqlite.exec("BEGIN");
    try {
      for (const stmt of statements) results.push(await stmt.run());
      this.sqlite.exec("COMMIT");
    } catch (err) {
      this.sqlite.exec("ROLLBACK");
      throw err;
    }
    return results;
  }
  async exec(query: string): Promise<{ count: number; duration: number }> {
    this.sqlite.exec(query);
    return { count: 0, duration: 0 };
  }
}

function poisonedNamespace(name: string): unknown {
  const boom = (): never => {
    throw new Error(`POISONED_NAMESPACE_TOUCHED: ${name} was reached from workflow residency`);
  };
  return { idFromName: boom, idFromString: boom, get: boom };
}

function makeEnv(): { env: Env; d1: FakeD1Database; r2: Map<string, { bytes: Uint8Array; customMetadata?: Record<string, string> }> } {
  const d1 = new FakeD1Database();
  const r2 = new Map<string, { bytes: Uint8Array; customMetadata?: Record<string, string> }>();
  const env = {
    AGENT_DB: d1,
    REPORTS_BUCKET: {
      put: async (key: string, value: Uint8Array, opts?: { customMetadata?: Record<string, string> }) => {
        r2.set(key, { bytes: value, customMetadata: opts?.customMetadata });
      },
      get: async (key: string) => {
        const found = r2.get(key);
        if (!found) return null;
        return {
          customMetadata: found.customMetadata ?? {},
          arrayBuffer: async () =>
            found.bytes.buffer.slice(found.bytes.byteOffset, found.bytes.byteOffset + found.bytes.byteLength),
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
    const stores = createJobPipelineStoresFromD1(env.AGENT_DB as never);
    const feedDeps = feedStepDepsForWorkflow(env, stores, "owner@example.com");
    const deps = screenerStepDepsForWorkflow(env, feedDeps) as unknown as {
      stageServices?: (userLogin: string) => {
        screenFeedStage: (runId: string, input: unknown) => Promise<{ goalSymbols?: string[] }>;
        chargeGoalScreenQuota: (input: { userLogin: string; runId: string }) => Promise<void>;
      };
    };
    expect(deps.stageServices, "workflow screener deps bind stage services, not an agent").toBeDefined();
    const stage = deps.stageServices!("owner@example.com");
    const feed = await stage.screenFeedStage("run-goal-1", {
      request: { trigger: "manual", userLogin: "owner@example.com", provider: "yahoo" },
      symbols: [],
      timestamp: "2026-11-29T00:00:00.000Z",
      goalScreen: { symbols: ["AAPL", "MSFT"] },
    });
    expect(feed.goalSymbols).toEqual(["AAPL", "MSFT"]);
    await stage.chargeGoalScreenQuota({ userLogin: "owner@example.com", runId: "goalScreen:run-goal-1" });
    // Same run id re-charges idempotently; a second run exceeds the daily limit of 1.
    await stage.chargeGoalScreenQuota({ userLogin: "owner@example.com", runId: "goalScreen:run-goal-1" });
    await expect(
      stage.chargeGoalScreenQuota({ userLogin: "owner@example.com", runId: "goalScreen:run-goal-2" }),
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

  it("research stages refuse by name in workflow residency", async () => {
    const { env } = makeEnv();
    const deps = createWorkflowResearchStepDeps(env);
    await expect(
      deps.runFeedStage!({ runId: "run-r-1", userLogin: "owner@example.com", trigger: "manual" } as never),
    ).rejects.toThrow(/RESEARCH_STAGE_WORKFLOW_RESIDENCY_AGENT_BOUND/);
  });
});

// @vitest-environment node
/**
 * SupraDoc #7152 — OODA slice: a workflow-resident run completes
 * generate.apply through SupraDoc with agent namespaces poisoned.
 *
 * The harness (FakeD1 over node:sqlite in-memory, R2 Map stub,
 * poisoned agent namespaces) is the #6699 harness
 * (tests/workflow_residency_no_agent_calls_6699.test.ts) — reused,
 * not rebuilt. The research report fixture is the #2167 shape from
 * tests/research_report_artifacts.test.ts.
 *
 * Pending production composition (blocked — see the OODA slice
 * report): createPipelineStepRegistry still composes the legacy
 * registerGenerateStep, because the SupraDoc handler does not
 * persist the GeneratedDatasetArtifact the generate→store node
 * verifies. This test therefore overlays the SupraDoc step on the
 * workflow registry explicitly (JobStepRegistry.register is a
 * silent overwrite) — it proves the research path through SupraDoc,
 * not the blocked composition.
 */
import { describe, expect, it } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as XLSX from "@e965/xlsx";
import type { Env } from "../src/types";
import { createJobPipelineWorkflowDeps } from "../src/supra/supraflo/adapters/jobPipelineWorkflow";
import { GenerateJobRegistry } from "../src/services/generateJobs";
import {
  GENERATE_APPLY_STEP,
  registerSupraDocGenerateStep,
} from "../src/supra/supradoc/core/generateApply";
import {
  RESEARCH_CSV_COLUMNS,
  type ResearchReport,
} from "../src/trading";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");

/* ------------------------------------------------------------------ */
/* #6699 harness (reused)                                            */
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
  constructor() {
    initTestD1Sqlite(this.sqlite);
  }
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

/* ------------------------------------------------------------------ */
/* #2167 research report fixture (reused)                            */
/* ------------------------------------------------------------------ */

function leg(over: Record<string, unknown> = {}) {
  return {
    optionType: "call",
    strike: 180,
    expiry: "2026-11-20",
    dte: 23,
    bid: 5.2,
    ask: 5.3,
    quantity: 1,
    iv: 0.42,
    volume: 1200,
    openInterest: 8000,
    ...over,
  };
}

function idea(over: Record<string, unknown> = {}) {
  return {
    rank: 1,
    symbol: "NVDA",
    outlook: "bullish",
    thesis: "Momentum intact, above the 20-day",
    supportingEvidence: ["Above the 20-day", "Sector strength"],
    contradictingEvidence: ["IV is elevated"],
    falsification: {
      whyMarketWrong: "Positioning is crowded",
      resolutionTrigger: "Close above 182",
      horizon: "3 weeks",
      invalidation: "Close below 170",
      whyThisStructure: "Defined risk into earnings",
    },
    falsificationWarnings: [],
    premortem: {},
    structure: "call_debit_spread",
    legs: [leg(), leg({ optionType: "call", strike: 190, quantity: -1, bid: 1.1, ask: 1.2 })],
    economics: {
      structure: "call_debit_spread",
      legs: [],
      netDebit: 4.15,
      netCredit: 0,
      maxLoss: 415,
      maxGain: 585,
      breakevens: [184.15],
      derivationNotes: [],
    },
    contractualMaxLoss: 415,
    scenarios: [],
    entryCondition: "On a close above 180",
    invalidation: "Below 170",
    feesNote: "",
    limitations: ["Liquidity is thin after hours"],
    sources: ["E*TRADE"],
    score: 82.5,
    ...over,
  };
}

function report(over: Partial<ResearchReport> = {}): ResearchReport {
  return {
    runId: "run-1",
    generationId: "research:manual:2026-10-28T19:00:00.000Z",
    trigger: "manual",
    userLogin: "tester",
    createdAt: "2026-10-28T19:00:00.000Z",
    rulesVersion: "v1",
    configSnapshot: { universe: "watchlist", minScore: 60 } as never,
    regime: { regime: "risk_on", notes: ["Breadth improving"] } as never,
    summary: "1 qualified idea, 1 on watch.",
    ideas: [idea()] as never,
    watchlist: [
      {
        symbol: "AMD",
        outlook: "neutral",
        thesis: "Range-bound",
        structure: "iron_condor",
        reason: "Waiting for the range to hold",
        triggerCondition: "Range holds for 3 sessions",
      },
    ] as never,
    rejected: [
      { symbol: "TSLA", outlook: "bearish", structure: "put_debit_spread", gate: "liquidity", reason: "Spreads too wide" },
    ] as never,
    stats: {
      universeSize: 10,
      quotesRetrieved: 9,
      candidatesEvaluated: 12,
      chainsFetched: 9,
      chainsCalibrated: 8,
      qualified: 1,
      watchlist: 1,
      rejected: 1,
      unverified: 0,
      oodaIterations: 2,
      durationMs: 5400,
    } as never,
    oodaTrace: [] as never,
    stageTrace: [] as never,
    brokerId: "alpaca",
    mode: "paper",
    assetType: "options",
    symbolEvaluations: [
      {
        symbol: "NVDA", outcome: "evaluated", reason: "chain pulled", outlook: "bullish", selectedStrategy: "call_debit_spread",
        quote: { price: 180, timestamp: 1, quoteStatus: "live", source: "alpaca" },
        chain: { outcome: "retrieved", source: "alpaca", provenance: "live", asOf: 2, expiryCount: 2, legCount: 12 },
        strategies: [{ strategy: "call_debit_spread", outcome: "qualified", legs: [] as never }],
      },
    ],
    ...over,
  };
}

const NOW = "2026-12-04T01:00:00.000Z";
const GENERATION_ID = `research:manual:${NOW}`;

describe("SupraDoc #7152 — generate.apply completes a research run in workflow residency", () => {
  it("renders pdf + xlsx + csv as R2 stage bodies with a canonical row, touching no agent namespace", async () => {
    const { env, d1, r2 } = makeEnv();
    const deps = createJobPipelineWorkflowDeps(env, { userLogin: "owner@example.com" });
    // The pending production composition, overlaid explicitly: the
    // SupraDoc step supersedes the legacy generate.apply registration
    // the workflow registry composes today.
    registerSupraDocGenerateStep(deps.steps, {
      registry: new GenerateJobRegistry(),
      analyzedStore: null,
      writer: { env },
    });
    const handler = deps.steps.resolve(GENERATE_APPLY_STEP);
    const { output, counts } = await handler({
      jobId: "research:run-1",
      runId: "run-1",
      nodePath: "",
      kind: "generate",
      stepIndex: 0,
      item: null,
      itemIndex: null,
      items: [],
      shardKey: null,
      params: { type: "research", formats: ["pdf", "xlsx", "csv"], userLogin: "owner@example.com" },
      input: report(),
      now: NOW,
      trigger: "manual",
      runKind: "original",
    });
    const out = output as Record<string, unknown>;
    expect(out["status"]).toBe("completed");
    expect(counts).toMatchObject({ requested: 3, received: 3, failed: 0 });
    const formats = out["formats"] as Record<string, { status: string }>;
    expect(formats["pdf"].status).toBe("generated");
    expect(formats["xlsx"].status).toBe("generated");
    expect(formats["csv"].status).toBe("generated");
    expect(out["generateRunId"]).toBe(GENERATION_ID);
    expect(out["created"]).toBe(true);
    expect(typeof out["reportId"]).toBe("string");

    // The three stage bodies land in R2 under the report key family.
    const pdfKey = out["pdfKey"] as string;
    const xlsxKey = out["xlsxKey"] as string;
    const csvKey = out["csvKey"] as string;
    expect(pdfKey).toBe(`report:pdf:research:${GENERATION_ID}`);
    expect(xlsxKey).toBe(`report:xlsx:research:${GENERATION_ID}`);
    expect(csvKey).toBe(`report:csv:research:${GENERATION_ID}`);
    expect(r2.has(pdfKey)).toBe(true);
    expect(r2.has(xlsxKey)).toBe(true);
    expect(r2.has(csvKey)).toBe(true);
    expect(r2.get(pdfKey)!.bytes.length).toBeGreaterThan(0);

    // The canonical row carries the formats + sha256 per artifact.
    const rows = d1.sqlite
      .prepare("SELECT report_id, run_id, generation_id, source, body FROM agent_reports WHERE generation_id = ?")
      .all(GENERATION_ID) as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    expect(rows[0]["report_id"]).toBe(out["reportId"]);
    expect(rows[0]["run_id"]).toBe(GENERATION_ID);
    expect(rows[0]["source"]).toBe("research");
    const body = JSON.parse(String(rows[0]["body"])) as {
      formats: Array<{ format: string; status: string; key?: string; sha256?: string }>;
    };
    expect(body.formats.map((f) => f.format).sort()).toEqual(["csv", "pdf", "xlsx"]);
    for (const format of body.formats) {
      expect(format.status).toBe("generated");
      expect(format.key).toBe(`report:${format.format}:research:${GENERATION_ID}`);
      expect(format.sha256).toMatch(/^[0-9a-f]{64}$/);
    }

    // The workbook is the seven-tab workbook, not a single sheet.
    const xlsxBytes = r2.get(xlsxKey)!.bytes;
    const workbook = XLSX.read(Buffer.from(xlsxBytes), { type: "buffer" });
    expect(workbook.SheetNames).toEqual([
      "Ideas",
      "Legs",
      "Trade Cards",
      "Watchlist",
      "Rejected",
      "Symbol Evaluations",
      "Run Summary",
    ]);

    // The CSV is the research row model: the shared columns, the
    // idea row and the symbol-evaluation row, in column order.
    const csvText = new TextDecoder().decode(r2.get(csvKey)!.bytes);
    const lines = csvText.split("\n").filter((line) => line.length > 0);
    expect(lines[0]).toBe([...RESEARCH_CSV_COLUMNS].join(","));
    expect(csvText).toContain("NVDA");
    expect(csvText).toContain("idea");
    expect(csvText).toContain("symbol_evaluation");
  });

  it("the generate body never delegates to the PDF agent (zero ReportAssetAgent dependency)", () => {
    const source = readFileSync(join(ROOT, "src/supra/supradoc/core/generateApply.ts"), "utf8");
    for (const forbidden of [
      "generateReportStage",
      "generatePdfAsset",
      "actorGateway.stub",
      "REPORT_ASSET_AGENT",
    ]) {
      expect(source.includes(forbidden), `generateApply.ts must not reference ${forbidden}`).toBe(false);
    }
  });
});

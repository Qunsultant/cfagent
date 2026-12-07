// @vitest-environment node
/**
 * #2356 (#1976 step 4c) — the GLOBAL D-D census pin (ADR 0022
 * D-D.2, mandated warn-first and never landed until this
 * slice; audit R-4).
 *
 * Three surfaces are counted over ALL of src/:
 *
 *  1. storage-shaped exec sites (the landed pins' pattern)
 *     ABOVE the data layer — pinned as an exact, shrink-only
 *     allow-list: every remaining file with its site count
 *     and its owning slice. A NEW above-layer site, a new
 *     file, or a count change in either direction fails.
 *  2. `(x as any).exec(` sites above the layer — same
 *     treatment (the landed pins were blind to this surface).
 *  3. D1 `prepare()` sites outside src/data/ — same
 *     treatment (never counted by any prior census).
 *
 * Plus the by-table rule (the R-2/R-3 lesson — file-list
 * pins let writers of already-ported tables survive in
 * unlisted files): for every table ported in steps 1–3 or
 * in this slice, the pin detects the table's WRITER SET
 * (INSERT / UPDATE / DELETE / CREATE TABLE / CREATE INDEX
 * statements naming the table, directly or through a
 * same-file or imported table-name constant, comments
 * stripped) across all of src/ and pins it exactly. A
 * writer of a ported table outside its port fails the pin
 * WHEREVER the file lives. Known bypasses of OTHER slices'
 * tables are named allow-list entries with owners — they
 * are not fixed here and they are not silently passed.
 *
 * And mas_settings (audit §5, gate G-7): pinned as a
 * remainder while unported (4 writers / 3 ensurers); since
 * step 4g (#2390) the pin asserts the port-owned end state —
 * the settings adapter is the only writer and only ensurer.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  D1_CATALOGUE_ENTRIES,
  D1_MIGRATION_CODES,
} from "../src/data/schemaComponent/d1Catalogue";

const SRC_FILES: string[] = [];
/**
 * Issue #4247 — the allow-lists below are keyed `src/services/...` with forward
 * slashes, while `readdirSync` + `join` yield backslashes on Windows. Normalize
 * at the seam so one checkout cannot make the census disagree with itself.
 */
function posixPath(p: string): string {
  return p.split(/[\\/]/).join("/");
}
function walk(dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (entry.name.endsWith(".ts")) SRC_FILES.push(posixPath(path));
  }
}
walk("src");
const TEXT = new Map(SRC_FILES.map((f) => [f, readFileSync(f, "utf8")]));

/** Strip // and block comments while respecting string literals. */
function stripComments(src: string): string {
  let out = "";
  let i = 0;
  let mode: string | null = null;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1] ?? "";
    if (mode === "line") {
      if (c === "\n") { mode = null; out += c; } else out += " ";
      i++; continue;
    }
    if (mode === "block") {
      if (c === "*" && n === "/") { mode = null; out += "  "; i += 2; }
      else { out += c === "\n" ? "\n" : " "; i++; }
      continue;
    }
    if (mode) {
      out += c;
      if (c === "\\") { out += n; i += 2; continue; }
      if (c === mode) mode = null;
      i++; continue;
    }
    if (c === "/" && n === "/") { mode = "line"; out += "  "; i += 2; continue; }
    if (c === "/" && n === "*") { mode = "block"; out += "  "; i += 2; continue; }
    if (c === "'" || c === '"' || c === "`") mode = c;
    out += c; i++;
  }
  return out;
}
const STRIPPED = new Map(SRC_FILES.map((f) => [f, stripComments(TEXT.get(f)!)]));
const isAboveLayer = (f: string): boolean => !f.startsWith("src/data/");

const STORAGE_EXEC_PATTERN =
  /(?:\bsql|\bstorage|this\.sql|ctx\.storage(?:\.sql)?|\.sql)\s*\.\s*exec\s*\(/g;
const ANY_EXEC_PATTERN = /\(\s*[\w.[\]]+\s+as\s+any\s*\)\s*\.\s*exec\s*\(/g;
const PREPARE_PATTERN = /\.prepare\s*\(/g;

const countIn = (pattern: RegExp, file: string): number =>
  (TEXT.get(file)!.match(pattern) ?? []).length;

function aboveLayerCounts(pattern: RegExp): Map<string, number> {
  const out = new Map<string, number>();
  for (const f of SRC_FILES) {
    if (!isAboveLayer(f)) continue;
    const n = countIn(pattern, f);
    if (n > 0) out.set(f, n);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Surface 1 — storage-shaped sites above the layer (shrink-only allow-list)
// ---------------------------------------------------------------------------

/** [file, sites, owner] — every entry retires only in its owner's slice. */
const STORAGE_ALLOW_LIST: Array<[string, number, string]> = [
  // #1776 (#1717 Adapter S2) retired orchestrator.ts's entry:
  // the ai-chat lift's 3 sites moved to SqlLegacyChatStore, so
  // the file no longer appears in the above-layer population.
  // #5034 retired learnings.ts (7), cancelPreviewStore.ts (5),
  // ladderStateStore.ts (4), and screenerResearch.ts mas_promotions (2)
  // into src/data/ ports & adapters.
  ["src/actors/cfAgentsAdapter.ts", 1, "permanent — Agents-SDK shim (ADR-out)"],
  ["src/services/receiptSurface.ts", 3, "issue #2543 receipt read-back: meter + tier reads over the sql seam (usage port drops detail_json; no port path exists); #3185 adds the tenant-scoped meter read beside the login read (#4601 keeps the route login-scoped)"],
  ["src/server/routes/handlers/orchestratorMigration.ts", 3, "issue #2681 orchestrator migration: DO-internal table export/import — sqlite_master discovery, SELECT *, INSERT OR REPLACE; the migration driver must read the source instance's own storage, no port path exists for cross-instance table copy"],
  ["src/server/routes/handlers/schedules.ts", 3, "issue #1766 nightly retention legs: DO-internal orphan-sweep read (body_r2_key), sqlite_master discovery, and per-table SELECT * for the R2 snapshot; the pass runs inside the DO and reads its own storage, no port path exists for own-instance table dump"],
  // Issue #2437: checkpointed audit-chain verification — one read-only
  // rowid-window SELECT (WHERE rowid > ?) over the DO's own mas_events.
  // No repository port can express a rowid window (the where-language
  // cannot address rowid; that extension is #4751's later slice), and the
  // checkpoint itself is written through the settings port, not here.
  ["src/services/auditChainVerification.ts", 1, "issue #2437 audit-chain window read: bounded rowid-window SELECT over the instance's own mas_events; no port expresses a rowid window"],
];

/** The step-4c families: zero above-layer sites remain. */
const STEP4C_SERVICE_FILES = [
  "src/services/goalScenarioStore.ts",
  "src/services/jobOutcomes.ts",
  "src/services/strategyReviews.ts",
  "src/services/outcomeTracking.ts",
  "src/services/screeningActivity.ts",
  "src/services/comparisonRunner.ts",
  "src/services/recommendationKernel.ts",
  "src/services/reflection.ts",
] as const;

/** The step-4c statements live in the data layer, exactly. */
const STEP4C_DATA_LAYER_FILES: Array<[string, number]> = [
  ["src/data/doSqliteGoalScenarioAdapter.ts", 18],
  ["src/data/doSqliteJobOutcomeAdapter.ts", 13],
  ["src/data/doSqliteStrategyReviewAdapter.ts", 6],
  ["src/data/doSqliteOutcomeTrackingAdapter.ts", 3],
  ["src/data/doSqliteComparisonLedgerAdapter.ts", 4],
  ["src/data/doSqliteScreeningActivityAdapter.ts", 5],
  ["src/data/inMemoryGoalScenarioAdapter.ts", 0],
  ["src/data/inMemoryJobOutcomeAdapter.ts", 0],
  ["src/data/inMemoryStrategyReviewAdapter.ts", 0],
  ["src/data/inMemoryOutcomeTrackingAdapter.ts", 0],
  ["src/data/inMemoryComparisonLedgerAdapter.ts", 0],
  ["src/data/inMemoryScreeningActivityAdapter.ts", 0],
  ["src/data/goalScenarioPorts.ts", 0],
  ["src/data/jobOutcomePorts.ts", 0],
  ["src/data/strategyReviewPorts.ts", 0],
  ["src/data/outcomeTrackingPorts.ts", 0],
  ["src/data/comparisonLedgerPorts.ts", 0],
  ["src/data/screeningActivityPorts.ts", 0],
  ["src/data/createEvidenceSatellitePorts.ts", 0],
];

/** The step-4b families: zero above-layer sites remain. */
const STEP4B_SERVICE_FILES = [
  "src/services/championChallenger.ts",
  "src/services/strategyWeightsV2.ts",
  "src/services/strategyPolicyState.ts",
  "src/services/adaptationAudit.ts",
  "src/services/strategyBankReselection.ts",
] as const;

/** The step-4b statements live in the data layer, exactly.
 *  (Adaptation's two mas_settings SELECTs are served by the
 *  step-3a read-only settings adapter, counted there.) */
const STEP4B_DATA_LAYER_FILES: Array<[string, number]> = [
  ["src/data/doSqliteChallengerAdapter.ts", 15],
  ["src/data/doSqliteStrategyWeightsAdapter.ts", 11],
  ["src/data/doSqliteStrategyPolicyAdapter.ts", 11],
  ["src/data/doSqliteAdaptationAuditAdapter.ts", 5],
  ["src/data/doSqliteReselectionAdapter.ts", 3],
  ["src/data/inMemoryChallengerAdapter.ts", 0],
  ["src/data/inMemoryStrategyWeightsAdapter.ts", 0],
  ["src/data/inMemoryStrategyPolicyAdapter.ts", 0],
  ["src/data/inMemoryAdaptationAuditAdapter.ts", 0],
  ["src/data/inMemoryReselectionAdapter.ts", 0],
  ["src/data/challengerPorts.ts", 0],
  ["src/data/strategyWeightsPorts.ts", 0],
  ["src/data/strategyPolicyPorts.ts", 0],
  ["src/data/adaptationAuditPorts.ts", 0],
  ["src/data/reselectionPorts.ts", 0],
  ["src/data/createStrategyClusterPorts.ts", 0],
];

/** The step-4a family: zero above-layer sites remain. */
const STEP4A_SERVICE_FILES = [
  "src/agents/orchestrator/asyncJobs.ts",
  "src/server/routes/handlers/maintenance.ts",
  "src/agentic/chainExecutor.ts",
  "src/server/routes/handlers/workflowRuns.ts",
  "src/services/asyncJobGate.ts",
  "src/services/shardJobs.ts",
] as const;

/** The step-4a statements live in the data layer, exactly. */
const STEP4A_DATA_LAYER_FILES: Array<[string, number]> = [
  // 34 at step-4a; 36 after #2567 (+2: the stuck_alerted_at column
  // migration and the guarded markStuckAlerted UPDATE); 37 after
  // #3784 (+1: the listRunning sweep scan); 40 after #3810 (+3: the
  // trigger / triggered_by / schedule_id column migrations);
  // 43 after #3811 (+3: the last_activity_at + error_code column
  // migrations and the guarded heartbeat UPDATE); 45 after #4417
  // (+2: the attempt-history SELECT + UPDATE in appendAttempt); 46
  // after #4423 (+1: the tolerant per-chain attempt-history read that
  // feeds the Docs retry marker — the site lives in the adapter, never
  // in shardJobs, which keeps zero storage-exec sites).
  // Issue #4623 adds one probed additive exec (mas_async_jobs.tenant_id) —
  // 46 → 47, all of it in the data layer (no site above it).
  // Issue #6167 adds one probed additive exec
  // (mas_async_jobs.host_version, the claim-time host version) —
  // 47 → 48, all of it in the data layer (no site above it).
  ["src/data/doSqliteAsyncJobAdapter.ts", 48],
  ["src/data/inMemoryAsyncJobAdapter.ts", 0],
  ["src/data/asyncJobPorts.ts", 0],
  ["src/data/createAsyncJobPorts.ts", 0],
];

/** The step-4d families: zero above-layer sites remain. */
const STEP4D_SERVICE_FILES = [
  "src/services/scheduledReports.ts",
  "src/agents/orchestrator/autopilot.ts",
  "src/server/routes/handlers/screenerPresets.ts",
  "src/server/routes/handlers/reports.ts",
  "src/server/routes/handlers/autopilot.ts",
  "src/agents/orchestrator/chatTurnHelpers.ts",
  "src/services/reportSemanticIndex.ts",
  "src/services/screenerPresetResolution.ts",
] as const;

/** The step-4d statements live in the data layer, exactly. */
const STEP4D_DATA_LAYER_FILES: Array<[string, number]> = [
  ["src/data/doSqliteAutopilotStateAdapter.ts", 1],
  // 6 since #5100 (F3 of #5094): the ensureColumn helper's PRAGMA
  // probe + conditional ALTER (the confirmations adapter at 9
  // already carries its helper this way) for the five binding columns.
  ["src/data/doSqlitePolicyVerdictAdapter.ts", 6],
  ["src/data/doSqliteReportConfirmationAdapter.ts", 9],
  ["src/data/doSqliteScreenerPresetAdapter.ts", 6],
  // 21 at step 4d; 22 since #2528 slice 1: the canonical
  // backfill's updateBody UPDATE (artifact-key merge on
  // redelivery) lives in the data layer, behind the port.
  // 23 since #2863: getRowByRunIdForOwner SELECT (newest
  // run-id row, owner-scoped) lives in the data layer, behind
  // the port — the Replay read moved out of scheduledReports.
  // 25 since #4507: the ensureSchema dedupe guard's two
  // SELECTs (duplicate-pair scan + survivor lookup per pair)
  // live in the adapter; the DELETE reuses deleteRow and the
  // CREATE retry reuses one closure, so no further sites.
  ["src/data/doSqliteCanonicalReportStoreAdapter.ts", 25],
  // 5 since #5235: the listAllWithDetail SELECT (unfiltered
  // meter read for the revenue-summary coverage cut) lives in
  // the data layer, behind the port.
  // 9 since #3185: the ensure probe (PRAGMA table_info) +
  // conditional tenant_id ALTER + tenant index exec + the
  // listByTenant SELECT (tenant-filtered meter read).
  // 13 since #3185 bridge: pruneBefore's COUNT + DELETE, the
  // deleteByUser DELETE, and the countByUser COUNT (retention/
  // DSAR legs in both DOs — prune must run in the instance
  // that holds the rows, or tenant totals misstate).
  ["src/data/doSqliteUsageEventAdapter.ts", 13],
  ["src/data/orchestratorTablePorts.ts", 0],
  ["src/data/canonicalReportStorePorts.ts", 0],
  ["src/data/createOrchestratorTablePorts.ts", 0],
  ["src/data/createCanonicalReportStorePorts.ts", 0],
  ["src/data/inMemoryOrchestratorTableAdapters.ts", 0],
  ["src/data/inMemoryCanonicalReportStoreAdapters.ts", 0],
];

/** The step-4e families: zero above-layer sites remain. */
const STEP4E_SERVICE_FILES = [
  "src/agents/research-agent.ts",
  "src/agents/screener-agent.ts",
] as const;

/** The step-4e statements live in the data layer, exactly. */
const STEP4E_DATA_LAYER_FILES: Array<[string, number]> = [
  ["src/data/doSqliteResearchStoreAdapter.ts", 20],
  ["src/data/doSqliteScreenRunLockAdapter.ts", 7],
  ["src/data/researchStorePorts.ts", 0],
  ["src/data/inMemoryResearchStoreAdapters.ts", 0],
  ["src/data/createResearchStorePorts.ts", 0],
  ["src/data/screenRunLockPorts.ts", 0],
  ["src/data/inMemoryScreenRunLockAdapter.ts", 0],
  ["src/data/createScreenRunLockPorts.ts", 0],
];

/** The step-4g settings doors: zero above-layer sites remain. */
const STEP4G_SERVICE_FILES = [
  "src/agents/orchestrator/reportDispatch.ts",
  "src/services/screeningFlags.ts",
] as const;

/** The step-4f index helpers: zero above-layer sites remain. */
const STEP4F_SERVICE_FILES = [
  "src/services/masRetentionIndexes.ts",
  "src/services/frameworkQueueIndexes.ts",
] as const;

/** The step-4f index statements live in the data layer, exactly. */
const STEP4F_DATA_LAYER_FILES: Array<[string, number]> = [
  ["src/data/masRetentionIndexSchema.ts", 3],
  ["src/data/frameworkQueueIndexSchema.ts", 1],
];

describe("global D-D census: surface 1 — storage-shaped sites above the layer", () => {
  it("the above-layer population is exactly the shrink-only allow-list", () => {
    const actual = aboveLayerCounts(STORAGE_EXEC_PATTERN);
    const expected = new Map(STORAGE_ALLOW_LIST.map(([f, n]) => [f, n]));
    expect(actual).toEqual(expected);
    const total = [...actual.values()].reduce((a, b) => a + b, 0);
    // Base (7c985ca0) measured 240; step 4c retires exactly 48
    // (the six families minus learnings' 7, which is R-1-gated)
    // → 192; step 4b (#2357) retires the strategy cluster's 48
    // → 144; step 4a (#2358) retires the async-job family's 33
    // plus 2 of orchestrator.ts's sites (the mas_async_jobs DDL
    // third; its remaining 17 are #2359's) → 109; step 4d
    // (#2359) retires 55 more (scheduledReports 24,
    // orchestrator 13 of 17, reportDispatch 4 of 7, presets 4,
    // autopilot 3+1, reports 3, chatTurnHelpers 1,
    // reportSemanticIndex 1, screenerPresetResolution 1) → 54;
    // step 4d-2 (#2360) retires the payments route's 8 → 46;
    // step 4e (#2361) retires research-agent's 21 and
    // screener-agent's 1 → 24; step 4f (#2362) retires the
    // two index helpers' 3 → 21; step 4g (#2390) retires
    // reportDispatch's 3, screeningFlags' 4 and the
    // orchestrator's G-7 CREATE → 13; issue #2543 adds the
    // receipt surface's 2 (meter + tier reads over the sql
    // seam — the usage port drops detail_json) → 15;
    // issue #2681 adds the orchestrator-migration module's 3
    // (DO-internal export/import, same class as orchestrator.ts's
    // permanent remainder) → 18; issue #1766 adds the nightly
    // retention legs' 3 (orphan-sweep read, sqlite_master
    // discovery, per-table SELECT * for the R2 snapshot —
    // same DO-internal class) → 21; issue #1776 (#1717
    // Adapter S2) retires orchestrator.ts's 3 (ai-chat lift →
    // SqlLegacyChatStore) → 18; step 5e (#2436) retires
    // sessionStore's 2 (the SessionStore DO's statements move
    // to its data-layer adapter) → 16; issue #1257 adds the
    // live-check route's 2 (DO-internal SELECT-only read, same
    // class) → 18; issue #2437 adds the checkpointed audit-chain
    // verification's 1 (bounded rowid-window read; no port can
    // express a rowid window) → 19; issue #3185 bridge adds
    // the receipt surface's tenant-scoped meter read → 20.
    // #3917: derived from the allow-list, not a hand-bumped literal — a new
    // dispositioned slice adds sites and its allow-list row together.
    expect(total).toBe(STORAGE_ALLOW_LIST.reduce((sum, [, sites]) => sum + sites, 0));
  });

  for (const file of STEP4C_SERVICE_FILES) {
    it(`${file} holds zero storage-exec sites (serves through its port)`, () => {
      expect(countIn(STORAGE_EXEC_PATTERN, file)).toBe(0);
    });
  }

  for (const [file, sites] of STEP4C_DATA_LAYER_FILES) {
    it(`${file} holds exactly ${sites} storage-exec sites`, () => {
      expect(countIn(STORAGE_EXEC_PATTERN, file)).toBe(sites);
    });
  }

  for (const file of STEP4B_SERVICE_FILES) {
    it(`${file} holds zero storage-exec sites (serves through its port)`, () => {
      expect(countIn(STORAGE_EXEC_PATTERN, file)).toBe(0);
    });
  }

  for (const [file, sites] of STEP4B_DATA_LAYER_FILES) {
    it(`${file} holds exactly ${sites} storage-exec sites`, () => {
      expect(countIn(STORAGE_EXEC_PATTERN, file)).toBe(sites);
    });
  }

  for (const file of STEP4A_SERVICE_FILES) {
    it(`${file} holds zero storage-exec sites (serves through its port)`, () => {
      expect(countIn(STORAGE_EXEC_PATTERN, file)).toBe(0);
    });
  }

  for (const [file, sites] of STEP4A_DATA_LAYER_FILES) {
    it(`${file} holds exactly ${sites} storage-exec sites`, () => {
      expect(countIn(STORAGE_EXEC_PATTERN, file)).toBe(sites);
    });
  }

  for (const file of STEP4D_SERVICE_FILES) {
    it(`${file} holds zero storage-exec sites (serves through its port)`, () => {
      expect(countIn(STORAGE_EXEC_PATTERN, file)).toBe(0);
    });
  }

  for (const [file, sites] of STEP4D_DATA_LAYER_FILES) {
    it(`${file} holds exactly ${sites} storage-exec sites`, () => {
      expect(countIn(STORAGE_EXEC_PATTERN, file)).toBe(sites);
    });
  }

  for (const file of STEP4E_SERVICE_FILES) {
    it(`${file} holds zero storage-exec sites (serves through its port)`, () => {
      expect(countIn(STORAGE_EXEC_PATTERN, file)).toBe(0);
    });
  }

  for (const [file, sites] of STEP4E_DATA_LAYER_FILES) {
    it(`${file} holds exactly ${sites} storage-exec sites`, () => {
      expect(countIn(STORAGE_EXEC_PATTERN, file)).toBe(sites);
    });
  }

  for (const file of STEP4F_SERVICE_FILES) {
    it(`${file} holds zero storage-exec sites (serves through its port)`, () => {
      expect(countIn(STORAGE_EXEC_PATTERN, file)).toBe(0);
    });
  }

  for (const [file, sites] of STEP4F_DATA_LAYER_FILES) {
    it(`${file} holds exactly ${sites} storage-exec sites`, () => {
      expect(countIn(STORAGE_EXEC_PATTERN, file)).toBe(sites);
    });
  }

  for (const file of STEP4G_SERVICE_FILES) {
    it(`${file} holds zero storage-exec sites (serves through its port)`, () => {
      expect(countIn(STORAGE_EXEC_PATTERN, file)).toBe(0);
    });
  }
});

// ---------------------------------------------------------------------------
// Surface 2 — (x as any).exec sites above the layer
// ---------------------------------------------------------------------------

const ANY_EXEC_ALLOW_LIST: Array<[string, number, string]> = [
  // EMPTY since step 4e (#2361): both facade-shim sites retired.
  // The surface stays pinned — any new (x as any).exec above the
  // layer fails this census.
];

describe("global D-D census: surface 2 — (x as any).exec above the layer", () => {
  it("the population is exactly the allow-list", () => {
    const actual = aboveLayerCounts(ANY_EXEC_PATTERN);
    const expected = new Map(ANY_EXEC_ALLOW_LIST.map(([f, n]) => [f, n]));
    expect(actual).toEqual(expected);
  });
});

// ---------------------------------------------------------------------------
// Surface 3 — D1 prepare() sites outside src/data/
// ---------------------------------------------------------------------------

const PREPARE_ALLOW_LIST: Array<[string, number, string]> = [
  ["src/aspects/transactionAspect.ts", 1, "permanent — the aspect's own D1 leg, in-role"],
  // Since step 4f (#2362) this is the ONLY above-layer prepare
  // population: the surface is fully regularized.
];

describe("global D-D census: surface 3 — prepare() outside the data layer", () => {
  it("the population is exactly the allow-list", () => {
    const actual = new Map<string, number>();
    for (const f of SRC_FILES) {
      if (!isAboveLayer(f)) continue;
      const n = countIn(PREPARE_PATTERN, f);
      if (n > 0) actual.set(f, n);
    }
    const expected = new Map(PREPARE_ALLOW_LIST.map(([f, n]) => [f, n]));
    expect(actual).toEqual(expected);
  });
});

/** The step-4f D1 families (#2362): the retired modules hold zero
 *  prepare sites; the statements live in the data layer, exactly. */
const STEP4F_PREPARE_SERVICE_FILES = [
  "src/services/quoteSourceSetting.ts",
  "src/telemetry/d1ResourceUsageAdapter.ts",
  "src/telemetry/resourceRollupStore.ts",
] as const;

const STEP4F_PREPARE_DATA_LAYER_FILES: Array<[string, number]> = [
  // #4282 P6a (#4384): the three adapters' raw .prepare( calls
  // moved into the DML catalogue by design — zero remain in the
  // adapters. The catalogue's own census (entries per table) is
  // pinned by tests/dml_d1_catalogue_4384.test.ts.
  ["src/data/d1QuoteSourceAdapter.ts", 0],
  ["src/data/d1ResourceUsageAdapter.ts", 0],
  ["src/data/d1ResourceRollupAdapter.ts", 0],
  ["src/data/quoteSourcePorts.ts", 0],
  ["src/data/inMemoryQuoteSourceAdapter.ts", 0],
  ["src/data/createQuoteSourcePorts.ts", 0],
  ["src/data/resourceRollupPorts.ts", 0],
  ["src/data/inMemoryResourceRollupAdapter.ts", 0],
  ["src/data/createResourceRollupPorts.ts", 0],
];

describe("global D-D census: step-4f prepare placement", () => {
  for (const file of STEP4F_PREPARE_SERVICE_FILES) {
    it(`${file} holds zero prepare sites (serves through its port)`, () => {
      expect(countIn(PREPARE_PATTERN, file)).toBe(0);
    });
  }

  for (const [file, sites] of STEP4F_PREPARE_DATA_LAYER_FILES) {
    it(`${file} holds exactly ${sites} prepare sites`, () => {
      expect(countIn(PREPARE_PATTERN, file)).toBe(sites);
    });
  }
});

// ---------------------------------------------------------------------------
// By-table writer sets for ported tables (steps 1–3 + step 4c + step 4b + step 4a + step 4d)
// ---------------------------------------------------------------------------

const PORTED_TABLES = [
  // step 1
  "mas_data_providers", "mas_data_provider_routes", "mas_data_captures",
  // step 2
  "mas_opportunity_scans", "mas_discovery_runs", "mas_discovery_setup_runs",
  "mas_discovery_alerts", "mas_iv_history", "mas_strategy_profiles",
  "mas_feed_snapshots", "paused_schedules", "unified_schedules", "mas_enrichment_runs",
  // step 3a (+ marketplace)
  "mas_messages", "mas_events", "mas_memory", "mas_watchlists",
  "mas_transactions", "mas_trades", "mas_categories", "mas_external_ads",
  "mas_ads", "mas_referrals", "webhook_replay_nonces",
  "mas_options_chain_cache", "mas_reports",
  // step 4c (this slice)
  "mas_goals", "mas_scenarios", "mas_outcomes", "mas_job_outcomes",
  "mas_job_outcomes_meta", "mas_strategy_reviews", "mas_outcome_tracking",
  "mas_comparison_arm_outcomes", "mas_screening_activity",
  // step 4b (#2357)
  "mas_challengers", "mas_challenger_approvals", "mas_challenger_promotions",
  "mas_strategy_bank_active", "mas_strategy_weights_v2",
  "mas_strategy_weight_versions", "mas_strategy_weight_caps",
  "mas_strategy_gates", "mas_strategy_bank_proposals", "mas_adaptation_audit",
  // step 4a (#2358)
  "mas_async_jobs",
  // #5175 slice 2 (the run registry: canonical run rows + legacy
  // aliases — the resolution half of the one id authority)
  "mas_runs", "mas_run_aliases",
  // step 4d (#2359)
  "mas_autopilot", "mas_policy_verdicts", "mas_report_confirmations",
  "mas_screener_presets", "usage_events",
  // step 4e (#2361)
  "research_settings", "research_task_store", "research_runs",
  "research_evaluations", "screen_run_locks",
  // step 4f (#2362)
  "quote_source_setting", "resource_sql_ops", "resource_daily_rollups",
  "resource_alert_state", "resource_comparison_reports",
] as const;

/**
 * The pinned writer set per ported table: the layer files that
 * own the writes, plus NAMED bypass entries (above-layer
 * writers owned by later slices — audit R-2/R-3). A writer
 * appearing anywhere else fails the pin.
 */
const PORTED_TABLE_WRITERS: Record<string, { layer: string[]; bypass?: Record<string, string> }> = {
  mas_data_providers: { layer: ["src/data/doSqliteProviderConfigAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_data_provider_routes: { layer: ["src/data/doSqliteProviderConfigAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_data_captures: { layer: ["src/data/doSqliteProviderCaptureAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  // The D1 catalogue carries the mirrored CREATE TABLE entries for these
  // D1-backed stores; the DO catalogue and DML entries remain the DO plane.
  mas_opportunity_scans: { layer: ["src/data/schemaComponent/d1Catalogue.ts", "src/data/schemaComponent/doDmlEntries.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_discovery_runs: { layer: ["src/data/schemaComponent/d1Catalogue.ts", "src/data/schemaComponent/doDmlEntries.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_discovery_setup_runs: { layer: ["src/data/schemaComponent/doDmlEntries.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_discovery_alerts: { layer: ["src/data/schemaComponent/doDmlEntries.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_iv_history: { layer: ["src/data/schemaComponent/doDmlEntries.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_strategy_profiles: { layer: ["src/data/schemaComponent/doDmlEntries.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_feed_snapshots: { layer: ["src/data/schemaComponent/doDmlEntries.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  paused_schedules: {
    // #3123: the legacy table is frozen — its only writer is the
    // deprecated adapter; live pause state lives in unified_schedules.
    layer: ["src/data/doSqlitePausedScheduleAdapter.deprecated.ts", "src/data/schemaComponent/doCatalogue.ts"],
  },
  unified_schedules: {
    // Issue #3121 Phase 2 (#3124) — the catalogue is a layer writer
    // like the index-schema module was: DDL only (CREATE INDEX IF
    // NOT EXISTS), never a row write. #4282 P2a moved the index
    // statement from unifiedScheduleIndexSchema.ts into the ORM
    // catalogue (src/data/schemaComponent/ormCatalogue.ts).
    // #6503 — migration 0092's `unified_schedules` CREATE TABLE +
    // seed INSERTs live in the D1 catalogue, so d1Catalogue.ts is a
    // writer of this table in the same layer-writer kind (DDL + seed
    // statements reproduced there, applied by the migration runner).
    layer: ["src/data/doSqliteUnifiedScheduleAdapter.ts", "src/data/schemaComponent/ormCatalogue.ts", "src/data/schemaComponent/doCatalogue.ts", "src/data/schemaComponent/d1Catalogue.ts"],
  },
  mas_enrichment_runs: { layer: ["src/data/schemaComponent/doDmlEntries.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_messages: {
    // #4386 (P6c): the DML moved from the adapters into the DO
    // DML catalogue as repository entries — the writer set is
    // unchanged in kind (DML home + schema authority), only the
    // file moved.
    layer: ["src/data/schemaComponent/doDmlEntries.ts", "src/data/schemaComponent/ormCatalogue.ts"],
  },
  mas_events: {
    // #4386 (P6c): the two events entries (ids_created_before,
    // tail_hash) are reads, but the catalogue carve-out counts
    // the registration as writing — uniform with the other
    // catalogue tables.
    // #4387 (P6d): the clear entry (dml.do.mas_events.clear)
    // joins the catalogue, and the maintenance route no longer
    // holds the DELETE text — its #2489 bypass retires here.
    // The route still performs the wipe (auditConfirm-gated),
    // through the catalogue.
    // #6102: the live table is D1 now — the D1 catalogue files
    // join the layer (d1Catalogue holds the CREATE TABLE, dmlEntries
    // holds the chained insert + tail/window reads); the DO files
    // stay as the frozen DO table's home.
    layer: ["src/data/schemaComponent/doDmlEntries.ts", "src/data/schemaComponent/ormCatalogue.ts", "src/data/schemaComponent/d1Catalogue.ts", "src/data/schemaComponent/dmlEntries.ts"],
  },
  mas_memory: {
    // #4386 (P6c): same move as mas_messages (see above).
    layer: ["src/data/schemaComponent/doDmlEntries.ts", "src/data/schemaComponent/ormCatalogue.ts"],
  },
  mas_watchlists: { layer: ["src/data/schemaComponent/ormCatalogue.ts"] },
  mas_transactions: {
    // #4386 (P6c): same move as mas_messages (see above).
    layer: ["src/data/schemaComponent/doDmlEntries.ts", "src/data/schemaComponent/ormCatalogue.ts"],
  },
  // #7221: migration 0111's CREATE TABLE + indexes live in
  // d1Catalogue.ts, so it joins the layer (same precedent as
  // mas_report_confirmations).
  mas_trades: { layer: ["src/data/schemaComponent/ormCatalogue.ts", "src/data/schemaComponent/d1Catalogue.ts"] },
  mas_categories: { layer: ["src/data/schemaComponent/ormCatalogue.ts"] },
  mas_external_ads: { layer: ["src/data/schemaComponent/ormCatalogue.ts"] },
  mas_ads: {
    layer: ["src/data/doSqliteMarketplaceAdapter.ts", "src/data/schemaComponent/ormCatalogue.ts"],
  },
  mas_referrals: { layer: ["src/data/schemaComponent/ormCatalogue.ts"] },
  webhook_replay_nonces: { layer: ["src/data/schemaComponent/ormCatalogue.ts"] },
  mas_options_chain_cache: { layer: ["src/data/schemaComponent/ormCatalogue.ts"] },
  mas_reports: { layer: ["src/data/doSqliteCanonicalReportStoreAdapter.ts"] },
  mas_goals: { layer: ["src/data/doSqliteGoalScenarioAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_scenarios: { layer: ["src/data/doSqliteGoalScenarioAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_outcomes: { layer: ["src/data/doSqliteGoalScenarioAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_job_outcomes: {
    layer: ["src/data/doSqliteJobOutcomeAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"],
  },
  mas_job_outcomes_meta: {
    // #4387 (P6d): the clear entry
    // (dml.do.mas_job_outcomes_meta.clear) joins the DO DML
    // catalogue, and the maintenance route no longer holds the
    // DELETE text — its #2489 bypass retires here. The route
    // still performs the watermark reset, through the catalogue.
    layer: ["src/data/doSqliteJobOutcomeAdapter.ts", "src/data/schemaComponent/doCatalogue.ts", "src/data/schemaComponent/doDmlEntries.ts"],
  },
  mas_strategy_reviews: { layer: ["src/data/doSqliteStrategyReviewAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_outcome_tracking: { layer: ["src/data/doSqliteOutcomeTrackingAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_comparison_arm_outcomes: { layer: ["src/data/doSqliteComparisonLedgerAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_screening_activity: { layer: ["src/data/doSqliteScreeningActivityAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_challengers: { layer: ["src/data/doSqliteChallengerAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_challenger_approvals: { layer: ["src/data/doSqliteChallengerAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_challenger_promotions: { layer: ["src/data/doSqliteChallengerAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_strategy_bank_active: { layer: ["src/data/doSqliteChallengerAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_strategy_weights_v2: { layer: ["src/data/doSqliteStrategyWeightsAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_strategy_weight_versions: { layer: ["src/data/doSqliteStrategyWeightsAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_strategy_weight_caps: { layer: ["src/data/doSqliteStrategyPolicyAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_strategy_gates: { layer: ["src/data/doSqliteStrategyPolicyAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_strategy_bank_proposals: { layer: ["src/data/doSqliteReselectionAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_adaptation_audit: { layer: ["src/data/doSqliteAdaptationAuditAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_async_jobs: { layer: ["src/data/doSqliteAsyncJobAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_runs: { layer: ["src/data/doSqliteRunRegistryAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  mas_run_aliases: { layer: ["src/data/doSqliteRunRegistryAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  // #7223: migration 0112's CREATE TABLE + indexes live in
  // d1Catalogue.ts, so it joins the layer (same precedent as
  // mas_trades).
  mas_autopilot: { layer: ["src/data/schemaComponent/doDmlEntries.ts", "src/data/schemaComponent/doCatalogue.ts", "src/data/schemaComponent/d1Catalogue.ts"] },
  mas_policy_verdicts: { layer: ["src/data/doSqlitePolicyVerdictAdapter.ts", "src/data/schemaComponent/doCatalogue.ts", "src/data/schemaComponent/d1Catalogue.ts"] },
  // #7146: migration 0110's CREATE TABLE + indexes live in
  // d1Catalogue.ts, so it joins the layer (same precedent as
  // mas_opportunity_scans / mas_discovery_runs).
  mas_report_confirmations: { layer: ["src/data/doSqliteReportConfirmationAdapter.ts", "src/data/schemaComponent/doCatalogue.ts", "src/data/schemaComponent/d1Catalogue.ts"] },
  mas_screener_presets: { layer: ["src/data/doSqliteScreenerPresetAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  usage_events: { layer: ["src/data/doSqliteUsageEventAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  // #6892: migration 0115's CREATE TABLEs live in d1Catalogue.ts,
  // so it joins the layer (same precedent as mas_trades /
  // mas_report_confirmations). The D1 adapter writes through
  // Drizzle (no write-verb + literal-table text), so the detector
  // does not count it — same as the other D1 adapters.
  research_settings: { layer: ["src/data/doSqliteResearchStoreAdapter.ts", "src/data/schemaComponent/doCatalogue.ts", "src/data/schemaComponent/d1Catalogue.ts"] },
  research_task_store: { layer: ["src/data/doSqliteResearchStoreAdapter.ts", "src/data/schemaComponent/doCatalogue.ts", "src/data/schemaComponent/d1Catalogue.ts"] },
  research_runs: { layer: ["src/data/doSqliteResearchStoreAdapter.ts", "src/data/schemaComponent/doCatalogue.ts", "src/data/schemaComponent/d1Catalogue.ts"] },
  research_evaluations: { layer: ["src/data/doSqliteResearchStoreAdapter.ts", "src/data/schemaComponent/doCatalogue.ts", "src/data/schemaComponent/d1Catalogue.ts"] },
  screen_run_locks: { layer: ["src/data/doSqliteScreenRunLockAdapter.ts", "src/data/schemaComponent/doCatalogue.ts"] },
  // #4282 P2a: the schema authority for the ORM + index-schema
  // tables above moved from ormSchema.ts / ormFacade.ts / the
  // index-schema modules to the ORM catalogue
  // (src/data/schemaComponent/ormCatalogue.ts) — the writer set is
  // unchanged in kind (port + schema authority), only the file moved;
  // the authority consolidates from two files (ormSchema.ts +
  // masRetentionIndexSchema.ts) into one for mas_messages/mas_events.
  // #4282 P2b: the schema authority for the DO tables above
  // moved from the DO adapters into the DO catalogue
  // (src/data/schemaComponent/doCatalogue.ts) — the writer set
  // is unchanged in kind (port + schema authority), only the
  // file moved. The catalogue is a DDL-only layer writer
  // (CREATE TABLE / CREATE INDEX statements naming the table),
  // never a row writer; the adapter still executes the
  // statements through doTableSql / doIndexSql / doStatementSql.
  // mas_reports is the one exception: its four catalogue
  // entries are parameterized on ${TABLE}, so no literal table
  // name follows a write verb and the detector does not count
  // the catalogue as its writer.
  // #4282 P1: the schema authority for these tables moved from
  // migrationRunner.ts to the D1 catalogue
  // (src/data/schemaComponent/d1Catalogue.ts) — the writer set is
  // unchanged in kind (port + schema authority), only the file moved.
  // #4282 P6a (#4384): the DML for these five tables moved
  // from the adapters into the DML catalogue
  // (src/data/schemaComponent/dmlEntries.ts) — the adapters no
  // longer contain write-verb + table-name text, so they leave
  // the writer set and the catalogue enters it. The catalogue
  // declares its tables with a `table: "<name>"` entry field;
  // fileWritesTable below counts that declaration as writing
  // the table.
  quote_source_setting: { layer: ["src/data/schemaComponent/d1Catalogue.ts", "src/data/schemaComponent/dmlEntries.ts"] },
  resource_sql_ops: { layer: ["src/data/schemaComponent/d1Catalogue.ts", "src/data/schemaComponent/dmlEntries.ts"] },
  resource_daily_rollups: { layer: ["src/data/schemaComponent/d1Catalogue.ts", "src/data/schemaComponent/dmlEntries.ts"] },
  resource_alert_state: { layer: ["src/data/schemaComponent/d1Catalogue.ts", "src/data/schemaComponent/dmlEntries.ts"] },
  resource_comparison_reports: { layer: ["src/data/schemaComponent/d1Catalogue.ts", "src/data/schemaComponent/dmlEntries.ts"] },
};

// #6116 adds migration 0114 D1 table definitions alongside legacy DO entries
// until the follow-up issue retires remaining DO callers.
const S2_D1_SCHEMA_TABLES = new Set(
  (D1_MIGRATION_CODES[114] ?? [])
    .map((code) => D1_CATALOGUE_ENTRIES.find((entry) => entry.code === code)?.table)
    .filter((table): table is string => Boolean(table)),
);

const WRITE_VERB =
  "(?:INSERT\\s+(?:OR\\s+\\w+\\s+)?INTO|UPDATE|DELETE\\s+FROM|CREATE\\s+TABLE(?:\\s+IF\\s+NOT\\s+EXISTS)?|CREATE\\s+(?:UNIQUE\\s+)?INDEX(?:\\s+IF\\s+NOT\\s+EXISTS)?[^;]*?ON)";

/** Table-name constants (name -> table) for imported consts;
 *  short ambiguous names (bare TABLE) resolve per-file only. */
const GLOBAL_CONSTANTS = new Map<string, string>();
for (const text of STRIPPED.values()) {
  for (const m of text.matchAll(/(?:const|let|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?::[^=;]+)?=\s*"([a-z_0-9]+)"/g)) {
    if ((PORTED_TABLES as readonly string[]).includes(m[2]) && m[1].length > 5) {
      GLOBAL_CONSTANTS.set(m[1], m[2]);
    }
  }
}

function fileWritesTable(file: string, table: string): boolean {
  const text = STRIPPED.get(file)!;
  const constants = new Map(GLOBAL_CONSTANTS);
  for (const m of text.matchAll(/(?:const|let|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?::[^=;]+)?=\s*"([a-z_0-9]+)"/g)) {
    if ((PORTED_TABLES as readonly string[]).includes(m[2])) constants.set(m[1], m[2]);
  }
  const names = [`${table}(?![\\w])`];
  for (const [name, t] of constants) {
    if (t === table) names.push(`\\$\\{${name}\\}`);
  }
  if (new RegExp(`${WRITE_VERB}\\s+(?:${names.join("|")})`, "gi").test(text)) return true;
  // #4282 P6a (#4384): the DML catalogue's entries are builder
  // calls, not write-verb + table-name text — the catalogue
  // declares each table it writes with a `table: "<name>"`
  // entry field. That declaration counts as writing the table,
  // scoped to the catalogue file so no other table's pin moves.
  if (file === "src/data/schemaComponent/dmlEntries.ts") {
    return new RegExp(`table:\\s*"${table}"`, "i").test(text);
  }
  // #4282 P6b (#4385): the DO DML catalogue's repository entries
  // are method descriptors, not write-verb + table-name text —
  // the catalogue declares each table it writes with a
  // `table: "<name>"` entry field. That declaration counts as
  // writing the table, scoped to the catalogue file so no other
  // table's pin moves. (Template entries already match through
  // the write-verb path; the carve-out makes the set uniform.)
  if (file === "src/data/schemaComponent/doDmlEntries.ts") {
    return new RegExp(`table:\\s*"${table}"`, "i").test(text);
  }
  return false;
}

describe("global D-D census: writer sets by table for ported tables", () => {
  for (const table of PORTED_TABLES) {
    it(`${table} is written only by its port (+ named bypasses)`, () => {
      const expected = PORTED_TABLE_WRITERS[table];
      const allowed = new Set([
        ...expected.layer,
        ...(S2_D1_SCHEMA_TABLES.has(table)
          ? ["src/data/schemaComponent/d1Catalogue.ts"]
          : []),
        ...Object.keys(expected.bypass ?? {}),
      ]);
      const actual = SRC_FILES.filter((f) => fileWritesTable(f, table));
      expect(actual.sort()).toEqual([...allowed].sort());
    });
  }
});

// ---------------------------------------------------------------------------
// G-7 — mas_settings writer sets (audit §5.3; port-owned since #2390)
// ---------------------------------------------------------------------------

describe("global D-D census: G-7 — mas_settings (port-owned since #2390)", () => {
  it("the only value writer is the settings port's adapter", () => {
    // #4386 (P6c): the settings writes are repository entries in
    // the DO DML catalogue — there is no mas_settings write
    // STATEMENT anywhere in src/ (the old detector finds []),
    // and the mas_settings codes are referenced (as executor
    // calls) only from the settings adapter, registered only in
    // the catalogue. The adapter remains the only writer; only
    // the mechanism moved.
    const re = /(?:INSERT\s+(?:OR\s+\w+\s+)?INTO|UPDATE|DELETE\s+FROM)\s+mas_settings(?![\w])/gi;
    const statementWriters = SRC_FILES.filter((f) => re.test(STRIPPED.get(f)!)).sort();
    expect(statementWriters).toEqual([]);
    const codeRefs = SRC_FILES.filter((f) =>
      STRIPPED.get(f)!.includes("dml.do.mas_settings."),
    ).sort();
    expect(codeRefs).toEqual([
      "src/data/doSqliteOrmAdapters.ts",
      "src/data/schemaComponent/doDmlEntries.ts",
    ]);
  });

  it("the only DDL ensurer is the settings port's adapter", () => {
    // #6116 adds the canonical D1 CREATE in migration 0114; doCatalogue
    // retains the legacy DO entry until #7282 retires remaining DO callers.
    const re = /CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+mas_settings(?![\w])/gi;
    const actual = SRC_FILES.filter((f) => re.test(STRIPPED.get(f)!)).sort();
    expect(actual).toEqual([
      "src/data/schemaComponent/d1Catalogue.ts",
      "src/data/schemaComponent/doCatalogue.ts",
    ]);
  });
});

// ---------------------------------------------------------------------------
// Step 5 (#2432, slice 5a) — the SessionStore funnel census
// ---------------------------------------------------------------------------
//
// Step 5's population is invisible to the three surfaces above:
// the client funnel (src/data/durableKv.ts — moved inside
// the data layer by step 5e, #2436) speaks an HTTP
// protocol to the SessionStore DO, so no storage-shaped exec or
// prepare() site exists above the DO itself (audit §1.2, R-2).
// This section pins that population in the step-4 style:
//
//  - every composition site of the funnel's four entry points
//    (createStoreKv / createStoreSender / listStoreEntries /
//    consumeStoreKey) outside the funnel itself, as an exact
//    [file, function, bucket] multiset — a NEW call site
//    anywhere in src/, a removed one, or a bucket change fails
//    (shrink-only: entries retire only in their owning step-5
//    slice, 5b–5e, which edits this list in its own PR);
//  - kv_store's writer set: the SessionStore DO is the table's
//    only writer and only DDL ensurer (the by-table rule,
//    G-7 style).
//
// The bucket is the call's namespaceName — a string literal, a
// same-file string constant (DRAFT_OWNER_NAMESPACE,
// SLACK_LINK_STORE_NAMESPACE), createStoreSender's positional
// bucket, or "<dynamic>" for the one per-call bucket
// (publicOAuth's sessionstore: credential-ref resolver, whose
// bucket is part of the reference being resolved).

const FUNNEL_FUNCTIONS = [
  "createStoreKv",
  "createStoreSender",
  "listStoreEntries",
  "consumeStoreKey",
] as const;

function sameFileStringConst(text: string, name: string): string | null {
  const m = text.match(
    new RegExp(`(?:const|let|var)\\s+${name}\\s*(?::[^=;]+)?=\\s*"([^"]+)"`),
  );
  return m ? m[1] : null;
}

function funnelCallSites(): Array<[string, string, string]> {
  const out: Array<[string, string, string]> = [];
  for (const f of SRC_FILES) {
    if (f === "src/data/durableKv.ts") continue; // the funnel itself
    const text = STRIPPED.get(f)!;
    for (const fn of FUNNEL_FUNCTIONS) {
      for (const m of text.matchAll(new RegExp(`\\b${fn}\\s*\\(`, "g"))) {
        const window = text.slice(m.index, m.index + 500);
        let bucket: string | null = null;
        if (fn === "createStoreSender") {
          const args = window.match(
            /^createStoreSender\s*\(\s*[^,]+,\s*"([^"]+)"/,
          );
          bucket = args ? args[1] : null;
        } else {
          const literal = window.match(/namespaceName:\s*"([^"]+)"/);
          if (literal) {
            bucket = literal[1];
          } else {
            const ident = window.match(
              /namespaceName:\s*([A-Za-z_$][A-Za-z0-9_$]*)/,
            );
            if (ident) bucket = sameFileStringConst(text, ident[1]);
          }
        }
        out.push([f, fn, bucket ?? "<dynamic>"]);
      }
    }
  }
  return out.sort((a, b) => a.join("|").localeCompare(b.join("|")));
}

/** [file, funnel function, bucket] — the step-5 population (audit §2.3).
 *  Step 5b (#2433) delta, honestly recorded: server.ts's three
 *  sessions-bucket list sites RETIRE into session.ts's
 *  listSessionFamilyEntries factory (one new listStoreEntries
 *  site there); the family's composition root
 *  (src/data/createSessionPorts.ts) is a NEW funnel composition
 *  site (2x createStoreKv + 2x listStoreEntries, bucket
 *  "sessions" — its env and namespace factory functions);
 *  session.ts's own createStoreKv site REMAINS (the flag-off
 *  branch still calls the funnel from inside the factory).
 *  Step 5c (#2434) delta, honestly recorded: server.ts's
 *  etrade list site (the offboarding hasTokens check) RETIRES
 *  into etradeOAuth.ts's listTokenFamilyEntries factory (its
 *  flag-off branch is etradeOAuth.ts's existing listStoreEntries
 *  site — count there unchanged); the token family's
 *  composition root (src/data/createTokenPorts.ts) is a NEW
 *  funnel composition site (createStoreKv "etrade" +
 *  "public" + "<dynamic>" — the credential-reference bucket
 *  factory — + listStoreEntries "etrade", all inside its one
 *  shared composition builder); etradeOAuth.ts's and
 *  publicOAuth.ts's own sites REMAIN (the flag-off branches
 *  still call the funnel from inside the factories, the 5b
 *  shape), including etradeOAuth.ts's consumeStoreKey site —
 *  the #1245 renewal single-flight CLAIM, which is not token
 *  storage and stays module-side in both compositions until
 *  5e's ClaimPort. kvWipe.ts's etrade sites also REMAIN: the
 *  admin wipe route's own composition, not the token
 *  lifecycle family's.
 *  Step 5d (#2435) delta, honestly recorded: #7080 (#6803
 *  Audit family) RETIRES both of the audit family's funnel
 *  sites — iaaaAuditStore.ts no longer composes the atomic
 *  client (createWiredAuditStore returns the D1 store
 *  unconditionally) and the composition root
 *  (src/data/createAuditPorts.ts) no longer composes the DO
 *  backend (its DO functions are removed; only the in-memory
 *  test-double composer remains). The audit family has left
 *  the funnel entirely: no createStoreSender "sessions" site
 *  remains in either file. The retirement is pinned in the
 *  STEP5D section below.
 *  #3251 (O1) delta, honestly recorded: the audit root's
 *  listStoreEntries site RETIRED — the flag-ON list seam moved
 *  from the generic `list` op into the audit family's own
 *  `audit-list` op on the same shared createStoreSender, so
 *  the root composed exactly one funnel site
 *  (createStoreSender "sessions"). The #3251 fix retired the
 *  flag-OFF site too: iaaaAuditStore.ts's list seam moved onto
 *  the same `audit-list` op (the generic kv `list` only ever
 *  saw segment rows, so a table-substrate write was invisible
 *  to the flag-OFF composition — the S5 one-store property,
 *  tests/audit_one_store_5084.test.ts:152), so the security
 *  layer composed exactly one funnel site as well
 *  (createStoreSender "sessions"). Both sites are now gone
 *  under #7080 (see the 5d delta above).
 *  Step 5e (#2436) delta, honestly recorded: the funnel
 *  itself MOVES into the data layer (src/security/durableKv.ts
 *  → src/data/durableKv.ts, a rename — every importer now
 *  names the data-layer path, pinned in the STEP5E section);
 *  the residual-bucket family's composition root
 *  (src/data/createBucketPorts.ts) is a NEW funnel
 *  composition site (createStoreKv "<dynamic>" +
 *  createStoreSender "<dynamic>" — one shared builder serves
 *  every residual bucket, so no literal bucket exists at
 *  either site); etradeOAuth.ts's consumeStoreKey site
 *  REMAINS — the #1245 renewal claim's flag-off branch is
 *  still the direct funnel claim inside the module's new
 *  claimRenewalLock helper (the flag-on branch composes the
 *  ClaimPort there). The
 *  residual façades' own sites REMAIN (their flag-off
 *  branches still call the funnel from inside the factories,
 *  the 5b–5d shape). The roots the flag-on paths compose
 *  through are pinned in the STEP5E section below.
 *  #7126 delta (#6803 Credentials family, honestly recorded):
 *  the credential family LEAVES the funnel entirely —
 *  serviceTokens.ts, apiKeys.ts, etradeOAuth.ts, ibkrOAuth.ts
 *  and publicOAuth.ts no longer compose createStoreKv /
 *  listStoreEntries / consumeStoreKey (their stores are the D1
 *  credential tables via src/data/d1CredentialAdapter.ts, and
 *  the token composition root composes the D1 family). The
 *  one carve-out is the #1245 renewal CLAIM: it is a lock, not
 *  token storage, and D1 has no atomic compare-and-swap, so
 *  the claim still lands on the DO ClaimPort — but it
 *  composes through the bucket root's ClaimPort now, not
 *  through the module's own consumeStoreKey site, so that
 *  site is gone too. The composition root's DO seam
 *  (createTokenPortsFromNamespace) REMAINS as the funnel's
 *  etrade/public/<dynamic> sites — the conformance seam for
 *  the retired composition, not a serving path. kvWipe.ts's
 *  etrade sites also REMAIN: the admin wipe route's own
 *  composition, not the credential lifecycle family's (a
 *  follow-up, not this slice). */
const STEP5_FUNNEL_SITES: Array<[string, string, string]> = [
  ["src/data/createBucketPorts.ts", "createStoreKv", "<dynamic>"],
  ["src/data/createBucketPorts.ts", "createStoreSender", "<dynamic>"],
  ["src/data/createSessionPorts.ts", "createStoreKv", "sessions"],
  ["src/data/createSessionPorts.ts", "createStoreKv", "sessions"],
  ["src/data/createSessionPorts.ts", "listStoreEntries", "sessions"],
  ["src/data/createSessionPorts.ts", "listStoreEntries", "sessions"],
  ["src/data/createTokenPorts.ts", "createStoreKv", "<dynamic>"],
  ["src/data/createTokenPorts.ts", "createStoreKv", "etrade"],
  ["src/data/createTokenPorts.ts", "createStoreKv", "public"],
  ["src/data/createTokenPorts.ts", "listStoreEntries", "etrade"],
  ["src/payments/draftOwners.ts", "consumeStoreKey", "payments"],
  ["src/payments/draftOwners.ts", "createStoreKv", "payments"],
  // #7126 (#6803 Credentials family): the credential family's
  // funnel sites are gone — serviceTokens.ts, apiKeys.ts,
  // etradeOAuth.ts (createStoreKv, listStoreEntries AND the
  // consumeStoreKey claim site, now composed through the
  // bucket root's ClaimPort), ibkrOAuth.ts and publicOAuth.ts
  // compose the D1 credential tables, not the funnel.
  ["src/security/session.ts", "createStoreKv", "sessions"],
  ["src/security/session.ts", "listStoreEntries", "sessions"],
  // #6935 slice 4 (D18, 2026-12-03): the admin tenant-queues
  // handler reads memberships + sessions from D1 now — its two
  // listStoreEntries sites are gone with the move (no new funnel,
  // no bypass).
  ["src/server/routes/handlers/kvWipe.ts", "createStoreKv", "etrade"],
  ["src/server/routes/handlers/kvWipe.ts", "listStoreEntries", "etrade"],
  ["src/server/routes/handlers/kvWipe.ts", "listStoreEntries", "sessions"],
  // Issue #6874: the account-bindings seam moved from the SessionStore
  // DO to D1 — src/services/accountBindings.ts no longer calls
  // createStoreKv (the DO read/write site is gone with the seam).
  ["src/services/agenticPayments.ts", "consumeStoreKey", "payments"],
  ["src/services/agenticPayments.ts", "createStoreKv", "payments"],
  // Issue #3351: the per-user Alpaca credential record lives in its own bucket
  ["src/trading/alpaca/credentialStore.ts", "createStoreKv", "alpaca"],
  ["src/trading/channels/intake.ts", "consumeStoreKey", "slack_principal_links"],
  ["src/trading/channels/intake.ts", "createStoreKv", "slack_principal_links"],
  // Issue #4675: per-user Tastytrade OAuth2 refresh-token credentials in SessionStore DO.
  ["src/trading/tastytrade/credentials.ts", "createStoreKv", "tastytrade"],
];

describe("global D-D census: step 5 — SessionStore funnel composition sites (#2432)", () => {
  it("the funnel's composition sites are exactly the pinned set", () => {
    expect(funnelCallSites()).toEqual(
      [...STEP5_FUNNEL_SITES].sort((a, b) => a.join("|").localeCompare(b.join("|"))),
    );
  });
});

describe("global D-D census: step 5 — kv_store writer set (#2432)", () => {
  it("the only value writer is the SessionStore DO's statement adapter", () => {
    // Step 5e (#2436): the kv_store statements moved from the
    // SessionStore class into its data-layer adapter; the
    // class itself no longer names a kv_store write.
    const re = /(?:INSERT\s+(?:OR\s+\w+\s+)?INTO|UPDATE|DELETE\s+FROM)\s+kv_store(?![\w])/gi;
    const actual = SRC_FILES.filter((f) => re.test(STRIPPED.get(f)!)).sort();
    expect(actual).toEqual(["src/data/doSessionStoreAdapter.ts"]);
  });

  it("the only DDL ensurer is the SessionStore DO's statement adapter", () => {
    // #6116 adds the canonical D1 CREATE in migration 0114; doCatalogue
    // retains the legacy DO entry until #7282 retires remaining DO callers.
    const re = /CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+kv_store(?![\w])/gi;
    const actual = SRC_FILES.filter((f) => re.test(STRIPPED.get(f)!)).sort();
    expect(actual).toEqual([
      "src/data/schemaComponent/d1Catalogue.ts",
      "src/data/schemaComponent/doCatalogue.ts",
    ]);
  });
});

// ---------------------------------------------------------------------------
// Step 5b (#2433) — session/identity family port composition
// ---------------------------------------------------------------------------
//
// The "composes ports" evidence for 5b: the family's factories
// route through the composition root / wired helpers as an
// exact [file, function, count] set (definition sites counted,
// comments stripped). A factory that stops composing ports —
// or a new composition site — fails here.

const STEP5B_PORT_FUNCTIONS = [
  "createSessionPorts",
  "sessionFamilyPorts",
  "wiredMembershipStore",
  "wiredAccessRequestStore",
  "listSessionFamilyEntries",
] as const;

function step5bPortSites(): Array<[string, string, number]> {
  const out: Array<[string, string, number]> = [];
  for (const f of SRC_FILES) {
    const text = STRIPPED.get(f)!;
    for (const fn of STEP5B_PORT_FUNCTIONS) {
      const n = (text.match(new RegExp(`\\b${fn}\\s*\\(`, "g")) ?? []).length;
      if (n > 0) out.push([f, fn, n]);
    }
  }
  return out.sort((a, b) => a.join("|").localeCompare(b.join("|")));
}

const STEP5B_PORT_SITES: Array<[string, string, number]> = [
  // These existing consumers use the flag-aware membership factory:
  // orchestrator (2) and scheduled-agent (1) wire scheduled capabilities;
  // resolveApiCaller (1) verifies service-token membership; auth (8), nav
  // (1), and trading (1) wire authorization; queue (3) gates service work;
  // and the three service sites authorize schedules, ledger context, and
  // provider connections. None adds a store implementation or direct KV path.
  ["src/agents/orchestrator.ts", "wiredMembershipStore", 2],
  ["src/agents/scheduled-agent.ts", "wiredMembershipStore", 1],
  // Added for issue #6180: the /operators list route and the
  // /operators/remove guard each list the sessions-bucket membership
  // keys via the same listSessionFamilyEntries factory — no new
  // funnel, no bypass (both reuse the existing family listing).
  ["src/data/createSessionPorts.ts", "createSessionPorts", 1],
  // Added for issue #6837 (#6803 Sessions family): the D1
  // Sessions-family composition root composes the DO-backed
  // ports once for the not-yet-moved families
  // (memberships/access-requests/kv) — the D1 adapter
  // delegates those to the DO ports, so this is the same
  // composition, not a new funnel or a bypass.
  ["src/data/d1SessionAdapter.ts", "createSessionPorts", 1],
  // Added for issue #2840: the per-user session-cap enforcement
  // in the wired login tail lists the user's sessions via the
  // same listSessionFamilyEntries factory — no new funnel, no
  // bypass (the cap counts the existing family listing).
  // Bumped 1 -> 2 for issue #6236: the targeted stranded-id
  // cleanup in the same login tail lists the reverse-index
  // entries for the stranded id via the same factory — no new
  // funnel, no bypass.
  ["src/security/iaaaLogin.ts", "listSessionFamilyEntries", 2],
  ["src/security/iaaaLogin.ts", "wiredMembershipStore", 2],
  // Added for #6151 S1: the platform-context invalidate helper
  // lists the principal's sessions via the same
  // listSessionFamilyEntries factory — no new funnel, no bypass
  // (the login and principal variants share the one listing call).
  ["src/security/platformContextInvalidate.ts", "listSessionFamilyEntries", 1],
  ["src/security/session.ts", "createSessionPorts", 1],
  ["src/security/session.ts", "listSessionFamilyEntries", 1],
  // #7036: memberships now route to D1 unconditionally, leaving
  // four sessionFamilyPorts sites in session.ts for the remaining
  // DO-backed access-request and generic-family paths. iaaaLogin.ts drops
  // its single sessionFamilyPorts site the same way (it composes
  // the D1 family ports + the D1 alias kv now).
  // #7143: access requests now route to D1 unconditionally too
  // (wiredAccessRequestStore returns the D1 store, no longer
  // composing sessionFamilyPorts), leaving three sites: the
  // sessionStore funnel, the definition, and the generic-family
  // listing fallback.
  ["src/security/session.ts", "sessionFamilyPorts", 3],
  ["src/security/session.ts", "wiredAccessRequestStore", 1],
  ["src/security/session.ts", "wiredMembershipStore", 1],
  // Added for issue #3113 (#945 Q5): the rotation env adapter lists
  // the user's sessions via the same listSessionFamilyEntries
  // factory — no new funnel, no bypass (rotation reuses the
  // existing family listing).
  ["src/security/sessionRotation.ts", "listSessionFamilyEntries", 1],
  ["src/server/resolveApiCaller.ts", "wiredMembershipStore", 1],
  // Bumped 3 -> 5 for issue #2688: the role-grants list route adds
  // two list sites in server.ts (membership listing for the grant
  // rows, binding listing for issuer:subject enrichment), using
  // the same listSessionFamilyEntries factory as the existing
  // membership-listing site — no new funnel, no bypass.
  // Bumped 5 -> 6 for issue #2838: the policy-proposals list
  // route adds one list site in server.ts (proposal records by
  // prefix), same factory — no new funnel, no bypass.
  // Bumped 6 -> 13 for issue #2836: the logged-in-users list
  // route adds four list sites in server.ts (sessions, memberships,
  // login aliases, bindings) and the session-revoke route adds
  // three (sessions, memberships for the tenant check, memberships
  // for the audit-tenant lookup), same factory — no new funnel,
  // no bypass.
  // Bumped 13 -> 15 for issue #2842: the quota-usage lookup and
  // override routes share one tenancy helper in server.ts with
  // two list sites (sessions for the login->identity map,
  // memberships for the active-membership check), same factory
  // as the revoke handler's tenant check — no new funnel,
  // no bypass.
  // Bumped 15 -> 17 for issue #3077: the bootstrap-proposals list
  // route adds one list site in server.ts (proposal records by
  // prefix) and the bootstrap-current route adds one (memberships
  // for the bootstrap-divergence check), same factory — no new
  // funnel, no bypass.
  // Bumped 17 -> 20 for issue #3155 (Q9): the role-grants review
  // queue adds one list site in server.ts (full membership set
  // for the granter-revocation judgment) and the two revoke routes
  // add one each (granter-revocation pass), same factory — no new
  // funnel, no bypass.
  // Bumped 20 -> 23 for issue #6236: the stale-identities admin
  // builder adds three list sites in auth.ts (alias rows,
  // reverse-index entries, memberships for the cleanup pass),
  // same factory — no new funnel, no bypass.
  // Bumped 23 -> 24 for issue #6238: the membership-index repair
  // route adds one list site in auth.ts (full membership set for
  // the index rebuild), same factory — no new funnel, no bypass.
  // Slice 3 of Qunsultant/cfagent#2902 (2026-11-05): the 20 list
  // sites move verbatim from src/server.ts to
  // src/server/routes/auth.ts with the IAAA lifecycle; the count
  // is unchanged, only the file. The same slice moves the single
  // wiredAccessRequestStore site and 4 of the 10
  // wiredMembershipStore sites to auth.ts; 6 membership-store
  // sites remain in server.ts (privacy/trading/messaging/
  // platform/queue branches), so the family total is unchanged.
  // Slice 7 of Qunsultant/cfagent#2902 (2026-11-05): those last 2
  // membership-store sites move verbatim from src/server.ts to
  // src/server/routes/platform.ts (telemetry decisions, retrieval
  // populate-market-graph); the count is unchanged, only the file,
  // so the family total is unchanged.
  // (Order is the scanner's sort: "src/server/routes/auth.ts" sorts
  // before "src/server/routes/nav.ts" sorts before
  // "src/server/routes/otelArchive.ts" sorts before
  // "src/server/routes/platform.ts" sorts before
  // "src/server/routes/privacy.ts".)
  ["src/server/routes/auth.ts", "listSessionFamilyEntries", 24],
  ["src/server/routes/auth.ts", "wiredAccessRequestStore", 1],
  ["src/server/routes/auth.ts", "wiredMembershipStore", 8],
  // #6935 slice 4 (D18, 2026-12-03): the admin tenant-queues
  // handler reads memberships + sessions from D1 — one
  // listSessionFamilyEntries site (sessions) + one
  // wiredMembershipStore site (caller check), same factories as
  // the other admin routes — no new funnel, no bypass.
  ["src/server/routes/handlers/adminTenantQueues.ts", "listSessionFamilyEntries", 1],
  ["src/server/routes/handlers/adminTenantQueues.ts", "wiredMembershipStore", 1],
  ["src/server/routes/handlers/agenticPayments.ts", "listSessionFamilyEntries", 2],
  // #7195 (#6803 DO-exit): the delegations handler builds its
  // membership store from the D1 membership store
  // (wiredMembershipStore) instead of the DO membership store —
  // same factory as the other routes, no new funnel, no bypass.
  ["src/server/routes/handlers/delegations.ts", "wiredMembershipStore", 1],
  // #6151 S4 (2026-11-23): the nav-admin config read composes
  // listSessionFamilyEntries once (membership listing for the
  // allow-list target picker, same factory as auth.ts's
  // membership-listing site — no new funnel, no bypass).
  ["src/server/routes/nav.ts", "listSessionFamilyEntries", 1],
  ["src/server/routes/nav.ts", "wiredMembershipStore", 1],
  // #5169 (2026-11-17): the OTel archive routes compose
  // wiredMembershipStore once, following the IAAA admin pattern.
  ["src/server/routes/otelArchive.ts", "wiredMembershipStore", 1],
  ["src/server/routes/platform.ts", "wiredMembershipStore", 2],
  // #4116 (2026-11-12): the /api/ops/run-ledger-reconcile route composes
  // wiredMembershipStore once, following the IAAA admin pattern; 4 -> 5.
  // #3185 bridge (2026-11-20): the /api/ops/usage-events-reconcile
  // route composes wiredMembershipStore once, same pattern; 5 -> 6.
  // #6101 (step 5, 2026-11-26): the run-ledger-reconcile route died
  // with the projector — its site goes with it; 6 -> 5.
  ["src/server/routes/privacy.ts", "wiredMembershipStore", 5],
  ["src/server/routes/queue.ts", "wiredMembershipStore", 3],
  ["src/server/routes/trading.ts", "wiredMembershipStore", 1],
  ["src/services/agentScheduleCapability.ts", "wiredMembershipStore", 1],
  ["src/services/cfpayLedger.ts", "wiredMembershipStore", 1],
  ["src/services/providerConnections.ts", "wiredMembershipStore", 1],
];

describe("global D-D census: step 5b — session family port composition sites (#2433)", () => {
  it("the family's factories compose ports at exactly the pinned sites", () => {
    expect(step5bPortSites()).toEqual(STEP5B_PORT_SITES);
  });

  it("sessions-bucket funnel use outside the factories is exactly the named remainder", () => {
    // Outside the family's factories (session.ts) and its
    // composition root (createSessionPorts.ts), the only
    // remaining funnel-for-"sessions" site is the admin wipe
    // route's own composition. The admin-tenant-queues route's
    // ctx-injected listing seams are gone — #6935 slice 4 (D18)
    // moved its membership + session reads to the D1 ports.
    // Any NEW outside-factory consumer for this family's bucket
    // fails here.
    const factories = new Set([
      "src/security/session.ts",
      "src/data/createSessionPorts.ts",
    ]);
    const rest = funnelCallSites().filter(
      ([f, , bucket]) => bucket === "sessions" && !factories.has(f),
    );
    expect(rest).toEqual([
      ["src/server/routes/handlers/kvWipe.ts", "listStoreEntries", "sessions"],
      // #3251 (O1): the audit root's listStoreEntries site retired —
      // its list seam is the family's own `audit-list` op on the
      // same shared createStoreSender. #7080 retires the audit
      // family's funnel sites entirely (both the root's
      // createStoreSender site and the façade's site are gone).
    ].sort((a, b) => a.join("|").localeCompare(b.join("|"))));
  });
});

// ---------------------------------------------------------------------------
// Step 5c (#2434) — OAuth token family port composition
// ---------------------------------------------------------------------------
//
// The "composes ports" evidence for 5c: the family's façades
// route through the composition root / family selectors as an
// exact [file, function, count] set (definition sites counted,
// comments stripped). A façade that stops composing ports —
// or a new composition site — fails here. This pin is also
// the flag-wiring evidence: the dual-composition behaviour is
// identical by design, so a façade that ignored
// TOKEN_PORTS_ENABLED would show up here as a missing branch
// call, not as a behaviour difference.

const STEP5C_PORT_FUNCTIONS = [
  "createTokenPorts",
  "tokenFamilyPorts",
  "listTokenFamilyEntries",
  "publicTokenPort",
] as const;

function step5cPortSites(): Array<[string, string, number]> {
  const out: Array<[string, string, number]> = [];
  for (const f of SRC_FILES) {
    const text = STRIPPED.get(f)!;
    for (const fn of STEP5C_PORT_FUNCTIONS) {
      const n = (text.match(new RegExp(`\\b${fn}\\s*\\(`, "g")) ?? []).length;
      if (n > 0) out.push([f, fn, n]);
    }
  }
  return out.sort((a, b) => a.join("|").localeCompare(b.join("|")));
}

const STEP5C_PORT_SITES: Array<[string, string, number]> = [
  ["src/data/createTokenPorts.ts", "createTokenPorts", 1],
  ["src/security/etradeOAuth.ts", "createTokenPorts", 1],
  ["src/security/etradeOAuth.ts", "listTokenFamilyEntries", 2],
  ["src/security/etradeOAuth.ts", "tokenFamilyPorts", 9],
  ["src/security/publicOAuth.ts", "createTokenPorts", 1],
  ["src/security/publicOAuth.ts", "publicTokenPort", 8],
  // Slice 3 of Qunsultant/cfagent#2902 (2026-11-05): the single
  // listTokenFamilyEntries site moves verbatim from src/server.ts
  // to src/server/routes/auth.ts with the E*TRADE OAuth family;
  // the count is unchanged, only the file.
  ["src/server/routes/auth.ts", "listTokenFamilyEntries", 1],
];

describe("global D-D census: step 5c — token family port composition sites (#2434)", () => {
  it("the family's façades compose ports at exactly the pinned sites", () => {
    expect(step5cPortSites()).toEqual(STEP5C_PORT_SITES);
  });

  it("etrade/public-bucket funnel use outside the factories is exactly the named remainder", () => {
    // Outside the family's façades (etradeOAuth.ts /
    // publicOAuth.ts) and its composition root
    // (createTokenPorts.ts), the only remaining funnel sites
    // for this family's buckets are the admin wipe route's
    // own composition (kvWipe.ts — a route-level wipe/verify
    // surface, not the token lifecycle). Any NEW
    // outside-factory consumer for these buckets fails here.
    const factories = new Set([
      "src/security/etradeOAuth.ts",
      "src/security/publicOAuth.ts",
      "src/data/createTokenPorts.ts",
    ]);
    const rest = funnelCallSites().filter(
      ([f, , bucket]) =>
        (bucket === "etrade" || bucket === "public" || bucket === "<dynamic>") &&
        !factories.has(f),
    );
    expect(rest).toEqual([
      ["src/server/routes/handlers/kvWipe.ts", "createStoreKv", "etrade"],
      ["src/server/routes/handlers/kvWipe.ts", "listStoreEntries", "etrade"],
      // Step 5e (#2436): the residual-bucket family's
      // composition root serves the etrade bucket too (the
      // #1245 renewal ClaimPort) from its one shared builder,
      // so its two sites classify "<dynamic>" here.
      ["src/data/createBucketPorts.ts", "createStoreKv", "<dynamic>"],
      ["src/data/createBucketPorts.ts", "createStoreSender", "<dynamic>"],
    ].sort((a, b) => a.join("|").localeCompare(b.join("|"))));
  });
});

// ---------------------------------------------------------------------------
// Step 5d (#2435) — IAAA audit log family port composition
// ---------------------------------------------------------------------------
//
// #7080 (#6803 Audit family) RETIRED the 5d port composition:
// the AUDIT_PORTS_ENABLED flag and the DO composition root are
// gone — createWiredAuditStore returns the D1 audit store
// unconditionally. This pin is the retirement evidence: NO call
// site of createAuditPorts / isAuditPortsEnabled may remain in
// src (comments stripped). A re-introduced DO composition site
// fails here.

const STEP5D_PORT_FUNCTIONS = [
  "createAuditPorts",
  "isAuditPortsEnabled",
] as const;

function step5dPortSites(): Array<[string, string, number]> {
  const out: Array<[string, string, number]> = [];
  for (const f of SRC_FILES) {
    const text = STRIPPED.get(f)!;
    for (const fn of STEP5D_PORT_FUNCTIONS) {
      const n = (text.match(new RegExp(`\\b${fn}\\s*\\(`, "g")) ?? []).length;
      if (n > 0) out.push([f, fn, n]);
    }
  }
  return out.sort((a, b) => a.join("|").localeCompare(b.join("|")));
}

const STEP5D_PORT_SITES: Array<[string, string, number]> = [];

describe("global D-D census: step 5d — audit log family port composition sites (#2435, retired #7080)", () => {
  it("the audit family composes no DO ports anymore (flag + root removed)", () => {
    expect(step5dPortSites()).toEqual(STEP5D_PORT_SITES);
  });

  it("sessions-bucket funnel use outside every step-5 family's factories is exactly the named remainder", () => {
    // Outside the step-5 factory/root pairs (session 5b,
    // token 5c — different buckets — and the residual-bucket
    // 5e family), the only remaining funnel-for-"sessions"
    // site is the admin wipe route's own composition. The
    // admin-tenant-queues route's ctx-injected listing seams
    // are gone — #6935 slice 4 (D18) moved its membership +
    // session reads to the D1 ports. The audit family (5d)
    // left the funnel entirely in #7080: its façade
    // (iaaaAuditStore.ts) and its root (createAuditPorts.ts)
    // are no longer factories, so a funnel site in either file
    // would fail here. This is the remainder 5e inherits for
    // this bucket. Any NEW outside-factory consumer fails here.
    const factories = new Set([
      "src/security/session.ts",
      "src/data/createSessionPorts.ts",
    ]);
    const rest = funnelCallSites().filter(
      ([f, , bucket]) => bucket === "sessions" && !factories.has(f),
    );
    expect(rest).toEqual([
      ["src/server/routes/handlers/kvWipe.ts", "listStoreEntries", "sessions"],
    ]);
  });
});

// ---------------------------------------------------------------------------
// Step 5e (#2436) — residual buckets + ClaimPort composition
// ---------------------------------------------------------------------------
//
// The "composes ports" evidence for 5e: the residual
// families' façades (draftOwners, agenticPayments'
// claim/release, intake's Slack-principal store,
// etradeOAuth's renewal claim) route through the bucket
// family's composition root when BUCKET_PORTS_ENABLED is
// on, as an exact [file, function, count] set (definition
// sites counted, comments stripped). A façade that stops
// composing ports — or a new composition site — fails here.
// This pin is also the flag-wiring evidence: the
// dual-composition behaviour is identical by design, so a
// façade that ignored BUCKET_PORTS_ENABLED would show up
// here as a missing branch call, not as a behaviour
// difference.
// #7126 delta (#6803 Credentials family): apiKeys.ts and
// serviceTokens.ts no longer compose bucket ports at all
// (their stores are the D1 credential tables — the
// BUCKET_PORTS_ENABLED flag is gone from both factories),
// and etradeOAuth.ts no longer calls isBucketPortsEnabled
// (the renewal claim composes the ClaimPort
// unconditionally); its createBucketPorts count stays 2
// (the claim + the release, both through the port).

const STEP5E_PORT_FUNCTIONS = [
  "createBucketPorts",
  "isBucketPortsEnabled",
] as const;

function step5ePortSites(): Array<[string, string, number]> {
  const out: Array<[string, string, number]> = [];
  for (const f of SRC_FILES) {
    const text = STRIPPED.get(f)!;
    for (const fn of STEP5E_PORT_FUNCTIONS) {
      const n = (text.match(new RegExp(`\\b${fn}\\s*\\(`, "g")) ?? []).length;
      if (n > 0) out.push([f, fn, n]);
    }
  }
  return out.sort((a, b) => a.join("|").localeCompare(b.join("|")));
}

const STEP5E_PORT_SITES: Array<[string, string, number]> = [
  ["src/data/bucketPorts.ts", "isBucketPortsEnabled", 1],
  ["src/data/createBucketPorts.ts", "createBucketPorts", 1],
  // #7195 (#6803 DO-exit): draftOwners' resolveDraftOwner reads
  // the D1 claim directly (d1ClaimPortFromEnv) instead of going
  // through createBucketPorts, so only registerDraftOwner still
  // composes the bucket ports here: 2 -> 1.
  ["src/payments/draftOwners.ts", "createBucketPorts", 1],
  ["src/payments/draftOwners.ts", "isBucketPortsEnabled", 2],
  // #7126 (#6803 Credentials family): apiKeys.ts and
  // serviceTokens.ts no longer compose bucket ports, and
  // etradeOAuth.ts no longer calls isBucketPortsEnabled.
  ["src/security/etradeOAuth.ts", "createBucketPorts", 2],
  ["src/services/agenticPayments.ts", "createBucketPorts", 1],
  ["src/services/agenticPayments.ts", "isBucketPortsEnabled", 1],
  ["src/trading/channels/intake.ts", "createBucketPorts", 1],
  ["src/trading/channels/intake.ts", "isBucketPortsEnabled", 1],
];

describe("global D-D census: step 5e — residual bucket family port composition sites (#2436)", () => {
  it("the family's façades compose ports at exactly the pinned sites", () => {
    expect(step5ePortSites()).toEqual(STEP5E_PORT_SITES);
  });

  it("residual-bucket funnel use outside the family's factories is exactly the named remainder", () => {
    // Outside the family's façades and its composition root,
    // NO funnel site remains for the residual buckets
    // (payments / slack_principal_links): the step-5
    // remainder for these buckets is EMPTY. (The etrade
    // bucket's remainder — kvWipe's admin composition — is
    // the 5c section's pin, above.) #7126 (#6803 Credentials
    // family): apiKeys.ts and serviceTokens.ts are no longer
    // factories at all — their api_keys / service_tokens
    // funnel sites are gone with the D1 move, so they leave
    // this set and the bucket filter with them.
    const factories = new Set([
      "src/payments/draftOwners.ts",
      "src/services/agenticPayments.ts",
      "src/trading/channels/intake.ts",
      "src/data/createBucketPorts.ts",
    ]);
    const rest = funnelCallSites().filter(
      ([f, , bucket]) =>
        (bucket === "payments" ||
          bucket === "slack_principal_links") &&
        !factories.has(f),
    );
    expect(rest).toEqual([]);
  });

  it("the funnel lives in the data layer: the exact durableKv importer set, and no import of the retired path", () => {
    // The funnel's end-state (step 5e): src/security/durableKv.ts
    // moved to src/data/durableKv.ts. Every importer — src and
    // tests — names the data-layer module by exactly the
    // pinned [file, specifier] pairs; no file anywhere imports
    // the retired security path. (This census file is excluded:
    // it pins the surface and does not import the funnel.)
    const testFiles: string[] = [];
    (function walkTests(dir: string): void {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walkTests(path);
        else if (entry.name.endsWith(".ts")) testFiles.push(posixPath(path));
      }
    })("tests");
    const pairs: Array<[string, string]> = [];
    const scan = (f: string, raw: string): void => {
      const stripped = stripComments(raw);
      const seen = new Set<string>();
      for (const m of stripped.matchAll(/from\s+"([^"]*durableKv)"/g)) {
        if (!seen.has(m[1])) {
          seen.add(m[1]);
          pairs.push([f, m[1]]);
        }
      }
    };
    for (const f of SRC_FILES) scan(f, TEXT.get(f)!);
    for (const f of testFiles) {
      if (f === "tests/global_dd_census_2356.test.ts") continue;
      scan(f, readFileSync(f, "utf8"));
    }
    pairs.sort((a, b) => a.join("|").localeCompare(b.join("|")));
    expect(pairs).toEqual([
      ["src/agents/orchestrator.ts", "../data/durableKv"],
      ["src/agents/scheduled-agent.ts", "../data/durableKv"],
      ["src/agents/social/briefStore.ts", "../../data/durableKv"],
      ["src/agents/social/durableStores.ts", "../../data/durableKv"],
      ["src/agents/social/pipeline.ts", "../../data/durableKv"],
      ["src/data/auditLogStoreImpl.ts", "./durableKv"],
      ["src/data/createBucketPorts.ts", "./durableKv"],
      ["src/data/createSessionPorts.ts", "./durableKv"],
      ["src/data/createTokenPorts.ts", "./durableKv"],
      ["src/data/inMemoryAuditLogAdapter.ts", "./durableKv"],
      ["src/payments/draftOwners.ts", "../data/durableKv"],
      // #7126 (#6803 Credentials family): apiKeys.ts,
      // ibkrOAuth.ts, publicOAuth.ts and serviceTokens.ts no
      // longer import the durable-KV funnel at all — their
      // stores are the D1 credential tables. etradeOAuth.ts
      // REMAINS an importer for the ConsumeOutcome TYPE only
      // (the renewal claim's outcome, composed through the
      // bucket root's ClaimPort) — no storage import remains.
      ["src/security/etradeOAuth.ts", "../data/durableKv"],
      ["src/security/session.ts", "../data/durableKv"],
      // #6935 slice 4 (D18, 2026-12-03): the admin tenant-queues
      // handler no longer imports the durable-KV funnel — its
      // membership + session reads moved to the D1 ports.
      ["src/server/routes/handlers/kvWipe.ts", "../../../data/durableKv"],
      // Slice 9 of Qunsultant/cfagent#2902 (2026-11-06): the
      // ["src/server.ts", "./data/durableKv"] pair is REMOVED — the
      // dead DoStubLike/DoNamespaceLike import is pruned from the
      // entrypoint (its only use had already moved to queue.ts),
      // so server.ts is no longer a durableKv importer at all.
      // Slice 6 of Qunsultant/cfagent#2902 (2026-11-05): the moved
      // social/slack handlers' SESSION_STORE casts import
      // DoNamespaceLike from the data layer, as server.ts did inline.
      ["src/server/routes/messaging.ts", "../../data/durableKv"],
      // Slice 8 of Qunsultant/cfagent#2902 (2026-11-06): the moved
      // queue/scheduled handlers' DoStubLike casts import
      // DoStubLike from the data layer, as server.ts did inline.
      ["src/server/routes/queue.ts", "../../data/durableKv"],
      // Slice 5 of Qunsultant/cfagent#2902 (2026-11-05): the moved
      // schedule handler's #3121 S1 audit wiring imports DoStubLike
      // from the data layer, as server.ts did inline.
      // REMOVED in #3121 S3: the route funnel is retired — the audit
      // sink moved into the ScheduledAgent mutation methods, so the
      // route no longer imports DoStubLike (it threads the session
      // actor into the methods instead).
      // Issue #6874: the account-bindings seam moved from the
      // SessionStore DO to D1 — src/services/accountBindings.ts no
      // longer imports the durable-KV funnel.
      ["src/services/actorGatewayPorts.ts", "../data/durableKv"],
      ["src/services/agenticPayments.ts", "../data/durableKv"],
      ["src/trading/alpaca/credentialStore.ts", "../../data/durableKv"],
      ["src/trading/channels/intake.ts", "../../data/durableKv"],
      ["src/trading/tastytrade/credentials.ts", "../../data/durableKv"],
      ["tests/durable_session_store.test.ts", "../src/data/durableKv"],
      ["tests/payments_webhook_settlement.test.ts", "../src/data/durableKv"],
      ["tests/step5a_characterization_2432.test.ts", "../src/data/durableKv"],
      ["tests/store_op_metrics_v2_1819.test.ts", "../src/data/durableKv"],
      ["tests/store_op_metrics.test.ts", "../src/data/durableKv"],
    ]);
  });

  it("the SessionStore class holds zero storage-exec sites; its data-layer adapter holds exactly 2", () => {
    // The constructor DDL site and the execCounted site that
    // were surface 1's sessionStore entry now live in the
    // adapter (its ensureSchema DDL + its exec funnel).
    expect(countIn(STORAGE_EXEC_PATTERN, "src/security/sessionStore.ts")).toBe(0);
    expect(countIn(STORAGE_EXEC_PATTERN, "src/data/doSessionStoreAdapter.ts")).toBe(2);
  });
});

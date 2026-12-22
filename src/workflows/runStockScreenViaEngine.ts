/**
 * Issue #4278 ([One engine] #3550 S3) — the ONE shared seam every
 * direct stock-screen entry routes through instead of calling
 * ScreenerDoors.runScreen / runShardedRetired5828.
 *
 * One seam, no per-site reimplementation: start a market screen on
 * the engine and await its collation, mapped back to
 * ScreenerRunResult. It reuses the broker's spec -> command -> start
 * machinery (buildStockScreenWorkflowCommand) and the mesh door's
 * await/read-back pattern (readJobHistory collation + assembly from
 * the stored run bodies). It introduces no new execution, persistence,
 * or delivery behaviour: the workflow's own store + deliver steps own
 * the finished run, exactly as the async paths already rely on.
 *
 * Gates, in runScreen's order (before any start):
 *   1. ND backstop (#2530): a non-deterministic command while the
 *      gate is closed refuses outright — never a silent downgrade.
 *   2. Quota charge (#2842, issue #7131): one charge per shard (the
 *      direct runShardedRetired5828 path charged once per universe),
 *      run id `<jobId>:<shardId>`, tenant partition the run owner's
 *      login (runScreen's #2426 default). The charge goes through
 *      the D1 quota port (createD1QuotaPort, the quota
 *      ledger's one home per #6699) — never the Durable Object
 *      agent. A refusal throws before any start and charges nothing
 *      further. The charge dedupes by run id (alreadyCounted), so a
 *      retried start never double-charges the same run.
 *      Issue #7131: the in-flight probe (Gate 2) is GONE. The DO
 *      lock it probed (ScreenerDoors.isScreenRunning) is retired
 *      with the DO runScreen path, and no D1 equivalent exists in
 *      this PR — the workflow id is per-run (timestamped job id),
 *      so a status probe cannot see another in-flight run, and the
 *      announce row is not queryable by user/universe from this
 *      seam. A duplicate concurrent screen is therefore no longer
 *      refused pre-start; each run still lands under its own job
 *      id with its own record and its own quota charge (one charge
 *      per run, never a double charge for the same run id). A
 *      D1-backed in-flight lock is a follow-on if the owner wants
 *      it (see the issue's Loose-ends register).
 *
 * Failure/recovery: a workflow-start failure (port unavailable,
 * start throw) answers the caller's existing coded failure — no
 * silent direct fallback, no invented result. Once a run exists,
 * every outcome returns as results: a failed collation maps to
 * failed ScreenerRunResults (never a throw), a duplicate-scheduled
 * collation synthesizes the skippedDuplicate result the scheduled
 * service already honors, and an await deadline returns an honest
 * still-running failure naming the run's status URL.
 *
 * Read-back: the stored run bodies are the D1 canonical report
 * rows (source "screener", the SupraRec D1 ledger — issue #7131),
 * matched per shard by the collation's pdfKey first, then universe
 * + timestamp, then elimination (the door's matching order). No new
 * store, no new read surface: the canonical rows are the ones the
 * workflow's own store stage writes. No DO history read: the
 * agent's HISTORY cache (screener:history) stays frozen and unread.
 *
 * Await bound: the resolved global stage deadline
 * (resolveStageTimeoutMs(env), #4775 S1) — a run cannot
 * legitimately outlive its stages' deadline by much, and the
 * bound is the stage timeouts module's resolution, not a new
 * literal. Poll cadence is the shared chat await cadence
 * (resolveChatAwaitPollMs(env), #4782 S3).
 */
import type { TradingMode } from "../config/modeSwitch";
import type { Env } from "../types";
import type { ScreenerRunResult } from "../supra/suprares/ports/screenerPorts";

import type { ShardJobRow } from "../data/shardJobPorts";
import type { JobRunTrigger } from "../data/jobRunRecordPorts";
import { readJobHistory } from "../data/createShardJobPorts";
import { createWorkflowPorts } from "../supra/supraflo/adapters/createWorkflowPorts";
import { buildStockScreenWorkflowCommand } from "./screenExecutionBroker";
import {
  assertScreenModeGate as assertNdGate,
  workflowTenantId,
} from "./screenerWorkflowRoutes";
import type { StockScreenRunSpec } from "./stockScreenRunSpec";
import type { BrokerId } from "../trading";
import { workflowTriggerForSpec } from "./stockScreenRunSpec";
import { resolveStockScreenAwaitDeadlineMs } from "../supra/supraflo/core/stageTimeouts";
import {
  assertWorkflowJobCommand,
  workflowStatusUrl,
  WorkflowError,
  type WorkflowCollation,
  type WorkflowHandle,
  type WorkflowJobCommand,
  type WorkflowPort,
  type WorkflowShard,
} from "../supra/supraflo/adapters/workflowPorts";
import { createAuditReportAdapter } from "../data/createAuditReportPorts";
import { resolveCanonicalReportBody } from "../services/scheduledReports";
import { projectedReportHit } from "../services/runLedgerReads";
import { createD1QuotaPort } from "../data/d1QuotaAdapter";
import { createD1McpStore } from "../data/d1McpStore";
import { readUserRequestQuotaSettingsFromStore } from "@supra/set";
import { checkAndChargeUserRequestQuotaAsync, resolveUserRequestQuota, UserRequestQuotaUnavailableError } from "@supra/sec/throttle/userRequestQuota";
import { createOtelMetrics } from "../observability/otelMetricsProvider";
import { screenerRunResultFromReportBody } from "../services/runSummaries";
import { resolveScreenProviderForRun } from "../services/tenantProviders";
import { resolveChatAwaitPollMs } from "../agents/orchestrator/chatAwaitBudget";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "workflows/runStockScreenViaEngine",
});

/**
 * Issue #7131 — DEPRECATED. The agent surface the seam used to gate
 * + read back through. The seam no longer consumes it: the quota
 * charge goes through the D1 port and the history read-back through
 * the D1 canonical report rows (see the module note). Retained only
 * because the A2A executor's structural gate fields reference it;
 * do not add new consumers.
 */
export interface ScreenEngineAgentGates {
  isScreenRunning: (
    universe: string,
    userLogin?: string,
  ) => Promise<{ running: boolean; startedAt: number | null; runId: string | null; status: "running" | "idle" }>; // ScreenerDoors order: universe first
  chargeScreenQuota: (input: {
    userLogin: string;
    tenantId?: string;
    runId: string;
  }) => Promise<void> | void;
  getHistory: () => Promise<ScreenerRunResult[]>;
}

/** Command fields a site overrides beyond the spec (defined fields only; absent stays absent). */
export interface EngineScreenCommandOverrides {
  jobId?: string;
  shards?: WorkflowShard[];
  sector?: string;
  maxItems?: number;
  maxSymbols?: number;
  provider?: string;
  broker?: BrokerId;
  mode?: "live" | "paper";
  modeSource?: "pin" | "selection" | "inference";
  deliver?: boolean;
}

export interface RunStockScreenViaEngineInput {
  env: Env;
  spec: StockScreenRunSpec;
  userLogin: string;
  /** Optional: the broker route passes its requested env; market-data passes none. */
  environment?: TradingMode;
  /** Optional: the broker route passes its flag; market-data passes none. */
  portfolioContext?: boolean;
  commandOverrides?: EngineScreenCommandOverrides;
  /** Issue #3922: forwarded to the ND backstop so the gate resolves through the stored layer. */
  readSettingRaw?: (key: string) => string | null | Promise<string | null>;
  /** Injectable for tests; defaults to createWorkflowPorts(env). Explicit null = unavailable (coded failure). */
  workflowPort?: WorkflowPort | null;
  /** Injectable for tests; defaults to readJobHistory(env, ...). */
  readWorkflowJobHistory?: (tenantId: string, jobId: string) => Promise<ShardJobRow[] | null>;
  /**
   * Injectable for tests; defaults to the D1 quota charge
   * (chargeScreenQuotaFromD1). The seam's quota port — the same
   * injection shape as workflowPort / readWorkflowJobHistory:
   * production always charges through the D1 ledger (the pin in
   * tests/stockscr_runtime_invariants_7131.test.ts keeps the D1
   * charge helper the only production charge path); tests substitute
   * a stub so the seam is testable without AGENT_DB bound.
   */
  chargeScreenQuota?: (input: { userLogin: string; tenantId?: string; runId: string }) => Promise<void> | void;
  /**
   * Injectable for tests; defaults to the D1 canonical report rows
   * (readScreenerRunHistoryFromD1). Same injection shape as
   * readWorkflowJobHistory: production reads the D1 ledger, tests
   * substitute the canned bodies.
   */
  readScreenerRunHistory?: (tenantId: string, userLogin: string) => Promise<ScreenerRunResult[]>;
  sleep?: (ms: number) => Promise<void>;
  nowMs?: () => number;
  /** Injectable bound; defaults to the workflow's per-shard deadline (see the module note). */
  awaitDeadlineMs?: number;
  pollIntervalMs?: number;
}

export interface EngineScreenRunOutcome {
  /** One result per command shard, in shard order. */
  results: ScreenerRunResult[];
  /** The parent collation when one projected; null on deadline/terminal-without-projection. */
  collation: WorkflowCollation | null;
  jobId: string;
  workflowId: string;
}

/** The duplicate-suppression marker the collation carries for a suppressed scheduled run. */
const DUPLICATE_MARKER = "Duplicate scheduled delivery suppressed";

/**
 * Aggregate per-shard results into the one result an ALL caller
 * consumes (the REST ALL branches keep the per-shard array; A2A
 * run_screen returns one result). Success iff at least one shard
 * succeeded (the route ALL rule); counts sum; rows concatenate in
 * shard order; the first shard error rides the aggregate.
 */
export function aggregateShardResults(
  results: ScreenerRunResult[],
  universe: string,
): ScreenerRunResult {
  const first = results[0];
  const success = results.some((r) => r.success);
  const firstError = results.find((r) => !r.success)?.error;
  return {
    ...first,
    timestamp: results.reduce((max, r) => (r.timestamp > max ? r.timestamp : max), results[0]?.timestamp ?? new Date().toISOString()),
    universe: universe as ScreenerRunResult["universe"],
    sector:
      results.length === 1
        ? (results[0].sector ?? "")
        : results.every((r) => r.sector === results[0].sector)
          ? (results[0].sector ?? "")
          : "ALL",
    success,
    totalScanned: results.reduce((n, r) => n + r.totalScanned, 0),
    matchedCount: results.reduce((n, r) => n + r.matchedCount, 0),
    opportunities: results.flatMap((r) => r.opportunities),
    allStocks: results.flatMap((r) => r.allStocks),
    discoveryMessage: results.find((r) => r.discoveryMessage)?.discoveryMessage ?? "",
    ...(!success && firstError ? { error: firstError } : {}),
  };
}

/**
 * The collation out of a chain's projection rows: the parent row
 * (keyed by the job id) carries it as its resultJson once
 * project-final lands. The announce row's {jobId, detail} shape has
 * no lifecycle — not terminal, keep polling. (Twin of the mesh
 * door's + the NLQ port's private copies; those stay untouched in
 * this slice — consolidating them onto one helper is a follow-up,
 * not a silent second seam: this copy serves the routed sites only.)
 * Exported for the goal A2A seam (#4279), which awaits a goal
 * parent's collation the same way.
 */
export function collationFromRows(rows: ShardJobRow[] | null, jobId: string): WorkflowCollation | null {
  const parent = rows?.find((r) => r.jobKey === jobId);
  if (!parent) return null;
  try {
    const parsed = JSON.parse(parent.resultJson) as WorkflowCollation;
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.lifecycle === "string" &&
      Array.isArray(parsed.shards)
    ) {
      return parsed;
    }
  } catch {
    // Not a collation payload (announce row) — keep polling.
  }
  return null;
}

/** The failed ScreenerRunResult for one shard that produced no readable body. */
function failedShardResult(args: {
  shard: WorkflowShard;
  trigger: JobRunTrigger;
  provider: string | undefined;
  sector: string;
  startedAtIso: string;
  error: string;
  totalScanned?: number;
  matchedCount?: number;
  timestamp?: string;
}): ScreenerRunResult {
  return {
    timestamp: args.timestamp ?? args.startedAtIso,
    trigger: args.trigger,
    provider: args.provider as ScreenerRunResult["provider"],
    universe: (args.shard.universe ?? args.shard.shardId) as ScreenerRunResult["universe"],
    sector: args.sector,
    success: false,
    totalScanned: args.totalScanned ?? 0,
    matchedCount: args.matchedCount ?? 0,
    opportunities: [],
    allStocks: [],
    discoveryMessage: "",
    error: args.error,
  };
}

/**
 * Assemble one ScreenerRunResult per command shard from the
 * collation + the agent's HISTORY bodies. Matching order is the
 * door's: collation pdfKey first, then universe + timestamp,
 * then elimination when one shard and one body remain. A shard
 * whose collation outcome is a duplicate suppression synthesizes
 * the skippedDuplicate result (the feed stage's dup shape, which
 * never reaches HISTORY because the store stage passes it through
 * without persisting). A shard with no readable body fails honestly
 * with the collation's, the shard outcome's, or the projection
 * detail's error — never a fabricated success.
 */
function assembleResults(args: {
  shards: WorkflowShard[];
  collation: WorkflowCollation | null;
  history: ScreenerRunResult[];
  rows: ShardJobRow[] | null;
  startedAtIso: string;
  jobId: string;
  trigger: JobRunTrigger;
  // Issue #4278: the provider a synthesized failure carries — the
  // command's when the run named one, undefined when it did not
  // (no hardcoded default: the engine never reported one).
  provider: string | undefined;
  sector: string;
  terminalNote: string;
}): ScreenerRunResult[] {
  const { shards, collation, history, rows, startedAtIso, jobId } = args;
  const detailFor = (jobKey: string): string | undefined =>
    rows?.find((r) => r.jobKey === jobKey)?.detail || undefined;
  const used = new Set<number>();
  const perShard = new Map<string, ScreenerRunResult>();
  for (const shard of shards) {
    const outcome = collation?.shards.find((s) => s.shardId === shard.shardId);
    if (outcome?.pdfKey) {
      const idx = history.findIndex((b, i) => !used.has(i) && b.pdfKey === outcome.pdfKey);
      if (idx >= 0) {
        used.add(idx);
        perShard.set(shard.shardId, history[idx]);
      }
    }
  }
  for (const shard of shards) {
    if (perShard.has(shard.shardId)) continue;
    const idx = history.findIndex(
      (b, i) =>
        !used.has(i) &&
        b.universe !== undefined &&
        b.universe === shard.universe &&
        b.timestamp >= startedAtIso,
    );
    if (idx >= 0) {
      used.add(idx);
      perShard.set(shard.shardId, history[idx]);
    }
  }
  const unmatchedShards = shards.filter((s) => !perShard.has(s.shardId));
  const unmatchedBodies = history.filter((_, i) => !used.has(i));
  if (unmatchedShards.length === 1 && unmatchedBodies.length === 1) {
    perShard.set(unmatchedShards[0].shardId, unmatchedBodies[0]);
  }

  return shards.map((shard) => {
    const matched = perShard.get(shard.shardId);
    if (matched) return matched;
    const outcome = collation?.shards.find((s) => s.shardId === shard.shardId);
    const shardError =
      outcome?.error ?? collation?.error ?? detailFor(`leg:${shard.shardId}`);
    // Duplicate suppression: the collation carries the feed
    // stage's dup message as the shard error. Synthesize the
    // feed stage's dup result (skippedDuplicate, no invented
    // counts, no error field — the agent's dup shape verbatim).
    if (typeof shardError === "string" && shardError.includes(DUPLICATE_MARKER)) {
      return {
        timestamp: outcome?.timestamp ?? startedAtIso,
        trigger: args.trigger,
        provider: args.provider as ScreenerRunResult["provider"],
        universe: (shard.universe ?? shard.shardId) as ScreenerRunResult["universe"],
        sector: args.sector,
        success: false,
        totalScanned: 0,
        expectedCount: 0,
        matchedCount: 0,
        opportunities: [],
        allStocks: [],
        discoveryMessage: shardError,
        skippedDuplicate: true,
      };
    }
    const error =
      shardError ??
      detailFor("leg:parent") ??
      `Screen workflow run ${jobId} ${args.terminalNote}; it remains tracked at ${workflowStatusUrl(jobId)}.`;
    return failedShardResult({
      shard,
      trigger: args.trigger,
      provider: args.provider,
      sector: args.sector,
      startedAtIso,
      error,
      ...(outcome?.totalScanned !== undefined ? { totalScanned: outcome.totalScanned } : {}),
      ...(outcome?.matchedCount !== undefined ? { matchedCount: outcome.matchedCount } : {}),
      ...(outcome?.timestamp ? { timestamp: outcome.timestamp } : {}),
    });
  });
}

/**
 * The seam's function type, for call-site contexts that carry
 * an injectable override (tests substitute a fake; production
 * omits it and the site calls this function directly).
 */
/**
 * Issue #7131 — charge one screen against the run owner's request
 * quota through the D1 ledger (createD1QuotaPort, the
 * quota ledger's one home per #6699). Same contract as the agent's
 * chargeScreenQuota wrapper (one charge per shard, run id
 * `<jobId>:<shardId>`, tenant partition the run owner's login, the
 * #2842 policy from env, the OTEL charge metric best-effort). An
 * unbound AGENT_DB fails closed with UserRequestQuotaUnavailableError
 * (the gate's unavailable mapping — never an uncounted run).
 */
async function chargeScreenQuotaFromD1(
  env: Env,
  userLogin: string,
  runId: string,
): Promise<void> {
  const d1 = (env as unknown as { AGENT_DB?: D1Database }).AGENT_DB;
  if (!d1) {
    throw new UserRequestQuotaUnavailableError(
      "AGENT_DB unbound: user request quota ledger unavailable",
    );
  }
  const resolved = resolveUserRequestQuota(
    env,
    await readUserRequestQuotaSettingsFromStore(createD1McpStore(d1), userLogin),
  );
  if (resolved.invalid.length > 0) {
    structuredLog.warn("runStockScreenViaEngine.user_request_quota_policy_invalid", {
      message: `[engine-screen] user request quota config error: ${resolved.invalid.join(", ")} — falling back to defaults`,
      invalid: resolved.invalid,
    });
  }
  await checkAndChargeUserRequestQuotaAsync({
    port: createD1QuotaPort(d1),
    policy: resolved,
    tenantId: userLogin,
    userLogin,
    kind: "screen",
    runId,
    onCharge: (charge) => {
      try {
        createOtelMetrics(env).recorder.recordQuotaCharge(charge);
      } catch {
        // Best-effort metrics hook.
      }
    },
  });
}

/**
 * Issue #7131 — read the stored screener run bodies back from the
 * D1 canonical report rows (source "screener", the SupraRec D1
 * ledger), newest first. The read-back the assemble step matches
 * per shard (pdfKey, then universe + timestamp). Never throws: an
 * unbound store or a failed read is an empty history, and the
 * assemble step then fails each unmatched shard honestly.
 */
async function readScreenerRunHistoryFromD1(
  env: Env,
  tenantId: string,
  userLogin: string,
): Promise<ScreenerRunResult[]> {
  try {
    const adapter = createAuditReportAdapter(env as unknown as { AGENT_DB?: unknown });
    if (!adapter) return [];
    const rows = await adapter.listReports(tenantId, {
      userLogin,
      limit: 20,
      source: "screener",
    });
    const out: ScreenerRunResult[] = [];
    for (const row of rows) {
      // Issue #7146 — pointer rows (body "" + bodyR2Key) resolve
      // from R2 through the one access point before parsing; without
      // this the assemble step matches no shard (every stored row
      // is a pointer when REPORTS_BUCKET is bound) and fails each
      // shard honestly instead of reading its stored result.
      let body = row.body;
      if (row.bodyR2Key) {
        try {
          body =
            (await resolveCanonicalReportBody(
              env as unknown as { REPORTS_BUCKET?: R2Bucket },
              projectedReportHit(row),
            )) ?? "";
        } catch {
          body = "";
        }
      }
      const parsed = screenerRunResultFromReportBody(body);
      if (parsed) out.push(parsed);
    }
    return out;
  } catch {
    return [];
  }
}

export type RunStockScreenViaEngine = typeof runStockScreenViaEngine;

/**
 * Run one market screen through the engine: gates -> start ->
 * awaited collation -> ScreenerRunResults. Throws WorkflowError
 * (coded) for pre-start refusals that must never start a run
 * (port unavailable, start failure, ND backstop) and quota errors
 * for the gate refusal (callers map those to their existing 429s).
 * Issue #7131: the in-flight probe is gone, so this seam never
 * throws ScreenAlreadyRunningError — a duplicate concurrent screen
 * is no longer refused pre-start. Once a run exists, every outcome
 * returns as results — starting anything else would run the screen
 * twice.
 */
/**
 * The shared start: gates (ND backstop, quota — the in-flight probe
 * is gone, issue #7131) + workflow start, no awaiting.
 * workflow start, no awaiting. Both completion modes run it: the await
 * variant polls the started instance to its collation; the submit
 * variant (issue #4280) returns the handle at once — the scheduled
 * sharded chain's contract is submit-and-return, and the tick must not
 * block awaiting an ALL-universe run.
 */
async function startStockScreenViaEngine(input: RunStockScreenViaEngineInput): Promise<{
  command: WorkflowJobCommand;
  handle: WorkflowHandle;
  ports: WorkflowPort;
  trigger: JobRunTrigger;
  startedAtIso: string;
}> {
  const { env, spec, userLogin } = input;
  const nowMs = input.nowMs ?? (() => Date.now());
  const startedAtIso = new Date(nowMs()).toISOString();
  const tenantId = workflowTenantId(env);
  // The command comes from the broker's one spec -> command
  // mapping; overrides ride only the fields the spec cannot
  // express (symbols shards, sector, caps, broker/mode).
  const command = buildStockScreenWorkflowCommand(spec, {
    userLogin,
    tenantId,
    ...(input.environment !== undefined ? { environment: input.environment } : {}),
    ...(input.portfolioContext !== undefined ? { portfolioContext: input.portfolioContext } : {}),
  });
  const overrides = input.commandOverrides;
  if (overrides) {
    if (overrides.jobId !== undefined) command.jobId = overrides.jobId;
    if (overrides.shards !== undefined) command.shards = overrides.shards;
    if (overrides.sector !== undefined) command.sector = overrides.sector;
    if (overrides.maxItems !== undefined) command.maxItems = overrides.maxItems;
    if (overrides.maxSymbols !== undefined) command.maxSymbols = overrides.maxSymbols;
    if (overrides.provider !== undefined) command.provider = overrides.provider;
    if (overrides.broker !== undefined) command.broker = overrides.broker;
    if (overrides.mode !== undefined) command.mode = overrides.mode;
    if (overrides.modeSource !== undefined) command.modeSource = overrides.modeSource;
    if (overrides.deliver !== undefined) command.deliver = overrides.deliver;
  }
  // Issue #4431 (S5/N3) — the provider the command carries, when
  // neither the spec nor an override names one: the tenant's
  // effective data-provider selection (resolveScreenProviderForRun).
  // This is the seam's fill for entries that predate the required
  // provider — premium fulfilment, A2A dispatch, goal workflow
  // legs — so the planner's required provider never meets a
  // provider-less command from this seam. A selection that is not
  // a stock-screen provider stays absent: the planner refuses with
  // FAILURE_NO_SCREENING_PROVIDER instead of screening another
  // provider's data. Explicit providers always win: a command that
  // already carries one is never rewritten.
  if (!command.provider) {
    const provider = await resolveScreenProviderForRun(env);
    if (provider !== null) {
      command.provider = provider;
    }
  }
  // Gate 1 — ND backstop (#2530), before any side effect.
  await assertNdGate(env, command, { readSettingRaw: input.readSettingRaw });
  assertWorkflowJobCommand(command);

  const trigger = workflowTriggerForSpec(spec);
  const shards = command.shards;
  // Issue #7131 — Gate 2 (the in-flight probe) is REMOVED. The DO
  // lock it probed (ScreenerDoors.isScreenRunning) is retired with
  // the DO runScreen path, and no D1 equivalent exists in this PR:
  // the workflow id is per-run (a timestamped job id), so a status
  // probe cannot see another in-flight run, and the announce row is
  // not queryable by user/universe from this seam. A duplicate
  // concurrent screen is therefore no longer refused pre-start;
  // each run still lands under its own job id with its own record
  // and its own quota charge (one charge per run — the charge
  // dedupes by run id, so a retried start never double-charges the
  // same run). A D1-backed in-flight lock is a follow-on if the
  // owner wants it (see the issue's Loose-ends register).
  // Gate 3 — quota charge, one per shard (runShardedRetired5828 charged once
  // per universe). A refusal throws before any start. The charge goes
  // through the D1 quota port by default (chargeScreenQuotaFromD1 —
  // the only production charge path); tests inject a stub through
  // input.chargeScreenQuota, the seam's port.
  const charge = input.chargeScreenQuota ?? ((args: { userLogin: string; tenantId?: string; runId: string }) =>
    chargeScreenQuotaFromD1(env, args.userLogin, args.runId));
  for (const shard of shards) {
    try {
      await charge({ userLogin, tenantId: userLogin, runId: `${command.jobId}:${shard.shardId}` });
    } catch (err) {
      structuredLog.warn("runStockScreenViaEngine.quota_refused", {
        message: `[engine-screen] Quota refused job ${command.jobId} shard ${shard.shardId} — no workflow was started.`,
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  }

  const ports: WorkflowPort | null =
    input.workflowPort !== undefined ? input.workflowPort : createWorkflowPorts(env);
  if (!ports) {
    throw new WorkflowError(
      "unavailable",
      `Stock screen workflow unavailable for job ${command.jobId}: the workflow port could not be built (JOB_PIPELINE_WORKFLOW binding or AGENT_DB projection store unbound). No direct fallback run was started — a screen is a workflow run or it does not run.`,
    );
  }
  let handle;
  try {
    handle = await ports.start(assertWorkflowJobCommand(command));
  } catch (err) {
    structuredLog.warn("runStockScreenViaEngine.start_failed", {
      message: `[engine-screen] Workflow start failed for job ${command.jobId}: ${err instanceof Error ? err.message : String(err)}. No fallback run was started.`,
      error: err instanceof Error ? err.message : String(err),
    });
    throw new WorkflowError(
      "start_failed",
      `Stock screen workflow start failed for job ${command.jobId}: ${err instanceof Error ? err.message : String(err)}. No fallback run was started.`,
    );
  }

  return { command, handle, ports, trigger, startedAtIso };
}

/**
 * Issue #4280 ([One engine] #3550 S5) — submit one market screen
 * through the engine WITHOUT awaiting it: the shared gates + start,
 * then the handle at once. The scheduled sharded chain's contract is
 * submit-and-return (queued + chainId, consumed downstream by
 * scheduledCallbacks); the tick must not block awaiting an
 * ALL-universe run. Same input as the await variant; `jobId` comes
 * from the command (callers pass the chain id as the override).
 */
export async function submitStockScreenViaEngine(
  input: RunStockScreenViaEngineInput,
): Promise<{ jobId: string; workflowId: string }> {
  const { command, handle } = await startStockScreenViaEngine(input);
  return { jobId: command.jobId, workflowId: handle.workflowId };
}

/** The submit variant's function type, for call-site injectables (see RunStockScreenViaEngine). */
export type SubmitStockScreenViaEngine = typeof submitStockScreenViaEngine;

/**
 * Run one market screen through the engine: gates -> start ->
 * awaited collation -> ScreenerRunResults. Throws WorkflowError
 * (coded) for pre-start refusals that must never start a run
 * (port unavailable, start failure, ND backstop) and quota errors
 * for the gate refusal (callers map those to their existing 429s).
 * Issue #7131: the in-flight probe is gone, so this seam never
 * throws ScreenAlreadyRunningError — a duplicate concurrent screen
 * is no longer refused pre-start. Once a run exists, every outcome
 * returns as results — starting anything else would run the screen
 * twice.
 */
export async function runStockScreenViaEngine(
  input: RunStockScreenViaEngineInput,
): Promise<EngineScreenRunOutcome> {
  const { env } = input;
  const nowMs = input.nowMs ?? (() => Date.now());
  const tenantId = workflowTenantId(env);
  const { command, handle, ports, trigger, startedAtIso } = await startStockScreenViaEngine(input);
  const shards = command.shards;

  const readHistory =
    input.readWorkflowJobHistory ?? ((t: string, c: string) => readJobHistory(env, t, c));
  // Issue #7131 — the read-back is the D1 canonical report rows
  // (source "screener"), never the agent's HISTORY cache; tests inject
  // canned bodies through input.readScreenerRunHistory.
  const readRunHistory =
    input.readScreenerRunHistory ?? ((t: string, u: string) => readScreenerRunHistoryFromD1(env, t, u));
  const sleep =
    input.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const pollIntervalMs = input.pollIntervalMs ?? resolveChatAwaitPollMs(env);
  const deadline = nowMs() + (input.awaitDeadlineMs ?? resolveStockScreenAwaitDeadlineMs(env as unknown as Record<string, unknown>));
  // A terminal instance whose collation has not projected yet
  // gets a few extra polls — projection lag is not a failure.
  let terminalPolls = 0;
  const assemble = async (collation: WorkflowCollation | null, rows: ShardJobRow[] | null, terminalNote: string) => {
    // Issue #7131 — the read-back is the D1 canonical report rows
    // (source "screener"), never the agent's HISTORY cache. The
    // helper never throws; an empty history fails each unmatched
    // shard honestly in assembleResults.
    const history = await readRunHistory(tenantId, input.userLogin);
    return {
      results: assembleResults({
        shards,
        collation,
        history,
        rows,
        startedAtIso,
        jobId: command.jobId,
        trigger,
        provider: command.provider,
        sector: command.sector ?? "ALL",
        terminalNote,
      }),
      collation,
      jobId: command.jobId,
      workflowId: handle.workflowId,
    };
  };
  for (;;) {
    const rows = await readHistory(tenantId, command.jobId).catch(() => null);
    const collation = collationFromRows(rows, command.jobId);
    if (collation) {
      return assemble(collation, rows, "completed");
    }
    const status = await ports.status(handle.workflowId).catch(() => null);
    const terminal =
      status !== null &&
      (status.status === "complete" || status.status === "errored" || status.status === "terminated");
    if (terminal) {
      terminalPolls += 1;
      if (terminalPolls >= 3) {
        return assemble(
          null,
          rows,
          `ended with workflow status "${status.status}" before its outcome was projected`,
        );
      }
    }
    if (nowMs() >= deadline) {
      return assemble(null, rows, "did not complete within the engine await window");
    }
    await sleep(pollIntervalMs);
  }
}

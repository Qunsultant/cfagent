/**
 * Stock-screen engine seam contract (leaf): the input/outcome
 * shapes, the runner type, and the pure per-shard aggregation.
 * Composition consumers (goal legs) depend on this contract and
 * receive the runner by injection; the engine implementation
 * (runStockScreenViaEngine) re-exports these names.
 */
import type { TradingMode } from "../config/modeSwitch";
import type { Env } from "../types";
import type { ScreenerRunResult } from "../supra/suprares/ports/screenerPorts";
import type { ShardJobRow   } from "@supra/flo/data/ports/shardJobPorts";
import type { StockScreenRunSpec } from "./stockScreenSpecTypes";
import type { BrokerId } from "../trading/brokerCatalog";
import type {
  WorkflowCollation,
  WorkflowPort,
  WorkflowShard,
} from "../supra/supraflo/ports/workflowPorts";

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
  chargeScreenQuota?: (input: {
    userLogin: string;
    tenantId?: string;
    runId: string;
  }) => Promise<void> | void;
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
    timestamp: results.reduce(
      (max, r) => (r.timestamp > max ? r.timestamp : max),
      results[0]?.timestamp ?? new Date().toISOString(),
    ),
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

/** The seam runner type, for call-site injectables. */
export type RunStockScreenViaEngine = (
  input: RunStockScreenViaEngineInput,
) => Promise<EngineScreenRunOutcome>;

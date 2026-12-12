/**
 * SupraTik ports — tick dispatch (#7215).
 *
 * The scheduling engine never calls a Durable Object directly. The
 * tick's rider dispatches (and the dispatch observer's outcome
 * record) go through this port: a fetch-like door the host adapter
 * wires. The ScheduledAgent DO host wires it to the deprecated
 * orchestrator stub fetch for now (see ../adapters/do.ts); a Worker
 * Cron trigger / Queues consumer / croner wires the Worker transport
 * instead, with zero engine changes.
 *
 * The port deliberately carries no host identity: the riders POST to
 * `https://agent.internal/...` paths, and the transport decides
 * where those land. The engine names the path, never the agent.
 */
import type { ScheduledGoal, ScheduleTick } from "../../../schedule";
import type { UnifiedScheduleRecord } from "../../../data/unifiedSchedulePorts";
import type { JobRunRecord } from "../../../services/jobRunRecords";
import type { GoalFiringClaimResult } from "../../../services/goalFiringClaims";
import type { BudgetCheckInput, BudgetCheckResult } from "./budget";
export type TickDispatchPort = (
  request: Request,
) => Promise<unknown>;

/** The tick-rider dependency shape, re-exported from its one home. */
export type { TickRiderDeps } from "../../../services/tickRiders";
export { dispatchTickRiders } from "../../../services/tickRiders";

/* ------------------------------------------------------------------ */
/* Goal-tick engine ports (#7603, first slice of the #7602           */
/* dispatcher move). The portable evaluation loop lives in           */
/* ../core/tickEngine.ts; every host fact it needs arrives through   */
/* these ports, so a Worker Cron / Queues / croner host wires the    */
/* same engine with zero loop changes.                               */
/* ------------------------------------------------------------------ */

/**
 * The alarm gate's verdict, resolved by the host before the loop
 * runs (#4234 / #2331 slice 2): a non-alarm invocation proceeds
 * ungated, a provisioned alarm tick proceeds and names the service
 * login its riders run as, and an unprovisioned alarm tick skips —
 * the engine records the skip as a tick and returns. The host owns
 * the gate's log line (it fires inside `checkAlarmGate`, before the
 * engine records the tick, exactly as the inline gate logged).
 */
export type GoalTickAlarmGateResult =
  | { kind: "not-alarm" }
  | { kind: "proceed"; userLogin: string }
  | { kind: "skip"; detail: string };

/** The tick-wide tenant + governed-halt inputs (#3179 / #1517 / #1548). */
export interface GoalTickContextInputs {
  tenantId: string;
  governedHalted: boolean;
}

/** The per-firing record extras a branch may attach (#2964). */
export interface GoalRunRecordExtra {
  error?: string;
  detail?: string;
  descriptor?: string;
  artifactRefs?: string[];
  asyncJobId?: string | null;
  workflowId?: string | null;
}

/**
 * Record one firing's outcome in the run ledger. The engine builds
 * this per due goal (linkage, started/finished, the landed check
 * that turns a failed ledger write into a tick error — #6293) over
 * the `recordJobRun` port; branches only name outcome + extras.
 */
export type RecordGoalRunFn = (
  outcome: JobRunRecord["outcome"],
  extra: GoalRunRecordExtra,
) => Promise<void>;

/**
 * The execution context handed to the operation port — named
 * honestly: `tick` is the live, mutable tick record (counters and
 * errors) and `recordGoalRun` writes the ledger row, because the
 * operation branches apply both themselves, interleaved with their
 * side effects. A returned outcome object cannot carry those
 * branches without behaviour drift: several stamp `lastRun` and
 * increment a counter, then run a further step (approval-card
 * delivery, the chain success audit) whose failure or error rows
 * land after the counter/record in a specific order, and a throw
 * mid-branch must keep the already-applied counter/stamp while the
 * engine's catch adds the skipped counter and failure record. So
 * the operation port returns nothing (see `ExecuteGoalPort`) and
 * applies its outcome through this context, verbatim.
 */
export interface GoalExecutionContext {
  /** The live tick record: branches increment counters and push errors. */
  tick: ScheduleTick;
  /** The tick's evaluation instant (one `now` for the whole tick). */
  now: Date;
  /** True when this goal was forced (manual trigger), bypassing due/enabled. */
  isForced: boolean;
  triggeredBy: "manual" | "scheduled";
  tenantId: string;
  governedHalted: boolean;
  recordGoalRun: RecordGoalRunFn;
}

/**
 * The one operation port: run one due, claimed, budget-approved
 * goal's operation. The host supplies today's branches (agentic
 * loop, social pipeline/publish, resource, autopilot, chain,
 * opportunity hunt, default job creation); the engine owns
 * everything around them. Returns void — the branch applies its
 * counters, `lastRun` stamp (or deliberate non-stamp), tick errors,
 * and run record through `ctx` (see `GoalExecutionContext` for why
 * an outcome object would drift). A throw is the engine catch's
 * failure path: tick error, skipped counter, failure record, goal
 * left due.
 */
export type ExecuteGoalPort = (
  goal: ScheduledGoal,
  ctx: GoalExecutionContext,
) => Promise<void>;

/** Everything the goal-tick engine reads or writes through. */
export interface GoalTickEnginePorts {
  /** Alarm gate inputs (#4234): see `GoalTickAlarmGateResult`. */
  checkAlarmGate: () => Promise<GoalTickAlarmGateResult>;
  /**
   * Goal load: the goals to evaluate plus the full loaded record
   * list the save step reuses (#3121 Phase 2 single scan). A throw
   * is fail-closed (#6503): the engine records the refusal as a
   * tick error and returns, every goal left due.
   */
  loadGoals: () => Promise<{
    goals: ScheduledGoal[];
    records: UnifiedScheduleRecord[];
  }>;
  /**
   * Halt/tenant inputs, resolved by the host AFTER the goal load
   * (a load failure never reaches the tenant fallback log or the
   * halt read — the ordering the inline loop had).
   */
  resolveTickContext: () => Promise<GoalTickContextInputs>;
  /** Pending-approval check for agentic-loop goals (pre-claim). */
  hasPendingApproval: (goalId: string) => Promise<boolean>;
  /**
   * Goal-firing marker claim (#2840). The host wires the in-memory
   * layer + the D1 marker store; the claim semantics (read-then-
   * upsert included) are the host adapter's, unchanged by #7603 —
   * an atomic claim belongs to the dispatcher cutover slice.
   */
  claimFiring: (
    goal: ScheduledGoal,
    triggeredBy: "manual" | "scheduled",
  ) => Promise<GoalFiringClaimResult>;
  /** Release a held claim (the finally on every firing exit). */
  releaseFiring: (goal: ScheduledGoal, runId: string) => Promise<void>;
  /** Budget check (#1779), through the SupraTik budget port. */
  checkBudget: (input: BudgetCheckInput) => Promise<BudgetCheckResult>;
  /** The budget bucket every goal check names explicitly (#2327). */
  budgetAgentId: string;
  /** The one operation port (see `ExecuteGoalPort`). */
  executeGoal: ExecuteGoalPort;
  /**
   * Run ledger write: returns whether the row landed (#5085 S6).
   * The engine's `recordGoalRun` turns a non-landed row into a
   * tick error (#6293).
   */
  recordJobRun: (record: Omit<JobRunRecord, "system">) => Promise<boolean>;
  /** The missed-schedule watchdog (#3788), run after the loop. */
  runWatchdog: (
    now: Date,
    goals: ScheduledGoal[],
  ) => Promise<{ errors: string[] }>;
  /** Goal save: persist the evaluated snapshot (lastRun stamps). */
  saveGoals: (
    goals: ScheduledGoal[],
    records: UnifiedScheduleRecord[],
  ) => Promise<void>;
  /** Tick history: record the finished (or refused) tick. */
  recordTick: (tick: ScheduleTick) => Promise<void>;
  /** Structured error log for the goal-load refusal. */
  logTickError: (event: string, fields: Record<string, unknown>) => void;
}

/** One tick's inputs: the evaluation instant and the forced goal, if any. */
export interface GoalTickEngineInput {
  now: Date;
  forceGoalId?: string;
}

/**
 * One tick's result. `alarmUserLogin` is non-null only when an
 * alarm tick passed the gate AND the goal tick completed — the
 * host then runs the alarm riders as that login, after the engine
 * returns, exactly as the inline tick did. Gate skips and load
 * failures return null: no riders ride a refused tick.
 */
export interface GoalTickEngineResult {
  tick: ScheduleTick;
  alarmUserLogin: string | null;
}

/**
 * SupraTik config — ScheduledAgent host configuration and shared
 * host types (#7606 one-PR extraction). The agent file owns no
 * config: cron options, the audit actor, agentic-loop types, the
 * bounded startup leg, and the small pure helpers the extracted
 * services share live here, behind the barrel.
 */
import type { SynthesizedSchedule } from "../../../agentic/jobSynthesis";
import type { SlackPostFn } from "../../../agents/social/delivery";
import type {
  DryRunSink,
  SocialTransport,
} from "../../../agents/social/publisher";
import type { HaltReader } from "../../../data/governancePorts";
import type { UnifiedScheduleRecord } from "../../../data/unifiedSchedulePorts";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import type {
  CompiledChain,
  CompiledChainStep,
} from "../../../orchestrate";
import type { ScheduledGoal } from "../../../schedule";
import type { AgentScheduleLoopSettings } from "../../../services/agentScheduleLoopSettings";
import type { ChainRunResult } from "../../../services/goalChainRunner";
import type { AutopilotMonthlyEvaluationResult } from "../core/autopilot";
import {
  resolveFeedJobTimeouts,
  withFeedDeadline,
} from "@supra/tap";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
export const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "agents/scheduled-agent",
});

/**
 * Resolve a halt read for the firing path, failing closed: any
 * reader error reports halted. The adapter's own `isHalted`
 * already fails closed; this covers injected readers too, so no
 * failure mode on this path reads as clear.
 */
export async function resolveReaderHalt(
  reader: HaltReader,
  tenantId: string,
): Promise<boolean> {
  try {
    return await reader.isHalted(tenantId);
  } catch (err) {
    structuredLog.error("scheduledAgent.halt_read_failed", {
      message: "[ScheduledAgent] Halt read failed; failing closed:",
      tenantId,
      error: err instanceof Error ? err.message : String(err),
    });
    return true;
  }
}

// ScheduledAgent: autonomous trigger for goal-driven agent work.
//
// Wired to Cloudflare Cron Triggers (wrangler.jsonc triggers.crons).
// On each tick it:
//   1. Pulls enabled goals from DO storage
//   2. Checks each goal's cron schedule (isDue)
//   3. Budget-checks via PaymentsAgent before creating work
//   4. Creates an Orchestrator job for due goals within budget
//
// The agent never spends directly — all budget decisions go through
// PaymentsAgent, and all work goes through the orchestrator module.
//
// SCOPE (issue #959, survey item D10): ScheduledAgent is explicitly
// NOT a screening scheduler. Screening schedules (stock screens,
// options analysis, strategy discovery) live in the OrchestratorAgent
// schedule store as the autonomousMarketScreen /
// autonomousOptionsAnalysis / autonomousStrategyDiscovery callbacks,
// created through POST /api/schedules/create and validated by
// src/trading/screeningSchemas.ts. Do not add screening callbacks
// here — this agent's remit is goal evaluations with budget checks
// on the */30 cron, nothing else.
//
// Social posting (issue #1077 Phase 5b slice 1) IS in remit as a goal:
// the seeded "daily-social-post" goal (disabled) runs "social.publish"
// through the social goal executor, not through createJob. The goal's
// cron + timeZone decide when; the executor decides what. The old
// bespoke fire check and parallel social tick were retired with this
// change, so there is exactly one scheduler for social posts.

/** Rebuild the compiled chain a synthesized record was made from. */
export function chainFromRecord(record: SynthesizedSchedule): CompiledChain {
  return {
    goal: record.goal,
    steps: record.steps,
    budgetCents: record.budgetCents,
    budgetCapCents: record.budgetCapCents,
    recurrence: record.kind,
    reusesStoredReport: record.reusesStoredReport,
  };
}

/** Shard job ids from an executor run's leg results, in leg order. */
export function shardProvenanceOf(run: ChainRunResult): string[] {
  const out: string[] = [];
  for (const leg of run.legs) {
    const result = leg.result as { shardJobIds?: unknown } | undefined;
    if (result && Array.isArray(result.shardJobIds)) {
      for (const id of result.shardJobIds) {
        if (typeof id === "string" && !out.includes(id)) out.push(id);
      }
    }
  }
  return out;
}

/**
 * Test/production overrides for onCron. Production passes none: the
 * social brief is read from the durable brief store for the firing
 * date (slice 2); an override here is test-only and wins over the
 * store when one is passed.
 */
export interface ScheduledAgentCronOpts {
  socialBriefProvider?: () => string | null;
  socialTransport?: SocialTransport;
  socialDryRunSink?: DryRunSink;
  /** #1077 Phase 5b slice 3: injected Slack poster for approval-card delivery (tests). Production uses fetch. */
  socialSlackPost?: SlackPostFn;
  /** #1819 rollup slice: injected Slack poster for cap alerts (tests). Production uses fetch. */
  resourceSlackPost?: SlackPostFn;
  /** #3788 watchdog slice: injected Slack poster for missed-fire alerts (tests). Production uses fetch. */
  watchdogSlackPost?: SlackPostFn;
  /** Force evaluation of a specific goal regardless of cron/enabled state (manual trigger). */
  forceGoalId?: string;
  /**
   * #1517: global-halt state for governed chain firing. A sql
   * (Orchestrator `mas_settings`) is preferred when the caller has
   * one — `isGovernedHalted(sql)` — otherwise pass the halt state
   * the caller already knows. The bare tick carries neither, so it
   * enforces the per-record gates (approved/killed/due) and the
   * budget check; see src/agentic/chainFiring.ts for the disclosed
   * cross-DO halt limitation.
   */
  halted?: boolean;
  /** Sql for the global-halt read + blocked-firing audit (callers with D1 access only). */
  sql?: any;
  /**
   * #1548 (slice 0): injected halt reader (tests, or a caller
   * that already owns a governance adapter). An explicit halted
   * flag still wins; a sql still wins over the reader. When
   * neither is present, the production tick reads the mirrored
   * halt from this.host.bindings.agentDb when bound — the DO's own env
   * carries bindings, so no env crosses the RPC boundary (#1391).
   */
  haltReader?: HaltReader;
  /**
   * Tenant for the halt read. Absent, the deployment default from
   * resolveIaaaTenant (env IAAA_TENANT_ID, else "primary"), logged
   * as an explicit fallback — never a silent hardcoded literal
   * (#3179). A caller with a real tenant context threads it here.
   */
  tenantId?: string;
  /**
   * #1523 (Lane 2): leg executor for governed chain firings
   * (e.g. `createChainLegExecutor` bound to a DO/SQL runtime by
   * the caller that owns it). Absent, the branch keeps lane 1
   * behavior exactly: descriptor only, no legs claimed. Present,
   * legs run AFTER the governed decision and the PaymentsAgent
   * budget check above, and BEFORE the descriptor is created —
   * so a failed run stamps nothing and leaves the goal due.
   */
  chainExecutor?: (step: CompiledChainStep) => Promise<unknown>;
  /**
   * #4411: injected monthly Autopilot evaluation executor (tests, or
   * a caller that already owns an evaluate path). Absent, the branch
   * below runs the production path directly on this host (#7215:
   * runAutopilotMonthlyEvaluationDirect — the same broker resolution
   * + verdict + record the route ran, in process, no stub fetch).
   * A missing service identity or a missing broker selection fails
   * visibly and leaves the goal due — never a silent no-op, never a
   * substituted identity.
   */
  autopilotEvaluateExecutor?: (
    goal: ScheduledGoal,
  ) => Promise<AutopilotMonthlyEvaluationResult>;
  /**
   * Issue #3121 Phase 2 (#3124) — single evaluation scan: a caller
   * that already loaded the goals (triggerGoal) passes its snapshot
   * so onCron evaluates without re-listing the store. The snapshot
   * is the loader's `{ goals, records }` pair: the goals to evaluate
   * and the full loaded record list the save step reuses for removal
   * sync and createdAt preservation. Absent, onCron loads as before.
   */
  preloadedGoals?: { goals: ScheduledGoal[]; records: UnifiedScheduleRecord[] };
}

/**
 * Issue #1956 (think-fleet): ScheduledAgent extends PortThink
 * (src/actors/thinkAdapter.ts) instead of raw Agent. PortThink is
 * Think behind the actor port, so the class keeps Agent's storage /
 * scheduler facets and gains Think's turn facet — but this class has
 * NO turn path and NO port hooks (portHooks stays unset, so
 * PortThink.beforeTurn returns undefined and the chat hooks are
 * no-ops). Its observable behavior is the cron/goal surface below,
 * unchanged: ticks arrive via the one recurring SDK alarm
 * (`scheduleEvery`, `onCron` in-process — issue #4234, ADR 0030),
 * armed from `onStart` and re-armed by the hourly Worker watchdog
 * when missing or stale; the Worker tick cron stays OFF per #4112,
 * and the RPC `onCron()` path still works for manual triggers and
 * tests. onCron never touches Think's session, so no lifecycle boot
 * is needed on that path — the adapter-owned start() precondition
 * applies to turns only.
 */
/**
 * Issue #2426 (G14) — the audit actor for ScheduledAgent's own
 * maintenance acts when no acting principal is threaded into the
 * call. The reconciliation below is executed BY this agent (an
 * operator triggers it through the admin-gated route, which
 * threads the operator's login as the actor — see
 * reconcileChainScheduleProjection); a caller that supplies no
 * actor is answered with the agent's own named identity, never the
 * synthetic "system" literal this replaces: "system" named nobody,
 * while this names the agent that performed the act, in the same
 * named-service-identity pattern as NLQ_WEBHOOK_SERVICE_LOGIN
 * (#2412).
 */
export const SCHEDULED_AGENT_AUDIT_ACTOR = "scheduled-agent";

export type AgenticLoopStopReason =
  | "cost-cap"
  | "time-cap"
  | "turn-cap"
  | "kill-switch"
  | "usage-unavailable"
  | "settings-unavailable";

export interface ActiveAgenticLoop {
  login: string;
  scheduleId: string;
  runId: string;
  prompt: string;
  requestId?: string;
  settings: AgentScheduleLoopSettings;
  controller: AbortController;
  startedAtMs: number;
  usedModelTokens: number;
  turns: number;
  stopReason?: AgenticLoopStopReason;
}

export type AgenticLoopRunOutcome =
  | { status: "completed"; usedModelTokens: number; turns: number }
  | { status: "approval-required"; usedModelTokens: number; turns: number; pendingApprovalId: string }
  | { status: "skipped"; detail: string; usedModelTokens: number; turns: number }
  | { status: "failed"; detail: string; usedModelTokens: number; turns: number };

/**
 * Issue #6710 — one bounded pipeline-host startup leg. Startup
 * runs inside the SDK's blockConcurrencyWhile gate: every RPC
 * waits for it. The repo-owned startup legs therefore race
 * the capture bound (the terminal-writes bound — the settle
 * leg writes terminal records, the arm leg writes the alarm)
 * and surface a named timeout the caller's best-effort catch
 * logs, instead of wedging the host's startup gate
 * indefinitely on a never-settling store/alarm await.
 */
export async function boundedPipelineHostStartupLeg<T>(
  env: Record<string, string>,
  work: () => Promise<T>,
): Promise<T> {
  return withFeedDeadline(
    work(),
    resolveFeedJobTimeouts(env).captureMs,
    "pipeline_host_startup_leg_timeout",
  );
}

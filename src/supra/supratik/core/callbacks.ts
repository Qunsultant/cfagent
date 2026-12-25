/**
 * SupraTik core — callback dispatch (#7215).
 *
 * The direct doors for the schedule callbacks: the module functions
 * in ./orchestrator/scheduledCallbacks run IN PROCESS on the host
 * that fires the schedule, through the deps this module builds.
 * No `executeScheduleCallback` RPC, no orchestrator stub.
 *
 * The deps builder takes the host surface as an explicit interface
 * (the portability seam): the engine hands the builder its own
 * env / ctx / orm / settings readers, and the builder returns the
 * deps the module functions consume. The engine never reads a DO
 * binding itself; the host adapter supplies the host.
 *
 * Two host facts the builder records, because they change behavior:
 * - `waitUntilStable` is `() => true`: this host runs no chat turns,
 *   so there is never a pending turn to wait for. The module
 *   functions treat the wait as best-effort (try/catch) anyway.
 * - `scheduledDiscoverySlots` is the HOST's set, shared by
 *   reference, so the duplicate-slot guard keeps working across
 *   firings on this host.
 * - `scheduleScreenerFollowups` is optional: a host without it mints
 *   no follow-up chain (the main job still records). ScheduledAgent
 *   wires it through the async-jobs module function with its own
 *   async-job surface, so the follow-up chain runs where the run
 *   ran.
 */
import type { AgentContext } from "agents";
import type { DatabaseORM } from "../../../orm";
import type { Env } from "../../../types";
import { wiredMembershipStore } from "@supra/sec";
import type { ScreenerExecutionContext } from "../../../agents/orchestrator/scheduleMaintenance";
import type { ScheduledCallbacksDeps } from "../ports/scheduledCallbackDeps";
import type { ScheduledCallbackOutcome } from "./scheduleCallbackTypes";
import type { ScreenerRunOutcome } from "@supra/pub/delivery";

/** The host surface the direct callback deps are built from. */
export interface DirectScheduledCallbacksHost {
  env: Env;
  agentCtx: AgentContext;
  /** The host instance, for the SDK escape hatches the bodies use. */
  self: unknown;
  getScreenerExecutionContext: () => Promise<ScreenerExecutionContext | undefined>;
  removeUnownedBaselineSchedules: () => Promise<void>;
  getOrm: () => DatabaseORM;
  sessionKey: () => string;
  /** The host's discovery dedup set, shared by reference. */
  scheduledDiscoverySlots: Set<string>;
  /** Follow-up bridge for scheduled screener runs (optional). */
  scheduleScreenerFollowups?: (
    outcome: ScreenerRunOutcome,
    userLogin: string,
    chainReport?: boolean,
  ) => Promise<void>;
  audit?: (
    type: string,
    agent: "orchestrator",
    payload: Record<string, unknown>,
  ) => void;
}

/**
 * Build the deps the callback module functions consume, from the
 * firing host. No DO binding is read here: `env` arrives as a value
 * and the membership store resolves from it the same way the
 * orchestrator's builder does.
 */
export function createDirectScheduledCallbacksDeps(
  host: DirectScheduledCallbacksHost,
): ScheduledCallbacksDeps {
  return {
    env: host.env,
    agentCtx: host.agentCtx,
    self: host.self,
    getScreenerExecutionContext: host.getScreenerExecutionContext,
    removeUnownedBaselineSchedules: host.removeUnownedBaselineSchedules,
    getOrm: host.getOrm,
    sessionKey: host.sessionKey,
    // This host runs no chat turns: there is never a pending turn
    // to wait for, so the stability wait is trivially satisfied.
    // The module functions treat it as best-effort regardless.
    waitUntilStable: async () => true,
    scheduledDiscoverySlots: host.scheduledDiscoverySlots,
    ...(host.scheduleScreenerFollowups
      ? { scheduleScreenerFollowups: host.scheduleScreenerFollowups }
      : {}),
    ...(host.audit ? { audit: host.audit } : {}),
    serviceMembershipStore: wiredMembershipStore(host.env),
  };
}

/** The callback module functions — the direct doors. */
export {
  autoRenewETradeTokens,
  autonomousGoalScreen,
  autonomousMarketScreen,
  autonomousStrategyDiscovery,
  collectIvHistory,
  expireStaleOrderDraft,
  runWorkflowStage,
  sendScheduledReminder,
} from "../../../agents/orchestrator/scheduledCallbacks";
export type { ScheduledCallbacksDeps } from "../ports/scheduledCallbackDeps";
export type { ScheduledCallbackOutcome } from "./scheduleCallbackTypes";

/**
 * Deliberately NOT re-exported: `autonomousOptionsAnalysis` has no
 * module function yet — the core still lives in the orchestrator's
 * private `executeOptionsAnalysisRun`, and its `options:last_runs`
 * history write lands in the host DO KV that
 * GET /api/options/latest reads on the orchestrator (the panel's
 * Latest Runs section). Moving the execution alone would freeze
 * that panel at pre-cutover runs. It stays on the deprecated RPC
 * until the options-discovery store move (#7216 family) gives the
 * last-runs list a D1 home. See the per-site table in the #7215
 * PR body.
 *
 * Likewise `expireStaleOrderDraft` IS re-exported above but its
 * host must not call it yet: it reads/writes `mas_trades` on the
 * host DO sql, where the live order drafts live. Same for
 * `sendScheduledReminder`, whose chat record lands in the host's
 * `mas_messages`. Both stay on the deprecated RPC until those
 * tables move to D1; the exports exist so the seam is visible, and
 * the ScheduledAgent host wires them only when their stores move.
 */

/** The recording wrapper every callback method runs through. */
export {
  recordScheduleCallbackRun,
  nameLedgerWriteFailure,
} from "./scheduleCallbackRunRecords";

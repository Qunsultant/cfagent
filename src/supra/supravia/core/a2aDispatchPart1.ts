/** One-home extraction #7614: a2aDispatch -> src/supra/supravia/core/a2aDispatch (Facade/Adapter/Strategy seams preserved, deps injected). */
import { createMAS, type MASOptions } from "../../../agents/mas";
import { AGENT_ERROR_CATALOG, AgentErrorCode } from "../../../aspects/errorCodes";
import type { Env } from "../../../types";
import { createFeatureFlagPort } from "../../../features/createFeatureFlagPort";
import type { FeatureFlagPort } from "../../../features/featureFlagPorts";
import {
  authorizeScheduleChannel,
  type ScheduleChannelRefusalCode,
} from "../../../features/scheduleChannelFlags";
import {
  type AgentScheduleActionRequest,
  type AgentScheduleActionResult,
  type AgentSchedulePrincipal,
  type AgentSdkTiming,
} from "../../../services/agentScheduleCapability";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";

/**
 * The operations this dispatch serves. This constant is the
 * anti-drift source of truth: the orchestrator card's operations
 * must equal it, and the search/tasks/memory cards must be subsets
 * (pinned in tests/a2a_orchestrator_dispatch_p2223.test.ts).
 */
export const A2A_ACTIONS = [
  "search.query",
  "payments.draft",
  "payments.confirm",
  "tasks.create",
  "memory.remember",
  "memory.recall",
  "nlq.execute",
  // Issue #3122 — the agent schedule-management capability, served
  // through the one capability (PDP, classification, approval gate,
  // ledger audit). The ops are registered here and on the orchestrator
  // card; they refuse without a principal (#4143 envelope).
  "schedule.create",
  "schedule.list",
  "schedule.update",
  "schedule.pause",
  "schedule.resume",
  "schedule.trigger",
  "schedule.delete",
] as const;

export type A2AOperation = (typeof A2A_ACTIONS)[number];

export type A2AErrorToken =
  | "missing_operation"
  | "unknown_operation"
  | "invalid_input"
  | "internal_error"
  // Issue #4249: the chat scheduling channel is disabled (or both
  // channels are off) — the coded refusal is FEATURE_DISABLED (or
  // SCHEDULE_CHANNELS_BOTH_OFF) in the error text + `feature`.
  | "feature_disabled";

/**
 * Map the local error tokens onto AGENT_ERROR_CATALOG keys, the
 * same pattern as trading's TRADING_ERROR_CATALOG_CODES: unknown /
 * missing operation and invalid input are "the request named
 * something the agent does not know / cannot accept"
 * (ERR_UNKNOWN_AGENT_ERROR — the catalog has no validation class);
 * an executor failure is ERR_TOOL_EXECUTION_FAILED. No catalog keys
 * are invented here.
 */
export const A2A_CATALOG_CODES: Record<A2AErrorToken, AgentErrorCode> = {
  missing_operation: AgentErrorCode.UNKNOWN_AGENT_ERROR,
  unknown_operation: AgentErrorCode.UNKNOWN_AGENT_ERROR,
  invalid_input: AgentErrorCode.UNKNOWN_AGENT_ERROR,
  internal_error: AgentErrorCode.TOOL_EXECUTION_FAILED,
  // Issue #4249: the catalog has no feature-disabled class, so a
  // disabled channel maps to ERR_UNKNOWN_AGENT_ERROR like the other
  // validation tokens; the local code ("feature_disabled") and the
  // error text carry the FEATURE_DISABLED / SCHEDULE_CHANNELS_BOTH_OFF
  // outcome. No catalog keys are invented here.
  feature_disabled: AgentErrorCode.UNKNOWN_AGENT_ERROR,
};

/** Resolve a local error token to its AGENT_ERROR_CATALOG token. */
export function orchestratorErrorCatalogCode(token: A2AErrorToken): AgentErrorCode {
  const code = A2A_CATALOG_CODES[token] ?? AgentErrorCode.UNKNOWN_AGENT_ERROR;
  // Defensive: the catalog is the authority; never emit a token it
  // does not define.
  return AGENT_ERROR_CATALOG[code] ? code : AgentErrorCode.UNKNOWN_AGENT_ERROR;
}

export interface A2ADataResult {
  ok: boolean;
  operation?: string;
  /** Stable local error token when ok is false. */
  code?: A2AErrorToken;
  /** Stable AGENT_ERROR_CATALOG token when ok is false. */
  errorToken?: AgentErrorCode;
  /**
   * Issue #4249: the flag behind a feature_disabled refusal
   * ("schedule_chat" / "schedule_nlq"). Set only on that token.
   */
  feature?: string;
  correlationId: string;
  result?: unknown;
  error?: string;
}

export type OrchestratorMasFactory = (
  env: Env,
  ctx: { sessionId: string; audit: MASOptions["audit"] },
) => ReturnType<typeof createMAS>;

export interface A2ADeps {
  audit: MASOptions["audit"];
  sessionId: string;
  /** Defaults to the real createMAS construction (searchHub.ts precedent). */
  masFactory?: OrchestratorMasFactory;
  /**
   * The NLQ executor. No module-local default exists: the NLQ ports
   * are OrchestratorAgent-bound, so the class injects the real
   * executor and nlq.execute fails honestly when it is absent.
   */
  nlqExecute?: (query: string) => Promise<unknown>;
  /**
   * Issue #3122 — the agent schedule capability executor, bound by
   * the orchestrator class (env + DO sql + audit + SDK adapter).
   * The schedule.* ops delegate to it; without it they fail honestly.
   * The executor is invoked with a request built here, never with
   * the raw A2A body.
   */
  agentScheduleExecute?: (
    request: AgentScheduleActionRequest,
  ) => Promise<AgentScheduleActionResult>;
  /**
   * Issue #3122 — the principal the agent acts for (login + agent
   * id). A2A actions carry no principal login today, so the
   * orchestrator does NOT supply one; the schedule.* ops refuse
   * without it (fail-closed). The principal-carrying envelope is
   * #4143 — when it lands, the class passes the envelope principal
   * here and the ops light up with no dispatch change.
   */
  schedulePrincipal?: AgentSchedulePrincipal;
  /**
   * Issue #4249 — the FeatureFlagPort the schedule.* entry-point
   * gate reads (the "schedule_chat" channel flag). Absent → the
   * composition root resolves one from env (createFeatureFlagPort).
   * Injectable so tests drive the gate deterministically.
   */
  flagPort?: FeatureFlagPort;
}

export const defaultMasFactory: OrchestratorMasFactory = (env, ctx) =>
  createMAS({
    env,
    sessionId: ctx.sessionId,
    requestId: crypto.randomUUID(),
    audit: ctx.audit,
  });

/**
 * Extract { operation, args } from an A2A request body: either the
 * JSON-RPC message/send envelope (a data part carrying
 * { operation, ...args }) or a bare { operation, ...args } object.
 * Same envelope logic as trading's extractA2AOperation (see header).
 */
export function extractA2AOperation(
  body: unknown,
): { operation: string; args: Record<string, unknown> } | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, any>;
  const parts = b.params?.message?.parts;
  if (Array.isArray(parts)) {
    for (const part of parts) {
      if (part?.kind === "data" && part.data && typeof part.data === "object") {
        const { operation, ...args } = part.data as Record<string, unknown>;
        if (typeof operation === "string") return { operation, args };
      }
    }
  }
  if (typeof b.operation === "string") {
    const { operation, ...args } = b;
    return { operation: operation as string, args };
  }
  return null;
}

export class A2AInputError extends Error {}

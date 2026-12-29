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
import { A2A_ACTIONS, A2AOperation, orchestratorErrorCatalogCode, A2ADataResult, A2ADeps, defaultMasFactory, extractA2AOperation, A2AInputError } from "./a2aDispatchPart1";
import { A2AFeatureDisabledError, executeMasTool, stringArg } from "./a2aDispatchPart2";
import { executeScheduleOperation } from "./a2aDispatchPart3";
export async function executeOperation(
  env: Env,
  operation: A2AOperation,
  args: Record<string, unknown>,
  deps: A2ADeps,
): Promise<unknown> {
  if (operation.startsWith("schedule.")) {
    return executeScheduleOperation(env, operation, args, deps);
  }

  if (operation === "nlq.execute") {
    // Issue #4249: nlq.execute itself is NOT gated here — it serves
    // every NLQ domain, and gating it on schedule_nlq would disable
    // all of NLQ whenever the (default-OFF) channel is off. Only the
    // scheduling intents it can produce are gated, at execution in
    // src/agents/nlq/execution.ts (the NLQ entry point).
    const query = stringArg(args, "query");
    if (query === null) {
      throw new A2AInputError(
        'Operation "nlq.execute" requires a non-empty string "query" argument.',
      );
    }
    if (!deps.nlqExecute) {
      // The NLQ ports live on OrchestratorAgent; without the class's
      // injected executor there is no honest way to run the query.
      throw new Error("NLQ executor is not configured for this dispatch context.");
    }
    return deps.nlqExecute(query);
  }

  const mas = (deps.masFactory ?? defaultMasFactory)(env, {
    sessionId: deps.sessionId,
    audit: deps.audit,
  });

  switch (operation) {
    case "search.query": {
      const query = stringArg(args, "query");
      if (query === null) {
        throw new A2AInputError(
          'Operation "search.query" requires a non-empty string "query" argument.',
        );
      }
      return executeMasTool(mas, "searchKnowledge", { query }, query);
    }
    case "payments.draft": {
      const note = stringArg(args, "note");
      const content =
        note ??
        `${String(args.action ?? "payment")} ${String(args.amount ?? "")} for ${String(args.customer ?? "")}`.trim();
      return executeMasTool(mas, "draftPayment", args, content);
    }
    case "payments.confirm":
      return executeMasTool(mas, "confirmDraft", args, stringArg(args, "draftId") ?? "");
    case "tasks.create":
      return executeMasTool(mas, "createTaskDraft", args, stringArg(args, "title") ?? "");
    case "memory.remember":
      return executeMasTool(mas, "rememberFact", args, stringArg(args, "value") ?? "");
    case "memory.recall":
      return executeMasTool(mas, "recallFacts", args, stringArg(args, "filter") ?? "");
  }
}

/** Dispatch one A2A body through the orchestrator's operations. Never throws. */
export async function dispatchA2A(
  env: Env,
  body: unknown,
  deps: A2ADeps,
): Promise<A2ADataResult> {
  const correlationId = crypto.randomUUID();
  const extracted = extractA2AOperation(body);
  if (!extracted) {
    return {
      ok: false,
      code: "missing_operation",
      errorToken: orchestratorErrorCatalogCode("missing_operation"),
      correlationId,
      error: "No A2A operation found in the request body.",
    };
  }
  const { operation, args } = extracted;
  if (!(A2A_ACTIONS as readonly string[]).includes(operation)) {
    return {
      ok: false,
      operation,
      code: "unknown_operation",
      errorToken: orchestratorErrorCatalogCode("unknown_operation"),
      correlationId,
      error: `Unknown operation: "${operation}".`,
    };
  }
  try {
    const result = await executeOperation(
      env,
      operation as A2AOperation,
      args,
      deps,
    );
    return { ok: true, operation, correlationId, result };
  } catch (err) {
    // Issue #4249: a disabled scheduling channel reports the coded
    // refusal (FEATURE_DISABLED / SCHEDULE_CHANNELS_BOTH_OFF) with
    // the flag that refused it — never a generic validation error.
    if (err instanceof A2AFeatureDisabledError) {
      return {
        ok: false,
        operation,
        code: "feature_disabled",
        errorToken: orchestratorErrorCatalogCode("feature_disabled"),
        feature: err.flag,
        correlationId,
        error: err.message,
      };
    }
    if (err instanceof A2AInputError) {
      return {
        ok: false,
        operation,
        code: "invalid_input",
        errorToken: orchestratorErrorCatalogCode("invalid_input"),
        correlationId,
        error: err.message,
      };
    }
    return {
      ok: false,
      operation,
      code: "internal_error",
      errorToken: orchestratorErrorCatalogCode("internal_error"),
      correlationId,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export interface A2AOutcome {
  text: string;
  data: A2ADataResult;
}

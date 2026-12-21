/**
 * SupraKno NLQ door core (#7793) — moved, not copied, from
 * ExecuteNlqCommand in src/mcps/openaimp/commands.ts, including the
 * NLQ_MODE resolution (#1722, run > session > user > env > builtin;
 * invalid fails closed to "rest", logged + audited).
 *
 * Named gap: the NLQ engine itself (src/agents/nlq, ~4,900 lines
 * plus nlqOptionsStrategy, consumed by channels, routes, SupraFlo
 * and agents) has NOT moved into this home in this slice — agents
 * must stay thin, so that move is its own slice. This door reaches
 * the engine through the KnoNlqExecutor port; the default executor
 * is the real executeNaturalLanguageQuery. Execution needs a host
 * orm (or facade in "mcp" mode): the v2 doors bind neither, exactly
 * as the legacy v2 path bound no orm and requireOrm failed loud.
 * Absent both, the door answers the coded refusal
 * `nlq_execution_unavailable` — never a fabricated result.
 */
import { BusinessError } from "../../../outcomes/outcomeAspects";
import { executeNaturalLanguageQuery } from "../../../agents/nlq";
import {
  NLQ_MODE_SWITCH,
  levelsForNlq,
  nlqConfigErrorEvent,
  resolveNlqMode,
  type NlqMode,
} from "../../../config/nlqModes";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import type { KnoDoorContext } from "../ports/context";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/suprakno/core/nlq",
});

export type KnoNlqExecutor = typeof executeNaturalLanguageQuery;

export class KnoNlqUnavailableError extends Error {
  readonly code = "nlq_execution_unavailable" as const;
  constructor() {
    super(
      "execute_nlq refused: no NLQ execution port is bound on this door " +
        "(nlq_execution_unavailable). The NLQ engine still lives in " +
        "src/agents/nlq and needs a host orm/facade; no query ran.",
    );
    this.name = "KnoNlqUnavailableError";
  }
}

function resolveNlqDoorMode(context: KnoDoorContext, run: unknown): NlqMode {
  const resolved = resolveNlqMode(
    levelsForNlq(
      context.scopedNlqModes,
      run,
      (context.env as unknown as Record<string, unknown> | undefined)?.[NLQ_MODE_SWITCH],
    ),
  );
  if (resolved.invalid) {
    structuredLog.error(nlqConfigErrorEvent(), {
      message: `[nlq] invalid ${NLQ_MODE_SWITCH} value ${JSON.stringify(resolved.raw)} — failing closed to "rest"`,
      switch: NLQ_MODE_SWITCH,
      raw: resolved.raw ?? null,
      resolved: "rest",
    });
    context.audit(nlqConfigErrorEvent(), "orchestrator", {
      setting: NLQ_MODE_SWITCH,
      value: resolved.raw ?? "",
      resolved: "rest",
    });
  }
  return resolved.mode;
}

export async function knoExecuteNlq(
  input: { query: string; mode?: unknown },
  context: KnoDoorContext,
  executor: KnoNlqExecutor = executeNaturalLanguageQuery,
) {
  const query = String(input.query || "").trim();
  if (!query) throw new BusinessError("query is required");
  const mode = resolveNlqDoorMode(context, input.mode);
  if (mode === "mcp" && context.facade) {
    return context.facade.executeNlq(query);
  }
  if (!context.orm) throw new KnoNlqUnavailableError();
  const sessionId = context.sessionId ?? context.callerLogin ?? "";
  const { plan, result } = await executor(
    context.orm,
    sessionId,
    query,
    context.env,
    sessionId,
  );
  context.audit("nlq.executed", "nlq", {
    query,
    domain: result.domain,
    operation: plan.operation,
    count: result.count,
  });
  return result;
}

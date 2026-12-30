/**
 * Issue #9100 (#8721) — the A2A projection of the one operation
 * definition.
 *
 * The one definition (defineOperation, #8578) already generates
 * REST (registerApiOperations), MCP (registerMcpOperations),
 * OpenAPI, the SupraReg catalogue and the typed client. It had no
 * A2A projection, so every A2A family hand-wrote the same
 * machinery: envelope extraction, missing/unknown-operation
 * refusal, local-error-token -> AGENT_ERROR_CATALOG mapping, and
 * the { text, data } outcome wrap. Deleting those hand dispatch
 * files would delete the served A2A surface (agent cards,
 * POST /a2a/<agent>, per-surface auth in src/a2a/index.ts) —
 * owner direction 2026-12-30 is generate/optimize, not delete.
 *
 * This module is that projection, in the one gateway beside the
 * REST/MCP registrars (CTO-owned generator, suprahub-solution
 * §8). A definition declares its A2A surface once
 * (`a2a: { agent, operation }` in defineOperation); from the
 * definitions this registrar derives:
 *   - the agent card's operations list (a2aCardOperations),
 *   - dispatch over the A2A envelope (dispatchA2aOperations):
 *     JSON-RPC data-part or bare { operation, ...args }, never
 *     throws, missing/unknown/invalid refuse by name with the
 *     stable error tokens the hand dispatches served,
 *   - the collected outcome (a2aOutcome): mandatory human text
 *     part plus the data result, failure text identical to the
 *     hand dispatches.
 * Endpoint and per-surface bearer auth stay in src/a2a/index.ts
 * (authenticateA2A) ahead of dispatch, unchanged.
 *
 * Families whose operations are not yet authored as
 * defineOperation in their capability home consume the same
 * projection primitives (extractA2aOperation,
 * a2aErrorCatalogCode, a2aOutcome) so the envelope/error/outcome
 * machinery exists once while their definition slice lands;
 * their operation list remains the authored source the card pin
 * checks. No parallel definition shape is introduced.
 */
import {
  AGENT_ERROR_CATALOG,
  AgentErrorCode,
} from "../../../aspects/errorCodes";
import type { AnyOperationDeclaration } from "./defineOperation";

/** Local A2A error tokens every family shares. */
export type A2aErrorToken =
  | "missing_operation"
  | "unknown_operation"
  | "invalid_input"
  | "internal_error";

/**
 * Map a local error token onto its AGENT_ERROR_CATALOG token.
 * Families pass their full token map (their extra tokens keep
 * their exact mapping); unknown tokens and tokens the catalog
 * does not define fall back to ERR_UNKNOWN_AGENT_ERROR — the
 * catalog is the authority, no keys are invented here.
 */
export function a2aErrorCatalogCode(
  catalogCodes: Readonly<Record<string, AgentErrorCode>>,
  token: string,
): AgentErrorCode {
  const code = catalogCodes[token] ?? AgentErrorCode.UNKNOWN_AGENT_ERROR;
  return AGENT_ERROR_CATALOG[code] ? code : AgentErrorCode.UNKNOWN_AGENT_ERROR;
}

/**
 * Extract { operation, args } from an A2A request body: either
 * the JSON-RPC message/send envelope (a data part carrying
 * { operation, ...args }) or a bare { operation, ...args }
 * object. Identical to the envelope logic every hand dispatch
 * copied from the trading template.
 */
export function extractA2aOperation(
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

/** The data result every A2A dispatch returns. */
export interface A2aDataResult {
  ok: boolean;
  operation?: string;
  code?: string;
  errorToken?: AgentErrorCode;
  correlationId: string;
  result?: unknown;
  error?: string;
}

/** The collected { text, data } outcome the A2A edge serves. */
export interface A2aOutcome<D extends A2aDataResult = A2aDataResult> {
  text: string;
  data: D;
}

/**
 * Wrap a dispatch result in the collected outcome. Failure text
 * is exactly the hand dispatches' shape:
 * "<operation> failed: <error>".
 */
export function a2aOutcome<D extends A2aDataResult>(
  data: D,
  fallbackLabel: string,
  successText: (data: D) => string,
): A2aOutcome<D> {
  if (!data.ok) {
    return {
      text: `${data.operation ?? fallbackLabel} failed: ${data.error ?? "unknown error"}`,
      data,
    };
  }
  return { text: successText(data), data };
}

/** Input refusal a service throws to refuse as invalid_input. */
export class A2aInputError extends Error {}

/**
 * The A2A operations a definition list serves for one agent,
 * derived from each definition's a2a projection — the agent
 * card's operations list, generated, never hand-copied.
 * Definitions without an a2a projection for this agent are not
 * served on A2A (generation never widens a surface).
 */
export function a2aCardOperations(
  definitions: readonly AnyOperationDeclaration[],
  agent: string,
): string[] {
  return definitions
    .filter((definition) => definition.a2a?.agent === agent)
    .map((definition) => definition.a2a!.operation);
}

export interface DispatchA2aOperationsOptions {
  /** Family token map; defaults cover the shared tokens. */
  catalogCodes?: Readonly<Record<string, AgentErrorCode>>;
  /** Correlation id source; defaults to crypto.randomUUID. */
  correlationId?: () => string;
}

const DEFAULT_CATALOG_CODES: Record<A2aErrorToken, AgentErrorCode> = {
  missing_operation: AgentErrorCode.UNKNOWN_AGENT_ERROR,
  unknown_operation: AgentErrorCode.UNKNOWN_AGENT_ERROR,
  invalid_input: AgentErrorCode.UNKNOWN_AGENT_ERROR,
  internal_error: AgentErrorCode.TOOL_EXECUTION_FAILED,
};

/**
 * Dispatch one A2A body through the definitions' A2A projection
 * for `agent`. Never throws. Input is validated against the
 * definition's one input schema; the named service executes with
 * the caller's context. A service result shaped
 * { ok: false, code, error } stays a classified failure with its
 * own token — never re-wrapped as success.
 */
export async function dispatchA2aOperations<C>(
  definitions: readonly AnyOperationDeclaration[],
  agent: string,
  body: unknown,
  context: C,
  options: DispatchA2aOperationsOptions = {},
): Promise<A2aDataResult> {
  const catalogCodes = options.catalogCodes ?? DEFAULT_CATALOG_CODES;
  const correlationId = (options.correlationId ?? (() => crypto.randomUUID()))();
  const extracted = extractA2aOperation(body);
  if (!extracted) {
    return {
      ok: false,
      code: "missing_operation",
      errorToken: a2aErrorCatalogCode(catalogCodes, "missing_operation"),
      correlationId,
      error: "No A2A operation found in the request body.",
    };
  }
  const { operation, args } = extracted;
  const definition = definitions.find(
    (candidate) =>
      candidate.a2a?.agent === agent && candidate.a2a.operation === operation,
  );
  if (!definition) {
    return {
      ok: false,
      operation,
      code: "unknown_operation",
      errorToken: a2aErrorCatalogCode(catalogCodes, "unknown_operation"),
      correlationId,
      error: `Unknown operation: "${operation}".`,
    };
  }
  try {
    const parsed = definition.inputSchema.safeParse(args);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new A2aInputError(
        `Operation "${operation}" requires valid input${issue ? `: ${issue.path.join(".")} ${issue.message}` : ""}.`,
      );
    }
    const result = (await definition.handler(
      parsed.data as never,
      context as never,
    )) as unknown;
    if (
      result &&
      typeof result === "object" &&
      (result as { ok?: unknown }).ok === false
    ) {
      const failure = result as {
        code?: string;
        errorToken?: AgentErrorCode;
        correlationId?: string;
        error?: string;
        degraded?: string;
      };
      const code = failure.code ?? "internal_error";
      return {
        ok: false,
        operation,
        code,
        errorToken: failure.errorToken ?? a2aErrorCatalogCode(catalogCodes, code),
        correlationId: failure.correlationId || correlationId,
        error: failure.error ?? failure.degraded ?? `Operation "${operation}" did not succeed.`,
      };
    }
    const resultCorrelationId =
      result &&
      typeof result === "object" &&
      typeof (result as { correlationId?: unknown }).correlationId === "string"
        ? ((result as { correlationId: string }).correlationId as string)
        : "";
    return {
      ok: true,
      operation,
      correlationId: resultCorrelationId || correlationId,
      result,
    };
  } catch (err) {
    if (err instanceof A2aInputError) {
      return {
        ok: false,
        operation,
        code: "invalid_input",
        errorToken: a2aErrorCatalogCode(catalogCodes, "invalid_input"),
        correlationId,
        error: err.message,
      };
    }
    return {
      ok: false,
      operation,
      code: "internal_error",
      errorToken: a2aErrorCatalogCode(catalogCodes, "internal_error"),
      correlationId,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

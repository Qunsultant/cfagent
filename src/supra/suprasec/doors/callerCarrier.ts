/**
 * #7877 — in-process caller carrier for MCP door operations.
 *
 * Route operations call the same door handler as the API. The
 * handler authenticates from the Request (session cookie /
 * service token), but an MCP tool call carries no credential to
 * replay — its caller was already resolved at the MCP boundary
 * (attachV2CallerMiddleware → resolveApiCaller → requireAuth,
 * same request lifecycle). The MCP door therefore carries that
 * already-resolved caller on the synthesized Request object
 * itself (WeakMap keyed by the Request — entries die with the
 * request, never shared across requests; same carrier pattern
 * as apiRequestContext).
 *
 * Security boundary: only in-process code can set an entry, and
 * only for a Request object it created. An external HTTP
 * request can never carry one — no header, cookie, or body
 * field reaches this map — so requireAuth/resolveApiCaller
 * consulting the carrier first cannot be forged from outside
 * the Worker. The carried session is the exact SessionData the
 * boundary validated moments earlier; every handler gate
 * (tenant/platform admin, PDP, step-up, delegator-only) still
 * runs live against it, identical to the API surface.
 */
import type { SessionData } from "../../../types";

export interface CarriedCaller {
  userLogin: string;
  principalKind: string;
  session: SessionData | null;
  /** #8463: the resolved session id when known (session-resolve door). */
  sessionId?: string | null;
}

const CARRIED_CALLERS = new WeakMap<Request, CarriedCaller>();

export function carryResolvedCaller(
  request: Request,
  caller: CarriedCaller,
): void {
  CARRIED_CALLERS.set(request, caller);
}

export function carriedCaller(request: Request): CarriedCaller | undefined {
  return CARRIED_CALLERS.get(request);
}

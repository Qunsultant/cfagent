/**
 * Issue #6731 — the IAAA API caller resolution, extracted once from the
 * /api/* fallthrough in src/server/routes/core.ts (verbatim, same calls
 * in the same order) so the Worker Hono routes authorize exactly the
 * way the fallthrough does: session first, then a tenant-bound service
 * token. A denied token is indistinguishable from a missing one to the
 * caller, and is attributed best-effort to the IAAA chain — the
 * decision is already deny, so an audit-store failure never converts
 * it into an allow. The presented secret and its hash are never logged
 * or audited.
 *
 * Returns null when no caller resolves (the caller answers 401).
 */
import type { Env, SessionData } from "../../../types";
import { authenticateRequest } from "./auth";
import { carriedCaller } from "./callerCarrier";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";
import { IAAA_AUDIT_POLICY_VERSION, recordAuditEvent } from "@supra/sec/audit/iaaaAudit";
import { createWiredAuditStore } from "@supra/sec/audit/iaaaAuditStore";
import { wiredMembershipStore } from "../core/sessions/session";
import { bearerTokenFromRequest, serviceTokenStore, verifyServiceToken } from "@supra/sec/identity/serviceTokens";

export interface ApiCaller {
  userLogin: string;
  principalKind: "session" | "service-token";
  /**
   * The wired session when the caller is a session (requireAuth's
   * SessionData — wired-session validation, internalUserId,
   * providerIssuer). Null for service-token callers. Issue #1024 P2:
   * the handler contract carries the session so a handler never
   * re-resolves auth (a second requireAuth would repeat the session
   * touch).
   */
  session: SessionData | null;
  /** #8463: the cookie candidate that resolved the session (the
   * SecHub session-resolve door returns it so SupraHub re-issues
   * that cookie). Null for service-token / carried callers. */
  sessionId?: string | null;
}

export async function resolveApiCaller(
  request: Request,
  env: Env,
): Promise<ApiCaller | null> {
  // #7877: in-process MCP door carrier (callerCarrier.ts) — the
  // caller was resolved by this function at the MCP boundary.
  const carried = carriedCaller(request);
  if (carried) {
    // Fail-closed: only the principal kinds this resolver itself
    // produces are honored. An api-key/bearer-jwt MCP caller has
    // no HTTP-equivalent resolution here and stays unauthenticated
    // for route operations, exactly as on the API surface.
    if (
      carried.principalKind !== "session" &&
      carried.principalKind !== "service-token"
    ) {
      return null;
    }
    return {
      userLogin: carried.userLogin,
      principalKind: carried.principalKind,
      session: carried.session,
      sessionId: carried.sessionId ?? null,
    };
  }
  // Issue #2681: session first, then a tenant-bound service token.
  // A verified token forwards as the service login with
  // x-principal-kind "service-token", so DO routes can tell a
  // token caller from a session caller (token callers never
  // administer the service identity). Tenant-tier tokens are
  // usable only when the server-resolved tenant equals the
  // token's tenant (verifyServiceToken enforces that; the tenant
  // never comes from a request header).
  // #8463: authenticateRequest directly (the carried case is
  // handled above) so the resolved session id is available;
  // in standalone mode this is the remote SecHub verdict.
  const auth = await authenticateRequest(request, env);
  const session = auth?.session ?? null;
  let userLogin = session?.githubLogin ?? null;
  let principalKind: "session" | "service-token" = "session";
  if (!userLogin) {
    const presented = bearerTokenFromRequest(request);
    // #7036: verify a presented token only — constructing the D1
    // membership store eagerly (as an argument) throws on an
    // unbound AGENT_DB (#6989), turning every unauthenticated
    // request into a 500. verifyServiceToken returns null
    // immediately for a non-string presented token without ever
    // touching the membership store, so skipping the call when
    // nothing was presented is exactly behavior-preserving — and
    // the no-caller path below answers 401 as documented.
    if (presented) {
      const verified = await verifyServiceToken(
        serviceTokenStore(env),
        wiredMembershipStore(env),
        presented,
        resolveIaaaTenant(env),
        Date.now(),
      ).catch(() => null);
      if (verified) {
        userLogin = verified.serviceLogin;
        principalKind = "service-token";
      } else {
        const structuredLog = createStructuredLogger(
          createObservabilitySink(env),
          { component: "server/resolveApiCaller" },
        );
        structuredLog.warn("core.service_token_denied", {
          message:
            "[service-token] denied: invalid, expired, revoked, unprovisioned, or cross-tenant token",
        });
        try {
          await recordAuditEvent(createWiredAuditStore(env), {
            timestamp: Date.now(),
            type: "service_token.denied",
            actorPrincipalId: "unknown-service-token",
            actorType: "service",
            initiatingPrincipalId: "unknown-service-token",
            tenantId: resolveIaaaTenant(env),
            correlationId: crypto.randomUUID(),
            action: "service_token.use",
            decision: "deny",
            policyVersion: IAAA_AUDIT_POLICY_VERSION,
            outcome: "failed",
            errorCode: "SERVICE_TOKEN_DENIED",
          });
        } catch {
          /* denial attribution is best-effort; the deny stands */
        }
      }
    }
  }
  if (!userLogin) return null;
  return { userLogin, principalKind, session: session ?? null, sessionId: auth?.sessionId ?? null };
}

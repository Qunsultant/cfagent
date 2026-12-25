/**
 * Shared Worker-entry auth helpers (Qunsultant/cfagent#2902, Slice 2 Core).
 *
 * Moved verbatim from src/server.ts (contract section 2: shared helpers
 * live once, never duplicated per domain). Every domain route module
 * imports requireAuth / authenticateRequest / isAllowedOrigin from here.
 * No behaviour change: same session resolution, same cookie candidates,
 * same wired-session validation, same origin allowlist.
 */

import type { Env, SessionData } from "../../../types";
import { getSessionIdCandidates } from "../core/sessions/session";
import { getSessionCached, getSessionCachedFetchedAt, invalidateSessionCache } from "@supra/sec/sessions/sessionCache";
import { resolveIdleTimeoutMs } from "@supra/sec/config/sessionLimits";
import { getSession, updateSession } from "../core/sessions/session";
import { resolveWiredFreshnessMs, validateAndTouchWiredSession } from "@supra/sec/sessions/iaaaEnforcement";
import { resolveEnvironmentConfig } from "../../../config/environment";
import { createResourceUsagePort } from "../../../telemetry/createResourceUsagePorts";
import type { ResourceAttribution } from "../../../telemetry/resourceUsagePorts";
import { isWiringEnabled } from "@supra/sec/identity/providers";
import { suprasecEnv } from "@supra/sec/adapters/envAdapter";
import { carriedCaller } from "./callerCarrier";
import { sechubConfig } from "../../../config/sechubModes";
import { sessionRemoteVerdict, sechubInternalTokenMatches } from "./sechubClient";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";



export function isAllowedOrigin(request: Request, env: Env): boolean {
  const origin = request.headers.get("Origin");
  if (!origin) return true; // Non-browser clients or direct connections

  try {
    const originHost = new URL(origin).host;
    const requestHost = new URL(request.url).host;
    if (originHost === requestHost) return true;

    const appBaseUrl = suprasecEnv.appBaseUrl(env);
    if (appBaseUrl) {
      const allowedHost = new URL(appBaseUrl).host;
      if (originHost === allowedHost) return true;
    }
    if (originHost === "agent.openaimp.com" || originHost.endsWith(".openaimp.com")) return true;
    if (originHost === "localhost" || originHost.startsWith("localhost:")) return true;
    if (originHost === "127.0.0.1" || originHost.startsWith("127.0.0.1:")) return true;
    if (originHost === "[::1]" || originHost.startsWith("[::1]:")) return true;
  } catch {
    return false;
  }
  return false;
}


export async function requireAuth(request: Request, env: Env): Promise<SessionData | null> {
  // #7877: an in-process MCP door call carries its boundary-
  // resolved caller on the Request object (callerCarrier.ts);
  // external requests never have an entry. The carried session
  // was validated by this same path at the MCP boundary.
  const carried = carriedCaller(request);
  if (carried) return carried.session;
  return (await authenticateRequest(request, env))?.session ?? null;
}


/**
 * #8463: why a session could not be read, as a reason CLASS only —
 * never a cookie value or session id. The root handler logs this
 * with the candidate count on the session_unreadable redirect so
 * an occurrence is diagnosable from docker logs.
 */
export type SessionUnreadableReason =
  | "no_cookie_candidate"
  | "session_not_found"
  | "wired_validation_failed"
  | "remote_unauthenticated"
  | "remote_session_incomplete";

export interface AuthenticateDiagnostic {
  candidateCount: number;
  /** Null when a session resolved. */
  reason: SessionUnreadableReason | null;
  /** How the session was resolved: local store, or the standalone
   * SecHub remote verdict (#8463). */
  resolution: "local" | "standalone-remote";
}

export interface AuthenticateDeps {
  /** Test seam for the remote verdict transport; production uses
   * the global fetch through sessionRemoteVerdict. */
  fetchFn?: typeof fetch;
}

/**
 * Resolve the request's session across every `session_id` cookie the browser
 * sent. A stale duplicate (older Domain/Path variant) must not shadow the
 * live one: candidates are tried in header order, and the id that actually
 * produces a session is returned so the caller re-issues THAT cookie.
 *
 * #8463: in SECHUB_MODE=standalone the session was created by
 * SecHub in sechubdb (login proxies there), so reading the local
 * AGENT_DB can never find it — sign-in guaranteed
 * session_unreadable. Standalone therefore resolves through the
 * existing sessionRemoteVerdict door, fail-closed named
 * (SECHUB_UNCONFIGURED / SECHUB_UNAVAILABLE) on transport failure,
 * never unauthenticated-by-default and never a local fallback
 * (split state). The one local case in standalone mode is the
 * authority side itself: a request already carrying the valid
 * internal token is inside SecHub (proxied by SupraHub, or the
 * session-resolve door), where the local store IS sechubdb;
 * resolving remotely there would recurse into itself. Knowing
 * the token is the proof — a caller without it cannot select
 * the local path.
 */
export async function authenticateRequestWithDiagnostic(
  request: Request,
  env: Env,
  deps: AuthenticateDeps = {},
): Promise<{
  auth: { session: SessionData; sessionId: string } | null;
  diagnostic: AuthenticateDiagnostic;
}> {
  // Issue #329: a value that isn't a UUID cannot name a session, so reject it
  // before the cache and before the session store. The candidate list is
  // deduplicated and capped, so a hostile Cookie header cannot fan out reads.
  const sessionIds = getSessionIdCandidates(request);
  const envRecord = env as unknown as Record<string, string | undefined>;
  const cfg = sechubConfig(envRecord);
  const authoritySide =
    cfg.mode === "standalone" &&
    sechubInternalTokenMatches(
      request.headers.get("x-sechub-internal-token"),
      cfg.internalToken,
    );
  if (cfg.mode === "standalone" && !authoritySide) {
    const diagnostic: AuthenticateDiagnostic = {
      candidateCount: sessionIds.length,
      reason: null,
      resolution: "standalone-remote",
    };
    if (sessionIds.length === 0) {
      return { auth: null, diagnostic: { ...diagnostic, reason: "no_cookie_candidate" } };
    }
    let verdict;
    try {
      verdict = await sessionRemoteVerdict(request.headers, envRecord, deps.fetchFn);
    } catch (err) {
      const code =
        err && typeof err === "object" && "code" in err
          ? String((err as { code: unknown }).code)
          : "SECHUB_UNAVAILABLE";
      createStructuredLogger(createObservabilitySink(env), {
        component: "security/auth",
      }).warn("auth.session_remote_verdict_failed", {
        message: `[auth] standalone session verdict failed closed (${code})`,
        code,
        candidateCount: sessionIds.length,
      });
      throw err;
    }
    if (!verdict.authenticated || !verdict.session) {
      return { auth: null, diagnostic: { ...diagnostic, reason: "remote_unauthenticated" } };
    }
    const remote = verdict.session;
    // Map verbatim; a verdict missing a required SessionData field
    // (or naming a session id the browser never presented) is
    // incomplete — fail closed unreadable, never invent values.
    if (
      typeof remote.githubLogin !== "string" ||
      typeof remote.githubName !== "string" ||
      typeof remote.githubAvatar !== "string" ||
      typeof remote.createdAt !== "number" ||
      !Number.isFinite(remote.createdAt) ||
      !verdict.sessionId ||
      !sessionIds.includes(verdict.sessionId)
    ) {
      return { auth: null, diagnostic: { ...diagnostic, reason: "remote_session_incomplete" } };
    }
    const session: SessionData = {
      githubLogin: remote.githubLogin,
      githubName: remote.githubName,
      githubAvatar: remote.githubAvatar,
      createdAt: remote.createdAt,
      ...(remote.firstCreatedAt !== undefined ? { firstCreatedAt: remote.firstCreatedAt } : {}),
      ...(remote.internalUserId !== undefined ? { internalUserId: remote.internalUserId } : {}),
      ...(remote.providerIssuer !== undefined ? { providerIssuer: remote.providerIssuer } : {}),
      ...(remote.providerSubject !== undefined ? { providerSubject: remote.providerSubject } : {}),
      ...(remote.authTimeMs !== undefined ? { authTimeMs: remote.authTimeMs } : {}),
      ...(remote.lastActivityMs !== undefined ? { lastActivityMs: remote.lastActivityMs } : {}),
      ...(remote.sessionVersion !== undefined ? { sessionVersion: remote.sessionVersion } : {}),
    };
    return { auth: { session, sessionId: verdict.sessionId }, diagnostic };
  }

  const diagnostic: AuthenticateDiagnostic = {
    candidateCount: sessionIds.length,
    reason: null,
    resolution: "local",
  };
  if (sessionIds.length === 0) {
    return { auth: null, diagnostic: { ...diagnostic, reason: "no_cookie_candidate" } };
  }
  // #1819: the auth path is the top SessionQuota source, so its backing
  // reads are attributed (caller requireAuth / validateAndTouchWiredSession,
  // trigger user) and forwarded to the resource sink when one is durably
  // bound. withProjection: true fans out to the Analytics Engine stream
  // AND the D1 projection, because the ScheduledAgent rollup/alert/
  // comparison goals can only query D1 from inside the Worker. When no
  // durable sink is bound the opts are undefined and the store_op v2
  // log lines remain the record — a per-isolate sink that silently
  // dropped events would be worse than none. A cache hit emits
  // nothing: no rows were read.
  const resourceSink = createResourceUsagePort(env, { withProjection: true });
  const authResource = resourceSink
    ? { resourceSink, attribution: { caller: "requireAuth", trigger: "user" } as ResourceAttribution }
    : undefined;
  const idleTimeoutMs = resolveIdleTimeoutMs(suprasecEnv.sessionIdleTimeoutMs(env));

  let sawWiredFailure = false;
  for (const sessionId of sessionIds) {
    const cached = await getSessionCached(env, sessionId, authResource);
    if (!cached) continue;
    // #945 Phase 2b-part1: when wiring is ON, a session that already
    // carries an internalUserId (a wired session) is validated through
    // the wired path — fresh read, absolute + idle expiry, touch +
    // persist + cache invalidation. Every other case returns the cached
    // session exactly as before.
    // Issue #2444: the wired path is freshness-gated — a cached copy
    // fetched within IAAA_WIRED_FRESHNESS_MS (default 30s) is served
    // after local expiry validation only, with no fresh store read.
    // SECURITY TRADE-OFF: revocation/step-up propagation is delayed
    // up to the window (CISO domain, #945 open item). Gate hits
    // perform no store op and therefore emit no resource event —
    // exactly like cache hits today; the reads that DO happen keep
    // their wiredResource attribution below, and the 24h DO-request
    // watch measures the collapse. Window 0 disables gating.
    if (isWiringEnabled(env) && cached.internalUserId) {
      const wiredResource = resourceSink
        ? {
            resourceSink,
            attribution: { caller: "validateAndTouchWiredSession", trigger: "user" } as ResourceAttribution,
          }
        : undefined;
      const fetchedAtMs = getSessionCachedFetchedAt(sessionId);
      const result = await validateAndTouchWiredSession(
        {
          freshRead: (id) => getSession(env, id, wiredResource),
          persist: (id, data, nowMs) => updateSession(env, id, data, nowMs, wiredResource),
          invalidate: (id) => invalidateSessionCache(id),
        },
        cached,
        sessionId,
        Date.now(),
        {
          idleTimeoutMs,
          fetchedAtMs: fetchedAtMs ?? undefined,
          freshnessWindowMs: resolveWiredFreshnessMs(resolveEnvironmentConfig(env).workerSettings.iaaa.wiredFreshnessMs),
        },
      );
      if (result.wired) {
        if (!result.session) {
          sawWiredFailure = true;
          continue;
        }
        return { auth: { session: result.session, sessionId }, diagnostic };
      }
    }
    return { auth: { session: cached, sessionId }, diagnostic };
  }
  return {
    auth: null,
    diagnostic: {
      ...diagnostic,
      reason: sawWiredFailure ? "wired_validation_failed" : "session_not_found",
    },
  };
}

export async function authenticateRequest(
  request: Request,
  env: Env,
): Promise<{ session: SessionData; sessionId: string } | null> {
  return (await authenticateRequestWithDiagnostic(request, env)).auth;
}

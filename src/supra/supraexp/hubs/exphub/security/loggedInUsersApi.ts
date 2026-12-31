/**
 * Client for the logged-in-users admin endpoints (issue #2836):
 * GET /api/v2/sec/iaaa/logged-in-users,
 * POST /api/v2/sec/iaaa/logged-in-users/revoke.
 *
 * The server scopes every list (platform admin: all tenants;
 * tenant admin: their tenant only) and enforces every revoke;
 * this client only renders what the server returns and surfaces
 * refusals. All calls go through the typed `createPlatformApiClient`
 * client (#7390 slice 7): the path, body and response are typed
 * against the generated OpenAPI spec.
 *
 * Privacy: the payload carries identity, tenant, times, counts,
 * and status only — no tokens, secrets, or payloads — and this
 * client renders nothing beyond it.
 */

import { platformApiClient } from "../../../../../client/v2/apiClient";

export interface LoggedInSessionView {
  sessionId: string;
  internalUserId?: string;
  displayLogin: string;
  displayName: string;
  identity: string | null;
  provider: string | null;
  providerId: string | null;
  providerIssuer: string | null;
  createdMs: number;
  firstCreatedMs: number;
  lastSeenMs: number;
  expiresMs: number;
  authTimeMs?: number;
}

export interface LoggedInUserView {
  internalUserId: string | null;
  displayLogin: string;
  identity: string | null;
  tenantIds: string[];
  /**
   * #6164 (F9) — active-membership ids, sorted; [] when the user holds
   * none. Older payloads omit it; the parser defaults to [].
   */
  membershipIds: string[];
  /** Null for legacy sessions, which cannot be attributed to login events. */
  loginCount: number | null;
  /**
   * #6837 / #6812 — D1 lifetime counts (iaaa_user_login_counts).
   * Null when the D1 Sessions path is not in force (or the user
   * has no D1 counts row yet). Older payloads omit them; the
   * parser defaults to null.
   */
  totalLogins: number | null;
  totalSessions: number | null;
  activeSessions: number | null;
  firstLoginMs: number | null;
  mostRecentLoginMs: number | null;
  recentLoginMs: number[];
  firstSeenMs: number | null;
  sessions: LoggedInSessionView[];
}

export interface LoggedInUsersCoverage {
  loginCountBasis: string;
  loginCountNote: string;
  lastSeenNote: string;
  firstSeenNote: string;
}

export interface LoggedInUsersResponse {
  ok: boolean;
  scope: "platform" | "tenant";
  tenantId?: string;
  users: LoggedInUserView[];
  coverage: LoggedInUsersCoverage;
}

export interface RevokeLoggedInSessionResult {
  ok: boolean;
  revokedSessionId: string;
  audited: boolean;
  revokeBoundMs: number;
  revokeBoundNote: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseSession(value: unknown): LoggedInSessionView {
  if (!isRecord(value)) throw new Error("Logged-in-users response was not an object.");
  const sessionId = value.sessionId;
  const displayLogin = value.displayLogin;
  const displayName = value.displayName;
  const createdMs = value.createdMs;
  const firstCreatedMs = value.firstCreatedMs;
  const lastSeenMs = value.lastSeenMs;
  const expiresMs = value.expiresMs;
  if (
    typeof sessionId !== "string" ||
    typeof displayLogin !== "string" ||
    typeof displayName !== "string" ||
    typeof createdMs !== "number" ||
    typeof firstCreatedMs !== "number" ||
    typeof lastSeenMs !== "number" ||
    typeof expiresMs !== "number"
  ) {
    throw new Error("Logged-in-users response was missing required session fields.");
  }
  return {
    sessionId,
    displayLogin,
    displayName,
    identity: typeof value.identity === "string" ? value.identity : null,
    provider: typeof value.provider === "string" ? value.provider : null,
    providerId: typeof value.providerId === "string" ? value.providerId : null,
    providerIssuer: typeof value.providerIssuer === "string" ? value.providerIssuer : null,
    createdMs,
    firstCreatedMs,
    lastSeenMs,
    expiresMs,
    ...(typeof value.internalUserId === "string" ? { internalUserId: value.internalUserId } : {}),
    ...(typeof value.authTimeMs === "number" ? { authTimeMs: value.authTimeMs } : {}),
  };
}

function parseUser(value: unknown): LoggedInUserView {
  if (!isRecord(value)) throw new Error("Logged-in-users response was not an object.");
  const displayLogin = value.displayLogin;
  const tenantIds = value.tenantIds;
  const recentLoginMs = value.recentLoginMs;
  const sessions = value.sessions;
  if (
    typeof displayLogin !== "string" ||
    !Array.isArray(tenantIds) ||
    !tenantIds.every((t) => typeof t === "string") ||
    !Array.isArray(recentLoginMs) ||
    !recentLoginMs.every((t) => typeof t === "number") ||
    !Array.isArray(sessions)
  ) {
    throw new Error("Logged-in-users response was missing required user fields.");
  }
  return {
    internalUserId: typeof value.internalUserId === "string" ? value.internalUserId : null,
    displayLogin,
    identity: typeof value.identity === "string" ? value.identity : null,
    tenantIds: tenantIds as string[],
    membershipIds: Array.isArray(value.membershipIds)
      ? (value.membershipIds as unknown[]).filter((id): id is string => typeof id === "string")
      : [],
    loginCount: typeof value.loginCount === "number" ? value.loginCount : null,
    totalLogins: typeof value.totalLogins === "number" ? value.totalLogins : null,
    totalSessions: typeof value.totalSessions === "number" ? value.totalSessions : null,
    activeSessions: typeof value.activeSessions === "number" ? value.activeSessions : null,
    firstLoginMs: typeof value.firstLoginMs === "number" ? value.firstLoginMs : null,
    mostRecentLoginMs: typeof value.mostRecentLoginMs === "number" ? value.mostRecentLoginMs : null,
    recentLoginMs: recentLoginMs as number[],
    firstSeenMs: typeof value.firstSeenMs === "number" ? value.firstSeenMs : null,
    sessions: sessions.map(parseSession),
  };
}

/**
 * #7390 slice 7 — typed-call helper: the request goes through
 * `createPlatformApiClient`; a failure throws the service's error
 * message, or the call-site fallback when the body carries none.
 */
async function apiTyped<T>(
  call: Promise<{ data?: T; error?: unknown; response: Response }>,
  fallback: string,
): Promise<T> {
  const { data, error, response } = await call;
  if (!response.ok) {
    const body = error as { error?: unknown } | undefined;
    const message = typeof body?.error === "string" && body.error !== "" ? body.error : fallback;
    throw new Error(message);
  }
  return (data ?? {}) as T;
}

export async function fetchLoggedInUsers(): Promise<LoggedInUsersResponse> {
  const body = await apiTyped<{
    users?: unknown;
    coverage?: unknown;
    scope?: unknown;
    tenantId?: unknown;
  }>(platformApiClient.GET("/api/v2/sec/iaaa/logged-in-users"), "Failed to load logged-in users.");
  if (!body || !Array.isArray(body.users) || !isRecord(body.coverage)) {
    throw new Error("Logged-in-users response was malformed.");
  }
  const coverage = body.coverage;
  if (
    typeof coverage.loginCountBasis !== "string" ||
    typeof coverage.loginCountNote !== "string" ||
    typeof coverage.lastSeenNote !== "string" ||
    typeof coverage.firstSeenNote !== "string"
  ) {
    throw new Error("Logged-in-users response was malformed.");
  }
  return {
    ok: true,
    scope: body.scope === "tenant" ? "tenant" : "platform",
    ...(typeof body.tenantId === "string" ? { tenantId: body.tenantId } : {}),
    users: body.users.map(parseUser),
    coverage: {
      loginCountBasis: coverage.loginCountBasis,
      loginCountNote: coverage.loginCountNote,
      lastSeenNote: coverage.lastSeenNote,
      firstSeenNote: coverage.firstSeenNote,
    },
  };
}

export async function revokeLoggedInSession(
  sessionId: string,
): Promise<RevokeLoggedInSessionResult> {
  const body = await apiTyped<{
    revokedSessionId?: unknown;
    audited?: unknown;
    revokeBoundMs?: unknown;
    revokeBoundNote?: unknown;
  }>(
    platformApiClient.POST("/api/v2/sec/iaaa/logged-in-users/revoke", { body: { sessionId } }),
    "Failed to revoke session.",
  );
  if (
    !body ||
    typeof body.revokedSessionId !== "string" ||
    typeof body.revokeBoundMs !== "number"
  ) {
    throw new Error("Session-revoke response was malformed.");
  }
  return {
    ok: true,
    revokedSessionId: body.revokedSessionId,
    audited: body.audited === true,
    revokeBoundMs: body.revokeBoundMs,
    revokeBoundNote: typeof body.revokeBoundNote === "string" ? body.revokeBoundNote : "",
  };
}

export interface QuotaOverrideView {
  id: string;
  tenantId: string;
  userLogin: string;
  windowKind: string;
  windowKey: string;
  extraRuns: number;
  grantedBy: string;
  reason: string;
  createdMs: number;
  expiresMs: number | null;
}

export interface QuotaWindowView {
  window: string;
  limit: number;
  usage: number;
  remaining: number;
  resetAtMs: number;
  resetAtIso: string;
  overrides: QuotaOverrideView[];
}

export interface QuotaUsageResponse {
  ok: boolean;
  scope: string;
  userLogin: string;
  tenantPartition: string;
  usage: { daily: QuotaWindowView; weekly: QuotaWindowView; monthly: QuotaWindowView };
  overrides: QuotaOverrideView[];
}

export interface GrantQuotaOverrideResult {
  ok: boolean;
  override: QuotaOverrideView;
  audited: boolean;
}

function parseQuotaOverride(value: unknown): QuotaOverrideView {
  if (!isRecord(value)) throw new Error("Quota response was malformed.");
  const {
    id,
    tenantId,
    userLogin,
    windowKind,
    windowKey,
    extraRuns,
    grantedBy,
    reason,
    createdMs,
    expiresMs,
  } = value;
  if (
    typeof id !== "string" ||
    typeof tenantId !== "string" ||
    typeof userLogin !== "string" ||
    typeof windowKind !== "string" ||
    typeof windowKey !== "string" ||
    typeof extraRuns !== "number" ||
    typeof grantedBy !== "string" ||
    typeof reason !== "string" ||
    typeof createdMs !== "number" ||
    (expiresMs !== null && typeof expiresMs !== "number")
  ) {
    throw new Error("Quota response was malformed.");
  }
  return {
    id,
    tenantId,
    userLogin,
    windowKind,
    windowKey,
    extraRuns,
    grantedBy,
    reason,
    createdMs,
    expiresMs,
  };
}

function parseQuotaWindow(value: unknown): QuotaWindowView {
  if (!isRecord(value)) throw new Error("Quota response was malformed.");
  const { window, limit, usage, remaining, resetAtMs, resetAtIso, overrides } = value;
  if (
    typeof window !== "string" ||
    typeof limit !== "number" ||
    typeof usage !== "number" ||
    typeof remaining !== "number" ||
    typeof resetAtMs !== "number" ||
    typeof resetAtIso !== "string" ||
    !Array.isArray(overrides)
  ) {
    throw new Error("Quota response was malformed.");
  }
  return {
    window,
    limit,
    usage,
    remaining,
    resetAtMs,
    resetAtIso,
    overrides: overrides.map(parseQuotaOverride),
  };
}

/**
 * Issue #2842: per-user quota usage (self, or an admin's lookup
 * by login). The server scopes every lookup; this client only
 * renders what the server returns and surfaces refusals.
 */
export async function fetchQuotaUsage(userLogin?: string): Promise<QuotaUsageResponse> {
  const body = await apiTyped<{
    scope?: unknown;
    userLogin?: unknown;
    tenantPartition?: unknown;
    usage?: unknown;
    overrides?: unknown;
  }>(
    platformApiClient.GET("/api/v2/sec/iaaa/quota-usage", {
      params: { query: userLogin !== undefined ? { userLogin } : {} },
    }),
    "Failed to load quota usage.",
  );
  if (
    !body ||
    typeof body.scope !== "string" ||
    typeof body.userLogin !== "string" ||
    typeof body.tenantPartition !== "string" ||
    !isRecord(body.usage) ||
    !Array.isArray(body.overrides)
  ) {
    throw new Error("Quota response was malformed.");
  }
  return {
    ok: true,
    scope: body.scope,
    userLogin: body.userLogin,
    tenantPartition: body.tenantPartition,
    usage: {
      daily: parseQuotaWindow(body.usage.daily),
      weekly: parseQuotaWindow(body.usage.weekly),
      monthly: parseQuotaWindow(body.usage.monthly),
    },
    overrides: body.overrides.map(parseQuotaOverride),
  };
}

/**
 * Issue #2842: admin override grant. The grant targets the
 * current window of its kind; the server fills the window key
 * and the grant expires at that window's end. The result notice
 * reports whether the grant was audited — never a clean success
 * on a failed audit write.
 */
export async function grantQuotaOverride(input: {
  userLogin: string;
  windowKind: "daily" | "weekly" | "monthly";
  extraRuns: number;
  reason: string;
}): Promise<GrantQuotaOverrideResult> {
  const body = await apiTyped<{ override?: unknown; audited?: unknown }>(
    platformApiClient.POST("/api/v2/sec/iaaa/quota-usage/override", { body: input }),
    "Failed to grant quota override.",
  );
  if (!body) throw new Error("Quota override response was malformed.");
  return { ok: true, override: parseQuotaOverride(body.override), audited: body.audited === true };
}

export function fmtLoggedInTime(ms: number | null): string {
  if (ms === null || ms === undefined) return "—";
  try {
    return new Date(ms).toLocaleString();
  } catch {
    return String(ms);
  }
}

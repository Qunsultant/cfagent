/**
 * Client for the role-grant admin endpoints (issue #2688):
 * GET /api/v2/sec/iaaa/role-grants,
 * POST /api/v2/sec/iaaa/role-grants/grant,
 * POST /api/v2/sec/iaaa/role-grants/revoke.
 *
 * Issue #6165 — one admin-creation path: the grant/revoke
 * endpoints below are deprecated aliases of the membership-grant
 * route (POST /api/v2/sec/iaaa/membership/grant). The list endpoint
 * stays canonical: the Role grants section is now a read-only
 * admin-role list. See docs/architecture/planning/transition/deprecations.md
 * (#6165 entry).
 *
 * The grantable roles here are the admin subset of the single
 * role catalog (ALL_ROLES in src/supra/suprasec/core/authz/authorization.ts):
 * platform-admin and tenant-admin only. This list is a display
 * list, not a second role system — the server validates every
 * request against ALL_ROLES and refuses anything ungrantable.
 * All calls go through the typed `createPlatformApiClient` client
 * (#7390 slice 7): the path, body and response are typed against the
 * generated OpenAPI spec.
 */

import { platformApiClient } from "../../../../../client/v2/apiClient";
import { isInternalUserId } from "../../../../../client/identityDisplay";

/** Presentation of the role-grants subset of ALL_ROLES. Server enforces. */
export const ROLE_GRANT_ROLE_OPTIONS = [
  "platform-admin",
  "tenant-admin",
  "store-operator",
] as const;

export type RoleGrantRoleOption = (typeof ROLE_GRANT_ROLE_OPTIONS)[number];

export interface RoleGrantInfo {
  grantId: string;
  membershipId: string;
  bindingIndex: number;
  internalUserId: string;
  /** #6164 — grantee login resolved server-side, null when no alias exists. */
  login?: string | null;
  /** issuer:subject from the identity binding, or null when unbound. */
  identity: string | null;
  /** Grantee email captured at grant time, or null. */
  email: string | null;
  tenantId: string;
  role: string;
  scope: string;
  grantedBy: string;
  /** #6164 — granter login resolved server-side, null when no alias exists. */
  grantedByLogin?: string | null;
  grantedAtMs: number;
  revoked: boolean;
  expiresAtMs?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseGrant(value: unknown): RoleGrantInfo {
  if (!isRecord(value)) throw new Error("Role-grant response was not an object.");
  const grantId = value.grantId;
  const membershipId = value.membershipId;
  const bindingIndex = value.bindingIndex;
  const internalUserId = value.internalUserId;
  const tenantId = value.tenantId;
  const role = value.role;
  const scope = value.scope;
  const grantedBy = value.grantedBy;
  const grantedAtMs = value.grantedAtMs;
  if (
    typeof grantId !== "string" ||
    typeof membershipId !== "string" ||
    typeof bindingIndex !== "number" ||
    typeof internalUserId !== "string" ||
    typeof tenantId !== "string" ||
    typeof role !== "string" ||
    typeof scope !== "string" ||
    typeof grantedBy !== "string" ||
    typeof grantedAtMs !== "number"
  ) {
    throw new Error("Role-grant response was missing required fields.");
  }
  return {
    grantId,
    membershipId,
    bindingIndex,
    internalUserId,
    login: typeof value.login === "string" ? value.login : null,
    identity: typeof value.identity === "string" ? value.identity : null,
    email: typeof value.email === "string" ? value.email : null,
    tenantId,
    role,
    scope,
    grantedBy,
    grantedByLogin: typeof value.grantedByLogin === "string" ? value.grantedByLogin : null,
    grantedAtMs,
    revoked: value.revoked === true,
    ...(typeof value.expiresAtMs === "number" ? { expiresAtMs: value.expiresAtMs } : {}),
  };
}

/**
 * #7390 slice 7 — typed-call helper: the request goes through
 * `createPlatformApiClient`; a failure throws the service's error
 * message, or the call-site fallback when the body carries none.
 * No 202 polling here: the typed client does not poll, and the
 * grant 202 receipt ({ok, pending, proposalId}) is read from the
 * typed `data` by grantRoleGrant below.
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

export async function fetchRoleGrants(): Promise<RoleGrantInfo[]> {
  const body = await apiTyped<{ grants?: unknown }>(
    platformApiClient.GET("/api/v2/sec/iaaa/role-grants"),
    "Failed to load role grants.",
  );
  if (!body || !Array.isArray(body.grants)) throw new Error("Role-grant response was malformed.");
  return body.grants.map(parseGrant);
}

export interface GrantRoleGrantInput {
  /** #6164 (A2) — a login or an internal user id; the server resolves a login. */
  target: string;
  role: string;
  tenantId?: string;
  email?: string;
}

/**
 * @deprecated Issue #6165 — one admin-creation path. Superseded by
 * POST /api/v2/sec/iaaa/membership/grant (Grant membership on the Members
 * tab, src/supra/suprasec/doors/authHandlers.ts). Kept functional as a deprecated
 * alias: it mints through the same grantMembership seam, so behavior
 * is unchanged. Frozen — no new consumers.
 */
export async function grantRoleGrant(input: GrantRoleGrantInput): Promise<{
  grant?: RoleGrantInfo;
  alreadyGranted?: boolean;
  pending?: boolean;
  proposalId?: string;
}> {
  const { target, ...rest } = input;
  const body = await apiTyped<{
    grant?: unknown;
    alreadyGranted?: unknown;
    pending?: unknown;
    proposalId?: unknown;
  }>(
    platformApiClient.POST("/api/v2/sec/iaaa/role-grants/grant", {
      body: {
        ...(isInternalUserId(target) ? { internalUserId: target } : { login: target }),
        ...rest,
      },
    }),
    "Failed to grant role.",
  );
  if (!body) throw new Error("Role-grant response was malformed.");
  // Issue #3155 (Q9): a first-approver grant returns 202 with no
  // grant — a pending proposal, not an error. The panel shows an
  // awaiting notice.
  if (body.pending === true) {
    return {
      pending: true,
      ...(typeof body.proposalId === "string" ? { proposalId: body.proposalId } : {}),
    };
  }
  return {
    grant: parseGrant(body.grant),
    ...(body.alreadyGranted === true ? { alreadyGranted: true as const } : {}),
  };
}

/**
 * @deprecated Issue #6165 — one admin-creation path. Superseded by
 * the Members-tab revoke in src/supra/supraexp/hubs/exphub/security/IaaaAdminPanel.tsx
 * (revokeMembershipApi). Kept functional as a deprecated alias;
 * behavior is unchanged. Frozen — no new consumers.
 */
export async function revokeRoleGrant(membershipId: string, bindingIndex: number): Promise<void> {
  await apiTyped<unknown>(
    platformApiClient.POST("/api/v2/sec/iaaa/role-grants/revoke", {
      body: { membershipId, bindingIndex },
    }),
    "Failed to revoke role grant.",
  );
}

export function fmtRoleGrantTime(ms: number): string {
  try {
    return new Date(ms).toLocaleString();
  } catch {
    return String(ms);
  }
}

/**
 * Client for the service-token admin endpoints (issue #2681):
 * GET/POST /api/v2/sec/admin/service-user/tokens,
 * POST /api/v2/sec/admin/service-user/tokens/rotate,
 * POST /api/v2/sec/admin/service-user/tokens/revoke.
 *
 * Service tokens authenticate non-interactive callers as the service
 * identity. The plaintext secret is returned exactly once, by the mint
 * and rotate calls; every other response carries metadata only.
 * All calls go through the typed `createPlatformApiClient` client
 * (#7390 slice 7): the path, body and response are typed against the
 * generated OpenAPI spec.
 */

import { platformApiClient } from "../../../../../client/v2/apiClient";

export type ServiceTokenTier = "platform" | "tenant";

/**
 * Presentation of the single role catalog (ALL_ROLES in
 * src/supra/suprasec/core/authz/authorization.ts) for the token mint form. This is a
 * display list, not a second role system: the server validates every
 * requested role against ALL_ROLES and refuses anything ungrantable.
 * workspace-admin is excluded here because tokens never carry it
 * (no workspace binding exists for them); the server refuses it too.
 */
export const SERVICE_TOKEN_ROLE_OPTIONS = [
  "platform-admin",
  "tenant-admin",
  "store-operator",
  "member",
  "approver",
  "auditor",
] as const;

export interface ServiceTokenInfo {
  id: string;
  label: string;
  /** Non-secret display prefix, e.g. "svc_Ab3dEf7h". */
  prefix: string;
  serviceLogin: string;
  serviceInternalUserId: string;
  tier: ServiceTokenTier;
  tenantId: string | null;
  roles: string[];
  expiresAtMs: number;
  revokedAtMs: number | null;
  createdBy: string;
  /** #6164 (F7) — minter login resolved server-side, null when no alias exists. */
  createdByLogin?: string | null;
  createdAtMs: number;
  lastUsedAtMs: number | null;
}

export interface MintServiceTokenInput {
  label: string;
  tier: ServiceTokenTier;
  tenantId?: string;
  roles: string[];
  expiresAtMs: number;
}

/**
 * #7390 slice 7 — typed-call helper: the request goes through
 * `createPlatformApiClient`; a failure throws the service's error
 * message, or `Request failed (<status>)` when the body carries none.
 * The call's `data` is widened to `unknown` (the slice-6 precedent):
 * the generated response types carry optional fields the local view
 * types require, so the helpers validate the shape themselves.
 */
async function apiTyped<T>(
  call: Promise<{ data?: unknown; error?: unknown; response: Response }>,
): Promise<T> {
  const { data, error, response } = await call;
  if (!response.ok) {
    const body = error as { error?: string } | undefined;
    throw new Error(body?.error || `Request failed (${response.status})`);
  }
  return (data ?? {}) as T;
}

export async function fetchServiceTokens(): Promise<ServiceTokenInfo[]> {
  const data = await apiTyped<{ tokens: ServiceTokenInfo[] }>(
    platformApiClient.GET("/api/v2/sec/admin/service-user/tokens"),
  );
  // Shape guard (issue #71): never hand the renderer a non-array.
  return Array.isArray(data?.tokens) ? data.tokens : [];
}

export async function mintServiceToken(
  input: MintServiceTokenInput,
): Promise<{ token: ServiceTokenInfo; secret: string }> {
  return apiTyped<{ token: ServiceTokenInfo; secret: string }>(
    platformApiClient.POST("/api/v2/sec/admin/service-user/tokens", { body: input }),
  );
}

export async function rotateServiceToken(
  tokenId: string,
  expiresAtMs: number,
): Promise<{ token: ServiceTokenInfo; secret: string }> {
  return apiTyped<{ token: ServiceTokenInfo; secret: string }>(
    platformApiClient.POST("/api/v2/sec/admin/service-user/tokens/rotate", {
      body: { tokenId, expiresAtMs },
    }),
  );
}

export async function revokeServiceToken(tokenId: string): Promise<void> {
  await apiTyped<{ ok: boolean }>(
    platformApiClient.POST("/api/v2/sec/admin/service-user/tokens/revoke", {
      body: { tokenId },
    }),
  );
}

/** "2026-10-20 · 14:32" style timestamp; "Never" for unused tokens. */
export function fmtServiceTokenTime(ms: number | null): string {
  if (!ms) return "Never";
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

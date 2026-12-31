/**
 * Client for the service-user administration routes (#2331 slice 1,
 * UI slice #2501): status read + platform-tier provision, plus the
 * service-login E*TRADE authorization client (#4988): start (returns
 * the E*TRADE authorize URL), verifier-PIN completion, token revoke.
 *
 * All calls go through the typed `createPlatformApiClient` client
 * (#7390 slice 7): the path, body and response are typed against the
 * generated OpenAPI spec. The provision 202 branch is kept as a guard
 * for the #3309 async receipt contract — the handler is synchronous
 * today and never answers 202 (verified from
 * src/supra/suprasec/doors/serviceUser.ts), and the typed client
 * does not poll: a 202 receipt is read from `response.status` and
 * returned as queued-not-done, never hidden. The server is the gate:
 * a 401 means not signed in, a 403 means the caller is not a
 * platform admin, and this module never decides authorization.
 */
import { platformApiClient } from "../../../../../client/v2/apiClient";

export interface ServiceUserPlatformStatus {
  membershipId: string;
  roles: string[];
}

/**
 * Issue #4988 — the provisioning checklist (#1764) as the status
 * route reports it. The client renders it read-only; the token
 * item is presence only (never a value).
 */
export interface ProvisioningChecklistItem {
  id: string;
  label: string;
  status: "pass" | "fail" | "unknown";
  detail?: string;
}

export interface ProvisioningChecklist {
  complete: boolean;
  checklist: ProvisioningChecklistItem[];
  ownerActions: string[];
}

export interface ServiceUserStatus {
  serviceUser: string;
  serviceInternalUserId: string;
  platform: ServiceUserPlatformStatus | null;
  tenants: string[];
  provisioning?: ProvisioningChecklist;
}

/** Error carrying the HTTP status, so the UI can render 401/403/202 distinctly. */
export class ServiceUserApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ServiceUserApiError";
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPlatformStatus(value: unknown): value is ServiceUserPlatformStatus {
  return (
    isRecord(value) &&
    typeof value.membershipId === "string" &&
    Array.isArray(value.roles) &&
    value.roles.every((r) => typeof r === "string")
  );
}

function isProvisioningChecklist(value: unknown): value is ProvisioningChecklist {
  if (!isRecord(value)) return false;
  if (typeof value.complete !== "boolean") return false;
  if (
    !Array.isArray(value.checklist) ||
    !value.checklist.every(
      (item) =>
        isRecord(item) &&
        typeof item.id === "string" &&
        typeof item.label === "string" &&
        (item.status === "pass" || item.status === "fail" || item.status === "unknown"),
    )
  ) {
    return false;
  }
  if (
    !Array.isArray(value.ownerActions) ||
    !value.ownerActions.every((a) => typeof a === "string")
  ) {
    return false;
  }
  return true;
}

/** Shape guard: true only for a well-formed status payload. */
export function isServiceUserStatus(value: unknown): value is ServiceUserStatus {
  if (!isRecord(value)) return false;
  if (typeof value.serviceUser !== "string") return false;
  if (typeof value.serviceInternalUserId !== "string") return false;
  if (value.platform !== null && !isPlatformStatus(value.platform)) return false;
  if (!Array.isArray(value.tenants) || !value.tenants.every((t) => typeof t === "string")) {
    return false;
  }
  if (value.provisioning !== undefined && !isProvisioningChecklist(value.provisioning)) {
    return false;
  }
  return true;
}

function errorMessage(error: unknown, status: number): string {
  return typeof (error as { error?: unknown } | undefined)?.error === "string"
    ? (error as { error: string }).error
    : `Request failed (${status})`;
}

/** Fetch the status; throws ServiceUserApiError with the HTTP status on failure. */
export async function fetchServiceUserStatus(): Promise<ServiceUserStatus> {
  let result: { data?: unknown; error?: unknown; response: Response };
  try {
    result = await platformApiClient.GET("/api/v2/sec/admin/service-user/status");
  } catch {
    throw new ServiceUserApiError(0, "Failed to reach the server.");
  }
  const { data, error, response: resp } = result;
  if (!resp.ok) throw new ServiceUserApiError(resp.status, errorMessage(error, resp.status));
  if (!isServiceUserStatus(data)) {
    throw new ServiceUserApiError(resp.status, "Unexpected service-user status response.");
  }
  return data;
}

export type ProvisionOutcome =
  | { kind: "provisioned"; membershipId: string }
  | { kind: "alreadyProvisioned"; membershipId: string }
  | { kind: "queued"; jobId?: string };

/**
 * Issue #4988 — start the service-login E*TRADE authorization.
 * Returns the E*TRADE authorize URL the owner opens in a new tab
 * (logging in at E*TRADE as the service login); E*TRADE then shows
 * a verifier PIN, completed via completeServiceEtradeAuth. The
 * server is the gate, and a 401 means not signed in, a 403 means
 * not a platform admin, a stale step-up session, or a PDP denial —
 * all surfaced, never silently retried.
 */
export async function startServiceEtradeAuth(): Promise<{
  authorizeUrl: string;
  serviceUser: string;
}> {
  let result: { data?: unknown; error?: unknown; response: Response };
  try {
    result = await platformApiClient.POST("/api/v2/sec/admin/service-user/etrade/start", {});
  } catch {
    throw new ServiceUserApiError(0, "Failed to reach the server.");
  }
  const { data, error, response: resp } = result;
  if (!resp.ok) throw new ServiceUserApiError(resp.status, errorMessage(error, resp.status));
  const body = (data ?? {}) as Record<string, unknown>;
  if (typeof body.authorizeUrl !== "string" || typeof body.serviceUser !== "string") {
    throw new ServiceUserApiError(resp.status, "Unexpected authorization response.");
  }
  return { authorizeUrl: body.authorizeUrl, serviceUser: body.serviceUser };
}

/** Complete the service-login authorization with the E*TRADE verifier PIN. */
export async function completeServiceEtradeAuth(verifier: string): Promise<void> {
  let result: { data?: unknown; error?: unknown; response: Response };
  try {
    result = await platformApiClient.POST("/api/v2/sec/admin/service-user/etrade/verifier", {
      body: { verifier },
    });
  } catch {
    throw new ServiceUserApiError(0, "Failed to reach the server.");
  }
  const { data, error, response: resp } = result;
  if (!resp.ok) throw new ServiceUserApiError(resp.status, errorMessage(error, resp.status));
  if ((data as { ok?: unknown } | undefined)?.ok !== true) {
    throw new ServiceUserApiError(resp.status, "Unexpected authorization response.");
  }
}

/** Revoke the service login's stored E*TRADE token (owner's token untouched). */
export async function revokeServiceEtradeToken(): Promise<boolean> {
  let result: { data?: unknown; error?: unknown; response: Response };
  try {
    result = await platformApiClient.POST("/api/v2/sec/admin/service-user/etrade/revoke", {});
  } catch {
    throw new ServiceUserApiError(0, "Failed to reach the server.");
  }
  const { data, error, response: resp } = result;
  if (!resp.ok) throw new ServiceUserApiError(resp.status, errorMessage(error, resp.status));
  const body = (data ?? {}) as Record<string, unknown>;
  if (body.ok !== true) {
    throw new ServiceUserApiError(resp.status, "Unexpected revocation response.");
  }
  return body.deleted === true;
}

/**
 * Provision the platform tier. The 202 outcome is returned, never
 * thrown: a queued provision is not done, and the caller renders
 * queued-not-done guidance instead of success. Only a later status
 * read showing the platform tier provisioned counts as done. (The
 * handler is synchronous today and never answers 202 — verified
 * from src/supra/suprasec/doors/serviceUser.ts — so the 202
 * branch is a guard for the #3309 async receipt contract, not a
 * live path.)
 */
export async function provisionPlatformTier(): Promise<ProvisionOutcome> {
  let result: { data?: unknown; error?: unknown; response: Response };
  try {
    result = await platformApiClient.POST("/api/v2/sec/admin/service-user/provision", {
      body: { tier: "platform" },
    });
  } catch {
    throw new ServiceUserApiError(0, "Failed to reach the server.");
  }
  const { data, error, response: resp } = result;
  const body = (data ?? {}) as Record<string, unknown>;
  if (resp.status === 202) {
    return {
      kind: "queued",
      jobId: typeof body.jobId === "string" ? body.jobId : undefined,
    };
  }
  if (!resp.ok) throw new ServiceUserApiError(resp.status, errorMessage(error, resp.status));
  if (body.ok !== true) {
    throw new ServiceUserApiError(resp.status, "Unexpected provision response.");
  }
  const membershipId = typeof body.membershipId === "string" ? body.membershipId : "";
  return body.alreadyProvisioned === true
    ? { kind: "alreadyProvisioned", membershipId }
    : { kind: "provisioned", membershipId };
}

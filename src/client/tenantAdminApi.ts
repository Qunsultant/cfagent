/**
 * Client for the tenant administration endpoints (issue #2221):
 * GET/POST /api/platform-tenants, GET /api/platform-tenants/:id,
 * PATCH /api/platform-tenants/:id/settings.
 *
 * Operator-only: a 403 here means the server refused (the caller
 * is not a store operator), never a client bug. Memberships are
 * NOT fetched here — the panel reads them from the existing IAAA
 * read path (fetchMemberships in iaaaAdminApi.ts) and filters by
 * tenant, so no IAAA state is ever written from this surface.
 *
 * All calls go through the typed platform client (#7390 slice 3).
 *
 * Every call opts into a per-request bound (issue #4513): a
 * request that never returns surfaces ApiFetchTimeoutError
 * instead of leaving the panel spinning forever. The bound
 * changes nothing for other callers, which do not opt in.
 * The typed client takes the bound as an AbortSignal; the
 * wrapper below translates the abort back into
 * ApiFetchTimeoutError so the panel's isApiFetchTimeoutError
 * check keeps working.
 */
import { ApiFetchTimeoutError } from "./apiFetch";
import { PLATFORM_TENANTS_BASE } from "../data/platformUrlCatalog";
import { platformApiClient } from "./v2/apiClient";

/**
 * Per-request bound for tenant administration calls (issue
 * #4513). 30 seconds is far above a healthy round trip and
 * short enough that an operator is never left staring at a
 * spinner. The bound is per fetch (see ApiFetchOptions);
 * the panel translates a timeout into a plain retry message.
 */
export const TENANT_ADMIN_REQUEST_TIMEOUT_MS = 30_000;

export interface TenantSettingsView {
  tenantId: string;
  adsEnabled: boolean;
  autoRefreshEnabled: boolean;
  autoRefreshIntervalS: number;
  dataProviderId: string;
  brokerId: string;
  /**
   * Issue #5423 (#3515 S4): per-step timeout for the MAS turn
   * loop, in milliseconds. Null = UNCONFIGURED — turns for the
   * tenant refuse (named refusal) instead of running unbounded.
   * The server always returns the field (null when unconfigured).
   */
  turnStepTimeoutMs: number | null;
  /**
   * Issue #5425 (#3515 S5): uptime target ratio for the API
   * uptime SLO. Null = UNCONFIGURED — the SLO reports
   * "unconfigured" and claims no compliance. The server always
   * returns the field (null when unconfigured).
   */
  sloUptimeTargetRatio: number | null;
  /**
   * Issue #5425 (#3515 S5): P95 API latency max, in
   * milliseconds. Null = UNCONFIGURED. The server always returns
   * the field (null when unconfigured).
   */
  sloP95LatencyMaxMs: number | null;
}

export interface TenantListRow extends TenantSettingsView {
  memberCount: number;
}

export interface TenantAccountMember {
  userId: string;
  hasAccount: boolean;
  tenantId: string | null;
  tier: string;
  creditsUSD: number;
  includedRuns: number;
}

export interface TenantDetail extends TenantSettingsView {
  members: TenantAccountMember[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSettings(value: unknown): value is TenantSettingsView {
  if (!isRecord(value)) return false;
  return (
    typeof value.tenantId === "string" &&
    typeof value.adsEnabled === "boolean" &&
    typeof value.autoRefreshEnabled === "boolean" &&
    typeof value.autoRefreshIntervalS === "number" &&
    typeof value.dataProviderId === "string" &&
    typeof value.brokerId === "string" &&
    (value.turnStepTimeoutMs === null || typeof value.turnStepTimeoutMs === "number") &&
    (value.sloUptimeTargetRatio === null || typeof value.sloUptimeTargetRatio === "number") &&
    (value.sloP95LatencyMaxMs === null || typeof value.sloP95LatencyMaxMs === "number")
  );
}

/** Run a typed-client call under the per-request bound (#4513). */
async function bounded<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  // An explicit timer, not AbortSignal.timeout: the bound is
  // pinned by tests/tenant_admin_api_timeout_4513.test.ts under
  // fake timers, which do not fire AbortSignal.timeout's internal
  // timer. The abort still rejects the underlying fetch with an
  // AbortError, translated back into ApiFetchTimeoutError below.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TENANT_ADMIN_REQUEST_TIMEOUT_MS);
  try {
    return await fn(controller.signal);
  } catch (err) {
    if (controller.signal.aborted) throw new ApiFetchTimeoutError(TENANT_ADMIN_REQUEST_TIMEOUT_MS);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** Throw the server's error (or the status) for a failed typed-client call. */
function throwForFailure(result: { error: unknown; response: Response }): never {
  const data = result.error as { error?: string } | undefined;
  throw new Error(data?.error || `Request failed (${result.response.status})`);
}

export async function fetchTenants(): Promise<TenantListRow[]> {
  const { data, error, response } = await bounded((signal) =>
    platformApiClient.GET(`${PLATFORM_TENANTS_BASE}`, { signal }),
  );
  if (!response.ok) throwForFailure({ error, response });
  if (!Array.isArray(data?.tenants)) throw new Error("Unexpected tenant list response.");
  return data.tenants.filter(
    (row): row is TenantListRow => isSettings(row) && typeof (row as { memberCount?: unknown }).memberCount === "number",
  );
}

export async function createTenant(tenantId: string): Promise<TenantSettingsView> {
  const { data, error, response } = await bounded((signal) =>
    platformApiClient.POST(`${PLATFORM_TENANTS_BASE}`, { signal, body: { tenantId } }),
  );
  if (!response.ok) throwForFailure({ error, response });
  if (!isSettings(data?.tenant)) throw new Error("Unexpected tenant create response.");
  return data.tenant;
}

export async function fetchTenantDetail(tenantId: string): Promise<TenantDetail> {
  const { data, error, response } = await bounded((signal) =>
    platformApiClient.GET(`${PLATFORM_TENANTS_BASE}/{tenantId}`, {
      signal,
      params: { path: { tenantId } },
    }),
  );
  if (!response.ok) throwForFailure({ error, response });
  if (!isSettings(data?.tenant) || !Array.isArray((data.tenant as { members?: unknown }).members)) {
    throw new Error("Unexpected tenant detail response.");
  }
  return data.tenant as TenantDetail;
}

export interface TenantSettingsPatch {
  adsEnabled?: boolean;
  autoRefresh?: { enabled: boolean; intervalS: number };
  providers?: { dataProviderId: string; brokerId: string };
  /** Issue #5423 (#3515 S4): per-step timeout for the MAS turn loop, in milliseconds (1000–600000). */
  turnStepTimeoutMs?: number;
  /** Issue #5425 (#3515 S5): uptime target ratio for the API uptime SLO (greater than 0, at most 1). */
  sloUptimeTargetRatio?: number;
  /** Issue #5425 (#3515 S5): P95 API latency max, in milliseconds (1–600000). */
  sloP95LatencyMaxMs?: number;
}

export async function updateTenantSettings(
  tenantId: string,
  patch: TenantSettingsPatch,
): Promise<TenantSettingsView> {
  const { data, error, response } = await bounded((signal) =>
    platformApiClient.PATCH(`${PLATFORM_TENANTS_BASE}/{tenantId}/settings`, {
      signal,
      params: { path: { tenantId } },
      body: patch,
    }),
  );
  if (!response.ok) throwForFailure({ error, response });
  if (!isSettings(data?.tenant)) throw new Error("Unexpected tenant settings response.");
  return data.tenant;
}

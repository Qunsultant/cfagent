/**
 * Issue #5160 — client for the IAAA Admin "Identity profile"
 * section: the IDP profile config (attribute set + retention) and
 * the admin identity lookup.
 *
 * All calls go through the typed `createPlatformApiClient` client
 * (#7390 slice 7): the path, body and response are typed against the
 * generated OpenAPI spec. This module never decides authorization —
 * the routes are server-gated (platform-admin for the config, admin
 * for the lookup) and a 403 here means the server refused, never a
 * client bug. Values are never logged; the lookup returns ids +
 * tenant + source only.
 */
import { platformApiClient } from "../../../../../client/v2/apiClient";

/** The IDP profile config, as the config route returns it. */
export interface IdpProfileConfigView {
  storeAll: boolean;
  excludedAttributes: string[];
  retentionDays: number;
}

/** One identity matching an attribute lookup. */
export interface IdpProfileLookupMatch {
  internalUserId: string;
  tenantId: string;
  source: string;
}

export interface IdpProfileLookupResult {
  matches: IdpProfileLookupMatch[];
  ambiguous: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseConfig(value: unknown): IdpProfileConfigView {
  if (!isRecord(value)) throw new Error("Invalid identity profile config.");
  if (typeof value.storeAll !== "boolean") throw new Error("Invalid identity profile config.");
  if (
    !Array.isArray(value.excludedAttributes) ||
    !value.excludedAttributes.every((s) => typeof s === "string")
  ) {
    throw new Error("Invalid identity profile config.");
  }
  if (typeof value.retentionDays !== "number" || !Number.isInteger(value.retentionDays)) {
    throw new Error("Invalid identity profile config.");
  }
  return {
    storeAll: value.storeAll,
    excludedAttributes: [...value.excludedAttributes],
    retentionDays: value.retentionDays,
  };
}

/** Read the effective IDP profile config (platform-admin only). */
export async function fetchIdpProfileConfig(): Promise<IdpProfileConfigView> {
  const { data, error, response } = await platformApiClient.GET(
    "/api/v2/sec/iaaa/identity-profile/config",
  );
  if (!response.ok) {
    const body = error as { error?: unknown } | undefined;
    throw new Error(
      typeof body?.error === "string" && body.error
        ? body.error
        : "Failed to load the identity profile config.",
    );
  }
  return parseConfig((data as { config?: unknown } | undefined)?.config);
}

/** Write the IDP profile config (platform-admin only, audited server-side). */
export async function saveIdpProfileConfig(
  config: IdpProfileConfigView,
): Promise<IdpProfileConfigView> {
  const { data, error, response } = await platformApiClient.POST(
    "/api/v2/sec/iaaa/identity-profile/config",
    // Spread: the generated body type carries an index signature an
    // interface is not assignable to; the spread is a fresh object
    // literal with the same fields.
    { body: { ...config } },
  );
  if (!response.ok) {
    const body = error as { error?: unknown } | undefined;
    throw new Error(
      typeof body?.error === "string" && body.error
        ? body.error
        : "Failed to save the identity profile config.",
    );
  }
  return parseConfig((data as { config?: unknown } | undefined)?.config);
}

/**
 * Exact-match lookup by a stored IDP attribute (admin-gated,
 * tenant-scoped server-side). Returns ALL matches in scope —
 * never a silent winner; ambiguous=true means the caller must
 * not pick one.
 */
export async function lookupIdentityByAttribute(
  attribute: string,
  value: string,
  tenantId?: string | null,
): Promise<IdpProfileLookupResult> {
  const { data, error, response } = await platformApiClient.GET("/api/v2/sec/iaaa/identity/lookup", {
    params: {
      query: tenantId
        ? { attribute, value, tenantId }
        : { attribute, value },
    },
  });
  if (!response.ok) {
    const body = error as { error?: unknown } | undefined;
    throw new Error(
      typeof body?.error === "string" && body.error
        ? body.error
        : "Identity lookup failed.",
    );
  }
  const body = (data ?? {}) as Record<string, unknown>;
  const matches = Array.isArray(body.matches)
    ? body.matches.filter(
        (m): m is IdpProfileLookupMatch =>
          isRecord(m) &&
          typeof m.internalUserId === "string" &&
          typeof m.tenantId === "string" &&
          typeof m.source === "string",
      )
    : [];
  return { matches, ambiguous: body.ambiguous === true };
}

// superseded-by: src/services/tenantProviders.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * Per-tenant data-provider / broker selection (slice 1 of the
 * provider/broker agnosticism programme; design in
 * workspace/provider-broker-agnostic/design.md).
 *
 * Two independent selections, stored per-tenant in D1
 * agent_tenant_settings (migration 0027), server-resolved via
 * resolveIaaaTenant, never from a client value:
 *   dataProviderId: one of DATA_PROVIDER_IDS (etrade, public,
 *     yahoo, nasdaq, alpaca)
 *   brokerId: "etrade" | "alpaca" | "public" — the brokers with a
 *     route implementation in this build (public since #3990).
 * Defaults are alpaca (data provider, #3990) / the platform default
 * broker (DEFAULT_TENANT_PROVIDERS.brokerId, commercialPorts.ts)
 * — issue #3812, owner rule on #3451; issue #3937 (user decision
 * 2026-11-10) makes that ONE default global: every surface resolves
 * the selected broker the same way, and a store failure fails open
 * to the platform default broker for broker-handler reads
 * (a store outage must not take down the surface that worked
 * before); the settings route itself fails closed with 503 when
 * unbound, following the auto-refresh route.
 * No silent fallback: a caller that needs a capability a
 * selected provider/broker does not declare must report the
 * coded unavailable outcome, never substitute E*TRADE.
 */
import { DATA_PROVIDER_IDS, isStockScreenProvider, type StockScreenProvider } from "../trading";
// Issue #4431 (S5/N3): the trading barrel, NOT a definition module —
// the #290 trading boundary forbids modules outside src/trading from
// importing a trading-internal path. Route tests that mock the barrel
// re-export the real guard + ids (see the #4431 notes in the two
// market-data route test mocks).
import type { TenantProviders } from "../data/commercialPorts";
import { DEFAULT_TENANT_PROVIDERS } from "../data/commercialPorts";
import { codedMessage } from "../outcomes/outcomeAspects";
import {
  SCREENER_DATA_MODES,
  type ScreenerDataModeId,
} from "../supra/suprareg/catalogue/modes";
import { PROVIDER_DEFINITIONS, BROKER_DEFINITIONS, type ExecutionBrokerId } from "../supra/supratap/seeds/providers";
import { vocabularyDefaults } from "../supra/supraflo/seeds/vocabulary";

/** #7827 item 1 — selectable brokers DERIVED from the one definition
 * list (execution adapter registered); registered-only brokers stay unselectable. */
export const BROKER_IDS = BROKER_DEFINITIONS.filter(
  (d) => d.executionAdapter,
).map((d) => d.id) as unknown as readonly ExecutionBrokerId[];
export type BrokerId = ExecutionBrokerId;

/**
 * Issue #3751: the ONE provider-identity map — the home of record
 * for how a provider/broker is NAMED in UX text and messages.
 * Display name only (short name / docs URL were deferred by the
 * 2026-11-09 ruling: no consumer exists for them yet). Identity
 * is configuration, not literals: surfaces resolve names from
 * here (server) or from the identity this map produces on the
 * tenant-providers route (client), never from a local copy.
 * The names agree with the registry adapters' `name` fields and
 * BROKER_CATALOG's labels, with ONE documented divergence: the
 * alpaca adapter's registry name is "Alpaca Markets" while the
 * tenant-facing display name is "Alpaca" (both pinned as-is).
 */
export interface ProviderIdentity {
  readonly id: string;
  readonly displayName: string;
}

export const DATA_PROVIDER_IDENTITIES: Readonly<Record<string, ProviderIdentity>> =
  Object.fromEntries(
    PROVIDER_DEFINITIONS.filter((d) => d.adapterBacked).map((d) => [
      d.id, { id: d.id, displayName: d.displayName },
    ]),
  );

export const BROKER_IDENTITIES: Readonly<Record<string, ProviderIdentity>> =
  Object.fromEntries(
    BROKER_DEFINITIONS.filter((d) => d.executionAdapter).map((d) => [
      d.id, { id: d.id, displayName: d.displayName },
    ]),
  );

/** Identity for a data-provider id; undefined for an unknown id (never a guessed brand). */
export function dataProviderIdentity(id: string): ProviderIdentity | undefined {
  return DATA_PROVIDER_IDENTITIES[id];
}

/** Identity for a broker id; undefined for an unknown id (never a guessed brand). */
export function brokerIdentity(id: string): ProviderIdentity | undefined {
  return BROKER_IDENTITIES[id];
}

function displayNamesOf(identities: Readonly<Record<string, ProviderIdentity>>): Record<string, string> {
  const names: Record<string, string> = {};
  for (const identity of Object.values(identities)) names[identity.id] = identity.displayName;
  return names;
}

/** Derived projection of DATA_PROVIDER_IDENTITIES (kept for existing consumers). */
export const DATA_PROVIDER_DISPLAY_NAMES: Record<string, string> = displayNamesOf(DATA_PROVIDER_IDENTITIES);

/** Derived projection of BROKER_IDENTITIES (kept for existing consumers). */
export const BROKER_DISPLAY_NAMES: Record<string, string> = displayNamesOf(BROKER_IDENTITIES);

export function isDataProviderId(value: unknown): value is string {
  return typeof value === "string" && (DATA_PROVIDER_IDS as readonly string[]).includes(value);
}

export function isBrokerId(value: unknown): value is BrokerId {
  return typeof value === "string" && (BROKER_IDS as readonly string[]).includes(value);
}

export function normalizeTenantProviders(input: {
  dataProviderId?: unknown;
  brokerId?: unknown;
}): TenantProviders | null {
  if (!isDataProviderId(input.dataProviderId) || !isBrokerId(input.brokerId)) return null;
  return { dataProviderId: input.dataProviderId, brokerId: input.brokerId };
}

/** Server-side resolution for route handlers. Never throws. */
export async function resolveTenantProviders(env: unknown): Promise<TenantProviders> {
  try {
    const { createCommercialAdapter } = await import("../data/createCommercialPorts");
    const adapter = createCommercialAdapter(env as { AGENT_DB?: unknown });
    if (!adapter) return { ...DEFAULT_TENANT_PROVIDERS };
    const { resolveIaaaTenant } = await import("@supra/sec");
    const tenantId = resolveIaaaTenant(env as never);
    return await adapter.getTenantProviders(tenantId);
  } catch {
    return { ...DEFAULT_TENANT_PROVIDERS };
  }
}

/**
 * Issue #3812: the PRESENCE-AWARE selection — the stored broker, or the
 * explicit env override, or null when the tenant has selected nothing.
 * Callers that hand the provider to a downstream resolver (the
 * TradingAgent) use this so the downstream default applies to an absent
 * selection, instead of a platform default being forced into a call the
 * caller never made. A read failure is null (not a guessed broker).
 */
export async function resolveTenantBrokerSelection(env: unknown): Promise<BrokerId | null> {
  const envOverride =
    (env as Record<string, unknown> | null | undefined)?.TENANT_BROKER_ID ??
    (env as Record<string, unknown> | null | undefined)?.BROKER_ID;
  if (isBrokerId(envOverride)) return envOverride;
  try {
    const { createCommercialAdapter } = await import("../data/createCommercialPorts");
    const adapter = createCommercialAdapter(env as { AGENT_DB?: unknown });
    if (!adapter) return null;
    const { resolveIaaaTenant } = await import("@supra/sec");
    const stored = await adapter.getTenantBrokerSelection(resolveIaaaTenant(env as never));
    return isBrokerId(stored) ? stored : null;
  } catch {
    return null;
  }
}

/**
 * The concrete broker for any surface that needs one. Issue #3937
 * (user decision 2026-11-10) makes the platform default GLOBAL:
 * there is ONE "no selection" default — the platform default broker
 * (alpaca, in paper mode per #3451/#3857) — and every surface
 * (neutral routes, legacy E*TRADE surfaces, email, Slack, voice,
 * the E*TRADE options routes, the copilot resolver, the panels)
 * resolves the selected broker through this function, so they can
 * never disagree about which broker is selected again. A stored
 * selection always wins; an env override wins over the store
 * (resolveTenantBrokerSelection). This replaces the pre-#3937 legacy
 * etrade fallback (#3812), which kept TWO defaults deliberately so
 * legacy surfaces would not start calling Alpaca without a
 * credential. That rationale is answered by the named refusal: a
 * broker without a credential fails loudly with a coded outcome
 * (FAILURE_BROKER_UNAVAILABLE / the adapter's credential error),
 * never by substituting another broker's data. A read failure is
 * also the platform default: these surfaces already fail loudly
 * when the broker is unreachable.
 */
export async function resolveTenantBroker(env: unknown): Promise<BrokerId> {
  const stored = await resolveTenantBrokerSelection(env);
  // The default is declared as a plain string (TenantProviders is built
  // from DB rows), so the same guard as the stored selection applies:
  // a default that is not a known broker id falls back to the platform default.
  const fallback = DEFAULT_TENANT_PROVIDERS.brokerId;
  return stored ?? (isBrokerId(fallback) ? fallback : (vocabularyDefaults().broker as BrokerId));
}

/**
 * Issue #2373 (S1b, F9) — the PRESENCE-AWARE data-provider
 * selection: the stored dataProviderId, or null when the tenant
 * has selected nothing. Mirror of resolveTenantBrokerSelection
 * (env override first, then the store, never a default): the
 * paid seam's provider-mismatch refusal must not refuse an
 * unconfigured tenant, so it reads through here — not through
 * resolveTenantProviders, whose absent-row default would read
 * as a selection. A read failure is null (not a guessed
 * provider).
 */
export async function resolveTenantDataProviderSelection(env: unknown): Promise<string | null> {
  const envOverride =
    (env as Record<string, unknown> | null | undefined)?.TENANT_DATA_PROVIDER_ID ??
    (env as Record<string, unknown> | null | undefined)?.DATA_PROVIDER_ID;
  if (isDataProviderId(envOverride)) return envOverride;
  try {
    const { createCommercialAdapter } = await import("../data/createCommercialPorts");
    const adapter = createCommercialAdapter(env as { AGENT_DB?: unknown });
    if (!adapter) return null;
    const { resolveIaaaTenant } = await import("@supra/sec");
    const stored = await adapter.getTenantDataProviderSelection(resolveIaaaTenant(env as never));
    return isDataProviderId(stored) ? stored : null;
  } catch {
    return null;
  }
}

/** Coded response for a broker surface the selected broker does not
 * implement. Never an E*TRADE error, never a silent fallback.
 * Issue #4430 (S1a): the body carries `error` with the same coded
 * message as `message` — the client reads `error`, and without it
 * the real reason was dropped for the generic 409 text. */
export function brokerUnavailableResponse(brokerId: string): Response {
  const message = codedMessage("FAILURE_BROKER_UNAVAILABLE");
  return Response.json(
    { code: "FAILURE_BROKER_UNAVAILABLE", error: message, message, retryable: false, selectedBroker: brokerId },
    { status: 409 },
  );
}

/** Issue #2373 (S1b, F9) — coded response for a paid-seam run whose
 * route-implied data provider differs from the tenant's stored
 * data-provider selection. Same shape as the broker-gate 409
 * (code + `error` carrying the coded message, so the client
 * never drops the reason): the run is refused, no fallback
 * provider is used, and nothing was started. */
export function providerMismatchResponse(requestedProvider: string, selectedProvider: string): Response {
  const message = codedMessage("FAILURE_PROVIDER_MISMATCH");
  return Response.json(
    {
      code: "FAILURE_PROVIDER_MISMATCH",
      error: message,
      message,
      retryable: false,
      requestedProvider,
      selectedProvider,
    },
    { status: 409 },
  );
}

/** Issue #3460 slice 3: the broker gate's named refusal when the
 * tenant broker selection cannot be read at all (no store bound, or
 * the store read failed). The gate cannot verify the tenant's broker,
 * so it fails closed with 503 instead of failing open to E*TRADE. */
export function brokerStoreUnavailableResponse(): Response {
  return Response.json(
    {
      code: "FAILURE_BROKER_STORE_UNAVAILABLE",
      message:
        "Broker selection store unavailable: the broker gate cannot verify the tenant's broker. Retry later; nothing was served from a default broker.",
      retryable: false,
    },
    { status: 503 },
  );
}

/** Issue #4431 (S5/N3) — coded response for a tenant with no broker
 * selection stored at all. The gate refuses with 409 instead of
 * passing the run through to the E*TRADE surface. The code is the
 * issue-literal `NO_BROKER_CONFIGURED`, deliberately NOT a catalog
 * code: catalog keys must match `^(SUCCESS|FAILURE)_[A-Z_]+$`, so
 * this response carries a literal message like
 * brokerStoreUnavailableResponse does, and no catalog entry is added.
 * The #3460 S0–S12 slice programme owns the rest of that menu; this
 * slice only refuses here, it does not duplicate that programme's
 * planning. */
export function noBrokerConfiguredResponse(): Response {
  const message =
    "No broker is configured for this tenant. Choose a broker in Settings — nothing was served from a default broker.";
  return Response.json(
    { code: "NO_BROKER_CONFIGURED", error: message, message, retryable: false },
    { status: 409 },
  );
}

/** Issue #4431 (S5/N3) — coded response for a manual run whose body
 * brokerId differs from the tenant-resolved broker. Same shape as
 * providerMismatchResponse (code + `error` carrying the message, so
 * the client never drops the reason): the run is refused, no
 * fallback broker is used, and nothing was started. Literal message,
 * no catalog entry — see noBrokerConfiguredResponse. */
export function brokerMismatchResponse(requestedBroker: string, selectedBroker: string): Response {
  const message =
    "The run broker does not match the tenant's selected broker. Change the broker selection in Settings.";
  return Response.json(
    {
      code: "FAILURE_BROKER_MISMATCH",
      error: message,
      message,
      retryable: false,
      requestedBroker,
      selectedBroker,
    },
    { status: 409 },
  );
}

/** Issue #4431 (S5/N3): the tenant's EFFECTIVE providers read through
 * the PRESENCE-AWARE seam (resolveTenantDataProviderSelection /
 * resolveTenantBrokerSelection) with the platform default applied
 * when nothing is stored — the same seam the paid seam (F9 #2373)
 * and the broker gate read, so a mocked store and production agree
 * on the stored row. Unlike resolveTenantProviders (which reads the
 * row through getTenantProviders), this is the seam the manual
 * routes' callers mock; the stored values are the same row.
 * Never throws: a read failure reads as unconfigured (defaults). */
export async function resolveEffectiveTenantProviders(env: unknown): Promise<TenantProviders> {
  const [storedDataProvider, storedBroker] = await Promise.all([
    resolveTenantDataProviderSelection(env),
    resolveTenantBrokerSelection(env),
  ]);
  return {
    dataProviderId: storedDataProvider ?? DEFAULT_TENANT_PROVIDERS.dataProviderId,
    brokerId: storedBroker ?? DEFAULT_TENANT_PROVIDERS.brokerId,
  };
}

/** Issue #4431 (S5/N3): the provider a provider-less engine entry
 * runs with — the tenant's EFFECTIVE data-provider selection
 * (stored selection, or the platform default alpaca when no row
 * is stored), when it names a stock-screen provider. Null when
 * the selection is not a screen provider (notably `nasdaq`):
 * the caller leaves the provider absent and the planner refuses
 * with FAILURE_NO_SCREENING_PROVIDER instead of screening
 * another provider's data. Never a per-route guess. */
export async function resolveScreenProviderForRun(env: unknown): Promise<StockScreenProvider | null> {
  const providers = await resolveEffectiveTenantProviders(env);
  return isStockScreenProvider(providers.dataProviderId) ? providers.dataProviderId : null;
}

/** #7838 follow-on (owner 2026-12-18): screener data modes, defined
 * once in the SupraReg catalogue (catalogue/modes.ts
 * SCREENER_DATA_MODES, #8016). Absent mode: the explicit provider
 * option, else the tenant-resolved provider. */
export type ScreenerDataMode = ScreenerDataModeId;

export async function resolveManualScreenProviders(
  env: unknown,
  claimed: { providerId?: unknown; brokerId?: unknown; dataMode?: unknown },
): Promise<
  | {
      ok: true;
      providers: TenantProviders;
      provider: StockScreenProvider;
      dataMode: ScreenerDataMode | null;
      brokerInvolved: boolean;
    }
  | { ok: false; response: Response }
> {
  const providers = await resolveEffectiveTenantProviders(env);
  const dataMode: ScreenerDataMode | null = SCREENER_DATA_MODES.some(
    (mode) => mode.id === claimed.dataMode,
  )
    ? (claimed.dataMode as ScreenerDataMode)
    : null;
  if (claimed.dataMode !== undefined && claimed.dataMode !== "" && dataMode === null) {
    return { ok: false, response: providerMismatchResponse(String(claimed.dataMode), providers.dataProviderId) };
  }
  // Explicit per-run provider OPTION (owner: Yahoo selectable, not
  // forced): a valid stock-screen provider claim wins over the
  // tenant default for this run; an unknown claim refuses by name.
  let provider: StockScreenProvider | null = null;
  if (dataMode !== null) {
    provider = "yahoo";
  } else if (typeof claimed.providerId === "string" && claimed.providerId !== "") {
    if (!isStockScreenProvider(claimed.providerId)) {
      return { ok: false, response: providerMismatchResponse(claimed.providerId, providers.dataProviderId) };
    }
    provider = claimed.providerId;
  }
  const brokerInvolved = dataMode !== "yahoo-only";
  if (
    brokerInvolved &&
    typeof claimed.brokerId === "string" &&
    claimed.brokerId !== "" &&
    claimed.brokerId !== providers.brokerId
  ) {
    return { ok: false, response: brokerMismatchResponse(claimed.brokerId, providers.brokerId) };
  }
  if (provider === null) {
    if (!isStockScreenProvider(providers.dataProviderId)) {
      const message = codedMessage("FAILURE_NO_SCREENING_PROVIDER");
      return {
        ok: false,
        response: Response.json(
          { code: "FAILURE_NO_SCREENING_PROVIDER", error: message, message, retryable: false },
          { status: 409 },
        ),
      };
    }
    provider = providers.dataProviderId;
  }
  return {
    ok: true,
    providers: { ...providers, dataProviderId: provider },
    provider,
    dataMode,
    brokerInvolved,
  };
}

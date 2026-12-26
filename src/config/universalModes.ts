/**
 * Phase 5 (#6983) — the mode sections of UniversalEnvContext.
 *
 * One resolved section per mode-switch family (the 17 true families from
 * the #6983 survey). A section is the family's switches resolved WITHOUT a
 * run level: the run value is per-request, so a boundary cannot know it.
 * Handlers that need a run level reconstruct the level set from a section
 * outcome with `levelsFromOutcome` (modeSwitch.ts) and call the same
 * family resolver with their own legacy — the resolved value is then
 * identical to resolving directly, because the walk is deterministic.
 *
 * Section-default builtins — the builtin a section uses when every level
 * is blank. Chosen per switch from the family's pinned tests and the
 * REST-surface legacies; the builtin only matters when every level is
 * blank, and handlers reading through `levelsFromOutcome` re-apply their
 * own legacy, so a section builtin NEVER changes a handler's answer.
 * The one-builtin-per-switch reconciliation (some surfaces read a
 * different legacy for the same switch — marketData reads "none" vs
 * "rest", order "trading" vs "market-data") is a follow-up needing an
 * owner ruling; the composer preserves behavior instead of picking a
 * canonical builtin unilaterally.
 *
 * Registry families (chatNlq, screener) resolve through the registry
 * (stored + file layers included) via their family entry points; the
 * composer passes the env record plus the optional identity/reader.
 *
 * OTEL — the section carries the six single-switch resolutions (master,
 * destinations, per-signal exporters, per-domain enabled/level/sampling)
 * from env + file. The runtime-override cache and the five settings
 * compositions stay with the OTEL composition root
 * (`resolveOtelMetricsConfig` et al. in observability/), which remains
 * authoritative for runtime-applied values; the settings sections are
 * NOT in the composer because their env->file mapping lives in that
 * root. The master section applies the OTEL_SDK_DISABLED forcing, so it
 * matches the composition root's effective master.
 *
 * Logging — the composer resolves through the family resolvers, so an
 * invalid env value logs once here (the family module logger) and once
 * again when a handler re-resolves it: the same warn line twice.
 * Accepted: invalid values are misconfigurations, and no resolved VALUE
 * changes. A silent walk would need the ~30 thin per-switch normalizers
 * exported; that is a follow-up, not this slice.
 *
 * `modes` is OPTIONAL on UniversalEnvContext and is populated at the
 * composition boundaries (resolvePlatformContext, the DO route shell,
 * routeRequest) — never inside `resolveUniversalContext`, to avoid a
 * runtime import cycle (this module value-imports the family modules,
 * which value-import environment helpers).
 */

import {
  ADS_REVENUE_SWITCHES,
  levelsForDomain,
  resolveAdsRevenueMode,
  type AdsRevenueDomain,
  type AdsRevenueScopedModes,
  type ResolvedAdsRevenueMode,
} from "./adsRevenueModes";
import {
  AGENTIC_WALLET_MODE_SWITCH,
  PAYMENTS_CONFIRM_MODE_SWITCH,
  PAYMENTS_CREATE_MODE_SWITCH,
  PAYMENTS_TRANSACTIONS_MODE_SWITCH,
  PREMIUM_RESEARCH_MODE_SWITCH,
  PREMIUM_SCREENER_MODE_SWITCH,
  resolvePaymentsSwitchByKey,
  type PaymentsModeValues,
  type PaymentsScopedModes,
  type ResolvedPaymentsSwitch,
} from "./agenticPaymentsModes";
import {
  levelsForApiIngressModeFromScoped,
  resolveApiIngressMode,
  type ApiIngressScopedModes,
  type ResolvedApiIngressMode,
} from "./apiIngressModes";
import {
  HTTP_DELIVERY_MODE_SWITCH,
  JOB_LIST_ENVELOPE_SWITCH,
  levelsForHttpDelivery,
  levelsForJobListEnvelope,
  resolveHttpDeliveryMode,
  resolveJobListEnvelope,
  type HttpDeliveryScopedModes,
  type JobListScopedModes,
  type ResolvedHttpDeliveryMode,
  type ResolvedJobListEnvelope,
} from "../supra/supraflo/core/asyncJobModes";
import {
  resolveChatNlqTurnMode,
  type ChatNlqScopedModes,
  type ResolvedChatNlqMode,
} from "./chatNlqModes";
import {
  ETRADE_DISCOVERY_MODE_SWITCH,
  ETRADE_POSITIONS_MODE_SWITCH,
  ETRADE_PREVIEW_MODE_SWITCH,
  ETRADE_QUOTE_MODE_SWITCH,
  ETRADE_SCAN_MODE_SWITCH,
  ETRADE_STATUS_MODE_SWITCH,
  levelsForEtradeSwitch,
  resolveEtradeDiscoveryMode,
  resolveEtradePositionsMode,
  resolveEtradePreviewMode,
  resolveEtradeQuoteMode,
  resolveEtradeScanMode,
  resolveEtradeStatusMode,
  type EtradeScopedModes,
  type ResolvedEtradeSwitch,
  type UniversalEtradeModes,
} from "./etradeModes";
import {
  GOAL_COMPILE_MODE_SWITCH,
  levelsForGoalCompileSwitch,
  resolveGoalCompileMode,
  type GoalChainScopedModes,
  type GoalCompileMode,
  type ResolvedGoalChainSwitch,
} from "./goalChainModes";
import {
  KNOWLEDGE_MODE_SWITCH,
  MEMORY_READ_MODE_SWITCH,
  levelsForKnowledge,
  levelsForMemory,
  resolveKnowledgeMode,
  resolveMemoryReadMode,
  type KnowledgeScopedModes,
  type MemoryScopedModes,
  type ResolvedKnowledgeMode,
  type ResolvedMemoryReadMode,
} from "./knowledgeMemoryModes";
import {
  ALPACA_ORDER_MODE_SWITCH,
  ALPACA_READS_MODE_SWITCH,
  MARKET_DATA_BARS_MODE_SWITCH,
  MARKET_DATA_FUNDAMENTALS_MODE_SWITCH,
  MARKET_DATA_QUOTE_MODE_SWITCH,
  MARKET_DATA_RESEARCH_MODE_SWITCH,
  MARKET_DATA_SNAPSHOT_MODE_SWITCH,
  levelsForMarketDataSwitch,
  resolveAlpacaOrderMode,
  resolveAlpacaReadsMode,
  resolveMarketDataBarsMode,
  resolveMarketDataFundamentalsMode,
  resolveMarketDataQuoteMode,
  resolveMarketDataResearchMode,
  resolveMarketDataSnapshotMode,
  type AlpacaOrderMode,
  type AlpacaReadsMode,
  type MarketDataBarsMode,
  type MarketDataFundamentalsMode,
  type MarketDataQuoteMode,
  type MarketDataResearchMode,
  type MarketDataScopedModes,
  type MarketDataSnapshotMode,
  type ResolvedMarketDataSwitch,
} from "./marketDataModes";
import { levelsForSwitch, type ScopeLevels } from "./modeSwitch";
import {
  NLQ_MODE_SWITCH,
  levelsForNlq,
  resolveNlqMode,
  type NlqScopedModes,
  type ResolvedNlqMode,
} from "./nlqModes";
import {
  OTEL_DOMAINS,
  OTEL_FILE_CONFIG,
  otelDestinationEnvName,
  otelSdkDisabled,
  resolveOtelDestinationEnabled,
  resolveOtelDomainEnabled,
  resolveOtelDomainLevel,
  resolveOtelDomainSampling,
  resolveOtelMaster,
  resolveOtelSignalExporter,
  type OtelDestination,
  type OtelDomain,
  type OtelSignal,
  type ResolvedOtelDestinationEnabled,
  type ResolvedOtelDomainEnabled,
  type ResolvedOtelDomainLevel,
  type ResolvedOtelDomainSampling,
  type ResolvedOtelMaster,
  type ResolvedOtelSignalExporter,
} from "./otelModes";
import {
  PAYMENTS_FLOW_MODE_SWITCH,
  levelsForPaymentsFlowMode,
  resolvePaymentsFlowModeScoped,
  type PaymentsFlowScopedModes,
  type ResolvedPaymentsFlowModeScoped,
} from "./paymentsFlowModes";
import {
  PRIVACY_DSAR_MODE_SWITCH,
  resolvePrivacyModeScoped,
  type PrivacyDsarScopedModes,
  type ResolvedPrivacyDsarModeScoped,
} from "./privacyModes";
import {
  QUOTE_ALPACA_KEY_MODE_SWITCH,
  QUOTE_ETRADE_UNKNOWN_MODE_SWITCH,
  QUOTE_EXPIRY_MODE_SWITCH,
  QUOTE_FALLBACK_MODE_SWITCH,
  QUOTE_HTTP_PROVIDER_MODE_SWITCH,
  QUOTE_STREAM_PROVENANCE_SWITCH,
  QUOTE_YAHOO_INDICATORS_MODE_SWITCH,
  QUOTE_YAHOO_OPEN_MODE_SWITCH,
  levelsForQuoteSwitch,
  resolveQuoteAlpacaKeyMode,
  resolveQuoteEtradeUnknownMode,
  resolveQuoteExpiryMode,
  resolveQuoteFallbackMode,
  resolveQuoteHttpProviderMode,
  resolveQuoteStreamProvenance,
  resolveQuoteYahooIndicatorsMode,
  resolveQuoteYahooOpenMode,
  type QuoteAlpacaKeyMode,
  type QuoteEtradeUnknownMode,
  type QuoteExpiryMode,
  type QuoteFallbackMode,
  type QuoteHttpProviderMode,
  type QuoteScopedModes,
  type QuoteStreamProvenance,
  type QuoteYahooIndicatorsMode,
  type QuoteYahooOpenMode,
  type ResolvedQuoteSwitch,
} from "./quoteModes";
import {
  AUDIT_WRITE_MODE_SWITCH,
  levelsForAuditWriteMode,
  resolveAuditWriteMode,
  type RestTwinsScopedModes,
  type ResolvedAuditWriteSwitch,
} from "./restTwinsModes";
import {
  SCHEMA_MIGRATION_MODE_SWITCH,
  resolveSchemaMigrationMode,
  type ResolvedSchemaMigrationMode,
  type SchemaMigrationScopedModes,
} from "./schemaMigrationModes";
import {
  resolveScreenerNdGateForHostSync,
  type ResolvedScreenerNdGateForHost,
} from "./screenerModes";
import type { UniversalEnvContext } from "./environment";
import type { CopilotRegistrationId } from "../services/copilotRegistration";

/** The env record a boundary resolves modes from (the Worker env). */
export type UniversalModesEnv = Record<string, unknown> | undefined;

/**
 * Optional session/user carriers the boundary passes in. Every carrier is
 * unpopulated in production today (populated by no production caller yet);
 * the composer honors them exactly as the family resolvers do.
 */
export interface UniversalModesScoped {
  adsRevenue?: AdsRevenueScopedModes;
  agenticPayments?: PaymentsScopedModes;
  apiIngress?: ApiIngressScopedModes;
  asyncJobHttpDelivery?: HttpDeliveryScopedModes;
  asyncJobJobList?: JobListScopedModes;
  chatNlq?: ChatNlqScopedModes;
  etrade?: EtradeScopedModes;
  goalChain?: GoalChainScopedModes;
  knowledge?: KnowledgeScopedModes;
  marketData?: MarketDataScopedModes;
  memory?: MemoryScopedModes;
  nlq?: NlqScopedModes;
  paymentsFlow?: PaymentsFlowScopedModes;
  privacy?: PrivacyDsarScopedModes;
  quote?: QuoteScopedModes;
  restTwins?: RestTwinsScopedModes;
  schemaMigration?: SchemaMigrationScopedModes;
}

/** Optional identity/reader for the registry families (chatNlq, screener). */
export interface UniversalModesIdentity {
  className?: string;
  registrationId?: CopilotRegistrationId;
  readSettingRaw?: (key: string) => string | null;
}

// ---------------------------------------------------------------------------
// Section types — one per family.
// ---------------------------------------------------------------------------

export interface UniversalAgenticPaymentsModes {
  create: ResolvedPaymentsSwitch;
  confirm: ResolvedPaymentsSwitch;
  transactions: ResolvedPaymentsSwitch;
  wallet: ResolvedPaymentsSwitch;
  screener: ResolvedPaymentsSwitch;
  research: ResolvedPaymentsSwitch;
}

export type UniversalAdsRevenueModes = Record<AdsRevenueDomain, ResolvedAdsRevenueMode>;

export interface UniversalApiIngressModes {
  mode: ResolvedApiIngressMode;
}

export interface UniversalAsyncJobModes {
  httpDelivery: ResolvedHttpDeliveryMode;
  jobList: ResolvedJobListEnvelope;
}

export interface UniversalChatNlqModes {
  mode: ResolvedChatNlqMode;
}

export interface UniversalGoalChainModes {
  compile: ResolvedGoalChainSwitch<GoalCompileMode>;
}

export interface UniversalKnowledgeMemoryModes {
  knowledge: ResolvedKnowledgeMode;
  memoryRead: ResolvedMemoryReadMode;
}

export interface UniversalMarketDataModes {
  quote: ResolvedMarketDataSwitch<MarketDataQuoteMode>;
  fundamentals: ResolvedMarketDataSwitch<MarketDataFundamentalsMode>;
  research: ResolvedMarketDataSwitch<MarketDataResearchMode>;
  bars: ResolvedMarketDataSwitch<MarketDataBarsMode>;
  snapshot: ResolvedMarketDataSwitch<MarketDataSnapshotMode>;
  alpacaReads: ResolvedMarketDataSwitch<AlpacaReadsMode>;
  alpacaOrder: ResolvedMarketDataSwitch<AlpacaOrderMode>;
}

export interface UniversalNlqModes {
  mode: ResolvedNlqMode;
}

export interface UniversalOtelDomainModes {
  enabled: ResolvedOtelDomainEnabled;
  level: ResolvedOtelDomainLevel;
  sampling: ResolvedOtelDomainSampling;
}

export interface UniversalOtelModes {
  master: ResolvedOtelMaster;
  destinations: Record<OtelDestination, ResolvedOtelDestinationEnabled>;
  exporters: Record<OtelSignal, ResolvedOtelSignalExporter>;
  domains: Record<OtelDomain, UniversalOtelDomainModes>;
}

export interface UniversalPaymentsFlowModes {
  flow: ResolvedPaymentsFlowModeScoped;
}

export interface UniversalPrivacyModes {
  dsar: ResolvedPrivacyDsarModeScoped;
}

export interface UniversalQuoteModes {
  expiry: ResolvedQuoteSwitch<QuoteExpiryMode>;
  streamProvenance: ResolvedQuoteSwitch<QuoteStreamProvenance>;
  httpProvider: ResolvedQuoteSwitch<QuoteHttpProviderMode>;
  alpacaKey: ResolvedQuoteSwitch<QuoteAlpacaKeyMode>;
  fallback: ResolvedQuoteSwitch<QuoteFallbackMode>;
  etradeUnknown: ResolvedQuoteSwitch<QuoteEtradeUnknownMode>;
  yahooOpen: ResolvedQuoteSwitch<QuoteYahooOpenMode>;
  yahooIndicators: ResolvedQuoteSwitch<QuoteYahooIndicatorsMode>;
}

export interface UniversalRestTwinsModes {
  auditWrite: ResolvedAuditWriteSwitch;
}

export interface UniversalSchemaMigrationModes {
  mode: ResolvedSchemaMigrationMode;
}

export interface UniversalScreenerModes {
  ndGate: ResolvedScreenerNdGateForHost;
}

/** Every family's resolved switches, as carried on UniversalEnvContext. */
export interface UniversalModes {
  adsRevenue: UniversalAdsRevenueModes;
  agenticPayments: UniversalAgenticPaymentsModes;
  apiIngress: UniversalApiIngressModes;
  asyncJob: UniversalAsyncJobModes;
  chatNlq: UniversalChatNlqModes;
  etrade: UniversalEtradeModes;
  goalChain: UniversalGoalChainModes;
  knowledgeMemory: UniversalKnowledgeMemoryModes;
  marketData: UniversalMarketDataModes;
  nlq: UniversalNlqModes;
  otel: UniversalOtelModes;
  paymentsFlow: UniversalPaymentsFlowModes;
  privacy: UniversalPrivacyModes;
  quote: UniversalQuoteModes;
  restTwins: UniversalRestTwinsModes;
  schemaMigration: UniversalSchemaMigrationModes;
  screener: UniversalScreenerModes;
}

// ---------------------------------------------------------------------------
// Section builders. Each builds its family's section by calling the
// family's existing resolvers WITHOUT a run level (run is per-request;
// handlers rebuild it via levelsFromOutcome).
// ---------------------------------------------------------------------------

function buildAdsRevenueSection(
  env: UniversalModesEnv,
  scoped?: AdsRevenueScopedModes,
): UniversalAdsRevenueModes {
  const section = {} as UniversalAdsRevenueModes;
  for (const domain of Object.keys(ADS_REVENUE_SWITCHES) as AdsRevenueDomain[]) {
    section[domain] = resolveAdsRevenueMode(
      levelsForDomain(scoped, domain, undefined, env?.[ADS_REVENUE_SWITCHES[domain]]),
    );
  }
  return section;
}

function buildAgenticPaymentsSection(
  env: UniversalModesEnv,
  scoped?: PaymentsScopedModes,
): UniversalAgenticPaymentsModes {
  const switches: Record<keyof PaymentsModeValues, string> = {
    create: PAYMENTS_CREATE_MODE_SWITCH,
    confirm: PAYMENTS_CONFIRM_MODE_SWITCH,
    transactions: PAYMENTS_TRANSACTIONS_MODE_SWITCH,
    wallet: AGENTIC_WALLET_MODE_SWITCH,
    screener: PREMIUM_SCREENER_MODE_SWITCH,
    research: PREMIUM_RESEARCH_MODE_SWITCH,
  };
  const section = {} as UniversalAgenticPaymentsModes;
  for (const key of Object.keys(switches) as (keyof PaymentsModeValues)[]) {
    section[key] = resolvePaymentsSwitchByKey(
      scoped,
      key,
      undefined,
      env?.[switches[key]],
      // Section default "rest": the public REST default; the family tests
      // pass "rest" as the legacy consistently.
      "rest",
    ).resolved;
  }
  return section;
}

function buildApiIngressSection(
  env: UniversalModesEnv,
  scoped?: ApiIngressScopedModes,
): UniversalApiIngressModes {
  return {
    mode: resolveApiIngressMode(
      levelsForApiIngressModeFromScoped(scoped, undefined, env?.["API_INGRESS_MODE"]),
    ),
  };
}

function buildAsyncJobSection(
  env: UniversalModesEnv,
  scoped?: {
    httpDelivery?: HttpDeliveryScopedModes;
    jobList?: JobListScopedModes;
  },
): UniversalAsyncJobModes {
  return {
    // Section defaults "sync" / "count": the HTTP defaults; the tests
    // pass them as the legacy for the all-blank case.
    httpDelivery: resolveHttpDeliveryMode(
      levelsForHttpDelivery(scoped?.httpDelivery, undefined, env?.[HTTP_DELIVERY_MODE_SWITCH]),
      "sync",
    ),
    jobList: resolveJobListEnvelope(
      levelsForJobListEnvelope(scoped?.jobList, undefined, env?.[JOB_LIST_ENVELOPE_SWITCH]),
      "count",
    ),
  };
}

function buildChatNlqSection(
  env: UniversalModesEnv,
  scoped?: ChatNlqScopedModes,
  identity?: UniversalModesIdentity,
): UniversalChatNlqModes {
  return {
    mode: resolveChatNlqTurnMode({
      env,
      scopedChatNlqModes: scoped,
      className: identity?.className,
      registrationId: identity?.registrationId,
      readSettingRaw: identity?.readSettingRaw,
    }),
  };
}

function buildEtradeSection(
  env: UniversalModesEnv,
  scoped?: EtradeScopedModes,
): UniversalEtradeModes {
  // Section defaults: the REST-surface legacies (scan "screened",
  // preview "broker", the rest "rest").
  return {
    scan: resolveEtradeScanMode(
      levelsForEtradeSwitch(scoped, "scan", undefined, env?.[ETRADE_SCAN_MODE_SWITCH]),
      "screened",
    ),
    quote: resolveEtradeQuoteMode(
      levelsForEtradeSwitch(scoped, "quote", undefined, env?.[ETRADE_QUOTE_MODE_SWITCH]),
      "rest",
    ),
    preview: resolveEtradePreviewMode(
      levelsForEtradeSwitch(scoped, "preview", undefined, env?.[ETRADE_PREVIEW_MODE_SWITCH]),
      "broker",
    ),
    positions: resolveEtradePositionsMode(
      levelsForEtradeSwitch(scoped, "positions", undefined, env?.[ETRADE_POSITIONS_MODE_SWITCH]),
      "rest",
    ),
    status: resolveEtradeStatusMode(
      levelsForEtradeSwitch(scoped, "status", undefined, env?.[ETRADE_STATUS_MODE_SWITCH]),
      "rest",
    ),
    discovery: resolveEtradeDiscoveryMode(
      levelsForEtradeSwitch(scoped, "discovery", undefined, env?.[ETRADE_DISCOVERY_MODE_SWITCH]),
      "rest",
    ),
  };
}

function buildGoalChainSection(
  env: UniversalModesEnv,
  scoped?: GoalChainScopedModes,
): UniversalGoalChainModes {
  return {
    // Section default "auto": pinned by the family test (all-blank).
    compile: resolveGoalCompileMode(
      levelsForGoalCompileSwitch(scoped, undefined, env?.[GOAL_COMPILE_MODE_SWITCH]),
      "auto",
    ),
  };
}

function buildKnowledgeMemorySection(
  env: UniversalModesEnv,
  scoped?: { knowledge?: KnowledgeScopedModes; memory?: MemoryScopedModes },
): UniversalKnowledgeMemoryModes {
  return {
    // Section defaults "search" / "capped": the legacies the family
    // tests pass for the all-blank case.
    knowledge: resolveKnowledgeMode(
      levelsForKnowledge(scoped?.knowledge, undefined, env?.[KNOWLEDGE_MODE_SWITCH]),
      "search",
    ),
    memoryRead: resolveMemoryReadMode(
      levelsForMemory(scoped?.memory, undefined, env?.[MEMORY_READ_MODE_SWITCH]),
      "capped",
    ),
  };
}

function buildMarketDataSection(
  env: UniversalModesEnv,
  scoped?: MarketDataScopedModes,
): UniversalMarketDataModes {
  // Section defaults: "rest" for the read switches (the public REST
  // default); "trading" for the order switch (the /trading default —
  // the /market-data route reads "market-data" instead; see the header
  // note on the one-builtin-per-switch follow-up).
  return {
    quote: resolveMarketDataQuoteMode(
      levelsForMarketDataSwitch(scoped, "quote", undefined, env?.[MARKET_DATA_QUOTE_MODE_SWITCH]),
      "rest",
    ),
    fundamentals: resolveMarketDataFundamentalsMode(
      levelsForMarketDataSwitch(
        scoped,
        "fundamentals",
        undefined,
        env?.[MARKET_DATA_FUNDAMENTALS_MODE_SWITCH],
      ),
      "rest",
    ),
    research: resolveMarketDataResearchMode(
      levelsForMarketDataSwitch(
        scoped,
        "research",
        undefined,
        env?.[MARKET_DATA_RESEARCH_MODE_SWITCH],
      ),
      "rest",
    ),
    bars: resolveMarketDataBarsMode(
      levelsForMarketDataSwitch(scoped, "bars", undefined, env?.[MARKET_DATA_BARS_MODE_SWITCH]),
      "rest",
    ),
    snapshot: resolveMarketDataSnapshotMode(
      levelsForMarketDataSwitch(
        scoped,
        "snapshot",
        undefined,
        env?.[MARKET_DATA_SNAPSHOT_MODE_SWITCH],
      ),
      "rest",
    ),
    alpacaReads: resolveAlpacaReadsMode(
      levelsForMarketDataSwitch(scoped, "reads", undefined, env?.[ALPACA_READS_MODE_SWITCH]),
      "rest",
    ),
    alpacaOrder: resolveAlpacaOrderMode(
      levelsForMarketDataSwitch(scoped, "order", undefined, env?.[ALPACA_ORDER_MODE_SWITCH]),
      "trading",
    ),
  };
}

function buildNlqSection(env: UniversalModesEnv, scoped?: NlqScopedModes): UniversalNlqModes {
  return {
    mode: resolveNlqMode(levelsForNlq(scoped, undefined, env?.[NLQ_MODE_SWITCH])),
  };
}

/** The env-var name for one OTEL domain switch (mirrors otelModes.ts). */
function otelDomainEnvName(domain: OtelDomain, kind: "ENABLED" | "LEVEL" | "SAMPLING"): string {
  return `OTEL_DOMAIN_${domain.toUpperCase().replace(/-/g, "_")}_${kind}`;
}

function buildOtelSection(env: UniversalModesEnv): UniversalOtelModes {
  const otelLevels = (envName: string, fileValue: unknown): ScopeLevels => ({
    run: undefined,
    session: undefined,
    user: undefined,
    runtime: undefined,
    env: env?.[envName],
    file: fileValue,
  });
  const destinations = {} as Record<OtelDestination, ResolvedOtelDestinationEnabled>;
  for (const destination of ["analyticsEngine", "r2", "console"] as OtelDestination[]) {
    destinations[destination] = resolveOtelDestinationEnabled(
      destination,
      otelLevels(otelDestinationEnvName(destination), OTEL_FILE_CONFIG.destinations[destination]),
    );
  }
  const exporters = {} as Record<OtelSignal, ResolvedOtelSignalExporter>;
  for (const signal of ["logs", "metrics", "traces"] as OtelSignal[]) {
    const envName =
      signal === "logs"
        ? "OTEL_LOGS_EXPORTER"
        : signal === "metrics"
          ? "OTEL_METRICS_EXPORTER"
          : "OTEL_TRACES_EXPORTER";
    const fileValue =
      signal === "logs"
        ? OTEL_FILE_CONFIG.logsExporter
        : signal === "metrics"
          ? OTEL_FILE_CONFIG.metricsExporter
          : OTEL_FILE_CONFIG.tracesExporter;
    exporters[signal] = resolveOtelSignalExporter(signal, otelLevels(envName, fileValue));
  }
  const domains = {} as Record<OtelDomain, UniversalOtelDomainModes>;
  for (const domain of OTEL_DOMAINS) {
    const file = OTEL_FILE_CONFIG.domains[domain];
    domains[domain] = {
      enabled: resolveOtelDomainEnabled(
        domain,
        otelLevels(otelDomainEnvName(domain, "ENABLED"), file?.enabled),
      ),
      level: resolveOtelDomainLevel(
        domain,
        otelLevels(otelDomainEnvName(domain, "LEVEL"), file?.level),
      ),
      sampling: resolveOtelDomainSampling(
        domain,
        otelLevels(otelDomainEnvName(domain, "SAMPLING"), file?.samplingRatio),
      ),
    };
  }
  const master = resolveOtelMaster(otelLevels("OTEL_ENABLED", OTEL_FILE_CONFIG.enabled));
  // The OTEL_SDK_DISABLED forcing, as the composition root applies it:
  // the switch may resolve ON while the effective master is OFF.
  const masterEnabled = otelSdkDisabled(env?.["OTEL_SDK_DISABLED"]) ? false : master.enabled;
  return {
    master: { ...master, enabled: masterEnabled },
    destinations,
    exporters,
    domains,
  };
}

function buildPaymentsFlowSection(
  env: UniversalModesEnv,
  scoped?: PaymentsFlowScopedModes,
): UniversalPaymentsFlowModes {
  return {
    flow: resolvePaymentsFlowModeScoped(
      levelsForPaymentsFlowMode(scoped, undefined, env?.[PAYMENTS_FLOW_MODE_SWITCH]),
    ),
  };
}

function buildPrivacySection(
  env: UniversalModesEnv,
  scoped?: PrivacyDsarScopedModes,
): UniversalPrivacyModes {
  return {
    dsar: resolvePrivacyModeScoped(
      levelsForSwitch(scoped, "mode", undefined, env?.[PRIVACY_DSAR_MODE_SWITCH]),
    ),
  };
}

function buildQuoteSection(env: UniversalModesEnv, scoped?: QuoteScopedModes): UniversalQuoteModes {
  // Section defaults: the first-documented / test-legacy value per
  // switch (expiry "honour", the rest the natural first value).
  return {
    expiry: resolveQuoteExpiryMode(
      levelsForQuoteSwitch(scoped, undefined, env?.[QUOTE_EXPIRY_MODE_SWITCH]),
      "honour",
    ),
    streamProvenance: resolveQuoteStreamProvenance(
      levelsForQuoteSwitch(scoped, undefined, env?.[QUOTE_STREAM_PROVENANCE_SWITCH]),
      "bare",
    ),
    httpProvider: resolveQuoteHttpProviderMode(
      levelsForQuoteSwitch(scoped, undefined, env?.[QUOTE_HTTP_PROVIDER_MODE_SWITCH]),
      "env",
    ),
    alpacaKey: resolveQuoteAlpacaKeyMode(
      levelsForQuoteSwitch(scoped, undefined, env?.[QUOTE_ALPACA_KEY_MODE_SWITCH]),
      "either",
    ),
    fallback: resolveQuoteFallbackMode(
      levelsForQuoteSwitch(scoped, undefined, env?.[QUOTE_FALLBACK_MODE_SWITCH]),
      "fallthrough",
    ),
    etradeUnknown: resolveQuoteEtradeUnknownMode(
      levelsForQuoteSwitch(scoped, undefined, env?.[QUOTE_ETRADE_UNKNOWN_MODE_SWITCH]),
      "throw",
    ),
    yahooOpen: resolveQuoteYahooOpenMode(
      levelsForQuoteSwitch(scoped, undefined, env?.[QUOTE_YAHOO_OPEN_MODE_SWITCH]),
      "midpoint",
    ),
    yahooIndicators: resolveQuoteYahooIndicatorsMode(
      levelsForQuoteSwitch(scoped, undefined, env?.[QUOTE_YAHOO_INDICATORS_MODE_SWITCH]),
      "computed",
    ),
  };
}

function buildRestTwinsSection(
  env: UniversalModesEnv,
  scoped?: RestTwinsScopedModes,
): UniversalRestTwinsModes {
  return {
    // Section default "legacy": the switch's own builtin name.
    auditWrite: resolveAuditWriteMode(
      levelsForAuditWriteMode(scoped, undefined, env?.[AUDIT_WRITE_MODE_SWITCH]),
      "legacy",
    ),
  };
}

function buildSchemaMigrationSection(
  env: UniversalModesEnv,
  scoped?: SchemaMigrationScopedModes,
): UniversalSchemaMigrationModes {
  return {
    mode: resolveSchemaMigrationMode(
      levelsForSwitch(scoped, "mode", undefined, env?.[SCHEMA_MIGRATION_MODE_SWITCH]),
    ),
  };
}

function buildScreenerSection(
  env: UniversalModesEnv,
  identity?: UniversalModesIdentity,
): UniversalScreenerModes {
  return {
    ndGate: resolveScreenerNdGateForHostSync({
      env,
      readSettingRaw: identity?.readSettingRaw,
      className: identity?.className,
    }),
  };
}

// ---------------------------------------------------------------------------
// Public entry points.
// ---------------------------------------------------------------------------

/**
 * Resolves every mode section from the env record (+ optional scoped
 * carriers and registry identity). No run level: see the header note.
 */
export function resolveUniversalModes(
  env: UniversalModesEnv,
  scoped?: UniversalModesScoped,
  identity?: UniversalModesIdentity,
): UniversalModes {
  return {
    adsRevenue: buildAdsRevenueSection(env, scoped?.adsRevenue),
    agenticPayments: buildAgenticPaymentsSection(env, scoped?.agenticPayments),
    apiIngress: buildApiIngressSection(env, scoped?.apiIngress),
    asyncJob: buildAsyncJobSection(env, {
      httpDelivery: scoped?.asyncJobHttpDelivery,
      jobList: scoped?.asyncJobJobList,
    }),
    chatNlq: buildChatNlqSection(env, scoped?.chatNlq, identity),
    etrade: buildEtradeSection(env, scoped?.etrade),
    goalChain: buildGoalChainSection(env, scoped?.goalChain),
    knowledgeMemory: buildKnowledgeMemorySection(env, {
      knowledge: scoped?.knowledge,
      memory: scoped?.memory,
    }),
    marketData: buildMarketDataSection(env, scoped?.marketData),
    nlq: buildNlqSection(env, scoped?.nlq),
    otel: buildOtelSection(env),
    paymentsFlow: buildPaymentsFlowSection(env, scoped?.paymentsFlow),
    privacy: buildPrivacySection(env, scoped?.privacy),
    quote: buildQuoteSection(env, scoped?.quote),
    restTwins: buildRestTwinsSection(env, scoped?.restTwins),
    schemaMigration: buildSchemaMigrationSection(env, scoped?.schemaMigration),
    screener: buildScreenerSection(env, identity),
  };
}

/**
 * The sections carried on a UniversalEnvContext, resolving them from the
 * env record when the context was composed without modes (older
 * composition sites) or when no composed context exists at all (a
 * Worker-side caller, a test, a feed-dispatch path whose Request was
 * rebuilt after the DO shell keyed the pair). Prefer composing with
 * modes at the boundary.
 */
export function universalModesOf(
  universal: UniversalEnvContext | undefined,
  env: UniversalModesEnv,
): UniversalModes {
  return universal?.modes ?? resolveUniversalModes(env);
}

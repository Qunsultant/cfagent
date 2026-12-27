// superseded-by: docs/supra/suprareg.md (#8070 archive absorption, Joint-Successors #8763)
/**
 * #7952 — broker catalogue PROJECTION. Brokers are defined once in
 * `src/supra/supratap/seeds/providers.ts` (each broker is a provider
 * with an `execution` block); this module derives the catalogue
 * shape existing consumers read and defines nothing itself.
 * Registered-only brokers (no execution adapter) are absent here —
 * they are in the census/registry, never selectable for execution.
 */
import { vocabularyDefaults } from "../supra/supraflo/seeds/vocabulary";
import { DetailedBusinessError } from "../outcomes/outcomeAspects";
import type { TradingMode } from "../config/modeSwitch";
import {
  PROVIDER_DEFINITIONS,
  type BrokerAssetClass,
  type BrokerCopilotCapability,
  type BrokerCredentialKind,
  type BrokerOperation,
  type BrokerProtocol,
  type BrokerStatusMode,
  type ExecutionBrokerId,
} from "../supra/supratap/seeds/providers";

export type {
  BrokerAssetClass, BrokerCopilotCapability, BrokerCredentialKind,
  BrokerOperation, BrokerProtocol, BrokerStatusMode,
};
export type BrokerId = ExecutionBrokerId;

/** @deprecated Superseded by src/config/modeSwitch.ts (TradingMode). */
export type TradingEnvironment = TradingMode;
/** @deprecated Superseded by src/config/modeSwitch.ts (TradingMode). */
export type TradingType = TradingMode;

export interface BrokerDefinition {
  readonly id: BrokerId;
  readonly label: string;
  readonly credentialKind: BrokerCredentialKind;
  readonly assetClasses: readonly BrokerAssetClass[];
  readonly paperMode: boolean;
  readonly supports: Readonly<Record<BrokerOperation, boolean>>;
  readonly tradingTypeForEnvironment: Readonly<Record<TradingEnvironment, TradingType>>;
  readonly statusVocabulary: {
    readonly protocol: BrokerProtocol;
    readonly mode: Readonly<Record<TradingType, BrokerStatusMode>>;
    readonly environment: Readonly<Record<TradingType, "paper" | "live">>;
  };
  readonly copilot: BrokerCopilotCapability;
}

export interface BrokerCredentialGuidance {
  readonly kind: BrokerCredentialKind;
  readonly envNames: Readonly<Record<TradingType, readonly string[]>>;
  readonly summary: string;
}

const EXECUTION_BROKERS = PROVIDER_DEFINITIONS.filter(
  (d) => d.kind === "broker" && d.executionAdapter && d.execution,
);

export const BROKER_CATALOG: Readonly<Record<BrokerId, BrokerDefinition>> =
  Object.fromEntries(
    EXECUTION_BROKERS.map((d) => {
      const e = d.execution!;
      return [d.id, {
        id: d.id as BrokerId,
        label: d.displayName,
        credentialKind: e.credentialKind,
        assetClasses: e.assetClasses,
        paperMode: e.paperMode,
        supports: e.supports,
        tradingTypeForEnvironment: e.tradingTypeForEnvironment,
        statusVocabulary: e.statusVocabulary,
        copilot: e.copilot,
      }];
    }),
  ) as Readonly<Record<BrokerId, BrokerDefinition>>;

/** The sign-in this broker requires, from its one definition. */
export function brokerCredentialGuidance(broker: BrokerId): BrokerCredentialGuidance {
  const def = PROVIDER_DEFINITIONS.find((d) => d.id === broker);
  const e = def?.execution;
  if (!e) throw new DetailedBusinessError("FAILURE_BROKER_UNAVAILABLE", `[brokerCatalog] broker "${broker}" has no execution definition (#7952).`);
  return { kind: e.credentialKind, envNames: e.guidance.envNames, summary: e.guidance.summary };
}

/** The ids the routed order surface accepts, derived from the catalogue. */
export const ROUTED_BROKER_IDS = Object.keys(BROKER_CATALOG) as readonly BrokerId[];

export interface BrokerSelection {
  readonly broker: BrokerId;
  readonly environment: TradingEnvironment;
  readonly tradingType: TradingType;
}

/** The configured default broker (#5516), fail-closed by name. */
export function defaultBrokerId(): BrokerId {
  const configured = vocabularyDefaults().broker;
  if (isBrokerId(configured)) return configured;
  throw new Error(
    `[brokerCatalog] configured default broker "${configured}" is not a broker (#5516). ` +
      `Brokers: ${Object.keys(BROKER_CATALOG).join(", ")}.`,
  );
}

export function isBrokerId(value: unknown): value is BrokerId {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(BROKER_CATALOG, value.toLowerCase());
}

/** The configured default trading mode (#5104), fail-closed by name. */
export function defaultTradingMode(): TradingType {
  const configured = vocabularyDefaults().mode;
  if (configured === "paper" || configured === "live") return configured;
  throw new Error(
    `[brokerCatalog] configured default mode "${configured}" is not a trading type (#5516). ` +
      `Modes: paper, live.`,
  );
}

export function tradingTypeFor(broker: BrokerId, environment: TradingEnvironment): TradingType {
  return BROKER_CATALOG[broker].tradingTypeForEnvironment[environment];
}

export function environmentForTradingType(
  broker: BrokerId,
  tradingType: TradingType,
): TradingEnvironment | undefined {
  const mapping = BROKER_CATALOG[broker].tradingTypeForEnvironment;
  for (const environment of Object.keys(mapping) as TradingEnvironment[]) {
    if (mapping[environment] === tradingType) return environment;
  }
  return undefined;
}

/** Resolve a (broker, environment) request; unknown input never defaults. */
export function resolveBrokerSelection(input: {
  broker?: unknown;
  environment?: unknown;
}): BrokerSelection | null {
  const rawBroker = typeof input.broker === "string" ? input.broker.trim().toLowerCase() : "";
  if (!rawBroker || !isBrokerId(rawBroker)) return null;
  const rawMode = typeof input.environment === "string" ? input.environment.trim().toLowerCase() : "";
  const environment: TradingEnvironment | null =
    rawMode === "paper" || rawMode === "live" ? rawMode : null;
  if (!environment) return null;
  return { broker: rawBroker, environment, tradingType: tradingTypeFor(rawBroker, environment) };
}

export function brokerSupports(broker: BrokerId, operation: BrokerOperation): boolean {
  return BROKER_CATALOG[broker].supports[operation];
}

export function brokerHasPaperMode(broker: BrokerId): boolean {
  return BROKER_CATALOG[broker].paperMode;
}

export function brokerCopilotCapability(broker: BrokerId): BrokerCopilotCapability {
  return BROKER_CATALOG[broker].copilot;
}

export function copilotBrokerIds(): BrokerId[] {
  return (Object.keys(BROKER_CATALOG) as BrokerId[]).filter(
    (broker) => BROKER_CATALOG[broker].copilot.supported,
  );
}

export function isCopilotBroker(broker: string): broker is BrokerId {
  return isBrokerId(broker) && BROKER_CATALOG[broker].copilot.supported;
}

/** Every registered platform id must be a broker in the catalogue. */
export function assertBrokerCatalogComplete(registeredIds: readonly string[]): void {
  const missing = registeredIds.filter((id) => !isBrokerId(id));
  if (missing.length > 0) {
    throw new Error(
      `Broker catalog incomplete (#3232): registered platform id(s) without a catalog entry: ${missing.join(", ")}. ` +
        `Add the broker to src/supra/supratap/seeds/providers.ts instead of registering it bare.`,
    );
  }
}

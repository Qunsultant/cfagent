/**
 * SupraTap one configuration declaration (slice A, #7665).
 *
 * The ONE declaration of every SupraTap feed-job parameter: key,
 * declared default, and validation live here and nowhere else.
 * SupraTap declares; SupraSet owns values and the one resolution
 * path (stored setting > env knob > declared default), consumed
 * through the SupraSet settings-store port (`@supra/set`) — this
 * module holds no values store and no second resolution system.
 *
 * Cadence is deliberately absent: schedule interval is a SupraTik
 * concept (SupraTik owns schedules, see
 * src/supra/supratik/core/feedSchedules.ts). The definition
 * declares only the freshness budget (`staleAfterMinutes` — the
 * age past which a stored copy is labelled stale); how often a
 * job runs is the schedule's business, never the definition's.
 * Provider identity is likewise absent: identity and catalogue
 * are SupraReg data, resolved through the registry, not config.
 */
import type { SupraSetSettingsStore } from "@supra/set";
import { BusinessError } from "../../../outcomes/outcomeAspects";

/** One declared parameter: identity, default, and validation. */
export interface SupraTapParameterDeclaration<T> {
  /** SupraSet setting key (the one resolution path reads this). */
  readonly settingKey: string;
  /** Env knob name, read only when no stored setting exists. */
  readonly envKnob: string;
  /** Declared default — the recorded value, in this declaration only. */
  readonly defaultValue: T;
  /** Parse + validate a stored/env string; refuse by name. */
  readonly parse: (raw: string) => T;
}

function positiveInteger(name: string): (raw: string) => number {
  return (raw) => {
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      throw new BusinessError("FAILURE_SUPRATAP_CONFIGURATION_INVALID", {
        parameter: name,
        value: raw,
        expected: "positive integer",
      });
    }
    return parsed;
  };
}

/**
 * The declared SupraTap parameters. Defaults are the recorded
 * values previously scattered across feed defaults, timeouts and
 * config homes; this declaration is now their one home.
 * `staleAfterMinutes` is the freshness budget (31 days: just over
 * the monthly schedule gap SupraTik declares).
 */
export const SUPRATAP_CONFIGURATION = {
  staleAfterMinutes: {
    settingKey: "supratap.feedJob.staleAfterMinutes",
    envKnob: "FEED_JOB_STALE_MINUTES",
    defaultValue: 44640,
    parse: positiveInteger("staleAfterMinutes"),
  },
  optionsChainsShards: {
    settingKey: "supratap.feedJob.optionsChainsShards",
    envKnob: "FEED_JOB_OPTIONS_CHAINS_SHARDS",
    defaultValue: 100,
    parse: positiveInteger("optionsChainsShards"),
  },
  optionsChainsContractPageCap: {
    settingKey: "supratap.feedJob.optionsChainsContractPageCap",
    envKnob: "FEED_JOB_OPTIONS_CHAINS_CONTRACT_PAGE_CAP",
    defaultValue: 5,
    parse: positiveInteger("optionsChainsContractPageCap"),
  },
  optionsChainsContractLimit: {
    settingKey: "supratap.feedJob.optionsChainsContractLimit",
    envKnob: "FEED_JOB_OPTIONS_CHAINS_CONTRACT_LIMIT",
    defaultValue: 10000,
    parse: positiveInteger("optionsChainsContractLimit"),
  },
  optionsChainsSnapshotSymbolLimit: {
    settingKey: "supratap.feedJob.optionsChainsSnapshotSymbolLimit",
    envKnob: "FEED_JOB_OPTIONS_CHAINS_SNAPSHOT_SYMBOL_LIMIT",
    defaultValue: 100,
    parse: positiveInteger("optionsChainsSnapshotSymbolLimit"),
  },
  useStoredDefinitions: {
    settingKey: "supratap.feedJob.useStoredDefinitions",
    envKnob: "FEED_JOB_USE_STORED_DEFINITIONS",
    defaultValue: true,
    parse: (raw: string) => {
      if (raw === "true") return true;
      if (raw === "false") return false;
      throw new BusinessError("FAILURE_SUPRATAP_CONFIGURATION_INVALID", {
        parameter: "useStoredDefinitions",
        value: raw,
        expected: '"true" or "false"',
      });
    },
  },
} as const satisfies Record<string, SupraTapParameterDeclaration<unknown>>;

export type SupraTapParameterName = keyof typeof SUPRATAP_CONFIGURATION;

/** Where a resolved value came from (SupraSet resolution path). */
export type SupraTapConfigurationSource =
  "setting" | "env" | "declared-default";

export interface SupraTapResolvedParameter<T> {
  readonly value: T;
  readonly source: SupraTapConfigurationSource;
}

/**
 * Resolve one declared parameter through SupraSet: stored
 * setting (SupraSet values) wins, then the env knob, then the
 * declared default. Invalid stored/env values refuse by name —
 * never a silent fallback to the default.
 */
export async function resolveSupraTapParameter<T>(
  declaration: SupraTapParameterDeclaration<T>,
  settings: Pick<SupraSetSettingsStore, "getSetting"> | null,
  scopeId: string,
  env: Record<string, string | undefined>,
): Promise<SupraTapResolvedParameter<T>> {
  const stored = settings
    ? await settings.getSetting(scopeId, declaration.settingKey)
    : null;
  if (stored !== null) {
    return { value: declaration.parse(stored), source: "setting" };
  }
  const knob = env[declaration.envKnob];
  if (typeof knob === "string" && knob.length > 0) {
    return { value: declaration.parse(knob), source: "env" };
  }
  return { value: declaration.defaultValue, source: "declared-default" };
}

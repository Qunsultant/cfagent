/**
 * Platform-genesis mode — the single source of truth (#7385).
 *
 * Genesis configuration used to live inside the SessionQuota
 * config because the marker claim was reached through that
 * Durable Object. The marker itself is deterministic SupraSec
 * state on D1 (`iaaa_genesis_markers`); it has no agent, no
 * Durable Object, and no SessionQuota dependency. Its one
 * operator setting therefore lives here:
 *
 * - `oneTime` (false): per-identity genesis. Each
 *   platform-listed identity claims its own marker, and a
 *   revoked-then-relisted identity can claim again.
 * - `oneTime` (true): legacy global-once genesis. One marker
 *   per tenant; the first platform-listed identity wins and
 *   every later one is refused.
 *
 * Change `config/genesis.json` and redeploy to change the
 * mode. Invalid or unknown settings fail closed to the
 * per-identity default with a named error; they never widen
 * a grant silently.
 */
import raw from "../../config/genesis.json";

export interface GenesisConfig {
  /** true = global-once (legacy); false = per-identity (default). */
  oneTime: boolean;
}

export const GENESIS_CONFIG_DEFAULTS: GenesisConfig = {
  oneTime: false,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Pure resolution of a genesis config value. Unknown keys are
 * named errors; an invalid `oneTime` fails closed to
 * per-identity mode.
 */
export function resolveGenesisConfig(rawValue: unknown): {
  config: GenesisConfig;
  errors: string[];
} {
  const errors: string[] = [];
  const config: GenesisConfig = { ...GENESIS_CONFIG_DEFAULTS };
  if (rawValue === undefined) return { config, errors };
  if (!isRecord(rawValue)) {
    errors.push(
      "genesis.config.invalid: genesis config must be an object; using all defaults",
    );
    return { config, errors };
  }
  for (const key of Object.keys(rawValue)) {
    if (key !== "oneTime") {
      errors.push(
        `genesis.config.invalid: unknown genesis setting '${key}'; ignoring it`,
      );
    }
  }
  if (rawValue["oneTime"] !== undefined) {
    if (typeof rawValue["oneTime"] === "boolean") {
      config.oneTime = rawValue["oneTime"];
    } else {
      errors.push(
        `genesis.config.invalid: oneTime must be a boolean (got ${JSON.stringify(rawValue["oneTime"])}); using default false (per-identity)`,
      );
    }
  }
  return { config, errors };
}

const resolved = resolveGenesisConfig(raw);

/** The resolved genesis config (bundled config/genesis.json). */
export const GENESIS_CONFIG: GenesisConfig = resolved.config;

/** Named errors from resolving the bundled config (empty when valid). */
export const GENESIS_CONFIG_ERRORS: string[] = resolved.errors;

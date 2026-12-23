/**
 * SupraSet (#7627, under CAIO #7313) — the one settings-family
 * contract.
 *
 * Every configurable family declares itself once: canonical id,
 * the one key list, the recorded defaults, and the write
 * validator that refuses unknown/out-of-range writes by name.
 * Doors, routes, panels, and resolvers enumerate this registry —
 * never a second list. Resolution precedence for every family:
 * settings > env > recorded default (docs/supra/supraset.md §1).
 * An unknown family or key refuses by name; nothing falls back
 * to an invented value.
 */
import { z } from "zod";
import {
  PIPELINE_POLICY_DEFAULTS,
  PIPELINE_POLICY_SETTING_KEYS,
  validatePipelinePolicySetting,
} from "./pipelinePolicySettings";
import {
  STARTUP_GATE_SETTING_DEFAULTS,
  STARTUP_GATE_SETTING_KEYS,
  validateStartupGateSetting,
} from "./startupGateSettings";
import {
  QUOTA_POLICY_DEFAULTS,
  QUOTA_POLICY_SETTING_KEYS,
  validateUserRequestQuotaSetting,
} from "./quotaPolicy";
import {
  PUB_RETRY_SETTING_DEFAULTS,
  PUB_RETRY_SETTING_KEYS,
  validatePubRetrySetting,
} from "./pubRetrySettings";
import {
  PERSONA_SETTING_DEFAULTS,
  PERSONA_SETTING_KEYS,
  validatePersonaSetting,
} from "./personaSettings";
import {
  PUB_DELIVER_JOB_SETTING_DEFAULTS,
  PUB_DELIVER_JOB_SETTING_KEYS,
  validatePubDeliverJobSetting,
} from "./pubDeliverJobSettings";

/** One `pub` family (#7884 one job): retry + deliver-job keys. */
export const PUB_SETTING_KEYS: ReadonlyArray<string> = [
  ...PUB_RETRY_SETTING_KEYS,
  ...PUB_DELIVER_JOB_SETTING_KEYS,
];
export const PUB_SETTING_DEFAULTS: Record<string, string> = {
  ...PUB_RETRY_SETTING_DEFAULTS,
  ...PUB_DELIVER_JOB_SETTING_DEFAULTS,
};
export function validatePubSetting(key: string, value: string): string | null {
  if (PUB_RETRY_SETTING_KEYS.includes(key)) return validatePubRetrySetting(key, value);
  return validatePubDeliverJobSetting(key, value);
}

export interface SupraSetSettingFamily {
  /** Canonical family id, e.g. `pipeline`. */
  id: string;
  /** Owning capability whose values these are. */
  owner: string;
  /** The one key list the resolver reads. */
  keys: ReadonlyArray<string>;
  /** Recorded defaults as stored-setting strings. */
  defaults: Record<string, string>;
  /** Write validation by name: error message or null. */
  validate: (key: string, value: string) => string | null;
  /** "global" = one platform switch; default caller scope. */
  scope?: "caller" | "global";
}

export const SUPRASET_SETTING_FAMILIES: ReadonlyArray<SupraSetSettingFamily> = [
  {
    id: "pipeline",
    owner: "SupraFlo",
    keys: PIPELINE_POLICY_SETTING_KEYS,
    defaults: PIPELINE_POLICY_DEFAULTS,
    validate: validatePipelinePolicySetting,
  },
  {
    // #7884 one job — SupraPub retry (#7890) + deliver-job
    // (#7885) values in the ONE `pub` family.
    id: "pub",
    owner: "SupraPub",
    keys: PUB_SETTING_KEYS,
    defaults: PUB_SETTING_DEFAULTS,
    validate: validatePubSetting,
  },
  {
    id: "startupGate",
    owner: "SupraFlo",
    keys: STARTUP_GATE_SETTING_KEYS,
    defaults: STARTUP_GATE_SETTING_DEFAULTS,
    validate: validateStartupGateSetting,
    scope: "global",
  },
  {
    id: "quota",
    owner: "SupraSec",
    keys: QUOTA_POLICY_SETTING_KEYS,
    defaults: QUOTA_POLICY_DEFAULTS,
    validate: validateUserRequestQuotaSetting,
  },
  {
    id: "persona",
    owner: "SupraExp",
    keys: PERSONA_SETTING_KEYS,
    defaults: PERSONA_SETTING_DEFAULTS,
    validate: validatePersonaSetting,
  },
];

export const SUPRASET_SETTING_FAMILY_IDS = SUPRASET_SETTING_FAMILIES.map(
  (family) => family.id,
) as [string, ...string[]];

/** Resolve a family by canonical id; unknown ids refuse by name. */
export function resolveSettingFamily(id: string): SupraSetSettingFamily {
  const family = SUPRASET_SETTING_FAMILIES.find((f) => f.id === id);
  if (!family) {
    throw new Error(
      `unknown SupraSet settings family: ${id} (known: ${SUPRASET_SETTING_FAMILY_IDS.join(", ")})`,
    );
  }
  return family;
}

/**
 * Validate a batch write against the family contract. Returns the
 * first named refusal, or null when every entry is acceptable.
 * A batch with one bad entry writes nothing (callers validate
 * before persisting any entry).
 */
export function validateSettingWrite(
  family: SupraSetSettingFamily,
  settings: Record<string, unknown>,
): string | null {
  for (const [key, value] of Object.entries(settings)) {
    const error = family.validate(key, String(value));
    if (error) return error;
  }
  return null;
}

/** supravia-SW-2: one strict schema per door operation. */
export const SupraSetSettingsFamilySchema = z.enum(
  SUPRASET_SETTING_FAMILY_IDS as [string, ...string[]],
);

export const SupraSetSettingsReadSchema = z
  .object({
    family: SupraSetSettingsFamilySchema.describe(
      "Canonical SupraSet settings family id",
    ),
    owner: z.string(),
    keys: z.array(z.string()),
    settings: z.record(z.string(), z.string()),
    defaults: z.record(z.string(), z.string()),
  })
  .strict();
export type SupraSetSettingsRead = z.infer<typeof SupraSetSettingsReadSchema>;

export const SupraSetSettingsWriteSchema = z
  .object({
    settings: z
      .record(z.string(), z.string())
      .describe("Stored-setting values by canonical key; validated by name"),
  })
  .strict();
export type SupraSetSettingsWrite = z.infer<typeof SupraSetSettingsWriteSchema>;

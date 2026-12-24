/**
 * SupraSet (#7885, under SupraPub #7579; related #6899) — the
 * `pub` settings family values: deliver-job cadence, staleness,
 * default channels, and default destinations.
 *
 * The one canonical definition of these operator-changeable
 * values, in the pipeline/quota family pattern: one key list,
 * one recorded-defaults record, one write validator that
 * refuses by name, one settings reader. The deliver-job
 * resolvers in SupraPub (`deliverJobs.ts`) consume this module
 * through the @supra/set barrel and resolve
 * settings > per-job env knob > recorded default.
 *
 * Destination defaults carry NO recorded default: a Slack
 * channel, email recipient, or webhook URL is never invented
 * (mirrors `pipeline.delivery.*`); absent means the existing
 * env fallback / not-configured behaviour, unchanged.
 */

import { DELIVER_CHANNEL_IDS } from "../../suprareg/catalogue/index";

/** The deliver channels a `pub.deliverJob.channels` value may name
 *  (one vocabulary in the SupraReg catalogue, #7758). */
export const PUB_DELIVER_JOB_CHANNELS: ReadonlyArray<string> =
  DELIVER_CHANNEL_IDS;

/**
 * The recorded defaults — the values deliver jobs resolved
 * before this family existed (cadence 60m, stale-after 180m,
 * every platform channel). One definition: SupraPub derives
 * its `DELIVER_JOB_DEFAULTS` / default channel list from here.
 */
export const PUB_DELIVER_JOB_DEFAULTS = {
  cadenceMinutes: 60,
  staleAfterMinutes: 180,
  channels: PUB_DELIVER_JOB_CHANNELS,
} as const;

/** Every `pub.*` key the deliver-job resolvers read, in one list. */
export const PUB_DELIVER_JOB_SETTING_KEYS: ReadonlyArray<string> = [
  "pub.deliverJob.cadenceMinutes",
  "pub.deliverJob.staleAfterMinutes",
  "pub.deliverJob.channels",
  "pub.deliverJob.slackChannel",
  "pub.deliverJob.emailTo",
  "pub.deliverJob.webhookUrl",
];

/**
 * The recorded defaults as stored-setting strings, for the
 * settings door + panels. Destination keys are absent by
 * construction (no invented destination).
 */
export const PUB_DELIVER_JOB_SETTING_DEFAULTS: Record<string, string> = {
  "pub.deliverJob.cadenceMinutes": String(PUB_DELIVER_JOB_DEFAULTS.cadenceMinutes),
  "pub.deliverJob.staleAfterMinutes": String(PUB_DELIVER_JOB_DEFAULTS.staleAfterMinutes),
  "pub.deliverJob.channels": PUB_DELIVER_JOB_DEFAULTS.channels.join(","),
};

/**
 * Build the settings map the deliver-job resolvers take from
 * any settings reader. Only keys the resolvers read are ever
 * asked for, and only non-null values are carried — an absent
 * key stays env/default, never an empty string.
 */
export function readPubDeliverJobSettings(
  read: (key: string) => string | null,
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const key of PUB_DELIVER_JOB_SETTING_KEYS) {
    const value = read(key);
    if (value !== null && value !== undefined) out[key] = value;
  }
  return out;
}

/**
 * Validate one `pub` settings write by name. Returns an error
 * message or null when acceptable. Refused by name, never
 * clamped: a write that reads back differently from what the
 * operator asked for is a lie.
 */
export function validatePubDeliverJobSetting(key: string, value: string): string | null {
  if (!PUB_DELIVER_JOB_SETTING_KEYS.includes(key)) return `unknown pub setting: ${key}`;
  const v = String(value).trim();
  if (v === "") return `${key} must not be empty`;
  if (
    key === "pub.deliverJob.cadenceMinutes" ||
    key === "pub.deliverJob.staleAfterMinutes"
  ) {
    const n = Number(v);
    if (!Number.isFinite(n) || !Number.isInteger(n)) return `${key} must be a whole number`;
    if (n < 1) return `${key} must be 1 or more`;
    return null;
  }
  if (key === "pub.deliverJob.channels") {
    const tokens = v.split(",").map((t) => t.trim()).filter(Boolean);
    if (tokens.length === 0) return `${key} must name at least one channel`;
    for (const token of tokens) {
      if (!PUB_DELIVER_JOB_CHANNELS.includes(token)) {
        return `${key} has unknown channel: ${token}`;
      }
    }
    return null;
  }
  // Destination defaults (slackChannel / emailTo / webhookUrl):
  // any non-empty string is acceptable at write time; tenant
  // mapping, recipient allowlist, and URL safety still gate
  // the actual send at delivery time (mirrors pipeline.delivery.*).
  return null;
}

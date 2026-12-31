/**
 * Screening-system feature flags (issue #1162, Phase 6 of epic #1096).
 *
 * The repo's flag idiom is `mas_settings` string keys read at the point
 * of use — the same store and fail-safe discipline as the adaptation
 * kill switch (#756, adaptationAudit.ts): safety-relevant reads fail
 * CLOSED. Concretely:
 *
 *  - Enable flags (`screening.channelsEnabled`,
 *    `screening.weightsV2Ranking`): default OFF; a read failure reads
 *    as OFF. Learned weighting stays behind this explicit switch per
 *    the #17 reviewed-config posture recorded on the
 *    /adaptation/weights route ("production consumption stays behind
 *    #17's reviewed-config rule").
 *  - Pause flag (`screening.scheduledPaused`): default not paused; a
 *    read failure reads as PAUSED — an autonomous schedule whose pause
 *    state cannot be verified does not run (kill-switch idiom).
 *  - NLQ fit discovery (`screening.nlqFitDiscovery`): an OFF-switch
 *    for an additive parser feature; default ON, only an explicit
 *    "off" disables it.
 *  - Rollout stage (`screening.rolloutStage`): internal → paper →
 *    broader. Recorded, never auto-advanced — a stage changes only
 *    through an explicit settings write (the /screening/controls
 *    route), which the activity log records with its actor.
 *
 * Readers take a `ScreeningSettingRead` function so the D1
 * settings port and route contexts drive the same code (#7530).
 *
 * Storage note (#2390, step 4g): the factories below delegate
 * to the dedicated settings port that owns mas_settings (gate
 * G-7 ruling); this module keeps the flag semantics — keys,
 * fail-safes, stage validation — and no longer issues
 * statements against the table itself.
 */

import { createSettingsPort } from "../data/createSettingsPorts";
import { createStructuredLogger } from "../supra/supraobs/core/structuredLogger";
import { createObservabilitySink } from "../supra/supraobs/ports/createObservabilityPorts";
import { resolveAgentDbBinding } from "../data/d1RetentionAdapters";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/screeningFlags",
});


export const SCREENING_FLAG_KEYS = {
  rolloutStage: "screening.rolloutStage",
  channelsEnabled: "screening.channelsEnabled",
  nlqFitDiscovery: "screening.nlqFitDiscovery",
  weightsV2Ranking: "screening.weightsV2Ranking",
  portfolioContext: "screening.portfolioContext",
  scheduledPaused: "screening.scheduledPaused",
} as const;

export type ScreeningSettingRead = (key: string) => string | null | Promise<string | null>;
export type ScreeningSettingWrite = (key: string, value: string) => Promise<void>;

export type ScreeningRolloutStage = "internal" | "paper" | "broader";
export const SCREENING_ROLLOUT_STAGES: ScreeningRolloutStage[] = [
  "internal",
  "paper",
  "broader",
];

const TRUTHY = new Set(["on", "1", "true", "yes"]);
const FALSY = new Set(["off", "0", "false", "no"]);

/**
 * The factories delegate to the D1 settings port
 * (createSettingsPorts, AGENT_DB, fail-closed without the
 * binding, #7530). Schema is pre-deploy in D1; no ensure call.
 */
function settingsPortFor(env: { AGENT_DB?: D1Database } | undefined) {
  return createSettingsPort(resolveAgentDbBinding(env));
}

/** Build a settings reader over the D1 mas_settings port. */
export function settingReadFromEnv(
  env: { AGENT_DB?: D1Database } | undefined,
): (key: string) => Promise<string | null> {
  return (key: string) => settingsPortFor(env).get(key);
}

/** Build a settings writer over the D1 mas_settings port. */
export function settingWriteFromEnv(
  env: { AGENT_DB?: D1Database } | undefined,
): ScreeningSettingWrite {
  return (key: string, value: string) => settingsPortFor(env).set(key, value);
}

/** Validated settings write: the rollout stage only accepts known stages. */
export async function setScreeningSetting(
  write: ScreeningSettingWrite,
  key: string,
  value: string
): Promise<void> {
  if (key === SCREENING_FLAG_KEYS.rolloutStage && !isScreeningRolloutStage(value)) {
    throw new Error(
      `Invalid rollout stage "${value}" (expected one of ${SCREENING_ROLLOUT_STAGES.join(", ")}).`
    );
  }
  await write(key, value);
}

export function isScreeningRolloutStage(v: unknown): v is ScreeningRolloutStage {
  return typeof v === "string" && (SCREENING_ROLLOUT_STAGES as string[]).includes(v);
}

const READ_FAILED = Symbol("screeningFlags.readFailed");

/**
 * Read one key, distinguishing the three states the fail-safes depend
 * on: a stored value, an absent key (null — the flag's default
 * applies), and a failed read (READ_FAILED — the fail-safe applies).
 */
async function readSafe(
  read: ScreeningSettingRead,
  key: string
): Promise<string | null | typeof READ_FAILED> {
  try {
    return await read(key);
  } catch (err) {
    structuredLog.error("screeningFlags.read_failed", {
      message: `[screeningFlags] read of ${key} failed; applying the fail-safe value`,
      key,
      error: err instanceof Error ? err.message : String(err),
    });
    return READ_FAILED;
  }
}

/**
 * Boolean flag read. Absent key = false (every boolean screening
 * flag's default is the inactive state). A failed read returns
 * `onError`: OFF for enable flags, ON (paused) for the pause flag.
 * An unrecognized stored value also falls back to `onError` rather
 * than guessing.
 */
async function readBool(read: ScreeningSettingRead, key: string, onError: boolean): Promise<boolean> {
  const raw = await readSafe(read, key);
  if (raw === READ_FAILED) return onError;
  if (raw === null) return false;
  const v = raw.trim().toLowerCase();
  if (TRUTHY.has(v)) return true;
  if (FALSY.has(v)) return false;
  return onError;
}

/** Current rollout stage; absent/unknown/unreadable values read as the safest stage, "internal". */
export async function getScreeningRolloutStage(read: ScreeningSettingRead): Promise<ScreeningRolloutStage> {
  const raw = await readSafe(read, SCREENING_FLAG_KEYS.rolloutStage);
  return isScreeningRolloutStage(raw) ? raw : "internal";
}

/** Push-channel delivery wiring (Slack/email/webhook) is enabled. Default OFF; read failure = OFF. */
export async function isScreeningChannelsEnabled(read: ScreeningSettingRead): Promise<boolean> {
  return await readBool(read, SCREENING_FLAG_KEYS.channelsEnabled, false);
}

/**
 * V2 weights may influence fit-discovery ranking. Default OFF (the #17
 * reviewed-config posture); read failure = OFF.
 */
export async function isWeightsV2RankingEnabled(read: ScreeningSettingRead): Promise<boolean> {
  return await readBool(read, SCREENING_FLAG_KEYS.weightsV2Ranking, false);
}

/**
 * Portfolio context may demote concentration-flagged names in a
 * ranking (issue #17, opt-in). Default OFF (the #17 reviewed-config
 * posture); read failure = OFF. The modifier never filters and never
 * rescores — flagged names rank below unflagged ones, nothing more.
 */
export async function isPortfolioContextEnabled(read: ScreeningSettingRead): Promise<boolean> {
  return await readBool(read, SCREENING_FLAG_KEYS.portfolioContext, false);
}

/**
 * Scheduled autonomous screening steps are paused. Default (absent
 * key) = not paused; read failure = PAUSED (fail-closed, the
 * kill-switch idiom — a pause state that cannot be verified halts).
 */
export async function isScreeningScheduledPaused(read: ScreeningSettingRead): Promise<boolean> {
  return await readBool(read, SCREENING_FLAG_KEYS.scheduledPaused, true);
}

/**
 * NLQ fit-discovery phrases are enabled. This is an OFF-switch for an
 * additive, honest-failing parser feature: default ON; only an explicit
 * off value disables it; an unreadable setting leaves it ON (logged).
 */
export async function isNlqFitDiscoveryEnabled(read: ScreeningSettingRead): Promise<boolean> {
  const raw = await readSafe(read, SCREENING_FLAG_KEYS.nlqFitDiscovery);
  if (raw === READ_FAILED || raw === null) return true;
  return !FALSY.has(raw.trim().toLowerCase());
}

/** Snapshot of every screening flag, for the controls surface and the runbook checks. */
export async function readScreeningControls(read: ScreeningSettingRead): Promise<{
  rolloutStage: ScreeningRolloutStage;
  channelsEnabled: boolean;
  nlqFitDiscovery: boolean;
  weightsV2Ranking: boolean;
  scheduledPaused: boolean;
}> {
  return {
    rolloutStage: await getScreeningRolloutStage(read),
    channelsEnabled: await isScreeningChannelsEnabled(read),
    nlqFitDiscovery: await isNlqFitDiscoveryEnabled(read),
    weightsV2Ranking: await isWeightsV2RankingEnabled(read),
    scheduledPaused: await isScreeningScheduledPaused(read),
  };
}

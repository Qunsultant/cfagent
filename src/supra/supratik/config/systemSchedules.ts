/**
 * Issue #7420 — the system schedules, externalized to config.
 *
 * The schedules the Schedules home ships with as system duties live
 * in `src/supra/supratik/config/system-schedules.json` — id, kind, callback, origin,
 * type, cadence, seed state, and enabled for each — and this module
 * is the one reader. Nothing about the system schedules remains a
 * literal in code: `systemScheduleSeedSpecs` in
 * `src/services/unifiedScheduleManagement.ts` derives the six
 * stored duties from here, `ensureStrategyScanSchedule` in
 * `src/agents/orchestrator/scheduleMaintenance.ts` reads the
 * strategy-scan baseline from here, and the old literals
 * (`STRATEGY_SCAN_CRON`, `NIGHTLY_RESEARCH_INTERVAL_SECONDS`)
 * survive only as derived aliases of these values, so existing
 * pins keep compiling. Change the JSON to change a duty's cadence,
 * universe, seed state, or enabled state — no code change, no
 * redeploy of code.
 *
 * Values moved here unchanged from the code literals they replace:
 * - strategy-scan-baseline (`35 * * * *`, NASDAQ100): the
 *   system-armed hourly full-catalog scan (`STRATEGY_SCAN_CRON`,
 *   `src/agents/orchestrator/scheduleMaintenance.ts`).
 * - nightly-research (86400 s, active): the nightly research run
 *   (`NIGHTLY_RESEARCH_INTERVAL_SECONDS`,
 *   `src/services/unifiedScheduleManagement.ts`, #6798 D5).
 * - The other five stored duties (2592000 s, paused): the
 *   schedule floor (`DEFAULT_SCHEDULE_MIN_INTERVAL_SECONDS`,
 *   `src/supra/supratik/config/scheduleFrequencyFloor.ts`) — the seed plants the
 *   floor for every duty; nightly is the one exception because its
 *   cadence is nightly.
 *
 * The retired firing crons (`RENEWAL_DISPATCH_CRON`,
 * `RETENTION_DISPATCH_CRON`, `STALE_LEDGER_SWEEP_DISPATCH_CRON`,
 * `STALE_ASYNC_JOB_SWEEP_DISPATCH_CRON`,
 * `SCHEDULE_WATCHDOG_DISPATCH_CRON`) stay where they are: they
 * are ledger history of the old cadence, not live schedules — the
 * stored rows run at the intervals above.
 *
 * Fail-closed: the file values are validated on every read, and
 * the override seam (`setSystemSchedules`, used by tests to prove
 * a config change applies without a code change) validates before
 * it replaces anything — an invalid definition throws and the
 * previous values stay in place. The cron-shape check mirrors
 * `isValidCron` in `src/schedule.ts` and is kept local on purpose:
 * this module is imported by the management service, so importing
 * the check back from `src/schedule.ts` would risk a module cycle.
 */
import raw from "./system-schedules.json";

/** One system schedule, as the config file declares it. */
export interface SystemScheduleEntry {
  /** Stable record id for the six stored duties; the baseline's origin id. */
  id: string;
  /** Stored-record kind: "internal" for the six duties, "screen" for the baseline. */
  kind: "internal" | "screen";
  /** The SDK callback the duty fires. */
  callback: string;
  /** The provenance origin the Schedules home badges on. */
  origin: string;
  /** "interval" for the six duties, "cron" for the baseline. */
  type: "interval" | "cron";
  /** Interval seconds for type "interval". */
  intervalSeconds?: number;
  /** Five-field cron for type "cron". */
  cron?: string;
  /** Scan universe for the baseline (NASDAQ100). */
  universe?: string;
  /** The state a fresh seed plants: "paused" for five duties, "active" for nightly. */
  state: "paused" | "active";
  /** False removes the duty: no seed, no re-arm, live alarms cancelled. */
  enabled: boolean;
}

/** The file values, validated once at first read. */
let fileEntries: SystemScheduleEntry[] | null = null;

/**
 * The test/override seam: a replacement entry list (validated), or
 * null to restore the file values. Module-global and reset by
 * `afterEach` in the #7420 pins — never a production input.
 */
let overrideEntries: SystemScheduleEntry[] | null = null;

function isValidCronShape(cron: string): boolean {
  const fields = cron.trim().split(/\s+/);
  if (fields.length !== 5) return false;
  const ranges: Array<[number, number]> = [
    [0, 59],
    [0, 23],
    [1, 31],
    [1, 12],
    [0, 7],
  ];
  return fields.every((field, i) => {
    const [min, max] = ranges[i];
    for (const part of field.split(",")) {
      if (part === "") return false;
      const segments = part.split("/");
      if (segments.length > 2) return false;
      const step = segments.length === 2 ? Number(segments[1]) : 1;
      if (!Number.isInteger(step) || step < 1) return false;
      const base = segments[0];
      if (base === "*") continue;
      if (base.includes("-")) {
        const bounds = base.split("-");
        if (bounds.length !== 2) return false;
        const start = Number(bounds[0]);
        const end = Number(bounds[1]);
        if (!Number.isInteger(start) || !Number.isInteger(end)) return false;
        if (start < min || end > max || start > end) return false;
        continue;
      }
      const value = Number(base);
      if (!Number.isInteger(value) || value < min || value > max) return false;
    }
    return true;
  });
}

/**
 * Fail-closed validation of an entry list: every entry needs a
 * non-empty id, callback, and origin, a known kind and type, a
 * well-formed cadence for its type (positive interval seconds, or
 * a five-field cron in range), a seed state, and a boolean
 * enabled; ids must be unique and the list non-empty. Throws
 * naming the offending field; a rejected list is never installed.
 */
export function validateSystemSchedules(entries: unknown): SystemScheduleEntry[] {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error("system schedules: config must be a non-empty list");
  }
  const seen = new Set<string>();
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") {
      throw new Error("system schedules: each entry must be an object");
    }
    const candidate = entry as Partial<SystemScheduleEntry>;
    if (typeof candidate.id !== "string" || candidate.id.trim() === "") {
      throw new Error("system schedules: each entry needs a non-empty id");
    }
    if (seen.has(candidate.id)) {
      throw new Error(`system schedules: duplicate id ${candidate.id}`);
    }
    seen.add(candidate.id);
    if (candidate.kind !== "internal" && candidate.kind !== "screen") {
      throw new Error(`system schedules: entry ${candidate.id} needs kind internal|screen`);
    }
    if (typeof candidate.callback !== "string" || candidate.callback.trim() === "") {
      throw new Error(`system schedules: entry ${candidate.id} needs a non-empty callback`);
    }
    if (typeof candidate.origin !== "string" || candidate.origin.trim() === "") {
      throw new Error(`system schedules: entry ${candidate.id} needs a non-empty origin`);
    }
    if (candidate.type !== "interval" && candidate.type !== "cron") {
      throw new Error(`system schedules: entry ${candidate.id} needs type interval|cron`);
    }
    if (candidate.type === "interval") {
      if (
        typeof candidate.intervalSeconds !== "number" ||
        !Number.isInteger(candidate.intervalSeconds) ||
        candidate.intervalSeconds <= 0
      ) {
        throw new Error(
          `system schedules: entry ${candidate.id} needs positive intervalSeconds`,
        );
      }
    } else if (typeof candidate.cron !== "string" || !isValidCronShape(candidate.cron)) {
      throw new Error(`system schedules: entry ${candidate.id} has an invalid cron`);
    }
    if (candidate.state !== "paused" && candidate.state !== "active") {
      throw new Error(`system schedules: entry ${candidate.id} needs state paused|active`);
    }
    if (typeof candidate.enabled !== "boolean") {
      throw new Error(`system schedules: entry ${candidate.id} needs a boolean enabled`);
    }
    if (candidate.universe !== undefined) {
      if (typeof candidate.universe !== "string" || candidate.universe.trim() === "") {
        throw new Error(`system schedules: entry ${candidate.id} needs a non-empty universe`);
      }
    }
  }
  return (entries as SystemScheduleEntry[]).map((entry) => ({ ...entry }));
}

/** The system schedules from config, in config order. A fresh copy on every call. */
export function getSystemSchedules(): SystemScheduleEntry[] {
  if (overrideEntries) return overrideEntries.map((entry) => ({ ...entry }));
  if (!fileEntries) fileEntries = validateSystemSchedules(raw);
  return fileEntries.map((entry) => ({ ...entry }));
}

/**
 * Override seam for the #7420 pins: install a replacement entry
 * list (validated — an invalid list throws and the current values
 * stay), or pass null to restore the file values.
 */
export function setSystemSchedules(entries: SystemScheduleEntry[] | null): void {
  if (entries === null) {
    overrideEntries = null;
    return;
  }
  overrideEntries = validateSystemSchedules(entries);
}

/** One entry by id, or undefined when the config does not declare it. */
export function getSystemScheduleById(id: string): SystemScheduleEntry | undefined {
  return getSystemSchedules().find((entry) => entry.id === id);
}

/** The strategy-scan baseline entry (kind "screen"), or undefined when removed from config. */
export function getStrategyScanBaseline(): SystemScheduleEntry | undefined {
  return getSystemSchedules().find((entry) => entry.kind === "screen");
}

/** Whether an id is one of the config's system-schedule ids. */
export function isSystemScheduleId(id: string): boolean {
  return getSystemSchedules().some((entry) => entry.id === id);
}

/**
 * Consolidated run-ledger vocabulary + resolvers (leaf, inventory
 * §4): trigger derivation, missing-id literal, and linkage
 * build/normalize shared by the record builder, schedule
 * resolvers, and read normalizers.
 */
import type { JobRunLedgerTrigger, JobRunTrigger, LedgerLinkage } from "../data/jobRunRecordPorts";

/** The eight-valued ledger trigger vocabulary, in derivation order. */
export const LEDGER_TRIGGERS: readonly JobRunLedgerTrigger[] = [
  "scheduled",
  "manual",
  "triggered",
  "copilot",
  "autopilot",
  "worker-cron",
  "async-chain",
  "unknown",
];

export function isLedgerTrigger(value: unknown): value is JobRunLedgerTrigger {
  return typeof value === "string" && (LEDGER_TRIGGERS as readonly string[]).includes(value);
}

/**
 * Derive the ledger trigger for a firing. An explicit valid trigger
 * on the firing payload wins — except an explicit `"unknown"`, which
 * a payload may never stamp (unknown is legacy-rows-only, produced
 * solely by the read normalizer). An absent or invalid explicit
 * trigger falls back to the `triggeredBy` derivation (each of the
 * five dispatch modes maps to itself); an absent `triggeredBy`
 * defaults to `scheduled`, reproducing `resolveScheduleRunTrigger`.
 */
export function resolveLedgerTrigger(
  payload: unknown,
  triggeredBy?: JobRunTrigger | unknown,
): JobRunLedgerTrigger {
  if (payload && typeof payload === "object") {
    const explicit = (payload as Record<string, unknown>).trigger;
    if (isLedgerTrigger(explicit) && explicit !== "unknown") {
      return explicit;
    }
  }
  if (
    triggeredBy === "manual" ||
    triggeredBy === "triggered" ||
    triggeredBy === "copilot" ||
    triggeredBy === "autopilot"
  ) {
    return triggeredBy;
  }
  return "scheduled";
}

/**
 * Issue #3650 — a missing id stringified upstream ("undefined" /
 * "null") is a missing id, never a real one. Any layer that reads an
 * id off untrusted input (a stored payload, a schedule object, a
 * stored row) treats these two literals as absent, so the literal
 * can never be stamped, linked, or rendered as an id. One definition
 * for every layer (#1069): the builder, the resolver, the read
 * normalizer, and the ledger cell all call this.
 */
export function isMissingIdLiteral(value: unknown): boolean {
  return typeof value === "string" && (value.trim() === "undefined" || value.trim() === "null");
}

/** Read one linkage id off a firing payload: a non-empty string, else null. */
function linkageId(payload: unknown, key: string): string | null {
  if (payload && typeof payload === "object") {
    const value = (payload as Record<string, unknown>)[key];
    // Issue #3650 — a poisoned literal is absent, never an id.
    if (typeof value === "string" && value.trim() && !isMissingIdLiteral(value)) return value;
  }
  return null;
}

/**
 * Build the §4 linkage for a firing from its payload, an optional
 * explicit trigger, and the resolved `triggeredBy`. Every field is
 * always present: ids are explicit nulls when the firing names none
 * (a recorded fact, never a missing column). The `scheduleId` rule:
 * the payload's stamped `scheduleId` wins; else the SDK schedule
 * object's id when it is a real schedule id; else null — the
 * `callback:<name>` fallback is a job-id fallback, never a schedule
 * id, and must not be laundered into one.
 */
export function buildLedgerLinkage(input: {
  payload?: unknown;
  schedule?: { id?: unknown } | undefined;
  triggeredBy?: JobRunTrigger | unknown;
  trigger?: JobRunLedgerTrigger | unknown;
}): LedgerLinkage {
  const trigger =
    isLedgerTrigger(input.trigger) && input.trigger !== "unknown"
      ? input.trigger
      : resolveLedgerTrigger(input.payload, input.triggeredBy);
  const stampedScheduleId = linkageId(input.payload, "scheduleId");
  const scheduleObjectId =
    input.schedule && typeof input.schedule.id === "string" && input.schedule.id
      ? input.schedule.id
      : null;
  return {
    trigger,
    scheduleId: stampedScheduleId ?? scheduleObjectId,
    asyncJobId: linkageId(input.payload, "asyncJobId"),
    workflowId: linkageId(input.payload, "workflowId"),
  };
}

/**
 * Normalize linkage read back from storage (legacy rows predate
 * S1 and carry none of the four fields). A missing trigger reads
 * as `"unknown"` — the only place `unknown` is ever produced — and
 * missing ids read as explicit nulls. No silent backfill: this
 * normalizes the READ value only; it never writes anything back.
 */
export function normalizeLedgerLinkage(
  value: Partial<LedgerLinkage> | null | undefined,
): LedgerLinkage {
  return {
    trigger: value && isLedgerTrigger(value.trigger) ? value.trigger : "unknown",
    scheduleId:
      value &&
      typeof value.scheduleId === "string" &&
      value.scheduleId &&
      !isMissingIdLiteral(value.scheduleId)
        ? value.scheduleId
        : null,
    asyncJobId:
      value &&
      typeof value.asyncJobId === "string" &&
      value.asyncJobId &&
      !isMissingIdLiteral(value.asyncJobId)
        ? value.asyncJobId
        : null,
    workflowId:
      value &&
      typeof value.workflowId === "string" &&
      value.workflowId &&
      !isMissingIdLiteral(value.workflowId)
        ? value.workflowId
        : null,
  };
}

/** The 30-minute tick — the wake-up behind every tick-evaluated firing. */
export const WORKER_TICK_CRON = "*/30 * * * *";

/** Linkage for a Worker cron dispatch: a cron run's scheduleId IS its cron expression. */
export function cronDispatchLinkage(cron: string): LedgerLinkage {
  return { trigger: "worker-cron", scheduleId: cron, asyncJobId: null, workflowId: null };
}

/** Linkage for the 30-minute tick's piggyback dispatches. */
export const WORKER_TICK_LINKAGE: LedgerLinkage = cronDispatchLinkage(WORKER_TICK_CRON);

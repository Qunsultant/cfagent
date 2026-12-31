/**
 * Issue #2964 — the per-run recording wrapper for orchestrator
 * schedule callbacks. One helper serves both firing paths:
 *
 * - SDK firings: the Agents SDK calls the agent method as
 *   method.call(this, payload, schedule), so the method wrapper
 *   passes the schedule object and the job id resolves from
 *   schedule.id.
 * - Manual triggers: the trigger route stamps trigger "manual" +
 *   scheduleId into the payload (and makeRunScheduleCallback passes
 *   only the payload), so the job id resolves from payload.scheduleId.
 *
 * The delegate's outcome object is the record's truth (the
 * callbacks deliberately never throw for failed/skipped runs, so a
 * throw-based record would mislabel them). A delegate that returns
 * void (non-creatable callbacks invoked from the trigger route)
 * records an invocation-level success — documented as such, since
 * the callback itself reports no outcome. A throwing delegate
 * records a failure and the throw still propagates (SDK retry
 * policy and trigger-route error handling are preserved).
 * Recording itself never breaks the callback: store failures are
 * swallowed.
 */
import {
  createJobRunRecordAdapter,
  recordLedgerRunD1,
  resolveLedgerAttribution,
  type LedgerAttribution   } from "@supra/flo/data/ports/createJobRunRecordPorts";
import {
  type D1JobRunRecordStore  } from "@supra/flo/data/adapters/d1JobRunRecordAdapter";
import { normalizeRunProvenance, type JobRunProvenance   } from "@supra/flo/data/ports/jobPipelinePorts";
import {
  buildCronDispatchRecord,
  type CronDispatchRecordInput,
} from "../../../services/consolidatedCronEntries";
import {
  resolveScheduleRunJobId,
  resolveScheduleRunTrigger,
  type JobRunRecord,
} from "../../supraflo/core/jobRunRecords";
import { buildLedgerLinkage } from "../../../services/consolidatedScheduling";
import type { ScheduledCallbackOutcome } from "./scheduleCallbackTypes";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import { OBS_LEDGER_WRITE_FAILED, formatCatalogMessage } from "../../../observability/otelMessages";
import {
  checkScheduleFiringRate,
  resolveEffectiveScheduleFiringEnabled,
} from "../../../services/scheduleControls";
import { createD1UnifiedSchedulePorts } from "../adapters/createUnifiedSchedulePorts";
import { findStoredRecordForFiring } from "../../../services/unifiedScheduleManagement";

type OutcomeInput = ScheduledCallbackOutcome | void;

function normalize(outcome: OutcomeInput): ScheduledCallbackOutcome {
  if (!outcome) {
    return { outcome: "success", descriptor: "manual trigger invoked" };
  }
  if (outcome.outcome === "failure" && !outcome.error) {
    return { ...outcome, error: "callback failed" };
  }
  if (outcome.outcome === "skipped" && !outcome.detail) {
    return { ...outcome, detail: "skipped by callback" };
  }
  return outcome;
}

/**
 * Issue #4001 (follow-up): what a failed ledger write reports. The hook
 * runs only when the store throws; recording still never breaks the
 * callback, and a throwing hook is swallowed the same way.
 */
export interface ScheduleCallbackRecordFailure {
  jobId: string;
  operation: string;
  outcome: JobRunRecord["outcome"];
  error: string;
}

export interface RecordScheduleCallbackRunOptions {
  /**
   * Called (best-effort) when the ledger store throws, so a silent
   * production-only write failure is named instead of vanishing.
   * When omitted and `audit` is present, the default is the shared
   * namer `nameLedgerWriteFailure(audit,
   * "schedule.ledger_write_failed")` — see below.
   */
  onRecordFailure?: (failure: ScheduleCallbackRecordFailure) => void;
  /**
   * Issue #5085 (S6) — the audit sink for the default failure
   * namer. The nine orchestrator.ts sites (under the #992 line
   * budget) pass this one field instead of a per-site hook; the
   * copilot site passes an explicit `onRecordFailure` with its own
   * event type instead. A site with neither gets the OBS-1020 log
   * floor in `storeRecord` (named, never silent), just no audit
   * event.
   */
  audit?: LedgerWriteFailureAudit;
  /**
   * Issue #6482 — the Worker env for the kill-switch + firing-rate
   * resolution (managed setting > env carrier > default). Absent,
   * the managed setting and the defaults still apply; the env
   * carrier simply has no value to read.
   */
  env?: unknown;
}

/**
 * Issue #5085 (S6, observability program #5080) — the ONE namer
 * for a failed runs-ledger write. A failed write is always named
 * twice: once as an audit event (the attributable record, with the
 * job id and the store error) and once as a coded OBS-1020
 * structured-log line (the queryable signal). Sites reach it two
 * ways: an explicit `onRecordFailure` hook (the copilot site, with
 * its own event type `stock_copilot.ledger_write_failed`), or the
 * `audit` option on `recordScheduleCallbackRun`, which applies this
 * namer by default with `schedule.ledger_write_failed`. A site with
 * neither still gets the OBS-1020 log floor in `storeRecord`
 * (named, never silent), just no audit event. The #4921 KV marker
 * sink is the follow-up mechanism for naming a failure the SQL
 * path cannot report at all; OBS-1020 names it on the audit/log
 * path that exists today.
 *
 * The hook itself never breaks the callback: a throwing audit is
 * swallowed, and the structured logger never fails its caller.
 */
export type LedgerWriteFailureAudit = (
  type: string,
  agent: "orchestrator",
  payload: Record<string, unknown>,
) => void;

const ledgerWriteFailureLog = createStructuredLogger(
  createObservabilitySink({}),
  { component: "supra/supratik/core/scheduleCallbackRunRecords" },
);

/** Issue #6482 — the firing-rate guardrail's log floor (the audit sink carries the coded observation; this line is the queryable signal). */
const firingRateLog = createStructuredLogger(
  createObservabilitySink({}),
  { component: "supra/supratik/core/scheduleCallbackRunRecords" },
);

export function nameLedgerWriteFailure(
  audit: LedgerWriteFailureAudit,
  eventType: string,
  extra?: Record<string, unknown>,
): (failure: ScheduleCallbackRecordFailure) => void {
  return (failure) => {
    try {
      audit(eventType, "orchestrator", {
        code: "ledger_write_failed",
        jobId: failure.jobId,
        operation: failure.operation,
        error: failure.error,
        ...(extra ?? {}),
      });
    } catch {
      // Reporting a failed record must never break the callback.
    }
    ledgerWriteFailureLog.error(
      "ledger.write_failed",
      {
        message: `[run-ledger] ${formatCatalogMessage(OBS_LEDGER_WRITE_FAILED, { jobId: failure.jobId, error: failure.error })}`,
        jobId: failure.jobId,
        operation: failure.operation,
      },
      { errorCode: OBS_LEDGER_WRITE_FAILED },
    );
  };
}

async function storeRecord(
  ledger: D1JobRunRecordStore | null,
  attribution: LedgerAttribution,
  record: Omit<JobRunRecord, "system">,
  onRecordFailure?: RecordScheduleCallbackRunOptions["onRecordFailure"],
): Promise<void> {
  try {
    if (!ledger) {
      throw new Error(
        "[run-ledger] D1 run-ledger binding unbound (AGENT_DB): the schedule callback run cannot be recorded; configure the binding rather than recording nowhere (#6101).",
      );
    }
    await recordLedgerRunD1(
      ledger,
      { system: "orchestrator-schedule", ...record },
      attribution,
    );
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    // Recording never breaks the callback — but a swallowed store
    // failure is unobservable, so a caller that supplied a hook hears
    // about it (best-effort; a throwing hook is swallowed too). A
    // caller with no hook still gets the OBS-1020 log floor below:
    // named, never silent.
    if (onRecordFailure) {
      try {
        onRecordFailure({
          jobId: record.jobId,
          operation: record.operation,
          outcome: record.outcome,
          error,
        });
      } catch {
        // Reporting a failed record must never break the callback either.
      }
    } else {
      ledgerWriteFailureLog.error(
        "ledger.write_failed",
        {
          message: `[run-ledger] ${formatCatalogMessage(OBS_LEDGER_WRITE_FAILED, { jobId: record.jobId, error })}`,
          jobId: record.jobId,
          operation: record.operation,
        },
        { errorCode: OBS_LEDGER_WRITE_FAILED },
      );
    }
  }
}

/**
 * Issue #3121 S5 — record one Worker cron dispatch. The entry
 * points report their dispatch (success / failure / skipped) back
 * through the background-gated record route; this helper builds the
 * row via `buildCronDispatchRecord` and stores it with the D1
 * writer. A build or store failure throws so the route can answer
 * 500 — the Worker-side poster logs that and moves on; a failed
 * record must never silently read as a stored one. An unbound D1
 * throws the same way (named, never a silent no-op).
 */
export async function recordCronDispatchRun(
  ledger: D1JobRunRecordStore | null,
  parsed: CronDispatchRecordInput,
  attribution?: Partial<LedgerAttribution>,
): Promise<void> {
  if (!ledger) {
    throw new Error(
      "[run-ledger] D1 run-ledger binding unbound (AGENT_DB): the cron dispatch run cannot be recorded; configure the binding rather than recording nowhere (#6101).",
    );
  }
  // Issue #3121 Phase 2 (#3123): the dispatch row is pre-built by
  // buildCronDispatchRecord (which validates through the same
  // builder, then restamps the system to "worker-cron"); it records
  // through the one entry, which re-validates the built row.
  await recordLedgerRunD1(ledger, buildCronDispatchRecord(parsed), attribution);
}

/**
 * Issue #3655: broker + data-provider + mode provenance for the ledger
 * row, read from the firing schedule payload (recorded at creation).
 * A payload without them records no provenance — never a fresh ambient
 * read at fire time, never a guessed broker.
 *
 * Issue #5100 (F3 of #5094): the binding tuple rides the same way —
 * read from the firing payload, so a refused run's skipped record
 * still proves which account was (not) executed against.
 */
function payloadProvenance(payload: unknown): {
  brokerId?: string;
  dataProviderId?: string;
  mode?: "live" | "paper";
  modeSource?: "pin" | "selection" | "inference";
  accountType?: string;
  accountId?: string;
  bindingScope?: string;
  bindingSource?: string;
} {
  if (!payload || typeof payload !== "object") return {};
  const p = payload as Record<string, unknown>;
  return {
    ...(typeof p.brokerId === "string" && p.brokerId ? { brokerId: p.brokerId } : {}),
    ...(typeof p.dataProviderId === "string" && p.dataProviderId
      ? { dataProviderId: p.dataProviderId }
      : {}),
    ...(p.mode === "live" || p.mode === "paper" ? { mode: p.mode } : {}),
    // Issue #3655 (effective mode): the resolver source rides the
    // ledger row with the mode (creation-stamped, never re-derived).
    ...(p.modeSource === "pin" || p.modeSource === "selection" || p.modeSource === "inference"
      ? { modeSource: p.modeSource }
      : {}),
    ...(typeof p.accountType === "string" && p.accountType ? { accountType: p.accountType } : {}),
    ...(typeof p.accountId === "string" && p.accountId ? { accountId: p.accountId } : {}),
    ...(typeof p.bindingScope === "string" && p.bindingScope ? { bindingScope: p.bindingScope } : {}),
    ...(typeof p.bindingSource === "string" && p.bindingSource ? { bindingSource: p.bindingSource } : {}),
  };
}

/**
 * Issue #6557 — the four provenance facts a firing schedule payload
 * carries, as the engine's `JobRunProvenance` carrier. Null when the
 * payload names none of them (the engine then records explicit nulls);
 * otherwise every field is present, with a null for the fact the payload
 * omitted — never an inferred value. Reads the SAME parser the schedule
 * run record uses, so the two surfaces cannot drift.
 */
export function payloadRunProvenance(payload: unknown): JobRunProvenance | null {
  // Issue #6584 — the field rule lives in the carrier's own module
  // (normalizeRunProvenance), so the sync path and the workflow-shard
  // path cannot drift; this function only adds the payload rule that a
  // payload naming NONE of the four is no carrier at all.
  const carrier = normalizeRunProvenance(payloadProvenance(payload));
  if (!carrier) return null;
  const named =
    carrier.brokerId !== null ||
    carrier.dataProviderId !== null ||
    carrier.mode !== null ||
    carrier.modeSource !== null;
  return named ? carrier : null;
}

export async function recordScheduleCallbackRun(
  callback: string,
  payload: unknown,
  schedule: { id?: unknown } | undefined,
  run: () => Promise<OutcomeInput>,
  options?: RecordScheduleCallbackRunOptions,
): Promise<void> {
  const started = new Date().toISOString();
  // Issue #6101 — the ledger is D1: the store resolves from the
  // caller's env (AGENT_DB + the ledger attribution), built
  // synchronously with a lazily-ensured schema. The DO `sql` below
  // stays for the kill-switch + firing-rate settings reads only.
  const ledgerEnv = options?.env as
    | { AGENT_DB?: unknown; IAAA_TENANT_ID?: unknown; PLATFORM_ID?: unknown }
    | null
    | undefined;
  const ledgerStore = createJobRunRecordAdapter(ledgerEnv);
  const ledgerAttribution = resolveLedgerAttribution(ledgerEnv);
  // Issue #3121 S1 — the §4 consolidated-ledger linkage, stamped at
  // this write site: the trigger resolves from the firing payload
  // (the trigger route stamps `trigger: "triggered"` + `scheduleId`
  // on Run-now triggers, #6503; SDK firings carry the stored
  // schedule payload),
  // the schedule id is the real schedule id when one exists (the
  // `callback:<name>` job-id fallback is never laundered into a
  // schedule id), and asyncJobId/workflowId ride the payload when a
  // producer stamped them — explicit nulls otherwise.
  const jobId = resolveScheduleRunJobId(callback, payload, schedule);
  const linkage = buildLedgerLinkage({
    payload,
    schedule,
    triggeredBy: resolveScheduleRunTrigger(payload),
  });
  // Issue #5085 (S6) — the default namer: an explicit hook wins;
  // otherwise an `audit` sink applies the shared namer, and a site
  // with neither still gets the OBS-1020 log floor in storeRecord.
  const onRecordFailure =
    options?.onRecordFailure ??
    (options?.audit
      ? nameLedgerWriteFailure(options.audit, "schedule.ledger_write_failed")
      : undefined);
  // Issue #6482 — the kill-switch gate, the ONE choke point every
  // recorded schedule firing passes through. When firing is
  // disabled (managed setting > env carrier > default ON), a
  // SCHEDULED firing records a skipped run naming the halt and
  // never invokes the callback — the armed schedule stops firing
  // from configuration. A manual trigger is never halted: the
  // switch stops scheduled firings, not an operator's explicit
  // run-now. The skipped record keeps the missed-schedule sweep
  // quiet (it reads the latest ledger run per schedule) and the
  // halt is observable in the ledger. The gate itself never breaks
  // a firing: a settings-read failure degrades to firing allowed.
  const isManualTrigger = resolveScheduleRunTrigger(payload) === "manual";
  if (!isManualTrigger) {
    let firingEnabled = true;
    try {
      firingEnabled = (await resolveEffectiveScheduleFiringEnabled(options?.env)).enabled;
    } catch {
      firingEnabled = true;
    }
    if (!firingEnabled) {
      const haltDetail =
        "Schedule firing halted by the kill-switch (schedule.firingEnabled off): the armed schedule stays armed but does not run. Turn firing on in the schedules home to resume.";
      await storeRecord(
        ledgerStore,
        ledgerAttribution,
        {
          jobId,
          operation: callback,
          started,
          finished: new Date().toISOString(),
          outcome: "skipped",
          triggeredBy: resolveScheduleRunTrigger(payload),
          ...payloadProvenance(payload),
          ...linkage,
          detail: haltDetail,
        },
        onRecordFailure,
      );
      if (options?.audit) {
        try {
          options.audit("schedule.firing_halted", "orchestrator", {
            code: "schedule_firing_halted",
            callback,
            scheduleId: typeof schedule?.id === "string" ? schedule.id : jobId,
            jobId,
          });
        } catch {
          // Reporting a halt must never break the callback either.
        }
      }
      return;
    }
  }
  // Issue #6503 (G3) — the paused gate, the second choke point
  // every recorded schedule firing passes through (beside the
  // kill-switch above). A SCHEDULED firing whose stored row is
  // paused or deleted records a skipped run naming the pause and
  // never invokes the callback: pause cancels the live alarm, but
  // a stale alarm that survived the cancel must not fire the row.
  // Only trigger "scheduled" is gated: an explicit dispatch —
  // manual, Run Now ("triggered"), copilot, autopilot — is an
  // operator/agent action, not the schedule firing on its own, so
  // it is never blocked here. (The trigger route refuses a paused
  // row with 409 before dispatch; the manual fallbacks
  // trigger-renew / trigger-retention carry no schedule id at all,
  // so no row resolves and they fire.) A firing with no stored
  // row, or a store the gate cannot read (unbound AGENT_DB, a
  // failed read), fires: the gate never breaks a firing it cannot
  // attribute, the kill-switch precedent. The skipped record keeps
  // the missed-schedule sweep quiet (it reads the latest ledger
  // run per schedule) and the pause is observable in the ledger.
  if (resolveScheduleRunTrigger(payload) === "scheduled") {
    let pausedRecord: { id: string; state: string } | undefined;
    try {
      const d1 = (options?.env as { AGENT_DB?: unknown } | null | undefined)?.AGENT_DB;
      if (d1) {
        const store = createD1UnifiedSchedulePorts({ d1: d1 as never }).unifiedSchedules;
        pausedRecord = await findStoredRecordForFiring(store, {
          scheduleId: linkage.scheduleId,
          alarmId: typeof schedule?.id === "string" ? schedule.id : null,
        });
      }
    } catch {
      pausedRecord = undefined;
    }
    if (pausedRecord && (pausedRecord.state === "paused" || pausedRecord.state === "deleted")) {
      const pauseDetail =
        `Schedule firing skipped: the stored schedule '${pausedRecord.id}' is ${pausedRecord.state} — resume it to fire on schedule. ` +
        `A stale live alarm fired this callback after the pause cancelled the alarm; the stored state, not the alarm, decides.`;
      await storeRecord(
        ledgerStore,
        ledgerAttribution,
        {
          jobId,
          operation: callback,
          started,
          finished: new Date().toISOString(),
          outcome: "skipped",
          triggeredBy: resolveScheduleRunTrigger(payload),
          ...payloadProvenance(payload),
          ...linkage,
          detail: pauseDetail,
        },
        onRecordFailure,
      );
      if (options?.audit) {
        try {
          options.audit("schedule.firing_paused", "orchestrator", {
            code: "schedule_firing_paused",
            callback,
            scheduleId: pausedRecord.id,
            jobId,
          });
        } catch {
          // Reporting a pause-skip must never break the callback either.
        }
      }
      return;
    }
  }
  try {
    const outcome = normalize(await run());
    await storeRecord(ledgerStore, ledgerAttribution, {
      jobId,
      operation: callback,
      started,
      finished: new Date().toISOString(),
      outcome: outcome.outcome,
      triggeredBy: resolveScheduleRunTrigger(payload),
      ...payloadProvenance(payload),
      // Issue #6301 — the outcome's resolved binding wins over the
      // payload stamp: a blank payload stamps nothing, and the run's
      // broker/mode is what the guard resolved from the one defaults
      // home. A stamped payload's modeSource survives when the outcome
      // carries none (the guard only sets it when it resolved the mode).
      ...(outcome.brokerId ? { brokerId: outcome.brokerId } : {}),
      ...(outcome.mode ? { mode: outcome.mode } : {}),
      ...(outcome.modeSource ? { modeSource: outcome.modeSource } : {}),
      ...linkage,
      ...(outcome.error ? { error: outcome.error } : {}),
      ...(outcome.detail ? { detail: outcome.detail } : {}),
      ...(outcome.descriptor ? { descriptor: outcome.descriptor } : {}),
      ...(outcome.artifactRefs ? { artifactRefs: outcome.artifactRefs } : {}),
    }, onRecordFailure);
    // Issue #6482 — the firing-rate guardrail, evaluated on the
    // firing path (best-effort: a store or sink failure never breaks
    // the firing). When firings in the trailing window exceed the
    // configured threshold, the coded observation goes out through
    // the audit sink (at most once per window). It runs after a real
    // run only — halted firings never re-alert.
    try {
      const rate = await checkScheduleFiringRate(options?.env, Date.now(), (type, body) => {
        if (options?.audit) options.audit(type, "orchestrator", body);
      });
      if (rate.exceeded && rate.alerted) {
        firingRateLog.warn("schedule.firing_rate_exceeded", {
          message: `[schedules] Schedule firings exceeded the configured rate (${rate.count} in ${rate.windowMinutes}m, threshold ${rate.threshold}).`,
          count: rate.count,
          threshold: rate.threshold,
          windowMinutes: rate.windowMinutes,
        });
      }
    } catch {
      // The guardrail never breaks the firing.
    }
  } catch (err) {
    await storeRecord(ledgerStore, ledgerAttribution, {
      jobId,
      operation: callback,
      started,
      finished: new Date().toISOString(),
      outcome: "failure",
      triggeredBy: resolveScheduleRunTrigger(payload),
      ...payloadProvenance(payload),
      ...linkage,
      error: err instanceof Error ? err.message : String(err),
    }, onRecordFailure);
    throw err;
  }
}

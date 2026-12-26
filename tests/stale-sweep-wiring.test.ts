/**
 * Issue #618 (phase-2 P2-3.3) — the stale-task sweep from #615 is wired
 * into the orchestrator's existing maintenance path: a scheduled
 * callback sweeps both ledgers for the instance's user, service trigger runs
 * one sweep immediately, and the recurring sweep is a stored monthly
 * schedule seeded by the service-trigger reconcile (#6503 — the 6-hourly
 * interval arm and its ensureStaleSweepSchedule are retired).
 *
 * Issue #3121 (SupraTik phase 1) — the dispatch + reconcile moved to
 * ScheduledAgent (items 2–3): the service-trigger reconcile leg and the
 * callback methods live on ScheduledAgent now; the one-shot sweep legs
 * stay on the orchestrator's onStart too (additive, per-instance rows),
 * and the ledger-sweep execution stays in
 * sweepStaleLedgerTasksUnrecorded on the orchestrator, reached via the
 * execute RPC. The onStart pins below therefore read both hosts.
 *
 * Source-evidence tests, the repo idiom for Durable Object wiring that
 * vitest cannot instantiate. Ledger sweep semantics themselves are
 * covered by tests/research-task-ledger.test.ts and
 * tests/screener-task-ledger.test.ts (#615).
 */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

// #8628: the sweep execution moved to SupraTik core/ledgerSweep.ts;
// the Worker host keeps the forwarding shim. Read both homes.
const orchestrator =
  fs.readFileSync(
    path.join(process.cwd(), "src/supra/supravia/adapters/orchestratorWorkerHost.ts"),
    "utf8",
  ) +
  "\n" +
  fs.readFileSync(path.join(process.cwd(), "src/supra/supratik/core/ledgerSweep.ts"), "utf8");

// #7606: onStart + callback wrappers live in the SupraTik core.
const scheduler =
  fs.readFileSync(path.join(process.cwd(), "src/supra/supratik/core/serviceTriggers.ts"), "utf8") +
  "\n" +
  fs.readFileSync(path.join(process.cwd(), "src/supra/supratik/core/callbackExecution.ts"), "utf8");

const management = fs.readFileSync(
  path.join(process.cwd(), "src/services/unifiedScheduleManagement.ts"),
  "utf8",
);

const catalogue = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "src/supra/supratik/config/job-catalogue.json"), "utf8"),
) as { jobs: Array<Record<string, unknown>> };

function catalogueEntry(id: string) {
  const entry = catalogue.jobs.find((j) => j.id === id);
  expect(entry, `expected a catalogue entry for ${id}`).toBeDefined();
  return entry!;
}

/** Slice from a marker to the next top-level method definition. */
function region(from: string, to = "\n  async "): string {
  // The sweep body lives in ledgerSweep.ts (#8628) as
  // sweepStaleLedgerTasksDirect; the host method is a shim.
  const start =
    from === "async sweepStaleLedgerTasks("
      ? orchestrator.indexOf("export async function sweepStaleLedgerTasksDirect(")
      : orchestrator.indexOf(from);
  expect(start, `expected to find: ${from}`).toBeGreaterThanOrEqual(0);
  const end = orchestrator.indexOf(to, start + from.length);
  return orchestrator.slice(start, end === -1 ? undefined : end);
}

/** Same slice over the scheduler's source (SupraTik phase 1 home). */
function schedulerRegion(from: string, to = "\n  async "): string {
  const start = scheduler.indexOf(from);
  expect(start, `expected to find: ${from}`).toBeGreaterThanOrEqual(0);
  const end = scheduler.indexOf(to, start + from.length);
  return scheduler.slice(start, end === -1 ? undefined : end);
}

/** Slice from a marker to the next top-level function definition in the management module. */
function managementRegion(from: string, to = "\nexport "): string {
  const start = management.indexOf(from);
  expect(start, `expected to find: ${from}`).toBeGreaterThanOrEqual(0);
  const end = management.indexOf(to, start + from.length);
  return management.slice(start, end === -1 ? undefined : end);
}

describe("stale sweep wiring (#618)", () => {
  it("defines the sweepStaleLedgerTasks scheduled callback", () => {
    expect(orchestrator).toContain("async sweepStaleLedgerTasks(");
  });

  it("sweeps both ledgers for the resolved user", () => {
    const cb = region("async sweepStaleLedgerTasks(");
    expect(cb).toContain("runResearchTaskRecoverySweep(");
    expect(cb).toContain("sweepStaleScreenerTasks()");
    expect(cb).toContain("contextUserLogin");
    expect(cb).toContain("payload?.userLogin");
  });

  it("isolates each ledger's sweep so one failure cannot block the other", () => {
    const cb = region("async sweepStaleLedgerTasks(");
    const catches = cb.match(/catch/g) ?? [];
    expect(catches.length).toBeGreaterThanOrEqual(2);
  });

  it("runs monthly as a stored schedule, not a 6-hour interval arm", () => {
    // #6503 — the 6-hour STALE_SWEEP_INTERVAL_SECONDS arm is retired:
    // the sweep is a stored platform-level schedule, monthly per
    // #6489. The catalogue entry is the source of truth for the
    // default cadence.
    const entry = catalogueEntry("sweep-stale-ledger-tasks");
    expect(entry.callback).toBe("sweepStaleLedgerTasks");
    expect(entry.defaultIntervalSeconds).toBe(2592000);
    expect(orchestrator).not.toContain("STALE_SWEEP_INTERVAL_SECONDS");
    expect(orchestrator).not.toContain("ensureStaleSweepSchedule");
  });

  it("the service-trigger reconcile seeds the stored schedule idempotently (get-first)", () => {
    // The reconcile leg moved to ScheduledAgent's onStart (item 3).
    const start = schedulerRegion("async runServiceTriggers(");
    expect(start).toContain("reconcileSystemScheduleRecords");
    // Issue #7420 — the sweep definitions live in config now, not
    // in the seed function's literals: the seed derives from
    // src/supra/supratik/config/system-schedules.json, and the ledger sweep keeps its
    // per-user payload.
    const specs = managementRegion("export function systemScheduleSeedSpecs(");
    expect(specs).toContain("getSystemSchedules()");
    expect(specs).toContain("STALE_LEDGER_SWEEP_RECORD_ID");
    const config = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), "src/supra/supratik/config/system-schedules.json"),
        "utf8",
      ),
    ) as Array<Record<string, unknown>>;
    const ledger = config.find((entry) => entry.id === "sweep-stale-ledger-tasks");
    expect(ledger?.callback).toBe("sweepStaleLedgerTasks");
    const reconcile = managementRegion("export async function reconcileSystemScheduleRecords(");
    expect(reconcile).toContain("deps.store.get(spec.id)");
    expect(reconcile).toContain("if (!existing)");
    // Issue #6798 (J1): the seeded local is named `seeded` now, and
    // the seeded record flows on into the reconcile leg (no `continue`).
    expect(reconcile).toContain("await deps.store.save(seeded)");
    // The existence check must precede the seed save.
    expect(reconcile.indexOf("deps.store.get(spec.id)")).toBeLessThan(
      reconcile.indexOf("await deps.store.save(seeded)"),
    );
  });

  it("service trigger runs an initial sweep and reconciles the stored schedule", () => {
    // SupraTik phase 1, item 6: the one-shot ledger-sweep leg moved
    // to ScheduledAgent's onStart with the job's home (the sweep
    // targets shared tables, so a second one-shot on the
    // orchestrator would be pure duplication); the reconcile leg
    // lives there since item 3. Both assertions read the scheduler.
    const start = schedulerRegion("async runServiceTriggers(");
    expect(start).toContain("sweepStaleLedgerTasks");
    expect(start).toContain("reconcileSystemScheduleRecords");
  });
});

describe("retention pruning rides the sweep callback (#635)", () => {
  it("the callback also prunes both ledgers", () => {
    const cb = region("async sweepStaleLedgerTasks(");
    // #7895: research pruning rides runResearchTaskRecoverySweep
    // (prune is part of the sweep result); screener pruning keeps
    // its agent call until its own DO exit.
    expect(cb).toContain("runResearchTaskRecoverySweep(");
    expect(cb).toContain("pruneExpiredScreenerTasks(");
  });
});

describe("stale async-job sweep wiring (#3784)", () => {
  it("defines the sweepStaleAsyncJobs scheduled callback delegating to asyncJobs", () => {
    // The callback moved to ScheduledAgent (item 2); the local sweep
    // calls the SupraTik direct host fn (core/jobs.ts) with the
    // asyncJobs context — Issue #7215 moved the local leg direct,
    // and the orchestrator's sweep rides the deprecated RPC.
    expect(scheduler).toContain("async sweepStaleAsyncJobs(");
    const cb = schedulerRegion("async sweepStaleAsyncJobs(");
    expect(cb).toContain("sweepStaleAsyncJobsOnHost(this.asyncJobsContext())");
  });

  it("runs monthly as a stored schedule, not a 15-minute interval arm", () => {
    // #6503 — the 15-minute STALE_ASYNC_JOB_SWEEP_INTERVAL_SECONDS
    // arm is retired: the sweep is a stored platform-level schedule,
    // monthly per #6489. The catalogue entry is the source of truth
    // for the default cadence.
    const entry = catalogueEntry("sweep-stale-async-jobs");
    expect(entry.callback).toBe("sweepStaleAsyncJobs");
    expect(entry.defaultIntervalSeconds).toBe(2592000);
    expect(orchestrator).not.toContain("STALE_ASYNC_JOB_SWEEP_INTERVAL_SECONDS");
    expect(orchestrator).not.toContain("ensureStaleAsyncJobSweepSchedule");
  });

  it("the service-trigger reconcile seeds the stored schedule idempotently (get-first)", () => {
    // The reconcile leg moved to ScheduledAgent's onStart (item 3).
    const start = schedulerRegion("async runServiceTriggers(");
    expect(start).toContain("reconcileSystemScheduleRecords");
    // Issue #7420 — the sweep definitions live in config now, not
    // in the seed function's literals: the seed derives from
    // src/supra/supratik/config/system-schedules.json.
    const specs = managementRegion("export function systemScheduleSeedSpecs(");
    expect(specs).toContain("getSystemSchedules()");
    const config = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), "src/supra/supratik/config/system-schedules.json"),
        "utf8",
      ),
    ) as Array<Record<string, unknown>>;
    const asyncSweep = config.find((entry) => entry.id === "sweep-stale-async-jobs");
    expect(asyncSweep?.callback).toBe("sweepStaleAsyncJobs");
    const reconcile = managementRegion("export async function reconcileSystemScheduleRecords(");
    expect(reconcile).toContain("deps.store.get(spec.id)");
    expect(reconcile).toContain("if (!existing)");
    // Issue #6798 (J1): the seeded local is named `seeded` now.
    expect(reconcile).toContain("await deps.store.save(seeded)");
    // The existence check must precede the seed save.
    expect(reconcile.indexOf("deps.store.get(spec.id)")).toBeLessThan(
      reconcile.indexOf("await deps.store.save(seeded)"),
    );
  });

  it("orchestrator onStart is empty; the stored schedule reconciles on ScheduledAgent", () => {
    // #7893: nothing deterministic runs on Orchestrator wake — the
    // one-shot sweep leg is deleted; the stored-schedule stale
    // sweep is the recovery path. The reconcile leg lives on
    // ScheduledAgent's service trigger (item 3).
    const start = region("async onStart(");
    expect(start).not.toContain("sweepStaleAsyncJobs");
    expect(schedulerRegion("async runServiceTriggers(")).toContain(
      "reconcileSystemScheduleRecords",
    );
  });
});

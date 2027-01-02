/**
 * SupraTik core — the portable goal-tick engine (#7603, first slice
 * of the #7602 dispatcher move).
 *
 * This is the goal evaluation loop that used to live inline in
 * `ScheduledAgent.onCron`, extracted behind explicit ports
 * (../ports/tick.ts) with zero firer, behaviour, record, or
 * provenance change: both of today's clocks (the Worker half-hourly RPC
 * and the DO heartbeat alarm) keep firing exactly as they did, the
 * host adapter in the ScheduledAgent DO wires the ports to today's
 * stores, and the alarm riders still dispatch from the host after
 * the engine returns. A later cutover slice can wire the same
 * engine to a Worker Cron / Queues / croner host without touching
 * this loop; that slice — not this one — owns the atomic D1
 * goal-firing claim and any firer change.
 *
 * The engine imports no host surface: no Durable Object storage,
 * no agent binding, no schedule-arming API. Everything it reads or
 * writes arrives through `GoalTickEnginePorts`; the one operation
 * port (`executeGoal`) carries the host's operation branches.
 */
import { BusinessError, codedMessage } from "../../../outcomes/outcomeAspects";
import type { ScheduledGoal, ScheduleTick } from "../../../schedule";
import type { UnifiedScheduleRecord } from "../ports/unifiedSchedulePorts";
// Issue #3121 S3 — the tick evaluates through the S1 shared
// primitives: `isDue` is the S1 module's verbatim re-export of
// src/schedule.ts (one implementation, never reimplemented), and
// the ledger linkage is the same module's resolver.
import {
  buildLedgerLinkage,
  isDue,
} from "../../../services/consolidatedScheduling";
import type {
  GoalTickEngineInput,
  GoalTickEnginePorts,
  GoalTickEngineResult,
  RecordGoalRunFn,
} from "../ports/tick";

/**
 * Run one goal tick: alarm gate, goal load, the due-goal loop
 * (pending-approval check, firing claim, budget check, the
 * operation port), the missed-schedule watchdog, goal save, and
 * the tick record — in exactly the order the inline `onCron` ran
 * them, with the same counters, errors, records, and `lastRun`
 * stamping/non-stamping. The host runs the alarm riders after this
 * returns when `alarmUserLogin` is non-null.
 */
export async function runGoalTick(
  input: GoalTickEngineInput,
  ports: GoalTickEnginePorts,
): Promise<GoalTickEngineResult> {
  const { now } = input;
  const tick: ScheduleTick = {
    timestamp: now.toISOString(),
    goalsEvaluated: 0,
    jobsCreated: 0,
    jobsSkipped: 0,
    errors: [],
  };

  // Issue #4234 — the #2331 slice 2 provisioning guard, alarm
  // ticks only: the tick skips with a logged reason if the
  // platform-tier service user is not provisioned. The skip is
  // recorded as a tick (so the watchdog still sees the alarm
  // fired), with the reason in its errors. The host resolves the
  // gate (and logs the skip) behind the port; the engine records
  // the refused tick and returns — no riders ride a refused tick.
  const alarmGate = await ports.checkAlarmGate();
  if (alarmGate.kind === "skip") {
    tick.errors.push(alarmGate.detail);
    await ports.recordTick(tick);
    return { tick, alarmUserLogin: null };
  }
  const alarmUserLogin =
    alarmGate.kind === "proceed" ? alarmGate.userLogin : null;

  // Issue #3121 Phase 2 (#3124) — single evaluation scan: the
  // tick evaluates from one load; the save step below reuses the
  // same snapshot instead of re-listing the store.
  //
  // Issue #6503 — the goal load is fail-closed: when AGENT_DB is
  // not bound (or the D1 store is otherwise unreadable) the load
  // throws. A tick that cannot load its goals refuses to run, but
  // records the refusal as a tick error instead of crashing the
  // alarm — every goal stays due and the failure is visible in
  // the tick record.
  let goals: ScheduledGoal[];
  let records: UnifiedScheduleRecord[];
  try {
    ({ goals, records } = await ports.loadGoals());
  } catch (error) {
    const detail = `Scheduled goals could not be loaded: ${
      error instanceof Error ? error.message : String(error)
    }`;
    ports.logTickError("scheduledAgent.goals_load_failed", {
      message: `[ScheduledAgent][onCron] ${detail}`,
    });
    tick.errors.push(detail);
    await ports.recordTick(tick);
    return { tick, alarmUserLogin: null };
  }
  // #1517: global-halt state for governed chain goals only; other
  // goals are unaffected. #3179: the tick's tenant context. The
  // host resolves both behind the port, after the load — a load
  // failure above never reaches the tenant fallback log or the
  // halt read, exactly as the inline loop ordered it.
  const { tenantId: tickTenantId, governedHalted } =
    await ports.resolveTickContext();

  for (const goal of goals) {
    const isForced = input.forceGoalId === goal.id;
    if (!goal.enabled && !isForced) continue;
    tick.goalsEvaluated++;

    // Issue #6503 (G3) — the due-check itself enforces the stored
    // state: `paused: !goal.enabled` makes isDue answer false for
    // a paused row even if the `continue` above were ever
    // bypassed. The goals are the D1 store's rows (recordToGoal
    // maps state "paused" to enabled=false), never a cached copy.
    if (!isForced && !isDue(goal.cron, goal.lastRun, now, goal.timeZone, { subDailyOptIn: goal.subDailyOptIn === true, paused: !goal.enabled })) continue;

    // Issue #2964: per-run record inputs for this firing. `started`
    // is captured before the branch; each terminal point records
    // its own outcome (success/failure/skipped) with the finished
    // time of that point. Disabled or not-due goals never reach
    // here, so they leave no record — no run happened.
    const runStarted = now.toISOString();
    const triggeredBy = isForced ? "manual" : "scheduled";
    const recordGoalRun: RecordGoalRunFn = (outcome, extra) => {
      // Issue #3121 S3 — the §4 consolidated-ledger linkage is
      // resolved through the S1 resolver (`buildLedgerLinkage`),
      // not hand-built at this write site: the schedule id IS the
      // goal id; the trigger derives from `triggeredBy` (forced →
      // manual, tick → scheduled); the async job id rides the
      // success branches that create an Orchestrator job (null
      // elsewhere — social/resource/pipeline firings create
      // no Orchestrator job); workflowId is null except where the
      // success branch passes one — the discrete-job dispatches
      // (opportunity-hunt, #6798) ride a
      // workflow and pass its instance id. The values are identical
      // to the S1 hand-built ones; the resolver is now the one
      // place that derives them, so the write site cannot drift
      // from it.
      const linkage = buildLedgerLinkage({
        payload: {
          scheduleId: goal.id,
          ...(extra.asyncJobId
            ? { asyncJobId: extra.asyncJobId }
            : {}),
          ...(extra.workflowId
            ? { workflowId: extra.workflowId }
            : {}),
        },
        triggeredBy,
      });
      return ports
        .recordJobRun({
          jobId: goal.id,
          operation: goal.operation,
          started: runStarted,
          finished: new Date().toISOString(),
          outcome,
          triggeredBy,
          trigger: linkage.trigger,
          scheduleId: linkage.scheduleId,
          asyncJobId: linkage.asyncJobId,
          workflowId: linkage.workflowId,
          ...(extra.error !== undefined ? { error: extra.error } : {}),
          ...(extra.detail !== undefined ? { detail: extra.detail } : {}),
          ...(extra.descriptor !== undefined
            ? { descriptor: extra.descriptor }
            : {}),
          ...(extra.artifactRefs !== undefined
            ? { artifactRefs: extra.artifactRefs }
            : {}),
        })
        .then((landed) => {
          // Issue #6293 — a run whose record did not land is silent
          // no-row: `recordJobRun` returns false when the ledger
          // write fails and the firing branches ignored the boolean, so the tick said
          // jobsCreated 1 with no error and no row anywhere. A failed
          // write is a tick error now, so the trigger route and the
          // ledger panel report it instead of a phantom success.
          if (!landed) {
            tick.errors.push(
              `${goal.id}: run record did not land (ledger write failed)`,
            );
          }
          return undefined;
        });
    };

    if (goal.executionMode === "agentic-loop") {
      try {
        if (await ports.hasPendingApproval(goal.id)) {
          tick.jobsSkipped++;
          await recordGoalRun("skipped", {
            detail: "agentic-loop continuation is waiting for owner approval",
          });
          continue;
        }
      } catch (error) {
        const detail = `could not read pending agentic-loop approvals: ${
          error instanceof Error ? error.message : String(error)
        }`;
        tick.errors.push(`${goal.id}: ${detail}`);
        tick.jobsSkipped++;
        await recordGoalRun("failure", { error: detail });
        continue;
      }
    }

    // #2840: in-flight firing guard (the screen-lock pattern,
    // extended to goals). A second submission — manual trigger
    // from another browser session, or a cron tick landing
    // while a manual firing runs — is answered "already in
    // flight" with the first run's id, never a duplicate
    // firing. The claim is released in the finally below on
    // every firing exit (including every return inside the
    // operation branch); only a crashed isolate leaves a marker,
    // which goes stale after GOAL_FIRING_STALE_MS.
    let firingClaim: { claimed: true; runId: string } | null = null;
    try {
      const claim = await ports.claimFiring(goal, triggeredBy);
      if (!claim.claimed) {
        tick.errors.push(`${goal.id}: already in flight (run ${claim.runId}, status running)`);
        tick.jobsSkipped++;
        await recordGoalRun("skipped", { detail: `already in flight: run ${claim.runId} (status running)` });
        continue;
      }
      firingClaim = claim;
    } catch (err) {
      // A claim that cannot be proven (storage failure) fails
      // this goal's firing visibly — firing without a claim
      // would be exactly the duplicate this guard exists for.
      tick.errors.push(
        `${goal.id}: firing claim failed: ${err instanceof Error ? err.message : String(err)}`
      );
      tick.jobsSkipped++;
      await recordGoalRun("failure", {
        error: `firing claim failed: ${err instanceof Error ? err.message : String(err)}`,
      });
      continue;
    }

    try {
      // #1779: the budget check via the SupraTik budget port
      // (#7215) — the engine never touches the payments binding
      // directly. The host wires the deprecated DO adapter for
      // now (the D1-native derivation is blocked on #7231).
      const budgetOk = await ports.checkBudget({
        operation: goal.operation,
        amountCents: goal.budgetCents,
        // Issue #2327: name the budget bucket explicitly. The spend
        // these goals gate is executed and recorded under the
        // orchestrator identity (src/supra/suprapay/core/ledger.ts attribution
        // contract), so the check names that bucket deliberately —
        // it no longer inherits it from a callee-side default. The
        // host supplies the bucket id behind the port.
        agentId: ports.budgetAgentId,
      });

      if (!budgetOk.allowed) {
        tick.errors.push(`${goal.id}: budget check rejected: ${budgetOk.reason ?? "disallowed"}`);
        tick.jobsSkipped++;
        await recordGoalRun("skipped", { detail: `budget check rejected: ${budgetOk.reason ?? "disallowed"}` });
        continue;
      }

      // The operation branches themselves, supplied by the host
      // verbatim. The branch applies its counters, `lastRun`
      // stamp (or deliberate non-stamp), tick errors, and run
      // record through the context — see GoalExecutionContext in
      // ../ports/tick.ts for why a returned outcome object would
      // drift on the branches' partial-failure interleavings.
      await ports.executeGoal(goal, {
        tick,
        now,
        isForced,
        triggeredBy,
        tenantId: tickTenantId,
        governedHalted,
        recordGoalRun,
      });
    } catch (err) {
      // Coded errors record code + detail (#7606 refactor on
      // touch): the named failure stays in the tick/run record.
      const detail =
        err instanceof BusinessError
          ? codedMessage(
              err.code,
              typeof err.context.detail === "string"
                ? err.context.detail
                : undefined,
            )
          : err instanceof Error
            ? err.message
            : String(err);
      tick.errors.push(`${goal.id}: ${detail}`);
      tick.jobsSkipped++;
      await recordGoalRun("failure", { error: detail });
    } finally {
      // #2840: release only the claim this firing holds; the
      // release overwrites the marker with status "completed"
      // via put (best-effort — a failed write leaves a
      // "running" marker the stale window reaps), so it needs
      // no delete method on the storage.
      if (firingClaim) {
        await ports.releaseFiring(goal, firingClaim.runId);
      }
    }
  }

  // Issue #3788: the goals watchdog runs at the end of every tick —
  // a missed firing is an explicit, alerted signal, not a panel
  // reading "never". Best-effort: a watchdog failure is a tick
  // error, never a tick failure.
  try {
    const watchdog = await ports.runWatchdog(now, goals);
    for (const error of watchdog.errors) tick.errors.push(error);
  } catch (err) {
    tick.errors.push(
      `schedule watchdog failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  await ports.saveGoals(goals, records);
  await ports.recordTick(tick);
  return { tick, alarmUserLogin };
}

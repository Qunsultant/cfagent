/**
 * SupraTik core — Synthesized/chain schedules (#7617/#7618). Records are D1-authoritative (#7617); the DO KV key is deprecated in place.
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 */
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { ScheduledAgentRuntime } from "../ports/host";
import {
  auditBlockedChainFiring,
  auditSuccessfulChainFiring,
  CHAIN_EXECUTE_OPERATION,
  decideChainFiring,
  materializeSynthesizedRecord,
} from "../../../agentic/chainFiring";
import {
  isGovernedHalted,
  killSynthesizedInList,
} from "../../../agentic/chainGovernance";
import {
  approveSynthesizedInList,
  markSynthesizedFired,
  synthesizeSchedule as synthesizeChainSchedule,
  type SynthesizedSchedule,
} from "../../../agentic/jobSynthesis";
import { DEPLOYMENT_DEFAULT_TENANT_ID } from "../../../config/tenantDefaults";
import type {
  ChainScheduleTransition,
  ReconcileReport,
} from "../../../data/chainScheduleProjection";
import { projectAfterTransition } from "../../../data/createChainSchedulePorts";
import { readAgentDbHalt } from "../../../data/createGovernancePorts";
import { projectRunLegs } from "../../../data/createShardJobPorts";
import type { HaltReader } from "../../../data/governancePorts";
import type {
  CompiledChain,
  CompiledChainStep,
} from "../../../orchestrate";
import { AGENTIC_SPEND_AGENT_ID } from "../../../payments/ledger";
import type { ScheduledGoal } from "../../../schedule";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";
import {
  buildLedgerLinkage,
  systemProvenance,
} from "../../../services/consolidatedScheduling";
import type { ChainRunResult } from "../../../services/goalChainRunner";
import type { JobRunRecord } from "../../../services/jobRunRecords";
import { reconcileChainSchedulesFromSource } from "../../../services/privacyReconcileService";
import {
  chainFromRecord,
  resolveReaderHalt,
  shardProvenanceOf,
  structuredLog,
} from "../config/host";
import {
  loadSynthesizedRecords,
  saveSynthesizedRecords,
} from "../../../data/createSynthesizedSourcePorts";

export const scheduledAgentSynthesizedService = {
  /**
   * Issue #1446 ([AGENTIC] Phase 3): synthesized-schedule storage.
   *
   * Synthesized records live in D1 (`agent_synthesized_source`, #7617),
   * NEVER under the `goals` key — `onCron`/`triggerGoal` read only
   * `goals`, so a pending (or approved-but-unmaterialized) record
   * structurally cannot fire through the existing paths. Approval
   * still creates no goals-list entry; the ONLY path from an
   * approved record to a goals-list entry is the explicit
   * `materializeSynthesizedSchedule` below (#1517, Lane 1).
   */
  async getSynthesized(this: ScheduledAgentRuntime): Promise<SynthesizedSchedule[]> {
    return loadSynthesizedRecords(this.host.workerEnv(), resolveIaaaTenant(this.host.workerEnv()));
  },

  async saveSynthesized(this: ScheduledAgentRuntime, 
    records: SynthesizedSchedule[],
  ): Promise<void> {
    const tenantId = resolveIaaaTenant(this.host.workerEnv());
    await saveSynthesizedRecords(this.host.workerEnv(), {
      tenantId,
      workspaceId: tenantId,
      records,
      nowMs: Date.now(),
    });
  },

  /** List all synthesized schedule/job records (pending + approved). */
  async listSynthesizedSchedules(this: ScheduledAgentRuntime): Promise<SynthesizedSchedule[]> {
    return this.getSynthesized();
  },

  /**
   * Synthesize a schedule/job record from a compiled chain. Always
   * pending (see src/agentic/jobSynthesis.ts — the confirmation
   * gate); duplicate ids are rejected.
   */
  async synthesizeSchedule(this: ScheduledAgentRuntime, 
    chain: CompiledChain,
    opts: { cron?: string | null; id?: string; timeZone?: string },
  ): Promise<SynthesizedSchedule> {
    const records = await this.getSynthesized();
    const record = synthesizeChainSchedule(chain, opts);
    if (records.some((r) => r.id === record.id)) {
      throw new BusinessError("FAILURE_SYNTHESIZED_SCHEDULE_EXISTS", { scheduleId: record.id });
    }
    records.push(record);
    await this.saveSynthesized(records);
    // Issue #1651 (slice 1, R5): DO first, then project. A
    // projection failure never fails this transition — it is
    // logged inside projectAfterTransition and reconciled later.
    await this.projectSynthesized(record, "synthesize");
    return record;
  },

  /**
   * Issue #1651 (slice 1): best-effort projection of an
   * already-persisted synthesized record. Issue #3179: the
   * projection stamps the deployment default — resolved
   * explicitly via resolveIaaaTenant and logged, never a silent
   * hardcoded literal — until a tenant context is threaded
   * through ScheduledAgent. The record carries no owner, so
   * per-record owner derivation needs a record schema change
   * (not made here); workspaceId mirrors tenantId, the codebase
   * convention for projection rows.
   */
  async projectSynthesized(this: ScheduledAgentRuntime, 
    record: SynthesizedSchedule,
    transition: ChainScheduleTransition,
  ): Promise<void> {
    const tenantId = resolveIaaaTenant(this.host.workerEnv());
    structuredLog.info("scheduledAgent.tick_tenant_env_fallback", {
      site: "projectSynthesized",
      tenantId,
      recordId: record.id,
      transition,
      reason: "no tenant context threaded through projection",
    });
    await projectAfterTransition(this.host.workerEnv(), {
      tenantId,
      workspaceId: tenantId,
      record,
      transition,
      nowMs: Date.now(),
    });
  },

  /**
   * Issue #1651 (slice 1): operator/maintenance reconciliation
   * of the chain/schedule projection against current DO state.
   * This method is a thin delegating wrapper: it supplies this
   * agent's own synthesized records and the agent provenance, and
   * the Worker-side service (src/services/privacyReconcileService.ts)
   * runs the reconcile. The route path (POST /api/chains/reconcile)
   * calls the service directly over the D1 source home instead —
   * issue #6935 (slice 6, D7). Called deliberately by an operator
   * (via the admin-gated route), never on boot, deploy, or tick.
   * Returns the report so the operator sees exactly what changed.
   * The route threads the operator's login as `actor` for the
   * audit row (issue #2426); a caller that supplies none is
   * recorded under SCHEDULED_AGENT_AUDIT_ACTOR.
   */
  async reconcileChainScheduleProjection(this: ScheduledAgentRuntime, 
    tenantId: string = DEPLOYMENT_DEFAULT_TENANT_ID,
    actor?: string,
  ): Promise<ReconcileReport> {
    const records = await this.getSynthesized();
    return reconcileChainSchedulesFromSource(this.host.workerEnv(), {
      tenantId,
      actor,
      records,
      provenanceSourceDo: "ScheduledAgent",
    });
  },

  /**
   * Approve one synthesized record (pending → approved). The ONLY
   * transition to live; unknown ids throw; re-approving is a no-op.
   */
  async approveSynthesizedSchedule(this: ScheduledAgentRuntime, 
    id: string,
  ): Promise<SynthesizedSchedule> {
    const records = await this.getSynthesized();
    const updated = approveSynthesizedInList(records, id);
    await this.saveSynthesized(updated);
    const record = updated.find((r) => r.id === id)!;
    // Issue #1651 (slice 1, R5): DO first, then project.
    await this.projectSynthesized(record, "approve");
    return record;
  },

  /**
   * Kill one synthesized record (pending/approved → killed). Phase 6
   * (#1468): killed is terminal and the record never fires
   * (`shouldFireSynthesized` fires ONLY approved records); killing
   * removes nothing, so killed schedules stay enumerable via
   * `listSynthesizedSchedules` and auditable. Unknown ids throw;
   * re-killing is a no-op.
   */
  async killSynthesizedSchedule(this: ScheduledAgentRuntime, 
    id: string,
  ): Promise<SynthesizedSchedule> {
    const records = await this.getSynthesized();
    const updated = killSynthesizedInList(records, id);
    await this.saveSynthesized(updated);
    const record = updated.find((r) => r.id === id)!;
    // Issue #1651 (slice 1, R5): DO first, then project.
    await this.projectSynthesized(record, "kill");
    return record;
  },

  /**
   * Issue #1517 (Lane 1): materialize ONE approved recurring record
   * as a goals-list entry. The ONLY transition from synthesized
   * record to schedulable goal: approval alone creates nothing (see
   * above), and this method refuses pending, killed, and one-shot
   * records via `materializeSynthesizedRecord`. Idempotent: a
   * goal already materialized for this id is returned unchanged,
   * never duplicated; a goal id already used by a non-chain goal
   * throws. Materializing creates no job, no async-job row, and no
   * shard job — the goal fires later, through the governed `onCron`
   * branch, when its cron is due.
   */
  async materializeSynthesizedSchedule(this: ScheduledAgentRuntime, 
    id: string,
  ): Promise<ScheduledGoal> {
    const records = await this.getSynthesized();
    const record = records.find((r) => r.id === id);
    if (!record) {
      throw new BusinessError("FAILURE_SYNTHESIZED_SCHEDULE_NOT_FOUND", { scheduleId: id });
    }
    // Issue #3121 Phase 2 (#3124) — single evaluation scan: the
    // save below reuses this load's snapshot.
    const { goals, records: goalRecords } = await this.loadGoalRecords();
    const existing = goals.find((g) => g.id === id);
    if (existing) {
      if (existing.operation !== CHAIN_EXECUTE_OPERATION) {
        throw new BusinessError("FAILURE_GOAL_ID_CONFLICT", { goalId: id });
      }
      return existing;
    }
    const goal = materializeSynthesizedRecord(record);
    // Issue #3121 S3 — a materialized goal is a goal-schedule
    // creation, so it carries creation provenance like every other
    // creation path: framework machinery acting on an approved
    // record, origin system, reason naming the cause. No actor is
    // threaded here (no route calls this method today); the
    // creation record names the cause, never an invented creator.
    // Idempotent re-materialization returns the stored goal
    // unchanged below — creation-only stamping, never rewritten.
    goal.provenance = systemProvenance("synthesized-materialization");
    goals.push(goal);
    await this.saveGoals(goals, goalRecords);
    return goal;
  },

  /**
   * Run a record's chain through a caller-supplied leg executor.
   * The caller (onCron branch / fireSynthesizedSchedule) already
   * ran the governed decision and the PaymentsAgent budget check,
   * so `runChain`'s per-leg budgetCheck passes through here — it
   * must not re-gate work that is already approved and checked.
   */
  async executeChainForRecord(this: ScheduledAgentRuntime, 
    chain: CompiledChain,
    chainExecutor: (step: CompiledChainStep) => Promise<unknown>,
    project?: { chainId: string; tenantId: string; writer: string },
  ): Promise<ChainRunResult> {
    const { runChain } = await import("../../../services/goalChainRunner");
    return runChain(chain, {
      executeLeg: chainExecutor,
      budgetCheck: async () => true,
      // Issue #1676: project each ran leg into AgentDB as it
      // completes. The projector never throws (unbound store
      // is a no-op, store failures are reported), so this
      // callback can never fail the run. The chain id is the
      // synthesized record id, matching slice 1's chain rows.
      ...(project
        ? {
            onLegOutcome: (leg: import("../../../services/goalChainRunner").ChainLegResult) =>
              projectRunLegs(this.host.workerEnv(), {
                tenantId: project.tenantId,
                workspaceId: "primary",
                chainId: project.chainId,
                legs: [leg],
                nowMs: Date.now(),
                writer: project.writer,
              }),
          }
        : {}),
    });
  },

  /**
   * Issue #1517 (Lane 1) + #1523 (Lane 2): fire ONE one-shot
   * synthesized record directly. Recurring records are refused
   * here — they must materialize first and fire via `onCron`, so
   * there is exactly one firing path per kind. The governed
   * decision runs before the PaymentsAgent budget check and
   * before any job descriptor is created; a blocked or
   * budget-rejected firing consumes nothing and leaves `firedAt`
   * unset, so it can be retried. With a supplied leg executor,
   * legs run after the budget check and before the descriptor —
   * an executor failure likewise consumes nothing. A successful
   * firing consumes the record (`firedAt` set) and returns the
   * job descriptor id plus the run result.
   */
  async fireSynthesizedSchedule(this: ScheduledAgentRuntime, 
    id: string,
    opts?: {
      halted?: boolean;
      sql?: any;
      haltReader?: HaltReader;
      tenantId?: string;
      chainExecutor?: (step: CompiledChainStep) => Promise<unknown>;
    },
  ): Promise<{
    fired: boolean;
    reason: string;
    jobId?: string;
    record: SynthesizedSchedule;
    execution?: ChainRunResult;
  }> {
    const records = await this.getSynthesized();
    const record = records.find((r) => r.id === id);
    if (!record) {
      throw new BusinessError("FAILURE_SYNTHESIZED_SCHEDULE_NOT_FOUND", { scheduleId: id });
    }
    if (record.kind !== "one-shot") {
      throw new BusinessError("FAILURE_SYNTHESIZED_SCHEDULE_NOT_FIREABLE", {
        scheduleId: id,
        detail: "recurring records must materialize first and fire via onCron (materializeSynthesizedSchedule)",
      });
    }
    const now = new Date();
    // Issue #3121 #3393 — every direct one-shot firing records a
    // consolidated-ledger run row (system `scheduled-agent-goal`),
    // like the onCron terminal points (`recordGoalRun`): the trigger
    // is manual — a one-shot record has no cron and is fired directly
    // by a caller, never by the tick; the schedule id IS the record
    // id; the async job id rides the success branch that creates an
    // Orchestrator job (null on every refusal — no job was created);
    // no one-shot firing runs through a workflow, so workflowId is
    // null. The linkage resolves through the S1 resolver
    // (`buildLedgerLinkage`), never hand-built at this write site.
    // Recording never breaks the firing: `recordJobRun` returns
    // false on a failed ledger write, and a refused firing still records its
    // reason (a skip without a reason cannot be constructed).
    const runStarted = now.toISOString();
    const recordOneShotRun = (
      outcome: JobRunRecord["outcome"],
      extra: {
        error?: string;
        detail?: string;
        descriptor?: string;
        asyncJobId?: string | null;
      },
    ): Promise<void> => {
      const linkage = buildLedgerLinkage({
        payload: {
          scheduleId: record.id,
          ...(extra.asyncJobId ? { asyncJobId: extra.asyncJobId } : {}),
        },
        triggeredBy: "manual",
      });
      return this.recordJobRun({
        jobId: record.id,
        operation: CHAIN_EXECUTE_OPERATION,
        started: runStarted,
        finished: new Date().toISOString(),
        outcome,
        triggeredBy: "manual",
        trigger: linkage.trigger,
        scheduleId: linkage.scheduleId,
        asyncJobId: linkage.asyncJobId,
        workflowId: linkage.workflowId,
        ...(extra.error !== undefined ? { error: extra.error } : {}),
        ...(extra.detail !== undefined ? { detail: extra.detail } : {}),
        ...(extra.descriptor !== undefined
          ? { descriptor: extra.descriptor }
          : {}),
      }).then(() => undefined);
    };
    // #1548 (slice 0): same halt resolution as onCron, so the
    // direct one-shot path sees the mirrored halt too. Issue
    // #3179: same explicit env-default fallback as onCron when
    // no tenant context is threaded in — never a silent literal.
    const fireTenantId = opts?.tenantId ?? resolveIaaaTenant(this.host.workerEnv());
    if (!opts?.tenantId) {
      structuredLog.info("scheduledAgent.tick_tenant_env_fallback", {
        site: "fireSynthesizedSchedule",
        tenantId: fireTenantId,
        reason: "no tenant context threaded into fireSynthesizedSchedule",
      });
    }
    const halted =
      opts?.halted ??
      (opts?.sql
        ? isGovernedHalted(opts.sql)
        : opts?.haltReader
          ? await resolveReaderHalt(opts.haltReader, fireTenantId)
          : this.host.bindings.agentDb
            ? await readAgentDbHalt(this.host.workerEnv(), fireTenantId)
            : false);
    const decision = decideChainFiring(record, now, { halted });
    if (!decision.fire) {
      if (opts?.sql) {
        try {
          auditBlockedChainFiring(opts.sql, record, decision.reason, now);
        } catch {
          /* Blocked already; an audit failure must not unblock it. */
        }
      }
      await recordOneShotRun("skipped", { detail: decision.reason });
      return { fired: false, reason: decision.reason, record };
    }
    // #1779: the budget check via the SupraTik budget port
    // (#7215) — same port as the onCron goal check (see the
    // attribution note there). No payments-agent binding read here.
    const budgetOk = await this.budgetCheckPort().check({
      operation: CHAIN_EXECUTE_OPERATION,
      amountCents: record.budgetCents,
      // Issue #2327: same explicit bucket as the onCron goal check —
      // see the attribution note there.
      agentId: AGENTIC_SPEND_AGENT_ID,
    });
    if (!budgetOk.allowed) {
      // Issue #3121 #3393 — a budget refusal is a terminal point:
      // it records a skipped row with the reason, like the onCron
      // budget terminal point, and consumes nothing.
      const budgetReason = `budget check rejected: ${budgetOk.reason ?? "disallowed"}`;
      await recordOneShotRun("skipped", { detail: budgetReason });
      return {
        fired: false,
        reason: budgetReason,
        record,
      };
    }
    let execution: ChainRunResult | undefined;
    if (opts?.chainExecutor) {
      execution = await this.executeChainForRecord(
        chainFromRecord(record),
        opts.chainExecutor,
        {
          chainId: record.id,
          tenantId: fireTenantId,
          writer: "scheduled-agent:fireSynthesizedSchedule",
        },
      );
      if (!execution.ok) {
        const failed = execution.legs.filter(
          (l) => l.status === "failed" || l.status === "blocked",
        );
        // Issue #3121 #3393 — a failed-legs firing is a terminal
        // point: it records a failure row with the error, like the
        // onCron failure terminal points, and consumes nothing.
        const failureReason = `chain execution failed: ${failed
          .map((l) => `${l.capabilityId}: ${l.detail}`)
          .join("; ")}`;
        await recordOneShotRun("failure", { error: failureReason });
        return {
          fired: false,
          reason: failureReason,
          record,
          execution,
        };
      }
    }
    const { createJob } = await import("../../../orchestrate");
    const job = await createJob(this.host.workerEnv(), {
      goalId: record.id,
      goalName: record.goal,
      operation: CHAIN_EXECUTE_OPERATION,
      budgetCents: record.budgetCents,
    });
    const updated = markSynthesizedFired(record, now.toISOString());
    await this.saveSynthesized(
      records.map((r) => (r.id === id ? updated : r)),
    );
    // Issue #3121 #3393 — the firing consumed the record, so the
    // success row records with the created job's id (the join key
    // to the job), the same `job:<id>` descriptor the onCron
    // job-creating branches stamp.
    await recordOneShotRun("success", {
      descriptor: `job:${job.jobId}`,
      asyncJobId: job.jobId,
    });
    if (
      execution &&
      opts?.sql &&
      execution.legs.every(
        (l) => l.status === "completed" || l.status === "submitted",
      )
    ) {
      try {
        auditSuccessfulChainFiring(
          opts.sql,
          record,
          shardProvenanceOf(execution),
          now,
        );
      } catch {
        /* Firing stands; an audit failure must not unconsume it. */
      }
    }
    return {
      fired: true,
      reason: decision.reason,
      jobId: job.jobId,
      record: updated,
      execution,
    };
  },
};

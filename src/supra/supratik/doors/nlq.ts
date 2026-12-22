/**
 * SupraTik doors — NLQ ports and agent-schedule executor deps (#7619).
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 */
import type {
  ScheduledAgentRuntime,
  ScheduledAgentServiceSurface,
} from "../ports/host";
import type {
  NLQSchedulingPort,
  NLQStockScreenPort,
} from "../../../agents/nlq";
import { createOrchestratorAgentScheduleExecutorDeps } from "../../../agents/orchestrator/agentScheduleExecutor";
import {
  nlqSchedulingPort,
  nlqStockScreenPort,
  type NlqPortsDeps,
} from "../../../agents/orchestrator/nlqPorts";
import { getPipelineJobStatus } from "../../supraflo/core/scheduledTasksPipeline";
import { createSocialBriefStoreFromEnv } from "../../../data/d1SocialAdapter";
import { resolveEnvironmentConfig } from "../../../config/environment";
import { makeRunScheduleCallback } from "../../../server/routes/handlers/schedules";
import { createD1UnifiedSchedulePorts } from "../../../data/createUnifiedSchedulePorts";
import { createD1ScheduleAlarms, createD1SchedulingPort } from "../adapters/d1Alarms";
import {
  createAgentSchedulePdpDeps,
  evaluateAgentSchedulePdp,
  type AgentGoalScheduleAdapter,
  type AgentScheduleExecutorDeps,
} from "../../../services/agentScheduleCapability";
import { resolveEffectiveScheduleFloor } from "../../../services/scheduleControls";

export const scheduledAgentNlqService = {
  /**
   * Issue #3121 (SupraTik phase 1, item 7) — the NLQ ports binding,
   * moved to this host: the scheduling port arms on this host's SDK
   * scheduler (the callbacks resolve here, item 2) and the stock
   * screen port runs the workflow with this host's mas_reports
   * read-back. The port interfaces are unchanged. No traceparent:
   * this host runs no turns, so no turn trace exists to stamp.
   */
  nlqPortsContext(this: ScheduledAgentRuntime): NlqPortsDeps {
    // #7838 — NLQ arms are D1 records (one-shots included), fired
    // by the Worker firer; no SDK alarm.
    const scheduling = createD1SchedulingPort(
      createD1UnifiedSchedulePorts({ d1: this.host.bindings.agentDb })
        .unifiedSchedules,
      {
        resolveFloor: () =>
          resolveEffectiveScheduleFloor(this.host.sql, this.host.workerEnv()).seconds,
      },
    );
    return {
      schedule: (when, callback, payload, options) =>
        scheduling.schedule(when, callback, payload, options) as never,
      scheduleEvery: (intervalSeconds, callback, payload) =>
        scheduling.scheduleEvery(intervalSeconds, callback, payload) as never,
      cancelSchedule: (id) => scheduling.cancelSchedule(id),
      listSchedules: () => scheduling.listSchedules() as never,
      getScreenerDoors: (userLogin?: string) => this.getScreenerDoors(userLogin),
      getSocialBriefStore: () => createSocialBriefStoreFromEnv(this.host.workerEnv()),
      // Issue #2369: env + this instance's SQL for the chat
      // screen's workflow start and mas_reports read-back. The
      // reports table comes from the ORM schema ensure (step 8c);
      // getOrm() is sync and idempotent, and the routes/async
      // contexts already call it per request.
      env: this.host.workerEnv(),
      ensureTables: () => {
        this.getOrm();
        return this.host.sql;
      },
    };
  },

  // Issue #992: extracted to ./orchestrator/nlqPorts.ts (nlqSchedulingPort);
  nlqSchedulingPort(this: ScheduledAgentRuntime): NLQSchedulingPort {
    return nlqSchedulingPort(undefined, undefined, this.nlqPortsContext());
  },

  // Issue #992: extracted to ./orchestrator/nlqPorts.ts (nlqStockScreenPort);
  nlqStockScreenPort(this: ScheduledAgentRuntime): NLQStockScreenPort {
    return nlqStockScreenPort(undefined, undefined, this.nlqPortsContext());
  },

  /**
   * Issue #3121 (SupraTik phase 1, item 7) — the one direct-call
   * goal adapter for this host, shared by the goals-only executor
   * deps (loop tool) and the full-shape deps below. Goal ops are
   * direct method calls, never door RPCs.
   */
  goalScheduleAdapter(this: ScheduledAgentRuntime): AgentGoalScheduleAdapter {
    return {
      list: async () => (await this.getGoals()) as unknown as Array<Record<string, unknown>>,
      add: async (goal) => {
        const created = await this.addGoal(
          goal as unknown as Parameters<ScheduledAgentServiceSurface["addGoal"]>[0],
        );
        return created as unknown as Record<string, unknown>;
      },
      remove: (id) => this.removeGoal(id),
      setEnabled: (id, enabled) => this.setGoalEnabled(id, enabled),
      trigger: (id) => this.triggerGoal(id),
    };
  },

  /**
   * Issue #3121 (SupraTik phase 1, item 7) — the full-shape agent
   * schedule executor deps, built on this host via the shared
   * builder (./orchestrator/agentScheduleExecutor): the sdk +
   * stages adapters arm on this host's SDK scheduler, and the goal
   * ops are direct local calls (goalScheduleAdapter above), not
   * door RPCs. This is the NLQ executor's capability when NLQ
   * execution runs on this host (async jobs use the ctx ports
   * instead). Distinct from agentScheduleExecutorDeps() (the
   * goals-only deps the loop tool uses); unifying the two is a
   * D5 follow-up.
   */
  agentScheduleExecutorDepsForDo(this: ScheduledAgentRuntime): AgentScheduleExecutorDeps {
    return createOrchestratorAgentScheduleExecutorDeps({
      env: this.host.workerEnv(),
      sql: this.host.sql,
      storage: this.host.storage,
      audit: (type, payload) => {
        // S3-P07: the one poster call site — this dep posts through
        // postScheduleAuditEvent (fire-and-forget), never directly.
        void this.postScheduleAuditEvent({
          type,
          agent: "scheduled-agent",
          payload,
        });
      },
      schedulingPort: this.nlqSchedulingPort(),
      alarms: createD1ScheduleAlarms(
        createD1UnifiedSchedulePorts({ d1: this.host.bindings.agentDb })
          .unifiedSchedules,
        {
          resolveFloor: () =>
            resolveEffectiveScheduleFloor(this.host.sql, this.host.workerEnv()).seconds,
        },
      ),
      runCallback: makeRunScheduleCallback(this),
      goals: this.goalScheduleAdapter(),
      getPipelineJobStatus: (jobId) => this.getPipelineJobStatus(jobId),
      resolveAgentScheduleLoopSettings: async (login) =>
        (await this.getAgentScheduleLoopSettingsForLogin(login)).settings,
    });
  },

  agentScheduleExecutorDeps(this: ScheduledAgentRuntime): AgentScheduleExecutorDeps {
    const goalsAdapter = this.goalScheduleAdapter();
    return {
      pdp: (input) => evaluateAgentSchedulePdp(createAgentSchedulePdpDeps(this.host.workerEnv()), input),
      config: resolveEnvironmentConfig(this.host.workerEnv()).agentSchedule,
      resolveAgentScheduleLoopSettings: async (login) =>
        (await this.getAgentScheduleLoopSettingsForLogin(login)).settings,
      nowMs: () => Date.now(),
      nowIso: () => new Date().toISOString(),
      recordLedger: (record) => {
        void this.recordJobRun(record);
      },
      audit: (type, payload) => {
        // S3-P07: the one poster call site — this dep posts through
        // postScheduleAuditEvent (fire-and-forget), never directly.
        void this.postScheduleAuditEvent({
          type,
          agent: "scheduled-agent",
          payload,
        });
      },
      pendingApprovals: this.approvalsStore(),
      stores: { goals: goalsAdapter },
    };
  },
};

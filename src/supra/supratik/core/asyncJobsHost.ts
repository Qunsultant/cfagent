/**
 * SupraTik core — Async-job host surface (#7620).
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 */
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { ScheduledAgentRuntime } from "../ports/host";
import { copilotStockScreenPort } from "../../supravia/core/copilotPorts";
import { nlqSchedulingPort } from "../ports/nlqScheduling";
import type { AsyncJobSubmission } from "../../../types";
import { createD1UnifiedSchedulePorts } from "../adapters/createUnifiedSchedulePorts";
import { createD1SchedulingPort } from "../adapters/d1Alarms";
import {
  ensureAsyncJobTables,
  recoverQueuedAsyncJobs as recoverQueuedAsyncJobsModule,
  recoverStaleRunningAsyncJobs as recoverStaleRunningAsyncJobsModule,
  submitAsyncJob as submitAsyncJobModule,
  type AsyncJobsDeps,
} from "../../supraflo/index";

export const scheduledAgentAsyncJobsService = {
  /**
   * Issue #3121 (SupraTik phase 1, item 5) — the async-job context
   * on this host: ScheduledAgent's async-job surface (the ADR's
   * "ScheduledAgent has no async-job surface today"). The owned
   * ports read this host's store (the feed jobs minted here); the
   * engine is omitted — executeAsyncJob falls back to the in-process
   * control (asyncJobs.ts: the queue row stays the durable truth).
   * The orchestrator-owned ports below are fail-closed stubs: no job
   * minted here can reach them (only feed.snapshot is minted here,
   * via the routes' submitAsyncJob), so a job that does reach one
   * fails loudly with a named error instead of silently. The NLQ
   * ports are item 7's move; the followup ports need the
   * orchestrator's ScreenerDoors.
   */
  asyncJobsContext(this: ScheduledAgentRuntime): AsyncJobsDeps {
    return {
      env: this.host.workerEnv(),
      agentCtx: this.host.ctx,
      readSettingRaw: (key) => this.readSettingRaw(key),
      ensureTables: () => {
        ensureAsyncJobTables(this.host.sql);
        return this.host.sql;
      },
      sessionKey: () => this.sessionKey(),
      // #7838 — async one-shots arm as D1 records, fired by the
      // Worker firer; no SDK alarm.
      schedule: (when, callback, payload, options) =>
        createD1SchedulingPort(
          createD1UnifiedSchedulePorts({ d1: this.host.bindings.agentDb })
            .unifiedSchedules,
        ).schedule(when, callback, payload, options) as never,
      audit: (type, agent, payload) => this.audit(type, agent, payload),
      getOrm: () => this.getOrm(),
      routeRequest: () => {
        throw new BusinessError("FAILURE_ASYNC_JOB_PORT_UNWIRED", {
          port: "routeRequest",
          detail: "routeRequest stays on the orchestrator (SupraTik phase 1, item 5)",
        });
      },
      // Issue #3121 (SupraTik phase 1, item 7) — the NLQ ports are
      // wired on this host now (nlqPortsContext below): an async
      // job's NLQ schedule actions arm here, where the callbacks
      // resolve (item 2). The routeRequest / followup stubs below
      // stay — those ports live on the orchestrator.
      nlqSchedulingPort: () => this.nlqSchedulingPort(),
      copilotStockScreenPort: () => this.copilotStockScreenPort(),
      followupReportPort: () => {
        throw new BusinessError("FAILURE_ASYNC_JOB_PORT_UNWIRED", {
          port: "followupReportPort",
          detail: "the ScreenerDoors PDFs live on the orchestrator (SupraTik phase 1, item 5)",
        });
      },
      followupDeliveryPort: () => {
        throw new BusinessError("FAILURE_ASYNC_JOB_PORT_UNWIRED", {
          port: "followupDeliveryPort",
          detail: "the delivery transports live on the orchestrator (SupraTik phase 1, item 5)",
        });
      },
    };
  },

  /** Issue #3121 (SupraTik phase 1, item 5) — submit an async job against this host's store (the feed-snapshot route's minting). */
  async submitAsyncJob(this: ScheduledAgentRuntime, 
    job: AsyncJobSubmission,
  ): Promise<{ jobId: string; status: "queued"; statusUrl: string }> {
    return submitAsyncJobModule(undefined, undefined, this.asyncJobsContext(), job);
  },

  /** Issue #3121 (SupraTik phase 1, item 5) — re-arm this host's queued async jobs (service-trigger recovery, same leg as the orchestrator's). */
  async recoverQueuedAsyncJobs(this: ScheduledAgentRuntime): Promise<void> {
    // #7506: the recovery result feeds Orchestrator alarm retirement;
    // this host IS the alarm host, so nothing retires here.
    await recoverQueuedAsyncJobsModule(undefined, undefined, this.asyncJobsContext());
  },

  /** Issue #3121 (SupraTik phase 1, item 5) — fail fast this host's orphaned `running` rows (service-trigger recovery, same leg as the orchestrator's). */
  async recoverStaleRunningAsyncJobs(this: ScheduledAgentRuntime): Promise<{ examined: number; failed: number }> {
    return recoverStaleRunningAsyncJobsModule(undefined, undefined, this.asyncJobsContext());
  },
};

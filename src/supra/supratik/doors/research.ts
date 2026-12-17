/**
 * SupraTik doors — Research/report/autopilot doors and contexts (#7615).
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 */
import type { ScheduledAgentRuntime } from "../ports/host";
import { RESEARCH_TASK_HEARTBEAT_MS } from "../../../agents/orchestrator";
import {
  AUTOPILOT_STATE_KEY,
  getAutopilotState as getAutopilotStateModule,
  incrementAutopilotOrdersToday as incrementAutopilotOrdersTodayModule,
  type AutopilotDeps,
} from "../../../agents/orchestrator/autopilot";
import { REPORT_CONFIRMATION_TTL_MS } from "../../../agents/orchestrator/reportConfirmationTtl";
import {
  createReportConfirmation as createReportConfirmationModule,
  sendReportEmail as sendReportEmailModule,
  sendReportWebhook as sendReportWebhookModule,
  type ReportDispatchDeps,
} from "../../../agents/orchestrator/reportDispatch";
import {
  runResearchAndPublish as runResearchAndPublishModule,
  type ResearchPublishDeps,
} from "../../../agents/orchestrator/researchPublish";
import { createReportConfirmationAdapter } from "../../../data/createReportConfirmationPorts";
import { resolveSupraSet } from "@supra/set";
import {
  createResearchScheduleRunDeps,
  researchAgentForLogin,
  type ResearchScheduleRunDeps,
} from "../core/research";

export const scheduledAgentResearchService = {
  /** Issue #7215 — the ResearchAgent stub for this host (same null rule as the orchestrator: null for a missing/blank/"default" login). */
  getResearchAgent(this: ScheduledAgentRuntime, userLogin?: string) {
    return researchAgentForLogin(this.host.bindings.researchAgent, userLogin);
  },

  /**
   * Issue #7215 — the report-dispatch context for this host,
   * mirroring the orchestrator's: env, table ensure, ORM,
   * storage, the D1 report-confirmation store, and the two
   * delivery legs bound to this host's methods.
   */
  reportDispatchContext(this: ScheduledAgentRuntime): ReportDispatchDeps {
    return {
      env: this.host.workerEnv(),
      ensureTables: () => {
        this.getOrm();
        return this.host.sql;
      },
      getOrm: () => this.getOrm(),
      storage: this.host.storage,
      reportConfirmationStore: createReportConfirmationAdapter(this.host.workerEnv()),
      sendReportEmail: (recipient, title, fileName, attachmentBase64, userLogin) =>
        this.sendReportEmail(recipient, title, fileName, attachmentBase64, userLogin),
      sendReportWebhook: (title, query, sheets, userLogin) =>
        this.sendReportWebhook(title, query, sheets, userLogin),
    };
  },

  /** Issue #992: extracted to ./orchestrator/reportDispatch.ts (sendReportEmail); Issue #7215 — the same leg on this host, for the direct research publish. */
  async sendReportEmail(this: ScheduledAgentRuntime, 
    recipient: string,
    title: string,
    fileName: string,
    attachmentBase64: string,
    userLogin: string,
  ): Promise<boolean> {
    return sendReportEmailModule(undefined, undefined, this.reportDispatchContext(), recipient, title, fileName, attachmentBase64, userLogin);
  },

  /** Issue #992: extracted to ./orchestrator/reportDispatch.ts (sendReportWebhook); Issue #7215 — the same leg on this host, for the direct research publish. */
  async sendReportWebhook(this: ScheduledAgentRuntime, 
    title: string,
    query: string,
    sheets: Array<{ name: string; rows: Array<Record<string, unknown>> }>,
    userLogin: string,
  ): Promise<{ success: boolean; status?: number; error?: string; notConfigured?: boolean }> {
    return sendReportWebhookModule(undefined, undefined, this.reportDispatchContext(), title, query, sheets, userLogin);
  },

  /**
   * Issue #7577 — the report-dispatch HITL flag is SupraSet-owned
   * (D1); this host only delegates, for the direct research
   * publish. Fail-closed ON when the store is unbound, mirroring
   * the Orchestrator's composition.
   */
  async getReportDispatchHitl(this: ScheduledAgentRuntime): Promise<boolean> {
    const services = resolveSupraSet(this.host.workerEnv());
    return services ? services.getReportDispatchHitl() : true;
  },

  /** Issue #992: extracted to ./orchestrator/reportDispatch.ts (createReportConfirmation); Issue #7215 — the same write on this host, for the direct research publish. */
  createReportConfirmation(this: ScheduledAgentRuntime, 
    kind: "email" | "webhook",
    payloadJson: string,
    reportId?: string | null,
    createdBy?: string | null,
  ): string | Promise<string> {
    return createReportConfirmationModule(undefined, undefined, this.reportDispatchContext(), REPORT_CONFIRMATION_TTL_MS, kind, payloadJson, reportId, createdBy);
  },

  /**
   * Issue #7215 — the research publish context for this host,
   * mirroring the orchestrator's: env, settings, agent context,
   * table ensure, ORM, ResearchAgent stub, the SDK's
   * `runAgentTool`, the HITL flag, and the confirmation writer.
   */
  researchPublishContext(this: ScheduledAgentRuntime): ResearchPublishDeps {
    return {
      env: this.host.workerEnv(),
      readSettingRaw: (key) => this.readSettingRaw(key),
      agentCtx: this.host.ctx,
      ensureTables: () => {
        this.getOrm();
        return this.host.sql;
      },
      getOrm: () => this.getOrm(),
      getResearchAgent: (userLogin?: string) => this.getResearchAgent(userLogin),
      runAgentTool: (cls, options) => this.host.runAgentTool(cls as any, options),
      getReportDispatchHitl: () => this.getReportDispatchHitl(),
      createReportConfirmation: (kind, payloadJson, reportId, createdBy) =>
        this.createReportConfirmation(kind, payloadJson, reportId, createdBy),
    };
  },

  /**
   * Issue #7215 — the research publish entry on this host (the
   * SAME path a manual run uses, via the module function). The
   * engine's execute leg and the step deps both call this bound
   * entry; the direct research schedule run passes it through.
   */
  async runResearchAndPublish(this: ScheduledAgentRuntime, 
    trigger: "manual" | "scheduled",
    userLogin?: string,
    selection?: Parameters<typeof runResearchAndPublishModule>[6],
  ): Promise<{
    success: boolean;
    error?: string;
    reportId?: string | null;
    created?: boolean;
    emailed?: boolean;
    report?: unknown;
    taskId?: string | null;
    executionPath?: unknown;
  }> {
    return runResearchAndPublishModule(undefined, undefined, this.researchPublishContext(), RESEARCH_TASK_HEARTBEAT_MS, trigger, userLogin, selection);
  },

  /**
   * Issue #7215 — the Autopilot deps for this host (same shape as
   * the orchestrator's): env, table ensure, ORM, and the audit
   * funnel. The monthly evaluation and the reflection route's
   * state legs both build from it.
   */
  autopilotContext(this: ScheduledAgentRuntime): AutopilotDeps {
    return {
      env: this.host.workerEnv(),
      ensureTables: () => this.host.sql,
      getOrm: () => this.getOrm(),
      audit: (type, agent, payload) => this.audit(type, agent, payload),
    };
  },

  /** Issue #992: extracted to ./orchestrator/autopilot.ts (getAutopilotState); Issue #7215 — the same read on this host, for the reflection route's deps. */
  async getAutopilotState(this: ScheduledAgentRuntime): Promise<{ running: boolean }> {
    return getAutopilotStateModule(undefined, undefined, this.autopilotContext(), AUTOPILOT_STATE_KEY);
  },

  /** Issue #992: extracted to ./orchestrator/autopilot.ts (incrementAutopilotOrdersToday); Issue #7215 — the same counter on this host, for the reflection route's deps. */
  async incrementAutopilotOrdersToday(this: ScheduledAgentRuntime): Promise<void> {
    return incrementAutopilotOrdersTodayModule(undefined, undefined, this.autopilotContext(), AUTOPILOT_STATE_KEY);
  },

  /** Issue #7215 — the direct research-run deps for this host (core/research.ts). */
  directResearchRunDeps(this: ScheduledAgentRuntime): ResearchScheduleRunDeps {
    return createResearchScheduleRunDeps({
      env: this.host.workerEnv(),
      getResearchAgent: (login: string) => this.getResearchAgent(login),
      getOrm: () => this.getOrm(),
      readSettingRaw: (key) => this.readSettingRaw(key),
      writeSetting: (key, value) => this.writeSetting(key, value),
      runResearchAndPublish: (trigger, login, selection) =>
        this.runResearchAndPublish(
          trigger,
          login,
          selection as Parameters<typeof this.runResearchAndPublish>[2],
        ),
    });
  },
};

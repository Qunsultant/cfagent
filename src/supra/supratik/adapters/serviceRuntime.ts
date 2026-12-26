/**
 * SupraTik adapters — the one scheduled-service composition and
 * runtime facade (#8473).
 *
 * Every extracted SupraTik service method is composed exactly
 * once here; both hosts bind the same composition through the
 * host port (../ports/host.ts): the Worker host
 * (./workerHost.ts, the production host for goal trigger and
 * firer dispatch) and the ScheduledAgent DO host adapter
 * (./doHost.ts, retained only for the surfaces not yet rewired
 * — see #8473 remaining residency). No second implementation:
 * a host swap is wiring, never a rewrite.
 */
import { scheduledAgentStoresService } from "../core/stores";
import { scheduledAgentWatchdogService } from "../core/watchdog";
import { scheduledAgentPipelineService } from "../doors/pipeline";
import { scheduledAgentServiceTriggerService } from "../core/serviceTriggers";
import { scheduledAgentRequestService } from "../doors/request";
import { scheduledAgentContextsService } from "../core/contexts";
import { scheduledAgentAsyncJobsService } from "../core/asyncJobsHost";
import { scheduledAgentSettingsService } from "../core/settings";
import { scheduledAgentBudgetService } from "./budget";
import { scheduledAgentCallbackDepsService } from "../core/callbackDeps";
import { scheduledAgentResearchService } from "../doors/research";
import { scheduledAgentCallbackExecutionService } from "../core/callbackExecution";
import { scheduledAgentAgenticLoopService } from "../core/agenticLoop";
import { scheduledAgentGoalExecutionService } from "../core/goalExecution";
import { scheduledAgentA2aService } from "../doors/a2a";
import { scheduledAgentSynthesizedService } from "../core/synthesized";
import { scheduledAgentNlqService } from "../doors/nlq";
import { scheduledAgentScreenerService } from "../doors/screener";
import { scheduledAgentApprovalsService } from "../core/approvals";

/** Every extracted service method, composed once. */
export const scheduledAgentService = {
  ...scheduledAgentStoresService,
  ...scheduledAgentWatchdogService,
  ...scheduledAgentPipelineService,
  ...scheduledAgentServiceTriggerService,
  ...scheduledAgentRequestService,
  ...scheduledAgentContextsService,
  ...scheduledAgentAsyncJobsService,
  ...scheduledAgentSettingsService,
  ...scheduledAgentBudgetService,
  ...scheduledAgentCallbackDepsService,
  ...scheduledAgentResearchService,
  ...scheduledAgentCallbackExecutionService,
  ...scheduledAgentAgenticLoopService,
  ...scheduledAgentGoalExecutionService,
  ...scheduledAgentA2aService,
  ...scheduledAgentSynthesizedService,
  ...scheduledAgentNlqService,
  ...scheduledAgentScreenerService,
  ...scheduledAgentApprovalsService,
  // Composition-root wiring of the mcp.tool execution port: the
  // explicit platform estate executor, resolved lazily so the
  // service graph does not load the command estate at import.
  asyncJobsContext(this: ScheduledAgentRuntime) {
    const base = scheduledAgentAsyncJobsService.asyncJobsContext.call(this);
    return {
      ...base,
      executeMcpTool: async (
        toolName: string,
        args: Record<string, unknown>,
        context: Record<string, unknown>,
      ) => {
        const { executePlatformMcpTool, registerPlatformMcpTools } =
          await import("../../../mcps/openaimp/commands");
        const { registerMeshDoorCommands } =
          await import("../../../mcps/openaimp/meshDoorCommands");
        registerMeshDoorCommands(registerPlatformMcpTools);
        const { McpSystemFacade } = await import("../../../patterns/facade");
        return executePlatformMcpTool(toolName, args, {
          ...context,
          facade: new McpSystemFacade(base.env, base.getOrm(), base.sessionKey()),
        } as never);
      },
    };
  },
};

export const SCHEDULED_AGENT_SERVICE_METHODS = Object.keys(
  scheduledAgentService,
) as readonly string[];

import type {
  ScheduledAgentHostPort,
  ScheduledAgentHostState,
  ScheduledAgentRuntime,
} from "../ports/host";

/**
 * Bind the one service composition to one host port. Internal
 * service calls resolve through the facade, so an instance
 * override on `agentRecord` (the DO host's test-stubbing
 * pattern) is honoured exactly as class dispatch honoured it;
 * the Worker host passes no record and gets the plain service
 * surface plus the host scheduler delegates.
 */
export function createScheduledServiceRuntime(
  host: ScheduledAgentHostPort,
  state: ScheduledAgentHostState,
  agentRecord?: Record<string, any>,
): ScheduledAgentRuntime {
  const service = scheduledAgentService as Record<string, any>;
  const schedulerDelegates: Record<string, (...args: any[]) => any> = {
    schedule: (...args) => (host.schedule as any)(...args),
    scheduleEvery: (...args) => (host.scheduleEvery as any)(...args),
    listSchedules: (...args) => (host.listSchedules as any)(...args),
    getScheduleById: (...args) => (host.getScheduleById as any)(...args),
    cancelSchedule: (...args) => (host.cancelSchedule as any)(...args),
  };
  const runtime: ScheduledAgentRuntime = new Proxy({ host, state } as Record<string, any>, {
    get(_target, prop) {
      if (prop === "host") return host;
      if (prop === "state") return state;
      if (
        agentRecord &&
        typeof prop === "string" &&
        Object.prototype.hasOwnProperty.call(agentRecord, prop)
      ) {
        const own = agentRecord[prop];
        return typeof own === "function" ? own.bind(agentRecord) : own;
      }
      if (typeof prop === "string" && prop in service) {
        return service[prop].bind(runtime);
      }
      if (typeof prop === "string" && prop in schedulerDelegates) {
        return schedulerDelegates[prop];
      }
      if (agentRecord) {
        const value = agentRecord[prop as string];
        return typeof value === "function" ? value.bind(agentRecord) : value;
      }
      return undefined;
    },
    has(_target, prop) {
      return (
        prop === "host" ||
        prop === "state" ||
        (typeof prop === "string" &&
          (prop in service ||
            prop in schedulerDelegates ||
            (agentRecord !== undefined && prop in agentRecord)))
      );
    },
    ownKeys() {
      return [
        ...new Set([
          "host",
          "state",
          ...Object.keys(service),
          ...(agentRecord ? Reflect.ownKeys(agentRecord).map(String) : []),
        ]),
      ];
    },
    getOwnPropertyDescriptor(_target, prop) {
      if (prop === "host" || prop === "state") {
        return {
          configurable: true,
          enumerable: true,
          value: prop === "host" ? host : state,
        };
      }
      if (typeof prop === "string" && prop in service) {
        return {
          configurable: true,
          enumerable: true,
          value: service[prop].bind(runtime),
        };
      }
      return agentRecord ? Reflect.getOwnPropertyDescriptor(agentRecord, prop) : undefined;
    },
  }) as ScheduledAgentRuntime;
  return runtime;
}

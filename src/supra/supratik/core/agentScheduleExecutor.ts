import { createD1UnifiedSchedulePorts } from "../adapters/createUnifiedSchedulePorts";
import type {
  AgentScheduleLoopSettings,
  AgentScheduleLoopSettingsResolution,
} from "../config/agentScheduleLoopSettings";
import {
  createAgentScheduleExecutorDepsForDo,
  nlqPortToAgentSdkAdapter,
  nlqPortToScheduleAlarms,
  type AgentGoalScheduleAdapter,
  type AgentScheduleExecutorDeps,
} from "../../../services/agentScheduleCapability";
import type { JobStatusView } from "../../supraflo/core/jobPipelineEngine";
import {
  createWorkflowStageScheduleAdapter,
  type WorkflowStageRegistry,
} from "../../supraflo/core/workflowStageSchedule";
import {
  resolveEffectiveScheduleFloor,
  resolveEffectiveSchedulePausedTriggerEnabled,
  resolveEffectiveScheduleStartPaused,
} from "../../../services/scheduleControls";
import type { Env } from "../../../types";
import { createGoalScheduleService } from "./goalScheduleService";
import { getPipelineDispatcher } from "../../supraflo/doors/pipelineDispatcher";
import { makeRunScheduleCallback, makeScheduleAlarmsPort } from "../doors/schedulesHandler";

type ScheduleActionAudit = (
  type: string,
  payload: Record<string, unknown>,
) => void;

export interface AgentScheduleExecutorInput {
  env: Env;
  audit: ScheduleActionAudit;
  schedulingPort: Parameters<typeof nlqPortToAgentSdkAdapter>[0];
  alarms: ReturnType<typeof makeScheduleAlarmsPort>;
  runCallback: ReturnType<typeof makeRunScheduleCallback>;
  resolveAgentScheduleLoopSettings?: (
    login: string,
  ) => Promise<AgentScheduleLoopSettings | null>;
  /**
   * Issue #3121 (SupraTik phase 1, item 7) — the host's goal adapter
   * and pipeline-status reader, when the caller supplies them
   * (ScheduledAgent: direct local calls). Absent → the D1-service
   * default below (issue #7320 slice 2: goal CRUD rides the
   * Worker-side goal service over D1, never the ScheduledAgent
   * door — no schedules operation routes through the DO stub; only
   * `trigger` fires execution, on the Worker SupraTik runtime (#8473)). The builder is host-neutral;
   * only these two inputs differ between hosts.
   */
  goals?: AgentGoalScheduleAdapter;
  getPipelineJobStatus?: (jobId: string) => Promise<JobStatusView>;
}

export async function createOrchestratorAgentScheduleExecutorDeps(
  context: AgentScheduleExecutorInput,
): Promise<AgentScheduleExecutorDeps> {
  // Issue #6503 — the one unified schedule store is D1 only (owner
  // direction 2026-11-25): the executor's sdk + stages adapters both
  // read/write the D1 store, fail-closed when AGENT_DB is unbound.
  // The DO port (createUnifiedSchedulePorts) is legacy/retained-unused.
  const unifiedStore = createD1UnifiedSchedulePorts({
    d1: context.env.AGENT_DB,
  });
  const stageRegistry: WorkflowStageRegistry = {
    getDefinition: async (jobId) => {
      try {
        const view = await (context.getPipelineJobStatus
          ? context.getPipelineJobStatus(jobId)
          : getPipelineDispatcher(context.env).getPipelineJobStatus(jobId));
        return view.definition ?? null;
      } catch {
        return null;
      }
    },
  };
  // Dynamic import: core must not statically import the adapter
  // composition (workerHost -> serviceRuntime -> doors/nlq ->
  // this module is an import cycle).
  const scheduledRuntime = async () =>
    (await import("../adapters/workerHost")).createWorkerScheduledRuntime(context.env);

  // Issue #7320 slice 2 — goal CRUD rides the Worker-side goal
  // service over D1 (`createGoalScheduleService`, the same service
  // the routes and the `list_scheduled_goals` MCP tool call), never
  // the ScheduledAgent door: no schedules operation routes through
  // the DO stub. Only `trigger` still rides the door — firing is
  // the alarm entrypoint that stays on the DO (no Worker-side
  // firing path exists; the Worker trigger route fails closed with
  // the #7007 named host error). The gate is resolved per add
  // through the caller's settings resolver, the same resolution the
  // agent passes to the service; a caller with no resolver gets
  // the service's fail-closed refusal for agentic-loop creates.
  // The input mapping is verbatim the door adapter's (the service's
  // `AddGoalInput` is the agent's `addGoal` shape).
  const goalService = () => createGoalScheduleService({ env: context.env });
  const goals: AgentGoalScheduleAdapter = context.goals ?? {
    list: async () => (await goalService().listGoals()) as unknown as Array<Record<string, unknown>>,
    add: async (goal, actor) => {
      if (
        typeof goal.id !== "string" ||
        typeof goal.name !== "string" ||
        typeof goal.cron !== "string" ||
        typeof goal.operation !== "string" ||
        typeof goal.budgetCents !== "number"
      ) {
        throw new Error("Goal schedules require id, name, cron, operation, and budgetCents.");
      }
      let agenticLoopGate: AgentScheduleLoopSettingsResolution | null | undefined;
      if (context.resolveAgentScheduleLoopSettings) {
        const settings = await context.resolveAgentScheduleLoopSettings(actor ?? "");
        agenticLoopGate = settings === null ? null : { settings, issues: [] };
      }
      const service =
        agenticLoopGate === undefined
          ? goalService()
          : createGoalScheduleService({ env: context.env, agenticLoopGate });
      return (await service.addGoal({
        id: goal.id,
        name: goal.name,
        cron: goal.cron,
        operation: goal.operation,
        budgetCents: goal.budgetCents,
        ...(typeof goal.enabled === "boolean" ? { enabled: goal.enabled } : {}),
        ...(goal.executionMode === "deterministic" || goal.executionMode === "agentic-loop"
          ? { executionMode: goal.executionMode }
          : {}),
        ...(typeof goal.timeZone === "string" ? { timeZone: goal.timeZone } : {}),
        ...(goal.provenance !== undefined ? { provenance: goal.provenance } : {}),
        ...(goal.subDailyOptIn === true ? { subDailyOptIn: true } : {}),
        ...(actor ? { actor } : {}),
      })) as unknown as Record<string, unknown>;
    },
    remove: (id, actor) => goalService().removeGoal(id, actor),
    setEnabled: (id, enabled, actor) =>
      goalService().setGoalEnabled(id, enabled, actor),
    trigger: (id, actor) =>
      scheduledRuntime().then((runtime) => runtime.triggerGoal(id, context.env, actor)),
  };

  const deps = await createAgentScheduleExecutorDepsForDo(
    context.env,
    context.audit,
    {
      sdk: nlqPortToAgentSdkAdapter(
        context.schedulingPort,
        unifiedStore.unifiedSchedules,
        {
          // Issue #6503 — the start-paused control, resolved here so
          // a schedule created through chat/NLQ starts active when
          // the control is off (resume arms it through the NLQ
          // port's alarms).
          startPaused: (await resolveEffectiveScheduleStartPaused(context.env)).paused,
          // Issue #6722 — the paused-trigger switch, resolved here so
          // a paused record can be triggered through chat/NLQ when
          // the switch is on (default OFF keeps the 409).
          allowPausedTrigger:
            (await resolveEffectiveSchedulePausedTriggerEnabled(context.env)).enabled,
          alarms: nlqPortToScheduleAlarms(context.schedulingPort, async () =>
            (await resolveEffectiveScheduleFloor(context.env)).seconds,
          ),
        },
        {
          alarms: context.alarms,
          runCallback: context.runCallback,
          nowIso: () => new Date().toISOString(),
          nowMs: () => Date.now(),
        },
      ),
      goals,
      stages: createWorkflowStageScheduleAdapter({
        // Issue #6503 — the stages adapter reads the same D1 store
        // the sdk adoptions write (one store, not the DO sync store).
        store: unifiedStore.unifiedSchedules,
        alarms: context.alarms,
        registry: stageRegistry,
        runCallback: context.runCallback,
        nowIso: () => new Date().toISOString(),
        // Issue #6722 — the paused-trigger switch, resolved here so
        // a paused stage schedule can be triggered when the switch
        // is on (default OFF keeps the 409).
        allowPausedTrigger:
          (await resolveEffectiveSchedulePausedTriggerEnabled(context.env)).enabled,
      }),
    },
  );
  if (context.resolveAgentScheduleLoopSettings) {
    deps.resolveAgentScheduleLoopSettings = context.resolveAgentScheduleLoopSettings;
  }
  return deps;
}

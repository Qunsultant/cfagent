/**
 * SupraTik core — Agentic-loop turn hooks and bounded loop (#7618/#7619). Think turn facet arrives through the host port.
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 */
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { ScheduledAgentRuntime } from "../ports/host";
import type {
  ThinkStepContext,
  ThinkTurnConfig,
  ThinkTurnContext,
} from "../../../actors/thinkAdapter";
import { createD1AgentScheduleLoopSettingsAdapter } from "../../../data/d1AgentScheduleLoopSettingsAdapter";
import { AGENTIC_SPEND_AGENT_ID } from "../../../payments/ledger";
import type { ScheduledGoal } from "../../../schedule";
import { resolveAgentConfigAsync } from "../../../services/agentConfigResolver";
import {
  executeAgentScheduleAction,
  type PendingScheduleApproval,
} from "../../../services/agentScheduleCapability";
import {
  AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
  type AgentScheduleLoopSettingsResolution,
} from "../../../services/agentScheduleLoopSettings";
import { createAgentScheduleManagementTool } from "../../../services/agentScheduleTool";
import { newRunId } from "../../../services/executionTreeIds";
import type {
  ActiveAgenticLoop,
  AgenticLoopRunOutcome,
} from "../config/host";

export const scheduledAgentAgenticLoopService = {
  async beforeTurn(this: ScheduledAgentRuntime, 
    ctx: ThinkTurnContext,
  ): Promise<ThinkTurnConfig | void> {
    const base = await this.host.superBeforeTurn(ctx);
    const active = this.state.activeAgenticLoop;
    if (
      !active ||
      ctx.body?.agentScheduleLoopRunId !== active.runId
    ) {
      return base;
    }
    if (!ctx.requestId) {
      active.stopReason = "settings-unavailable";
      active.controller.abort("agentic-loop request identity unavailable");
      throw new BusinessError("FAILURE_AGENTIC_LOOP_IDENTITY_REQUIRED");
    }
    active.requestId = ctx.requestId;

    const scheduleTool = createAgentScheduleManagementTool({
      env: this.host.workerEnv(),
      actingLogin: () => active.login,
      loopOrigin: () => ({
        scheduleId: active.scheduleId,
        runId: active.runId,
      }),
      goalsOnly: true,
      execute: (request) =>
        executeAgentScheduleAction(this.agentScheduleExecutorDeps(), request),
    });
    return {
      ...(base ?? {}),
      messages: [{ role: "user", content: active.prompt }],
      tools: {
        ...((base?.tools ?? {}) as Record<string, unknown>),
        manage_agent_schedule: scheduleTool,
      },
      activeTools: ["manage_agent_schedule"],
      maxSteps: active.settings.maxTurns,
      maxOutputTokens: active.settings.maxModelTokens,
    };
  },

  async onStepEnd(this: ScheduledAgentRuntime, ctx: ThinkStepContext): Promise<void> {
    const active = this.state.activeAgenticLoop;
    if (
      !active ||
      !active.requestId ||
      this.host.activeTurn?.requestId !== active.requestId ||
      active.stopReason
    ) {
      return;
    }

    active.turns++;
    const usage = ctx.usage;
    const totalTokens = usage?.totalTokens;
    const inputTokens = usage?.inputTokens;
    const outputTokens = usage?.outputTokens;
    const reportedTokens =
      typeof totalTokens === "number" && Number.isFinite(totalTokens)
        ? totalTokens
        : typeof inputTokens === "number" &&
            Number.isFinite(inputTokens) &&
            typeof outputTokens === "number" &&
            Number.isFinite(outputTokens)
          ? inputTokens + outputTokens
          : undefined;
    if (
      reportedTokens === undefined ||
      !Number.isSafeInteger(reportedTokens) ||
      reportedTokens < 0 ||
      !Number.isSafeInteger(active.usedModelTokens + reportedTokens)
    ) {
      active.stopReason = "usage-unavailable";
      active.controller.abort("provider usage unavailable");
      return;
    }
    active.usedModelTokens += reportedTokens;

    const resolution = await this.getAgentScheduleLoopSettingsForLogin(
      active.login,
    );
    if (!resolution.settings) {
      active.stopReason = "settings-unavailable";
      active.controller.abort(resolution.issues.join("; ") || "loop settings unavailable");
      return;
    }
    active.settings = resolution.settings;
    if (!resolution.settings.enabled) {
      active.stopReason = "kill-switch";
      active.controller.abort("agentic-loop kill switch is disabled");
      return;
    }
    if (Date.now() - active.startedAtMs >= resolution.settings.maxDurationMs) {
      active.stopReason = "time-cap";
      active.controller.abort("configured loop duration reached");
      return;
    }
    if (active.turns >= resolution.settings.maxTurns) {
      active.stopReason = "turn-cap";
      active.controller.abort("configured loop turn limit reached");
      return;
    }
    if (active.usedModelTokens >= resolution.settings.maxModelTokens) {
      active.stopReason = "cost-cap";
      active.controller.abort("configured model-token cost cap reached");
    }
  },

  /**
   * Issue #3122 — the agent schedule capability bound to this DO's
   * stores. Goals adapter over getGoals/saveGoals/triggerGoal (the
   * mutation funnel, so goal lifecycle events still emit exactly
   * once); ledger rows go to the one physical ledger through
   * recordJobRun (the per-run view the Jobs UI reads); audit
   * events post best-effort to the orchestrator audit channel (the
   * auditGoalLifecycle swallow rule: a failed post never fails the
   * action); pending approvals live in D1
   * (`pending_schedule_approvals`, via the D1 port — the DO
   * KV-list home was deleted by issue #7320 slice 2). PDP is the same compiled policy
   * + membership PIP as evaluateRoutePep, via authorize() with the
   * alias-resolved principal (the session precondition of
   * evaluateRoutePep cannot be met inside the DO).
   */
  /**
   * Issue #7481 (#6861) — per-login settings read from D1
   * (`agent_schedule_loop_settings`, one row per login). The
   * OrchestratorAgent RPC this replaced is deprecated in place:
   * the per-login orchestrator instance's DO `mas_settings` key
   * `agent_schedule_loop_settings` is never read anymore, and
   * pre-cutover DO rows do not carry over (NO-COPY — owners
   * re-enter via the `/api/copilot-channels/config` door). An
   * unbound AGENT_DB fails closed with the D1-unavailable issue,
   * never a DO read and never a silent null without an issue.
   * Issue #7215 — the loop-settings read is a direct service call
   * now from D1, not an orchestrator RPC. The entry is registered
   * for className "ScheduledAgent" and uses the D1-backed async
   * resolver, so absent or malformed settings fail closed with
   * the resolver's issues named.
   */
  async getAgentScheduleLoopSettingsForLogin(this: ScheduledAgentRuntime, 
    login: string,
  ): Promise<AgentScheduleLoopSettingsResolution> {
    try {
      const adapter = createD1AgentScheduleLoopSettingsAdapter({
        d1: this.host.bindings.agentDb,
      });
      const resolution = await resolveAgentConfigAsync(
        AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
        { className: "ScheduledAgent" },
        {
          readSettingRawAsync: () => adapter.getRaw(login),
          env: this.host.workerEnv(),
        },
      );
      return {
        settings: resolution.value as AgentScheduleLoopSettingsResolution["settings"],
        issues: resolution.issues,
      };
    } catch (error) {
      return {
        settings: null,
        issues: [
          `Unable to read owner-managed agentic-loop settings: ${
            error instanceof Error ? error.message : String(error)
          }`,
        ],
      };
    }
  },

  async hasPendingAgenticLoopApproval(this: ScheduledAgentRuntime, scheduleId: string): Promise<boolean> {
    const approvals = await this.approvalsStore().load();
    return approvals.some((approval) => {
      const definition = approval.definition as Record<string, unknown> | null;
      return (
        approval.kind === "agentic-loop" &&
        approval.status === "pending" &&
        definition?.scheduleId === scheduleId
      );
    });
  },

    async withAgenticLoopTurn<T>(this: ScheduledAgentRuntime, work: () => Promise<T>): Promise<T> {
    const previous = this.state.agenticLoopTurnQueue;
    let release!: () => void;
    this.state.agenticLoopTurnQueue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await work();
    } finally {
      release();
    }
  },

  async requestAgenticLoopContinuationApproval(this: ScheduledAgentRuntime, 
    goal: ScheduledGoal,
    active: ActiveAgenticLoop,
  ): Promise<string> {
    const approvals = await this.approvalsStore().load();
    const existing = approvals.find((approval) => {
      const definition = approval.definition as Record<string, unknown> | null;
      return (
        approval.kind === "agentic-loop" &&
        approval.status === "pending" &&
        definition?.scheduleId === goal.id
      );
    });
    if (existing) return existing.id;

    const id = `pending-loop-${crypto.randomUUID()}`;
    const entry: PendingScheduleApproval = {
      id,
      kind: "agentic-loop",
      requestedBy: active.login,
      agentId: goal.provenance?.agentId ?? AGENTIC_SPEND_AGENT_ID,
      requestedAt: new Date().toISOString(),
      definition: {
        purpose: "continue-agentic-loop",
        scheduleId: goal.id,
        runId: active.runId,
        operation: goal.operation,
        usedModelTokens: active.usedModelTokens,
        maxModelTokens: active.settings.maxModelTokens,
        turns: active.turns,
      },
      approvalReasons: [
        `Provider-reported usage reached ${active.usedModelTokens} model tokens of the configured ${active.settings.maxModelTokens}-token cap. Approving starts one new bounded run; no monetary price is inferred.`,
      ],
      status: "pending",
    };
    await this.approvalsStore().insert(entry);
    return id;
  },

  async runBoundedAgenticLoop(this: ScheduledAgentRuntime, 
    goal: ScheduledGoal,
  ): Promise<AgenticLoopRunOutcome> {
    const login = goal.provenance?.createdBy;
    if (typeof login !== "string" || !login.trim()) {
      return {
        status: "failed",
        detail: "agentic-loop schedule has no recorded owner login",
        usedModelTokens: 0,
        turns: 0,
      };
    }

    return this.withAgenticLoopTurn(async () => {
      const resolution =
        await this.getAgentScheduleLoopSettingsForLogin(login);
      if (!resolution.settings) {
        return {
          status: "failed",
          detail:
            resolution.issues.join("; ") ||
            "owner-managed agentic-loop bounds are unavailable",
          usedModelTokens: 0,
          turns: 0,
        };
      }
      if (!resolution.settings.enabled) {
        return {
          status: "skipped",
          detail: "owner-managed agentic-loop kill switch is disabled",
          usedModelTokens: 0,
          turns: 0,
        };
      }

      const prompt = [
        `Scheduled goal: ${goal.name}`,
        `Registered operation: ${goal.operation}`,
        `Schedule id: ${goal.id}`,
        "Work only within the available schedule-management capability. Do not create or re-arm schedules unless the owner approves the pending action.",
      ].join("\n");
      const active: ActiveAgenticLoop = {
        login,
        scheduleId: goal.id,
        runId: newRunId(),
        prompt,
        settings: resolution.settings,
        controller: new AbortController(),
        startedAtMs: Date.now(),
        usedModelTokens: 0,
        turns: 0,
      };
      this.state.activeAgenticLoop = active;
      const timeout = setTimeout(() => {
        if (!active.stopReason) {
          active.stopReason = "time-cap";
          active.controller.abort("configured loop duration reached");
        }
      }, active.settings.maxDurationMs);

      try {
        await this.host.lifecycleStart();
        const result = await this.host.runTurn({
          input: prompt,
          body: { agentScheduleLoopRunId: active.runId },
          signal: active.controller.signal,
        });

        if (active.stopReason === "cost-cap") {
          const pendingApprovalId =
            await this.requestAgenticLoopContinuationApproval(goal, active);
          return {
            status: "approval-required",
            usedModelTokens: active.usedModelTokens,
            turns: active.turns,
            pendingApprovalId,
          };
        }
        if (active.stopReason === "kill-switch") {
          return {
            status: "skipped",
            detail: "owner-managed agentic-loop kill switch was disabled during execution",
            usedModelTokens: active.usedModelTokens,
            turns: active.turns,
          };
        }
        if (
          active.stopReason === "settings-unavailable" ||
          active.stopReason === "usage-unavailable"
        ) {
          return {
            status: "failed",
            detail:
              active.stopReason === "usage-unavailable"
                ? "provider-reported model usage was unavailable; loop stopped without continuation"
                : "owner-managed agentic-loop settings became unavailable; loop stopped",
            usedModelTokens: active.usedModelTokens,
            turns: active.turns,
          };
        }
        if (result.status === "error" && !active.stopReason) {
          return {
            status: "failed",
            detail: "Think returned an error while executing the scheduled goal",
            usedModelTokens: active.usedModelTokens,
            turns: active.turns,
          };
        }
        if (result.status === "skipped" && !active.stopReason) {
          return {
            status: "failed",
            detail: "Think skipped a scheduled goal despite receiving a non-empty prompt",
            usedModelTokens: active.usedModelTokens,
            turns: active.turns,
          };
        }
        return {
          status: "completed",
          usedModelTokens: active.usedModelTokens,
          turns: active.turns,
        };
      } catch (error) {
        if (active.stopReason === "cost-cap") {
          const pendingApprovalId =
            await this.requestAgenticLoopContinuationApproval(goal, active);
          return {
            status: "approval-required",
            usedModelTokens: active.usedModelTokens,
            turns: active.turns,
            pendingApprovalId,
          };
        }
        if (
          active.stopReason === "time-cap" ||
          active.stopReason === "turn-cap"
        ) {
          return {
            status: "completed",
            usedModelTokens: active.usedModelTokens,
            turns: active.turns,
          };
        }
        return {
          status: "failed",
          detail: `Think execution failed: ${
            error instanceof Error ? error.message : String(error)
          }`,
          usedModelTokens: active.usedModelTokens,
          turns: active.turns,
        };
      } finally {
        clearTimeout(timeout);
        if (this.state.activeAgenticLoop === active) this.state.activeAgenticLoop = undefined;
      }
    });
  },
};

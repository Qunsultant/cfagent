/**
 * SupraTik core — Pending goal approvals (#7618).
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 */
import type { ScheduledAgentRuntime } from "../ports/host";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { ScheduleTick } from "../../../schedule";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";
import {
  executeAgentScheduleAction,
  resolvePendingScheduleApproval,
  type AgentScheduleActionResult,
  type AgentScheduleLoopOrigin,
  type PendingScheduleApproval,
} from "../../../services/agentScheduleCapability";

export const scheduledAgentApprovalsService = {
  /** List pending goal approvals (the queue the approval UI reads, #4142). */
  async listPendingGoalApprovals(this: ScheduledAgentRuntime): Promise<PendingScheduleApproval[]> {
    const all = await this.approvalsStore().load();
    return all.filter((entry) => entry.status === "pending");
  },

  /**
   * Decide a pending goal approval. Approve arms the recorded goal
   * definition through the capability under the original requester's
   * principal (the approver is PDP-checked for action:approve on the
   * route before this is called); reject arms nothing. The state
   * machine is enforced here (pending → decided, once). A failed
   * arming throws and leaves the approval pending, so the approver
   * can retry once the cause is fixed.
   */
  async approvePendingGoalApproval(this: ScheduledAgentRuntime, 
    id: string,
    decidedBy: string,
  ): Promise<{
    approval: PendingScheduleApproval;
    scheduleId?: string;
    continuation?: ScheduleTick;
  }> {
    const all = await this.approvalsStore().load();
    const entry = resolvePendingScheduleApproval(all, id);
    if (!entry) throw new BusinessError("FAILURE_PENDING_APPROVAL_NOT_FOUND", { approvalId: id });
    if (entry.status !== "pending") {
      throw new BusinessError("FAILURE_PENDING_APPROVAL_ALREADY_DECIDED", { approvalId: id, status: entry.status });
    }
    const def = entry.definition as Record<string, unknown>;
    if (entry.kind === "agentic-loop") {
      if (def.purpose !== "continue-agentic-loop") {
        throw new BusinessError("FAILURE_PENDING_APPROVAL_INVALID", { approvalId: id, detail: "unsupported agentic-loop purpose" });
      }
      const scheduleId =
        typeof def.scheduleId === "string" ? def.scheduleId : "";
      if (!scheduleId) {
        throw new BusinessError("FAILURE_PENDING_APPROVAL_INVALID", { approvalId: id, detail: "no schedule id" });
      }
      const goal = (await this.getGoals()).find((item) => item.id === scheduleId);
      if (!goal || !goal.enabled) {
        throw new BusinessError("FAILURE_AGENTIC_LOOP_UNAVAILABLE", {
          scheduleId,
          detail: "schedule missing or paused; approval was not consumed",
        });
      }
      if (goal.provenance?.createdBy !== entry.requestedBy) {
        throw new BusinessError("FAILURE_AGENTIC_LOOP_UNAVAILABLE", {
          scheduleId,
          detail: "schedule no longer belongs to the approval requester",
        });
      }
      const settings =
        await this.getAgentScheduleLoopSettingsForLogin(entry.requestedBy);
      if (!settings.settings?.enabled) {
        throw new BusinessError("FAILURE_AGENTIC_LOOP_UNAVAILABLE", {
          detail: settings.settings
            ? "Agentic-loop scheduling is disabled by the owner-managed kill switch."
            : settings.issues.join("; ") ||
              "Owner-managed agentic-loop bounds are unavailable.",
        });
      }
      const approval = await this.approvalsStore().decide(
        id,
        "approved",
        decidedBy,
        new Date().toISOString(),
      );
      const continuation = await this.triggerGoal(scheduleId, undefined, decidedBy);
      return {
        approval,
        scheduleId,
        continuation,
      };
    }
    if (entry.kind !== "goal") {
      throw new BusinessError("FAILURE_PENDING_APPROVAL_INVALID", { approvalId: id, detail: "not a goal approval" });
    }
    const loopOriginRaw = def.loopOrigin as Record<string, unknown> | undefined;
    const loopOrigin: AgentScheduleLoopOrigin | undefined =
      loopOriginRaw &&
      typeof loopOriginRaw.scheduleId === "string" &&
      typeof loopOriginRaw.runId === "string"
        ? {
            scheduleId: loopOriginRaw.scheduleId,
            runId: loopOriginRaw.runId,
          }
        : undefined;
    if (def.loopOrigin !== undefined && !loopOrigin) {
      throw new BusinessError("FAILURE_PENDING_APPROVAL_INVALID", { approvalId: id, detail: "invalid loop origin" });
    }
    const deps = this.agentScheduleExecutorDeps();
    const principal = { login: entry.requestedBy, agentId: entry.agentId };
    const tenantId = resolveIaaaTenant(this.host.workerEnv());
    let armed: AgentScheduleActionResult;
    if (def.action === "resume") {
      const kind = def.kind;
      if (kind !== "goal" || !loopOrigin || typeof def.scheduleId !== "string") {
        throw new BusinessError("FAILURE_PENDING_APPROVAL_INVALID", { approvalId: id, detail: "invalid resume definition" });
      }
      armed = await executeAgentScheduleAction(deps, {
        action: "resume",
        kind: "goal",
        principal,
        tenantId,
        scheduleId: def.scheduleId,
        approvedPendingId: id,
        loopOrigin,
      });
    } else if (def.scheduleId !== undefined) {
      armed = await executeAgentScheduleAction(deps, {
        action: "update",
        kind: "goal",
        principal,
        tenantId,
        scheduleId: String(def.scheduleId),
        goal: def.goal as Record<string, unknown>,
        approvedPendingId: id,
        ...(loopOrigin ? { loopOrigin } : {}),
      });
    } else {
      armed = await executeAgentScheduleAction(deps, {
        action: "create",
        kind: "goal",
        principal,
        tenantId,
        operation: String((def.goal as Record<string, unknown>).operation ?? ""),
        goal: def.goal as Record<string, unknown>,
        approvedPendingId: id,
        ...(loopOrigin ? { loopOrigin } : {}),
      });
    }
    if (!armed.ok) {
      throw new BusinessError("FAILURE_APPROVAL_ARM_FAILED", { approvalId: id, detail: armed.reason });
    }
    const nowIso = new Date().toISOString();
    const approval = await this.approvalsStore().decide(id, "approved", decidedBy, nowIso);
    return {
      approval,
      ...(armed.scheduleId !== undefined ? { scheduleId: armed.scheduleId } : {}),
    };
  },

  /** Reject a pending goal approval; arms nothing. */
  async rejectPendingGoalApproval(this: ScheduledAgentRuntime, id: string, decidedBy: string): Promise<PendingScheduleApproval> {
    const all = await this.approvalsStore().load();
    const entry = resolvePendingScheduleApproval(all, id);
    if (!entry) throw new BusinessError("FAILURE_PENDING_APPROVAL_NOT_FOUND", { approvalId: id });
    if (entry.status !== "pending") {
      throw new BusinessError("FAILURE_PENDING_APPROVAL_ALREADY_DECIDED", { approvalId: id, status: entry.status });
    }
    return this.approvalsStore().decide(
      id,
      "rejected",
      decidedBy,
      new Date().toISOString(),
    );
  },
};

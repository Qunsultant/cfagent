// @vitest-environment node
/**
 * Issue #7320 slice 2 — schedules have NO dependency on the
 * ScheduledAgent DO, except the alarms (the alarm/heartbeat
 * entrypoint stays).
 *
 * What this pins:
 *  1. The `removedBuiltinGoals` KV key is gone: no code reads or
 *     writes it (the D1 `deleted` tombstone is the only removal
 *     record), and the `legacyRemovedBuiltinGoalIds` parameter is
 *     gone from the goal service and the agent.
 *  2. No schedules-family module routes through a DO stub: the
 *     Worker API, the v2 schedules routes' handler, the goal
 *     service, the unified schedule management service, the
 *     unified-schedule ports, and the agent schedule tool contain
 *     no stub construction (`getStub` / `idFromName` /
 *     `SCHEDULED_AGENT` / `DoStubLike` / `durableKv`).
 *  3. The orchestrator's executor goals adapter calls the D1 goal
 *     service for CRUD — never the ScheduledAgent door for
 *     list/add/remove/enable. Only `trigger` still rides the door,
 *     because firing is the alarm entrypoint that stays on the DO.
 *  4. The IAAA endpoint catalog no longer claims the goal-CRUD
 *     endpoints forward to the SCHEDULED_AGENT DO, and the ticks
 *     entry now names the Worker-side D1 tick-history read.
 *  5. The two DO KV stores are gone from src: no `tickHistory`
 *     key, no `PENDING_SCHEDULE_APPROVALS_KEY` /
 *     `"pendingScheduleApprovals"` — no code reads or writes them,
 *     and no `storage.delete()` was added to remove them (the keys
 *     are orphaned dead data; physical cleanup, if ever wanted, is
 *     an externalized migration, not application code).
 *  6. The approvals and ticks paths ride D1: the Worker handlers
 *     and the capability construct the D1 approvals port from
 *     `env.AGENT_DB`, and the ticks route reads the D1 tick adapter
 *     directly — never through the DO stub.
 *
 * Deliberately NOT pinned here (reported in the PR body, not
 * moved in this slice): the watchdog's first-seen map in DO
 * storage and the goal-firing markers (alarm-tick recovery and
 * the firing entrypoint), and the `synthesizedSchedules` staging
 * KV (dual-written to D1 already; its cutover is #7167's, not
 * this slice's).
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";

const SCHEDULES_FAMILY = [
  "src/server/routes/copilotSchedulesWorkerApi.ts",
  "src/server/routes/handlers/schedules.ts",
  "src/services/goalScheduleService.ts",
  "src/services/unifiedScheduleManagement.ts",
  "src/data/createUnifiedSchedulePorts.ts",
  "src/services/agentScheduleTool.ts",
];

const DO_STUB_MARKERS = [
  "getStub",
  "idFromName",
  "SCHEDULED_AGENT",
  "DoStubLike",
  "durableKv",
];

function readSrc(path: string): string {
  return readFileSync(path, "utf8");
}

function allTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...allTsFiles(path));
    else if (/\.tsx?$/.test(entry.name)) out.push(path);
  }
  return out;
}

describe("schedules have no DO dependency except alarms (#7320 slice 2)", () => {
  it("the removedBuiltinGoals KV key is gone from src", () => {
    const hits: string[] = [];
    for (const file of allTsFiles("src")) {
      const text = readSrc(file);
      if (
        text.includes('.get("removedBuiltinGoals")') ||
        text.includes(".get<string[]>(\"removedBuiltinGoals\")") ||
        text.includes('.put("removedBuiltinGoals"')
      ) {
        hits.push(file);
      }
      expect(text).not.toContain("legacyRemovedBuiltinGoalIds");
    }
    expect(hits).toEqual([]);
  });

  it("no schedules-family module routes through a DO stub", () => {
    for (const file of SCHEDULES_FAMILY) {
      const text = readSrc(file);
      for (const marker of DO_STUB_MARKERS) {
        expect(text, `${file} must not contain ${marker}`).not.toContain(marker);
      }
    }
  });

  it("the orchestrator executor's goal CRUD rides the D1 service, not the door", () => {
    const text = readSrc("src/agents/orchestrator/agentScheduleExecutor.ts");
    expect(text).toContain("createGoalScheduleService({ env: context.env })");
    expect(text).not.toContain("scheduledAgent().listGoals()");
    expect(text).not.toContain("scheduledAgent().addGoal(");
    expect(text).not.toContain("scheduledAgent().removeGoal(");
    expect(text).not.toContain("scheduledAgent().setGoalEnabled(");
    // Firing stays: trigger is the one door call left, and the
    // comment above it names it as the alarm entrypoint.
    expect(text).toContain("scheduledAgent().triggerGoal(id, context.env, actor)");
    expect(text).toContain("Only `trigger` still rides the door");
    expect(text).toContain("alarm entrypoint");
  });

  it("the catalog no longer claims goal CRUD forwards to the DO", () => {
    const text = readSrc("src/client/iaaaEndpointCatalog.ts");
    expect(text).not.toContain(
      "any signed-in user may list goals. Forwards to the SCHEDULED_AGENT DO.",
    );
    expect(text).not.toContain(
      "any signed-in user may add goals. Forwards to the SCHEDULED_AGENT DO.",
    );
    expect(text).not.toContain(
      "any signed-in user may delete goals. Forwards to the SCHEDULED_AGENT DO.",
    );
    expect(text).toContain("Served by the Worker-side goal service over D1");
    // Ticks read D1 now (migration 0002) — the note says so
    // instead of the bare forward claim.
    expect(text).toContain("Served by the Worker-side tick-history read over D1");
    expect(text).not.toContain("Still reads the SCHEDULED_AGENT DO tick history");
    expect(text).not.toContain(
      "any signed-in user may read tick history. Forwards to the SCHEDULED_AGENT DO.",
    );
  });

  it("the tickHistory and pendingScheduleApprovals DO keys are gone from src", () => {
    const hits: string[] = [];
    for (const file of allTsFiles("src")) {
      const text = readSrc(file);
      if (
        text.includes('"tickHistory"') ||
        text.includes("'tickHistory'") ||
        text.includes("PENDING_SCHEDULE_APPROVALS_KEY") ||
        text.includes('"pendingScheduleApprovals"') ||
        text.includes("'pendingScheduleApprovals'")
      ) {
        hits.push(file);
      }
      // No delete call was added for either key either: the
      // deletion is the removal of the read/write paths, and the
      // orphaned keys are unreachable dead data.
      expect(text).not.toContain('.delete("tickHistory")');
      expect(text).not.toContain(".delete('tickHistory')");
      expect(text).not.toContain('.delete("pendingScheduleApprovals")');
      expect(text).not.toContain(".delete('pendingScheduleApprovals')");
    }
    expect(hits).toEqual([]);
  });

  it("the approvals and ticks paths ride D1, never the DO stub", () => {
    const schedules = readSrc("src/server/routes/handlers/schedules.ts");
    expect(schedules).toContain(
      "createD1PendingScheduleApprovalPort({ d1: deps.env.AGENT_DB })",
    );
    expect(schedules).not.toContain("createPendingScheduleApprovalPort");
    expect(schedules).not.toContain("doSqlitePendingScheduleApprovalsAdapter");

    const capability = readSrc("src/services/agentScheduleCapability.ts");
    expect(capability).toContain(
      "createD1PendingScheduleApprovalPort({ d1: env.AGENT_DB })",
    );
    expect(capability).not.toContain("createPendingScheduleApprovalPort");
    expect(capability).not.toContain("doSqlitePendingScheduleApprovalsAdapter");

    const trading = readSrc("src/server/routes/trading.ts");
    expect(trading).toContain(
      "createD1ScheduleTickHistoryAdapter({ d1: env.AGENT_DB })",
    );
    expect(trading).not.toContain("sched().getTickHistory");

    // #7606: the stores live in the SupraTik core service.
    const agent =
      readSrc("src/supra/supratik/core/stores.ts") +
      readSrc("src/supra/supratik/core/approvals.ts") +
      readSrc("src/supra/supratik/core/goalExecution.ts");
    expect(agent).toContain("this.approvalsStore().load()");
    expect(agent).toContain("this.tickHistoryStore().listRecent(limit)");
    expect(agent).toContain(
      "createD1PendingScheduleApprovalPort({ d1: this.host.bindings.agentDb })",
    );
    expect(agent).toContain(
      "createD1ScheduleTickHistoryAdapter({ d1: this.host.bindings.agentDb })",
    );
    // The agent's remaining ctx.storage touches are the staying
    // branches only (watchdog first-seen, firing markers,
    // synthesized staging) — covered by the key scan above, which
    // proves neither deleted key is among them.
  });
});

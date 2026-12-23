/**
 * @deprecated (gitops section 22) — superseded by
 * the run_research_job MCP command / dispatchResearchEngineRun (Qunsultant/cfagent#8128, 6c-0 of #7466).
 * Zero production consumers; retained path-mirrored for audit only.
 * Archived with its surface; not run.
 * Do not import.
 */
import { describe, expect, it } from "vitest";
import {
  isWithinResearchGuardWindow,
  resolveResearchJobConfig,
} from "../src/config/researchJobConfig";
import { evaluateResearchDeliverHitlGate } from "../src/workflows/researchDeliverGate";
import {
  controlResearchStage,
  dispatchResearchEngineRun,
} from "../src/workflows/researchScreenEngine";
import { codedMessage } from "../src/outcomes/outcomeAspects";

/**
 * Issue #5123 (Sub-issue 6 of #5109) — Agentic Capabilities.
 *
 * Deprecated-archive-all (domain C): the Copilot mesh door
 * (`meshResearchDoor.deprecated.ts`, retired #6040) is archived
 * path-mirrored; its assertions now run against the live successors
 * at the same strength — the schedule guard window
 * (`researchJobConfig`), the whole-run dispatch
 * (`dispatchResearchEngineRun`), per-stage control
 * (`controlResearchStage`), and the HITL #277 deliver gate in its
 * live home (`researchDeliverGate.ts`).
 */
describe("Issue #5123 (Sub-issue 6 of #5109) — Agentic Capabilities", () => {
  it("supports deterministic research:<runId> execution with schedule guard and deliver HITL gate", async () => {
    const config = resolveResearchJobConfig(undefined);
    expect(
      isWithinResearchGuardWindow(new Date("2026-11-17T20:00:00.000Z"), config),
    ).toBe(false);
    expect(config.scheduleUtcHour).toBe(21);
    expect(config.scheduleWindowMinutes).toBe(30);
    expect(
      isWithinResearchGuardWindow(new Date("2026-11-17T21:15:00.000Z"), config),
    ).toBe(true);

    const deliverGate = evaluateResearchDeliverHitlGate({ hitlHold: true });
    const ran = await dispatchResearchEngineRun({
      userLogin: "trader@example.com",
      trigger: "scheduled",
      runId: "r-det-1",
      execute: async () => ({ mode: "deterministic", deliverGate }),
    });
    expect(ran).toMatchObject({
      engineJobId: "research:r-det-1",
      runId: "r-det-1",
    });
    expect(deliverGate).toMatchObject({
      stage: "deliver",
      gateStatus: "held_for_approval",
    });

    await expect(
      dispatchResearchEngineRun({
        userLogin: undefined as never,
        trigger: "manual",
        execute: async () => ({}),
      }),
    ).rejects.toThrow(codedMessage("FAILURE_RESEARCH_OWNER_MISSING"));
  });

  it("supports agent-composed per-stage MCP execution and releases deliver gate on approval", () => {
    expect(evaluateResearchDeliverHitlGate({ hitlHold: true, approved: false }).gateStatus).toBe(
      "held_for_approval",
    );
    expect(evaluateResearchDeliverHitlGate({ hitlHold: true, approved: true }).gateStatus).toBe(
      "released",
    );

    const deliverGate = evaluateResearchDeliverHitlGate({ hitlHold: true });
    const stageResults = (["feed", "analyze", "deliver", "evaluate"] as const).map(
      (stageId) =>
        stageId === "deliver" && deliverGate.gateStatus === "held_for_approval"
          ? { stageId, op: "stop" as const, gateStatus: deliverGate.gateStatus }
          : controlResearchStage({
              runId: "r-comp-1",
              stageId,
              op: "run",
              userLogin: "trader@example.com",
            }),
    );
    expect(deliverGate.gateStatus).toBe("held_for_approval");
    expect(stageResults.find((s) => s.stageId === "deliver")).toMatchObject({
      stageId: "deliver",
      op: "stop",
      gateStatus: "held_for_approval",
    });
    expect(stageResults.find((s) => s.stageId === "analyze")).toMatchObject({
      stageId: "analyze",
      op: "run",
      engineJobId: "research:r-comp-1",
    });
  });
});

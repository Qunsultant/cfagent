/**
 * Issue #5123 — HITL #277 deliver gate, live home.
 *
 * Extracted verbatim from the retired Copilot research door
 * (`archive/src/agents/orchestrator/meshResearchDoor.deprecated.ts`,
 * deprecated #6040, archived deprecated-archive-all domain C): the
 * door's dispatch functions are superseded by
 * `dispatchResearchEngineRun` / `executeResearchStageControl`
 * (`src/workflows/researchScreenEngine.ts`), but this gate is the
 * only implementation of the deliver hold, so it lives here beside
 * the engine it gates. When `hitlHold` is enabled and
 * `approved !== true`, delivery is held for human confirmation
 * instead of dispatching channels.
 */

export interface ResearchDeliverGateResult {
  stage: "deliver";
  gateStatus: "held_for_approval" | "released";
  reason: string;
}

export function evaluateResearchDeliverHitlGate(input: {
  hitlHold: boolean;
  approved?: boolean;
}): ResearchDeliverGateResult {
  if (input.hitlHold && input.approved !== true) {
    return {
      stage: "deliver",
      gateStatus: "held_for_approval",
      reason: "HITL #277 hold active on deliver stage; awaiting explicit approval.",
    };
  }
  return {
    stage: "deliver",
    gateStatus: "released",
    reason: input.hitlHold ? "HITL approval confirmed." : "HITL hold disabled.",
  };
}

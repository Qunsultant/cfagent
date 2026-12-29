/** One-home extraction #7614: durableTurnSubmission -> src/supra/supravia/core/durableTurnSubmission (Facade/Adapter/Strategy seams preserved, deps injected). */
import type { SubmitMessagesResult, ThinkSubmissionInspection } from "../../../actors/thinkAdapter";
import type { UiChatMessage } from "../../../actors/actorPorts";
import type { RouteDecision } from "../../../types";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";
import { DurableTurnDeps, SubmittedTurnHandle, submitChatTurn } from "./durableTurnSubmissionPart1";
/**
 * The wait half of the driver: block on the submission until it
 * settles, then shape the {result, route} the routes have always
 * returned. The SDK wait is memory-bound (it rejects if the object
 * restarts); the submission is not — on a rejected wait the driver
 * re-inspects and re-waits a bounded number of times, since calling
 * waitForSubmission again is the SDK's documented recovery.
 */
export async function awaitChatTurnSubmission(
  // #6983: the composed pair leads every handler signature (see submitChatTurn).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: DurableTurnDeps,
  handle: SubmittedTurnHandle
): Promise<{ result: { text: string }; route: RouteDecision }> {
  void execution;
  void universal;
  const fallbackRoute: RouteDecision = {
    agent: "search",
    confidence: 0,
    reason: "Turn completed without a recorded route decision.",
    needsConfirmation: false,
  };
  try {
    let inspection: ThinkSubmissionInspection | null = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        inspection = await deps.waitForSubmission(handle.submissionId);
      } catch {
        inspection = await deps.inspectSubmission(handle.submissionId).catch(() => null);
      }
      if (!inspection) break;
      if (inspection.status !== "pending" && inspection.status !== "running") break;
    }
    const route = deps.submittedTurnRoutes.get(handle.requestId) ?? fallbackRoute;
    if (!inspection) {
      throw new Error("Submitted chat turn could not be inspected after submission.");
    }
    if (inspection.status === "error") {
      throw new Error(inspection.error ?? "Submitted chat turn failed.");
    }
    if (inspection.status !== "completed") {
      // Aborted (memory reset / cancellation) or skipped (no model
      // run): the retired facet drive's shape for a turn that
      // produced no message — empty text, route kept. The route's
      // caller maps a thrown error to the degraded fallback; a
      // settled-but-empty turn is not an error.
      return { result: { text: "" }, route };
    }
    let text = "";
    if (inspection.messageId) {
      const thinkMessages = await deps.getThinkMessages();
      const assistant = thinkMessages.find(
        (m: any) => m && typeof m === "object" && m.id === inspection.messageId
      );
      if (assistant) {
        text = deps.extractMessageText(assistant);
        // Mirror into the canonical port transcript (upsert-by-id)
        // — unless a memory reset landed mid-turn: a stale turn's
        // message must not reappear in the cleared transcript (the
        // #1738 epoch rule the facet wrapper enforced).
        if (deps.turnEpoch() === handle.epoch) {
          await deps.addPortMessages([assistant as UiChatMessage]);
        } else {
          return { result: { text: "" }, route };
        }
      }
    }
    return { result: { text }, route };
  } finally {
    deps.markSubmittedTurnSettled(handle.submissionId);
  }
}

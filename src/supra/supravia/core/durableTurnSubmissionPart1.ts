/** One-home extraction #7614: durableTurnSubmission -> src/supra/supravia/core/durableTurnSubmission (Facade/Adapter/Strategy seams preserved, deps injected). */
import type { SubmitMessagesResult, ThinkSubmissionInspection } from "../../../actors/thinkAdapter";
import type { UiChatMessage } from "../../../actors/actorPorts";
import type { RouteDecision } from "../../../types";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";

/** Ports the durable-turn functions receive from the class. */
export interface DurableTurnDeps {
  /** Canonical transcript reads/writes (the actor port session). */
  getPortMessages: () => Promise<UiChatMessage[]>;
  addPortMessages: (messages: UiChatMessage[]) => Promise<void>;
  extractMessageText: (message: unknown) => string;
  /** Think's durable submission surface (the SDK mechanism). */
  submitMessages: (messages: unknown[], options?: Record<string, unknown>) => Promise<SubmitMessagesResult>;
  waitForSubmission: (submissionId: string) => Promise<ThinkSubmissionInspection | null>;
  inspectSubmission: (submissionId: string) => Promise<ThinkSubmissionInspection | null>;
  /** Think's own session (where a submitted turn persists its reply). */
  getThinkMessages: () => Promise<unknown[]>;
  /** The class's reset epoch (#1738): bumped by abortAllRequests. */
  turnEpoch: () => number;
  /** Route outcomes of submitted turns, keyed by turn request id;
   *  written by the class's portBeforeTurn when a submitted turn
   *  executes, read back here once the submission settles. */
  submittedTurnRoutes: Map<string, RouteDecision>;
  /** Tracks the in-flight submission so the class's
   *  abortAllRequests can cancel it on a memory reset. Settling
   *  clears the marker only when it still names that submission,
   *  so overlapping waits cannot clear each other's marker. */
  markSubmittedTurnActive: (active: { submissionId: string; epoch: number }) => void;
  markSubmittedTurnSettled: (submissionId: string) => void;
}

export interface SubmitChatTurnOptions {
  userText: string;
  userLogin: string;
  /** Recent-turns context for the Judge, when the caller carries
   *  one the session cannot supply (the HTTP route builds it from
   *  the re-POSTed history). Stamped into the message metadata and
   *  adopted by portBeforeTurn, so it survives the same restart
   *  the submission does; absent, the executed turn derives its
   *  recent turns from its model messages (the direct-turn path). */
  recentTurns?: Array<{ role?: string; content: string }>;
  /** The caller's auto-options-research determination. The
   *  executed turn also derives this from the source tab; the
   *  explicit flag is carried (same metadata adoption) so a caller
   *  that determined it out-of-band is honored exactly as the
   *  facet drive honored it. */
  isAutoOptionsResearchRequest?: boolean;
  /** The originating UI tab, for options-research audit context. */
  sourceTab?: string;
  /**
   * Explicit idempotency key: a re-submission with the same key
   * returns the original submission's outcome instead of executing
   * a second turn. Absent, every call is a fresh submission (the
   * historical re-send behavior: a re-POSTed history tail runs a
   * fresh turn without duplicating the user message or record).
   */
  submissionKey?: string;
}

export interface SubmittedTurnHandle {
  submissionId: string;
  /** The request id the route outcome is recorded under — for a
   *  deduped submission this is the ORIGINAL turn's request id,
   *  read back from the submission's own metadata. */
  requestId: string;
  epoch: number;
}

/**
 * The submit half of the driver: persist the user message into the
 * canonical port transcript and the turn into Think's durable
 * submission queue. Split from the wait half so the durability is
 * usable (and testable) on its own: once this resolves, the turn
 * survives the instance.
 *
 * Identity carriage: the user message's metadata carries the
 * verified acting login and source tab — the executed turn's
 * portBeforeTurn derives its stash from exactly that metadata (the
 * deriveTurn path direct Think turns already use), so the mesh
 * identity stamping that reads the stash keeps working unchanged.
 */
export async function submitChatTurn(
  // #6983: the composed pair leads every handler signature. This
  // function reads no mode values and no identity, so the pair is
  // unused here.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: DurableTurnDeps,
  opts: SubmitChatTurnOptions
): Promise<SubmittedTurnHandle> {
  void execution;
  void universal;
  const epoch = deps.turnEpoch();
  const existing = await deps.getPortMessages();
  const tailUser = [...existing].reverse().find((m: any) => m?.role === "user");
  const isResend = !!tailUser && deps.extractMessageText(tailUser) === opts.userText;
  const requestId = crypto.randomUUID();
  const userMessage = {
    id: isResend ? (tailUser as any).id : crypto.randomUUID(),
    role: "user",
    parts: [{ type: "text", text: opts.userText }],
    metadata: {
      userLogin: opts.userLogin,
      ...(opts.sourceTab ? { sourceTab: opts.sourceTab } : {}),
      ...(opts.recentTurns && opts.recentTurns.length > 0 ? { recentTurns: opts.recentTurns } : {}),
      ...(opts.isAutoOptionsResearchRequest ? { autoOptionsResearch: true } : {}),
      turnRequestId: requestId,
      ...(isResend ? { suppressUserRecord: true } : {}),
    },
  };
  // Upsert-by-id: a fresh message joins the tail; a re-send
  // refreshes the tail message's metadata in place (the new
  // turnRequestId + record suppression), never a second copy.
  await deps.addPortMessages([userMessage as any]);
  const submission = await deps.submitMessages([userMessage], {
    ...(opts.submissionKey ? { idempotencyKey: opts.submissionKey } : {}),
    metadata: { turnRequestId: requestId },
  });
  deps.markSubmittedTurnActive({ submissionId: submission.submissionId, epoch });
  const correlatedRequestId =
    typeof (submission.metadata as { turnRequestId?: unknown } | undefined)?.turnRequestId === "string"
      ? ((submission.metadata as { turnRequestId: string }).turnRequestId as string)
      : requestId;
  return { submissionId: submission.submissionId, requestId: correlatedRequestId, epoch };
}

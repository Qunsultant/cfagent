/** One-home extraction #7614: nlqPorts -> src/supra/supravia/core/copilotPorts (Facade/Adapter/Strategy seams preserved, deps injected). */
import type { NLQStockScreenRunResult } from "../../../agents/queryPorts";
import { type WorkflowCollation, type WorkflowJobCommand } from "@supra/flo/gateway-operations";
import { readJobHistory } from "../../../data/createShardJobPorts";
import { resolveChatAwaitDeadlineMs, resolveChatAwaitPollMs } from "../config/chatAwaitBudget";
import type { ShardJobRow } from "../../../data/shardJobPorts";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec";
import { CopilotPortsDeps } from "./copilotPortsPart1";
import {
  defaultPaymentWorkflowStatus,
  paymentOutcomeStatus,
  paymentTerminalNote,
} from "./copilotPortsPart5";
import { assembleChatScreenResult } from "./copilotPortsPart9";
/**
 * Await a submitted chat payment run: poll the D1 collation
 * for the screener job id (the read-back the free path uses)
 * and the payment instance's own status surface. A terminal
 * payment outcome other than "started" returns promptly with
 * its honest note; "started" keeps polling the collation —
 * the screen runs under its own workflow from there.
 */
export async function awaitChatPaidScreenOutcome(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: CopilotPortsDeps,
  args: {
    shards: WorkflowJobCommand["shards"];
    userLogin: string;
    startedAtIso: string;
    jobId: string;
    tenantId: string;
    workflowId: string;
    /** Issue #4435: where the paid run's receipt email came from — stamped on every outcome. */
    receiptEmailSource?: "seam";
  },
): Promise<NLQStockScreenRunResult> {
  void execution;
  void universal;
  const readHistory =
    deps.readWorkflowJobHistory ?? ((t: string, c: string) => readJobHistory(deps.env, t, c));
  const sleep =
    deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const nowMs = deps.nowMs ?? (() => Date.now());
  const pollIntervalMs = deps.workflowPollIntervalMs ?? resolveChatAwaitPollMs(deps.env);
  const deadline = nowMs() + (deps.workflowAwaitDeadlineMs ?? resolveChatAwaitDeadlineMs(deps.env));
  const readPaymentStatus =
    deps.paymentWorkflowStatus ?? ((id: string) => defaultPaymentWorkflowStatus(deps.env, id));
  // Issue #4435: every outcome carries the receipt-email
  // source, so the run record names it even on deadline.
  const withSource = (result: NLQStockScreenRunResult): NLQStockScreenRunResult =>
    args.receiptEmailSource ? { ...result, receiptEmailSource: args.receiptEmailSource } : result;
  for (;;) {
    const rows = await readHistory(args.tenantId, args.jobId).catch(() => null);
    const collation = collationFromRows(rows, args.jobId);
    if (collation) {
      return withSource(
        await assembleChatScreenResult(execution, universal, deps, {
          shards: args.shards,
          userLogin: args.userLogin,
          startedAtIso: args.startedAtIso,
          collation,
          rows,
          jobId: args.jobId,
          terminalNote: "completed",
        }),
      );
    }
    const pStatus = await readPaymentStatus(args.workflowId).catch(() => null);
    if (
      pStatus &&
      (pStatus.status === "complete" ||
        pStatus.status === "errored" ||
        pStatus.status === "terminated")
    ) {
      const outcome = paymentOutcomeStatus(pStatus.output);
      if (outcome !== "started") {
        return withSource(
          await assembleChatScreenResult(execution, universal, deps, {
            shards: args.shards,
            userLogin: args.userLogin,
            startedAtIso: args.startedAtIso,
            collation: null,
            rows,
            jobId: args.jobId,
            terminalNote: paymentTerminalNote(outcome, pStatus.status, args.jobId),
          }),
        );
      }
      // Outcome "started": the screener is running under its
      // own workflow; keep polling the collation until the
      // deadline, exactly as the free path awaits its run.
    }
    if (nowMs() >= deadline) {
      return withSource(
        await assembleChatScreenResult(execution, universal, deps, {
          shards: args.shards,
          userLogin: args.userLogin,
          startedAtIso: args.startedAtIso,
          collation: null,
          rows,
          jobId: args.jobId,
          terminalNote:
            `payment run ${args.jobId} (payment workflow ${args.workflowId}) produced no screen result within the chat await window — ` +
            "no second run was started",
        }),
      );
    }
    await sleep(pollIntervalMs);
  }
}

/**
 * The collation out of a chain's projection rows: the parent
 * row (keyed by the job id) carries it as its resultJson
 * once project-final lands. The announce row's {jobId,
 * detail} shape has no lifecycle — not terminal, keep
 * polling. A Failed-lifecycle final leg is projected under
 * a leg key with only its detail (the projection's failed-leg
 * shape), so a missing collation is not a missing outcome:
 * assembly falls back to the rows' details + stored bodies.
 */
export function collationFromRows(
  rows: ShardJobRow[] | null,
  jobId: string,
): WorkflowCollation | null {
  const parent = rows?.find((r) => r.jobKey === jobId);
  if (!parent) return null;
  try {
    const parsed = JSON.parse(parent.resultJson) as WorkflowCollation;
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.lifecycle === "string" &&
      Array.isArray(parsed.shards)
    ) {
      return parsed;
    }
  } catch {
    // Not a collation payload (announce row) — keep polling.
  }
  return null;
}

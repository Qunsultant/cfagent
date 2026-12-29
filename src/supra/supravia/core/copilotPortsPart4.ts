/** One-home extraction #7614: nlqPorts -> src/supra/supravia/core/copilotPorts (Facade/Adapter/Strategy seams preserved, deps injected). */
import type { ScheduleOptions } from "agents";
import { paymentWorkflowBinding } from "../../../config/envBindings";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import { defaultUniverseId } from "../../../config/defaultUniverse";
import type { Env, StockScreenerFilter } from "../../../types";
import type { NLQSocialBriefPort, NLQStockScreenPort, NLQStockScreenRunResult } from "../../../agents/nlq";
import type { ScreenerRunRequest } from "../../suprares/ports/screenerPorts";
import type { ScreenerDoors } from "../../suprares/doors/screenerDoors";
import type { SocialBriefStore } from "@supra/pub/delivery";
import { buildParentScreenCommand } from "../../../workflows/screenExecutionBroker";
import { shardsForUniverse } from "../../../trading/universes";
import { createWorkflowPorts } from "../../supraflo/adapters/createWorkflowPorts";
import { workflowTenantId } from "../../../workflows/screenerWorkflowRoutes";
import {
  assertWorkflowJobCommand,
  WorkflowError,
  workflowStatusUrl,
  type WorkflowCollation,
  type WorkflowJobCommand,
  type WorkflowPort,
} from "../../supraflo/ports/workflowPorts";
import { readJobHistory } from "../../../data/createShardJobPorts";
import { resolveChatAwaitDeadlineMs, resolveChatAwaitPollMs } from "../config/chatAwaitBudget";
import { resolvePollingConfigFromEnv } from "../../../client/pollingConfig";
import { resolveEnvironmentConfig } from "../../../config/environment";
import type { ShardJobRow } from "../../../data/shardJobPorts";
import { meshTraceStoreForEnv } from "../../../data/createMeshTracePorts";
import { resolveScreenProviderForRun } from "../../../services/tenantProviders";
import { childContextOfTraceparent } from "../../../observability/meshTrace";
import {
  listScheduledReports,
  resolveCanonicalReportBody,
  type ScheduledReportHit,
} from "../../../services/scheduledReports";
import { createFeatureFlagPort } from "../../../features/createFeatureFlagPort";
import { checkPaymentBudgetViaGateway } from "../../supraflo/core/pipelineGatewayOperations";
import { submitPaidScreen, type PaidScreenStorePorts } from "../../../services/paidScreenSubmission";
import { paymentWorkflowInstanceId, type PaymentWorkflowBinding } from "../../supraflo/ports/paymentWorkflowSubmission";
import {
  createPriceCatalogueAdapter,
  ensurePriceCatalogueSchema,
} from "../../../data/createPriceCataloguePorts";
import { createCommercialAdapter, ensureCommercialSchema } from "../../../data/createCommercialPorts";
import {
  createSubscriptionAdapter,
  ensureSubscriptionSchema,
} from "../../../data/createSubscriptionPorts";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";
import { structuredLog, CopilotPortsDeps } from "./copilotPortsPart1";
import { buildChatScreenCommand, recordChatScreenStartHop } from "./copilotPortsPart3";
import { collationFromRows } from "./copilotPortsPart7";
import { assembleChatScreenResult } from "./copilotPortsPart9";
/**
 * Start one chat screen as a JobPipelineWorkflow run and
 * await its outcome. Returns null ONLY when no run was
 * started (port unavailable / start failed) — the caller
 * then falls back to the direct call. Once a run exists,
 * every outcome (success, stage failure, await expiry)
 * returns as a result; falling back after a start would run
 * the screen twice.
 */
export async function runChatScreenViaWorkflow(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: CopilotPortsDeps,
  req: { filters: StockScreenerFilter; userLogin: string; universe?: string },
): Promise<NLQStockScreenRunResult> {
  void execution;
  void universal;
  const ports: WorkflowPort | null =
    deps.workflowPort !== undefined ? deps.workflowPort : createWorkflowPorts(deps.env);
  // Issue #4278: no port, no run — the legacy direct fallback
  // this null return fed is gone, so the refusal is coded
  // instead of a null the caller would have to interpret.
  if (!ports) {
    throw new WorkflowError(
      "unavailable",
      "NLQ stock screen unavailable: the workflow port could not be built (JOB_PIPELINE_WORKFLOW binding or AGENT_DB projection store unbound). No direct fallback run was started — a screen is a workflow run or it does not run.",
    );
  }

  const { command, jobId, tenantId, shards, startedAtIso } = await buildChatScreenCommand(
    execution,
    universal,
    deps,
    req,
  );
  const nowMs = deps.nowMs ?? (() => Date.now());

  let handle;
  try {
    handle = await ports.start(assertWorkflowJobCommand(command));
  } catch (err) {
    structuredLog.warn("copilotPorts.chat_screen_workflow_start_failed", {
      message: "[nlq-stock-screen] Workflow start failed; no direct fallback run was started:",
      error: err instanceof Error ? err.message : String(err),
    });
    throw new WorkflowError(
      "start_failed",
      `NLQ stock screen workflow start failed: ${err instanceof Error ? err.message : String(err)}. No direct fallback run was started.`,
    );
  }

  // Issue #2428: the run exists — record its start hop on the
  // turn's trace (best-effort; never blocks the await below).
  await recordChatScreenStartHop(
    execution,
    universal,
    deps,
    { command, jobId, tenantId, shards, startedAtIso },
    "screener.start",
  );

  const readHistory =
    deps.readWorkflowJobHistory ?? ((t: string, c: string) => readJobHistory(deps.env, t, c));
  const sleep =
    deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const pollIntervalMs = deps.workflowPollIntervalMs ?? resolveChatAwaitPollMs(deps.env);
  const deadline = nowMs() + (deps.workflowAwaitDeadlineMs ?? resolveChatAwaitDeadlineMs(deps.env));
  // A terminal instance whose collation has not projected yet
  // gets a few extra polls — projection lag is not a failure.
  let terminalPolls = 0;
  for (;;) {
    const rows = await readHistory(tenantId, jobId).catch(() => null);
    const collation = collationFromRows(rows, jobId);
    if (collation) {
      return assembleChatScreenResult(execution, universal, deps, {
        shards,
        userLogin: req.userLogin,
        startedAtIso,
        collation,
        rows,
        jobId,
        terminalNote: "completed",
      });
    }
    const status = await ports.status(handle.workflowId).catch(() => null);
    const terminal =
      status !== null &&
      (status.status === "complete" ||
        status.status === "errored" ||
        status.status === "terminated");
    if (terminal) {
      terminalPolls += 1;
      if (terminalPolls >= 3) {
        return assembleChatScreenResult(execution, universal, deps, {
          shards,
          userLogin: req.userLogin,
          startedAtIso,
          collation: null,
          rows,
          jobId,
          terminalNote: `ended with workflow status "${status.status}" before its outcome was projected`,
        });
      }
    }
    if (nowMs() >= deadline) {
      return assembleChatScreenResult(execution, universal, deps, {
        shards,
        userLogin: req.userLogin,
        startedAtIso,
        collation: null,
        rows,
        jobId,
        terminalNote: "did not complete within the chat await window",
      });
    }
    await sleep(pollIntervalMs);
  }
}

/* ------------------------------------------------------------------ */
/* Issue #2378 (Agent Mesh S10, #2225 G5): the chat paid path.        */
/*                                                                     */
/* Order of operations (each step fail-closed, in this order):         */
/*   1. catalogue price (no stored price → refuse; never invent)       */
/*   2. PaymentsAgent budget check via the S5 door (refusal →          */
/*      refuse; zero workflow starts, no free fallback)                */
/*   3. checkout email (none resolvable → refuse, the route's          */
/*      400 in chat shape)                                             */
/*   4. fail-closed account resolution (tenant-checked stores)         */
/*   5. submit through the caller seam → one PaymentWorkflow run;      */
/*      the run id IS the screener job id (one charge per              */
/*      run-request; a retry adopts the same instance)                 */
/*   6. await the run on its own status surface + the D1               */
/*      collation; the result is the screener run's stored             */
/*      read-back, exactly as the free chat path assembles it.         */
/* The monetization gate's disposition inside the workflow             */
/* governs exactly as configured — this path neither bypasses          */
/* nor re-interprets it.                                               */
/* ------------------------------------------------------------------ */

/**
 * The budget-guard operation a chat screen is charged
 * against. It is on PaymentsAgent's GUARD_ALLOWLIST, so the
 * guard evaluates the NLQ surface's spend limits. The amount
 * is the stored catalogue price for the stock family, in
 * cents; spend attribution is the door's (the orchestrator
 * agentic-spend bucket), the acting login its requester.
 */
export const CHAT_PAID_BUDGET_OPERATION = "nlq.execute";

/** The monetization flag read for the paid branch (the routes' composition). */
export async function chatMonetizationOn(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: CopilotPortsDeps,
): Promise<boolean> {
  void execution;
  void universal;
  if (deps.monetizationOn) return deps.monetizationOn();
  return createFeatureFlagPort(deps.env).isEnabled("monetization");
}

/** Production price source: the operator price catalogue (schema ensured, as the routes ensure). */
export async function defaultPaidScreenPriceUSD(env: CopilotPortsDeps["env"]): Promise<number | null> {
  const adapter = createPriceCatalogueAdapter(env as { AGENT_DB?: unknown });
  if (!adapter) return null;
  await ensurePriceCatalogueSchema(adapter.db);
  return adapter.getPrice("stock");
}

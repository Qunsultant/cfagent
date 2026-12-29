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
import { CopilotPortsDeps } from "./copilotPortsPart1";
import { runChatScreenViaWorkflow, chatMonetizationOn } from "./copilotPortsPart4";
import { runChatPaidScreen } from "./copilotPortsPart6";
/**
 * Issue #982: the NLQ stock-screen port — binds the stock
 * screening service the REST /etrade/screen route delegates
 * to into the NLQ execution deps, so NLQ stock screens run
 * the same pipeline as REST screens.
 *
 * Issue #2369 (Agent Mesh S8, #2225 G2): a chat stock screen
 * now executes as a JobPipelineWorkflow run. The port
 * starts a parent command through the WorkflowPort (the
 * #1737 port the synchronous routes adopt opt-in and goal
 * screens submit through, #1996), awaits the outcome on the
 * workflow's own status surface (instance status + the D1
 * parent-row collation), and reads the full results back
 * from mas_reports — the canonical copies the workflow's
 * own store step wrote (survey §3.4: results travel
 * store→read-back, never through workflow outputs). The NLQ
 * contract is unchanged: the executor still receives the
 * completed run result, and its own canonical persist
 * dedupes onto the same screener:<timestamp> generation row
 * the workflow store wrote. When the workflow port is
 * unavailable (binding/projection unbound) or the start
 * fails, the port falls back to the direct ScreenerDoors
 * call below — the route precedent (tryStartScreenerWorkflow:
 * an adoption must never fail a screen the direct path can
 * serve) — with the failure logged, never silent.
 *
 * Identity is fail-closed (#1185): a missing, blank, or
 * synthetic ("default") login throws before any workflow
 * start and before the fallback — the screen never runs
 * under an identity the caller did not actually carry. The
 * login arrives threaded through the async job's payload
 * (the S5 carriage, #2341), never from a tool argument.
 *
 * Delivery: the NLQ screen request shape carries no
 * delivery request, so the command runs no deliver step and
 * no chat-side delivery path exists beside the workflow's —
 * delivery requested on other doors keeps flowing through
 * the workflow's own deliver step.
 *
 * maxItems 10: the port's consumers take up to ten standout
 * picks (the watchlist_save fallback's top-10).
 *
 * Issue #2378 (Agent Mesh S10, #2225 G5): with the
 * monetization flag ON, the same port is the chat PAID path:
 * a PaymentsAgent budget check through the S5 door runs
 * first (a refusal ends the request — no workflow start, no
 * free fallback), then the request is submitted through the
 * fail-closed caller seam (paymentWorkflowSubmission) as a
 * PaymentWorkflow run — one charge per run-request, the run
 * id IS the screener job id — and the result is awaited and
 * read back exactly as the free workflow path reads it. The
 * gate's disposition inside the workflow governs as
 * configured; this port neither bypasses nor re-interprets
 * it. Scheduled runs never take this branch (they are
 * subscription/credits only, and they do not enter through
 * this port at all).
 */
export function copilotStockScreenPort(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: CopilotPortsDeps,
): NLQStockScreenPort {
  void execution;
  void universal;
  return {
    runScreen: async ({ filters, userLogin }) => {
      const login = typeof userLogin === "string" ? userLogin.trim() : "";
      if (!login || login === "default") {
        throw new Error(
          "NLQ stock screen requires the acting user's login — refusing to run under a missing or synthetic identity (issue #1185).",
        );
      }
      const universe =
        typeof (filters as { universe?: unknown })?.universe === "string"
          ? ((filters as { universe?: string }).universe as ScreenerRunRequest["universe"])
          : undefined;
      // Issue #2378 (Agent Mesh S10, #2225 G5): when the
      // monetization flag is on, a chat screen is a PAID
      // request — it takes the paid branch (budget check →
      // caller seam → PaymentWorkflow run) and never the free
      // paths below. Flag off → exactly the pre-S10 behavior.
      if (await chatMonetizationOn(execution, universal, deps)) {
        return runChatPaidScreen(execution, universal, deps, {
          filters,
          userLogin: login,
          universe,
        });
      }
      // Issue #4278: the direct fallback is gone. A screen is a
      // workflow run or it does not run: runChatScreenViaWorkflow
      // throws (coded) when the port is unavailable or the start
      // fails, and a started run always returns its assembled
      // result — including an honest tracked failure on
      // deadline/terminal — never a silent second direct run.
      // (The #2867 planner fallback and the #2914 G7 broker
      // consult lived here only to reach that direct call.)
      return runChatScreenViaWorkflow(execution, universal, deps, {
        filters,
        userLogin: login,
        universe,
      });
    },
  };
}

/**
 * Bound on the port's await. Generous against the workflow's
 * own per-shard deadlines (10 min per batch); on expiry the
 * port returns an honest tracked failure — the run continues
 * in the workflow and stays visible at its status URL — never
 * a fake success and never a silent second direct run.
 */
// Issue #4202 — the shared chat await budget (./chatAwaitBudget.ts). This port
// carried the door's fifteen-minute literal a second time; one budget now.
// Issue #4782 S3 — the cadences are externalized, not constants:
// the port's own await poll resolves through
// resolveChatAwaitPollMs(env), and the parent workflow's
// child-poll cadence through
// resolvePollingConfigFromEnv(env).chatScreenParentPollMs.

/** The pieces of one chat screen run, shared by the free (S8) and paid (S10) chat paths. */
export interface ChatScreenCommandParts {
  command: WorkflowJobCommand;
  jobId: string;
  tenantId: string;
  shards: WorkflowJobCommand["shards"];
  startedAtIso: string;
}

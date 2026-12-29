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

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
export const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "agents/orchestrator/copilotPorts",
});

/**
 * Ports the NLQ-port constructors receive from the class. The schedule
 * functions are the Agent base class's own methods, bound by the class
 * with the `keyof this` cast the SDK signature requires (the same
 * binding routeRequest's contexts use).
 */
export interface CopilotPortsDeps {
  schedule: (
    when: Date | number | string,
    callback: string,
    payload?: unknown,
    options?: ScheduleOptions,
  ) => Promise<unknown>;
  scheduleEvery: (intervalSeconds: number, callback: string, payload?: unknown) => Promise<unknown>;
  cancelSchedule: (id: string) => Promise<boolean>;
  listSchedules: () => Promise<unknown[]>;
  getScreenerDoors: (userLogin?: string) => ScreenerDoors;
  getSocialBriefStore: () => SocialBriefStore | null;
  /**
   * Issue #2369: the worker env — the workflow composition
   * root, the IAAA tenant resolution and the canonical-body
   * R2 resolution all read it.
   */
  env: Env;
  /**
   * Issue #2369 test seam: workflow port override (a
   * binding-seam fake). Absent → createWorkflowPorts(env)
   * per call; explicit null → the workflow path is
   * unavailable and the port refuses coded (issue #4278 —
   * the legacy direct call is gone; a screen is a workflow
   * run or it does not run).
   */
  workflowPort?: WorkflowPort | null;
  /**
   * Issue #2369 test seam: D1 job-history reader override.
   * Absent → readJobHistory(env, ...) (the projection read
   * behind /api/jobs/history).
   */
  readWorkflowJobHistory?: (tenantId: string, chainId: string) => Promise<ShardJobRow[] | null>;
  /** Issue #2369 test seams: await cadence/bound. Absent → the production defaults below. */
  workflowPollIntervalMs?: number;
  workflowAwaitDeadlineMs?: number;
  sleep?: (ms: number) => Promise<void>;
  nowMs?: () => number;
  /**
   * Issue #2428 (Agent Mesh S17): the in-flight turn's mesh
   * traceparent resolver — the workflow command built here is
   * stamped with it (the #1743 traceparent field), so the run
   * joins the turn's trace. Absent → the command carries no
   * traceparent: the run is untraced (the registry's recorded
   * break), never stamped with a minted-after-the-fact trace.
   */
  traceparent?: () => string | undefined;
  /**
   * Issue #2428 test seam: trace hop store override. Absent →
   * the env-resolved store (createMeshTracePorts); explicit
   * null → hop recording off for this context.
   */
  traceStore?: import("../../../data/meshTracePorts").MeshTraceStore | null;
  /**
   * Issue #2378 (Agent Mesh S10, G5) paid-path seams. All
   * optional; the production defaults derive from `env`
   * exactly as the routes derive theirs (flag port, catalogue
   * adapter, commercial/subscription adapters, the
   * PAYMENT_WORKFLOW binding).
   */
  /** Monetization (Flagship) flag read for the paid branch. Absent → createFeatureFlagPort(env).isEnabled("monetization"). */
  monetizationOn?: () => Promise<boolean>;
  /**
   * Stored catalogue price (USD) for the stock family.
   * Absent → the price-catalogue adapter's getPrice("stock") —
   * null when the catalogue is unbound or carries no stock
   * price, and the paid path then fails closed before any
   * budget check or workflow start (no amount is invented).
   */
  paidScreenPriceUSD?: () => Promise<number | null>;
  /**
   * PaymentsAgent budget check behind the S5 door machinery.
   * Absent → checkPaymentBudgetViaGateway(env, actingLogin, input)
   * — the door stamps the spend-attribution agentId and
   * carries the acting login as the separate requester.
   */
  paidBudgetCheck?: (
    actingLogin: string,
    input: { operation: string; amountCents: number },
  ) => Promise<{ allowed: boolean; reason?: string }>;
  /**
   * Checkout contact email for a chat paid request. NO
   * production default exists: no verified email is carried
   * by a chat turn in this codebase (the routes take the
   * caller's checkout contact for the same reason). Issue
   * #4435: the in-turn receipt email rides the mesh door's
   * tool call, not this port — this seam is the fallback for
   * a composed source only. Until one is composed in, the
   * paid branch refuses honestly when monetization is on
   * rather than inventing one.
   */
  checkoutEmail?: () => string | null | Promise<string | null>;
  /**
   * Commercial + subscription stores for the fail-closed
   * account resolution. Absent → the env adapters; an
   * explicit null (or unbound AGENT_DB) leaves the resolver
   * store-less, which it refuses. Tests pin explicit stores.
   */
  paidScreenStores?: PaidScreenStorePorts | null;
  /** PAYMENT_WORKFLOW binding seam — the only place a payment workflow is started from. Absent → the PAYMENT_WORKFLOW binding. */
  paymentWorkflowBinding?: PaymentWorkflowBinding | null;
  /**
   * Best-effort PaymentWorkflow instance status read — the
   * workflow's own status surface. Absent → the binding's
   * get(id).status(); null when unreadable, and the await
   * then relies on the D1 collation + deadline alone.
   */
  paymentWorkflowStatus?: (
    workflowId: string,
  ) => Promise<{ status: string; output?: unknown } | null>;
}

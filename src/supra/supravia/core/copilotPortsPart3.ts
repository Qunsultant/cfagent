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
import { ChatScreenCommandParts } from "./copilotPortsPart2";
/**
 * Build the parent JobPipelineWorkflow command for one
 * chat screen. Extracted unchanged from the S8 path (#2369)
 * so the S10 paid path submits the IDENTICAL command shape
 * through the PaymentWorkflow — the payment run starts the
 * screener under this command's job id once covered/paid.
 */
export async function buildChatScreenCommand(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: CopilotPortsDeps,
  req: { filters: StockScreenerFilter; userLogin: string; universe?: string },
): Promise<ChatScreenCommandParts> {
  void execution;
  void universal;
  const universeId = req.universe ?? defaultUniverseId();
  // Issue #2867: shard derivation is the broker's one policy.
  const shards: WorkflowJobCommand["shards"] = shardsForUniverse(universeId);
  const nowMs = deps.nowMs ?? (() => Date.now());
  const startedAtIso = new Date(nowMs()).toISOString();
  // Job id derived from the run (survey §3.4): the manual
  // scheme (screener:<source>:<universe>:<timestamp>) plus a
  // random suffix — two chat screens in one millisecond must
  // never adopt each other's run.
  const jobId = `screener:chat:${universeId}:${startedAtIso}:${crypto.randomUUID().slice(0, 8)}`;
  const tenantId = workflowTenantId(deps.env);
  // Issue #2428 (Agent Mesh S17): stamp the turn's traceparent
  // onto the command (the #1743 field's first producer). The
  // resolver is the turn stash's lazy mint, so the command, the
  // workflow's step hops, and the read-surface assembly all
  // share the turn's ONE trace id. No resolver / no turn → no
  // stamp: an untraced run, honestly.
  const traceparent = deps.traceparent?.();
  // Issue #2914 (G7): the command comes from the broker's
  // one builder — the literal lived here before, now shared.
  // Issue #2908 (G1): the NLQ trigger rides the command
  // instead of collapsing to "manual" in provenance.
  // Issue #4431 (S5/N3): the command carries the tenant's
  // effective data-provider selection (resolveScreenProviderForRun)
  // so the planner's required provider is met — the chat screen
  // is a provider-carrying run, never a silent default. A
  // selection that is not a stock-screen provider leaves the
  // command without one, and the planner refuses the run loud
  // and coded. The full door carry (schema, preset, steering)
  // is N5 (#4434); this is only the command's provider fill.
  const provider = await resolveScreenProviderForRun(deps.env);
  const command: WorkflowJobCommand = buildParentScreenCommand({
    jobId,
    source: "nlq-chat",
    // Issue #5053: the workflow COMMAND stays manual (the port accepts only
    // manual|scheduled); the copilot dispatch travels on specTrigger (nlq)
    // and on the bridge row, which is where the run trigger is recorded.
    trigger: "manual",
    specTrigger: "nlq",
    userLogin: req.userLogin,
    tenantId,
    shards,
    filters: req.filters as unknown as Record<string, unknown>,
    maxItems: 10,
    pollIntervalMs: resolvePollingConfigFromEnv(
      deps.env,
      // Phase 3 (#6550): the moved polling cadences resolve from
      // environment.config.json; this key itself is env-only.
      resolveEnvironmentConfig(deps.env).workerSettings.polling,
    ).chatScreenParentPollMs,
    ...(provider !== null ? { provider } : {}),
    ...(traceparent ? { traceparent } : {}),
  });
  return { command, jobId, tenantId, shards, startedAtIso };
}

/**
 * Issue #2428: record the workflow-start hop for a chat screen
 * run, under the command's traceparent. Best-effort through the
 * env-resolved store (or the context's seam): a recording
 * failure degrades the trace, never the run. No traceparent →
 * no hop (the recorded break).
 */
export async function recordChatScreenStartHop(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: CopilotPortsDeps,
  parts: ChatScreenCommandParts,
  operation: string,
): Promise<void> {
  void execution;
  void universal;
  const child = childContextOfTraceparent(parts.command.traceparent);
  if (!child) return;
  const hop: import("../../../data/meshTracePorts").MeshTraceHop = {
    traceId: child.traceId,
    spanId: child.spanId,
    parentSpanId: child.parentSpanId,
    kind: "workflow-start",
    operation,
    timestampMs: (deps.nowMs ?? Date.now)(),
    tenantId: parts.tenantId,
    caller: parts.command.userLogin,
    agent: "JobPipelineWorkflow",
    jobId: parts.jobId,
  };
  try {
    if (deps.traceStore !== undefined) {
      if (deps.traceStore) await deps.traceStore.record(hop);
    } else {
      await meshTraceStoreForEnv(deps.env).record(hop);
    }
  } catch {
    // Best-effort by design (the #1743 degradation rule).
  }
}

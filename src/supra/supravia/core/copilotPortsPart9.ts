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
import { StoredScreenBody } from "./copilotPortsPart7";
import { readStoredScreenBodies, resultFromStoredBody } from "./copilotPortsPart8";
/**
 * Assemble the port result for a started run: per-shard
 * results read back from mas_reports, aggregated the way
 * the route's ALL path aggregates (success iff at least one
 * shard succeeded; counts sum; rows concatenate in shard
 * order). Stage failures surface as coded failures (#1999):
 * the error is the collation's, the shard outcome's, the
 * stored failure record's, or the projection detail's —
 * in that order — never a fabricated success.
 */
export async function assembleChatScreenResult(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: CopilotPortsDeps,
  args: {
    shards: WorkflowJobCommand["shards"];
    userLogin: string;
    startedAtIso: string;
    collation: WorkflowCollation | null;
    rows: ShardJobRow[] | null;
    jobId: string;
    terminalNote: string;
  },
): Promise<NLQStockScreenRunResult> {
  void execution;
  void universal;
  const { shards, collation, rows, jobId } = args;
  const bodies = await readStoredScreenBodies(
    execution,
    universal,
    deps,
    args.userLogin,
    args.startedAtIso,
  );

  // Match bodies to shards: by the collation's pdfKey first
  // (unique per run), then by universe, then — when exactly
  // one body and one unmatched shard remain — by elimination.
  const used = new Set<number>();
  const perShard = new Map<string, StoredScreenBody>();
  for (const shard of shards) {
    const outcome = collation?.shards.find((s) => s.shardId === shard.shardId);
    if (outcome?.pdfKey) {
      const idx = bodies.findIndex((b, i) => !used.has(i) && b.pdfKey === outcome.pdfKey);
      if (idx >= 0) {
        used.add(idx);
        perShard.set(shard.shardId, bodies[idx]);
      }
    }
  }
  for (const shard of shards) {
    if (perShard.has(shard.shardId)) continue;
    const idx = bodies.findIndex(
      (b, i) => !used.has(i) && shard.universe !== undefined && b.universe === shard.universe,
    );
    if (idx >= 0) {
      used.add(idx);
      perShard.set(shard.shardId, bodies[idx]);
    }
  }
  const unmatchedShards = shards.filter((s) => !perShard.has(s.shardId));
  const unmatchedBodies = bodies.filter((_, i) => !used.has(i));
  if (unmatchedShards.length === 1 && unmatchedBodies.length === 1) {
    perShard.set(unmatchedShards[0].shardId, unmatchedBodies[0]);
  }

  const detailFor = (jobKey: string): string | undefined =>
    rows?.find((r) => r.jobKey === jobKey)?.detail || undefined;
  const shardError = (shardId: string): string | undefined =>
    collation?.shards.find((s) => s.shardId === shardId)?.error ?? detailFor(`leg:${shardId}`);

  const matched = shards
    .map((s) => perShard.get(s.shardId))
    .filter((b): b is StoredScreenBody => b !== undefined);

  if (matched.length === 0) {
    // #4192: a Failed run projects no collation on the parent
    // row (the final leg lands under leg:parent with only its
    // detail), so the shard outcome's error — the specific
    // cause on the failed leg — comes before the parent's
    // generic detail. The order below is the doc comment's:
    // collation's, shard outcome's, projection detail's.
    const error =
      collation?.error ??
      shards.map((s) => shardError(s.shardId)).find((e) => typeof e === "string") ??
      detailFor("leg:parent") ??
      `Screen workflow run ${jobId} ${args.terminalNote}; it remains tracked at ${workflowStatusUrl(jobId)}.`;
    return {
      timestamp: args.startedAtIso,
      universe: shards.length === 1 ? (shards[0].universe ?? "") : "ALL",
      sector: "",
      success: false,
      totalScanned: collation?.coverage.evaluated ?? 0,
      matchedCount: collation?.shards.reduce((n, s) => n + (s.matchedCount ?? 0), 0) ?? 0,
      discoveryMessage: "",
      error,
      allStocks: [],
      opportunities: [],
    };
  }

  const results = matched.map(resultFromStoredBody);
  const success = collation?.lifecycle === "Failed" ? false : results.some((r) => r.success);
  const firstError =
    results.find((r) => !r.success)?.error ??
    collation?.error ??
    shards.map((s) => shardError(s.shardId)).find((e) => typeof e === "string");
  return {
    timestamp: results.reduce(
      (max, r) => (r.timestamp > max ? r.timestamp : max),
      results[0].timestamp,
    ),
    universe: shards.length === 1 ? (results[0].universe ?? "") : "ALL",
    sector:
      results.length === 1
        ? (results[0].sector ?? "")
        : results.every((r) => r.sector === results[0].sector)
          ? (results[0].sector ?? "")
          : "ALL",
    success,
    totalScanned: results.reduce((n, r) => n + r.totalScanned, 0),
    matchedCount: results.reduce((n, r) => n + r.matchedCount, 0),
    ...(results.find((r) => r.filterSummary)?.filterSummary
      ? { filterSummary: results.find((r) => r.filterSummary)!.filterSummary }
      : {}),
    discoveryMessage: results.find((r) => r.discoveryMessage)?.discoveryMessage ?? "",
    ...(!success && firstError ? { error: firstError } : {}),
    ...(results.find((r) => r.pdfKey)?.pdfKey
      ? { pdfKey: results.find((r) => r.pdfKey)!.pdfKey }
      : {}),
    ...(results.some((r) => r.rejections?.length)
      ? { rejections: results.flatMap((r) => r.rejections ?? []) }
      : {}),
    allStocks: results.flatMap((r) => r.allStocks),
    opportunities: results.flatMap((r) => r.opportunities),
  };
}

/**
 * #1077 Phase 5b slice 2: the NLQ social-brief port — binds the
 * durable brief store into the NLQ execution deps, so an explicit
 * "set social brief" request in trusted chat writes the day's brief
 * the social goal will publish. Returns null when no store is
 * available, so callers pass no port and the executor fails honestly
 * instead of writing to nowhere.
 */
export function copilotSocialBriefPort(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: CopilotPortsDeps,
): NLQSocialBriefPort | null {
  void execution;
  void universal;
  const store = deps.getSocialBriefStore();
  if (!store) return null;
  return {
    setBrief: async ({ date, text }) => {
      await store.putBrief(date, text);
    },
  };
}

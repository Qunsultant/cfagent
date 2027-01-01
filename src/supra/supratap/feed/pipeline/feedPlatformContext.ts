/**
 * Issue #7743 — feed jobs consume the ONE shared SupraSet
 * resolver (composePlatformContext), which absorbs
 * ExecutionContext + UniversalEnvContext + SupraReg catalogue /
 * routes. This adapter only maps dataset to service/capability
 * and names the refusal code; it constructs nothing.
 */
import type { UniversalEnvContext } from "../../../../config/environment";
import type { ExecutionContext } from "@supra/sec/doors";
import {
  composePlatformContext,
  routeProviderIds,
} from "../../../supraset/core/composePlatformContext";
import type { PlatformContext } from "../../../supraset/core/platformContext";
import { FEED_JOB_CODES } from "../catalog/feedJobCodes";
import {
  validatedClaimsFromContext,
  type ValidatedClaims,
} from "../../ports/validatedClaims";

export interface FeedRunInput {
  tenantId?: string;
  userLogin?: string;
  runId?: string;
  accountId?: string;
  environmentName?: string;
  execution?: ExecutionContext;
  universal?: UniversalEnvContext;
  platformContext?: PlatformContext;
}

const DATASET_CAPABILITY: Record<string, string> = {
  quotes: "quotes",
  "options-chains": "optionsChains",
  fundamentals: "fundamentals",
  technicals: "technicals",
  sentiment: "sentiment",
  universe: "screenUniverse",
};

export function feedPlatformContextFor(
  def: { id: string; sourceId: string; dataset: string },
  opts: FeedRunInput = {},
): PlatformContext {
  return composePlatformContext({
    serviceId: def.dataset === "options-chains" ? "optionsscr" : "stockscr",
    execution: opts.execution,
    universal: opts.universal,
    userLogin: opts.userLogin,
    tenantId: opts.tenantId,
    accountId: opts.accountId,
    environmentName: opts.environmentName,
    runId: opts.runId,
    jobId: def.id,
    providerId: def.sourceId,
    providerIds: routeProviderIds(
      DATASET_CAPABILITY[def.dataset] ?? def.dataset,
      def.sourceId,
    ),
    brokerId: def.sourceId,
    platformContext: opts.platformContext,
    mismatchCode: FEED_JOB_CODES.providerMismatch,
  });
}

/**
 * Slice D consumer wiring: a feed run hands cross-capability calls
 * validated claims, never the composed context object. The claims
 * are derived from the same resolved context the run consumed, so
 * provider/broker selection cannot drift between the run and the
 * operation call it makes.
 */

export function validatedClaimsForFeedRun(
  def: { id: string; sourceId: string; dataset: string },
  opts: FeedRunInput = {},
): ValidatedClaims {
  return validatedClaimsFromContext(feedPlatformContextFor(def, opts), {
    providerId: def.sourceId,
  });
}

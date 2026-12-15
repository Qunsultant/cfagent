/**
 * Issue #7743 — feed jobs are the first consumer of the one
 * PlatformContext (SupraSet), the SupraReg catalogue and its
 * per-service defaults. Resolved once per feed run: identity from
 * the run options, providers from the job definition's source plus
 * the catalogue capability route's gap-fill, broker tuple from the
 * service defaults when the source is a broker and the tenant
 * account is known. A supplied context naming providers that do
 * not include the job's source refuses FEED_PROVIDER_MISMATCH —
 * never a silent provider substitution.
 */
import { DEPLOYMENT_DEFAULT_TENANT_ID } from "../../../../config/tenantDefaults";
import {
  capabilityRoute, pickerEntry, serviceDefaults,
} from "../../../suprareg/catalogue/index";
import {
  createPlatformContext, validatePlatformContext, type PlatformContext,
} from "../../../supraset/core/platformContext";
import { FEED_JOB_CODES } from "../catalog/feedJobCodes";
import { BusinessError } from "../../../../outcomes/outcomeAspects";

export interface FeedRunInput {
  tenantId?: string;
  userLogin?: string;
  runId?: string;
  /** Tenant broker account, resolved by the caller; absent ⇒ no broker tuple. */
  accountId?: string;
  environmentName?: string;
  /** Caller-resolved context; validated and checked against the job source. */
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
  if (!pickerEntry("provider", def.sourceId)) {
    throw new BusinessError(FEED_JOB_CODES.providerMismatch, {
      jobId: def.id, sourceId: def.sourceId, reason: "source not in SupraReg catalogue",
    });
  }
  if (opts.platformContext) {
    const ctx = validatePlatformContext(opts.platformContext);
    if (ctx.providers.length > 0 && !ctx.providers.some((p) => p.providerId === def.sourceId)) {
      throw new BusinessError(FEED_JOB_CODES.providerMismatch, {
        jobId: def.id, sourceId: def.sourceId,
        contextProviderIds: ctx.providers.map((p) => p.providerId),
      });
    }
    return {
      ...ctx,
      providers: ctx.providers.length > 0 ? ctx.providers : [{ providerId: def.sourceId }],
      execution: { ...ctx.execution, jobId: def.id, runId: opts.runId ?? ctx.execution.runId },
    };
  }
  const route = capabilityRoute(DATASET_CAPABILITY[def.dataset] ?? def.dataset);
  const providerIds = [def.sourceId];
  if (route?.gapFillProviderId && route.gapFillProviderId !== def.sourceId) {
    providerIds.push(route.gapFillProviderId);
  }
  const defaults = serviceDefaults(def.dataset === "options-chains" ? "optionsscr" : "stockscr");
  const brokerDefault = defaults?.brokers.find((b) => b.brokerId === def.sourceId);
  return createPlatformContext({
    identity: {
      tenantId: opts.tenantId ?? DEPLOYMENT_DEFAULT_TENANT_ID,
      principalId: opts.userLogin ?? `feed:${def.id}`,
      principalType: opts.userLogin ? "user" : "service",
      ...(opts.userLogin ? { userLogin: opts.userLogin } : {}),
      serviceId: def.id,
    },
    environment: { name: opts.environmentName ?? "default" },
    brokers: brokerDefault && opts.accountId
      ? [{ ...brokerDefault, accountId: opts.accountId }]
      : [],
    providers: providerIds.map((providerId) => ({ providerId })),
    execution: { jobId: def.id, ...(opts.runId ? { runId: opts.runId } : {}) },
    delivery: { channels: (defaults?.channelIds ?? ["ui"]).map((channelId) => ({ channelId })) },
    observability: {},
  });
}

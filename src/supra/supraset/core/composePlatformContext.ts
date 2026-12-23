/**
 * Issue #7743 — the ONE shared resolver. PlatformContext absorbs
 * ExecutionContext (SupraWho/SupraSec identity + PDP decision) and
 * UniversalEnvContext (SupraSet env/modes), composed with the
 * SupraReg catalogue / per-service defaults / capability routes
 * at the entry boundary. Every consumer (feed, screener, …)
 * delegates here; no consumer constructs its own context.
 *
 * Retirement path: ExecutionContext (138 files) and
 * UniversalEnvContext (93 files) remain the boundary inputs until
 * each consumer migrates to consuming PlatformContext directly;
 * then the pair types fold into this resolver's input and are
 * retired per gitops §22. This resolver is the absorption
 * point that makes that migration one consumer at a time.
 */
import { DEPLOYMENT_DEFAULT_TENANT_ID } from "../../../config/tenantDefaults";
import type { UniversalEnvContext } from "../../../config/environment";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import {
  capabilityRoute, pickerEntry, serviceDefaults,
} from "../../suprareg/catalogue/index";
import type { ExecutionContext } from "@supra/sec/doors";
import {
  createPlatformContext, validatePlatformContext, type PlatformContext,
} from "./platformContext";
import type { PersonaId } from "./personaSettings";

export interface ComposePlatformInput {
  /** Catalogue research-service id for defaults (stockscr, …). */
  serviceId?: string;
  /** SupraWho/SupraSec validated identity + PDP decision. */
  execution?: ExecutionContext;
  /** SupraSet resolved env/modes. */
  universal?: UniversalEnvContext;
  userLogin?: string;
  /** #7838: classified persona; rides identity + the cache key. */
  persona?: PersonaId;
  tenantId?: string;
  accountId?: string;
  environmentName?: string;
  runId?: string;
  jobId?: string;
  trigger?: string;
  /** Explicit provider selection; catalogue-validated. */
  providerId?: string;
  /** Provider list override (feed route gap-fill); catalogue-validated. */
  providerIds?: string[];
  /** Broker tuple only for this broker id (feed source). */
  brokerId?: string;
  /** Caller-resolved context; validated, never substituted. */
  platformContext?: PlatformContext;
  /** Coded refusal for mismatch (caller vocabulary). */
  mismatchCode?: string;
}

function composeStable(
  input: ComposePlatformInput = {},
): PlatformContext {
  const code = input.mismatchCode ?? "SCREENER_PROVIDER_MISMATCH";
  const serviceId = input.serviceId ?? input.execution?.serviceId ?? "stockscr";
  const defaults = serviceDefaults(serviceId);
  if (!defaults || !pickerEntry("researchService", serviceId)) {
    throw new BusinessError(code, {
      serviceId, reason: "service not in SupraReg catalogue",
    });
  }
  const providerIds = input.providerIds ?? defaults.providerIds;
  for (const providerId of providerIds) {
    if (!pickerEntry("provider", providerId)) {
      throw new BusinessError(code, {
        serviceId, providerId, reason: "provider not in SupraReg catalogue",
      });
    }
  }
  if (input.providerId && !pickerEntry("provider", input.providerId)) {
    throw new BusinessError(code, {
      serviceId, providerId: input.providerId,
      reason: "provider not in SupraReg catalogue",
    });
  }
  if (input.platformContext) {
    const ctx = validatePlatformContext(input.platformContext);
    const named = input.providerId ?? input.providerIds?.[0];
    if (
      named && ctx.providers.length > 0 &&
      !ctx.providers.some((p) => p.providerId === named)
    ) {
      throw new BusinessError(code, {
        serviceId, providerId: named,
        contextProviderIds: ctx.providers.map((p) => p.providerId),
      });
    }
    return ctx;
  }
  const exec = input.execution;
  const universal = input.universal;
  const brokerDefaults = input.brokerId
    ? defaults.brokers.filter((b) => b.brokerId === input.brokerId)
    : defaults.brokers;
  return createPlatformContext({
    identity: {
      tenantId: exec?.tenantId ?? input.tenantId ?? DEPLOYMENT_DEFAULT_TENANT_ID,
      ...(exec?.workspaceId ? { workspaceId: exec.workspaceId } : {}),
      principalId: exec?.principalId ?? input.userLogin ?? serviceId,
      principalType: exec?.principalType ?? (input.userLogin ? "user" : "service"),
      ...(input.userLogin ? { userLogin: input.userLogin } : {}),
      ...(input.persona ? { persona: input.persona } : {}),
      ...(exec?.delegationId ? { delegationId: exec.delegationId } : {}),
      serviceId,
      ...(exec?.policyVersion ? { policyVersion: exec.policyVersion } : {}),
      ...(exec?.sessionId ? { sessionId: exec.sessionId } : {}),
    },
    environment: {
      ...(exec?.platformId ?? universal?.platform?.id
        ? { platformId: exec?.platformId ?? universal?.platform?.id }
        : {}),
      name: input.environmentName ?? universal?.name ?? exec?.environment ?? "default",
    },
    brokers: input.accountId
      ? brokerDefaults.map((b) => ({ ...b, accountId: input.accountId as string }))
      : [],
    providers: providerIds.map((providerId) => ({ providerId })),
    delivery: {
      channels: defaults.channelIds.map((channelId) => ({ channelId })),
    }
  });
}

/** Catalogue route provider list for a capability (primary + gap-fill). */
export function routeProviderIds(
  capability: string,
  primaryProviderId: string,
): string[] {
  const route = capabilityRoute(capability);
  const ids = [primaryProviderId];
  if (route?.gapFillProviderId && route.gapFillProviderId !== primaryProviderId) {
    ids.push(route.gapFillProviderId);
  }
  return ids;
}

/** Invalidation events: the ONLY reasons a stable context is recreated. */
export const PLATFORM_CONTEXT_INVALIDATION_EVENTS = [
  "identity-change", "tenant-change", "role-change",
  "subscription-change", "config-change", "selection-change",
] as const;
export type PlatformInvalidationEvent =
  (typeof PLATFORM_CONTEXT_INVALIDATION_EVENTS)[number];

const stableCache = new Map<string, PlatformContext>();

export function invalidatePlatformContext(
  event: PlatformInvalidationEvent,
): void {
  if ((PLATFORM_CONTEXT_INVALIDATION_EVENTS as readonly string[]).includes(event)) {
    stableCache.clear();
  }
}

/**
 * Created once per stable scope, reused throughout the platform.
 * Run state in the input (run/job/trigger) never enters the
 * context or the cache key — it stays run record/parameters.
 * Authorization revalidation remains separate (PDP point of use).
 */
export function composePlatformContext(
  input: ComposePlatformInput = {},
): PlatformContext {
  if (input.platformContext) return composeStable(input);
  const key = JSON.stringify([
    input.serviceId ?? input.execution?.serviceId ?? "stockscr",
    input.execution?.tenantId ?? input.tenantId ?? null,
    input.execution?.principalId ?? input.userLogin ?? null,
    input.persona ?? null,
    input.execution?.workspaceId ?? null,
    input.execution?.policyVersion ?? null,
    input.execution?.sessionId ?? null,
    input.environmentName ?? input.universal?.name ?? input.execution?.environment ?? null,
    input.accountId ?? null,
    input.providerId ?? null,
    input.providerIds ?? null,
    input.brokerId ?? null,
  ]);
  const hit = stableCache.get(key);
  if (hit) return hit;
  const ctx = composeStable(input);
  stableCache.set(key, ctx);
  return ctx;
}

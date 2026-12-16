/**
 * Issue #7743 — screener doors are the second consumer of the one
 * PlatformContext (SupraSet), the SupraReg catalogue and its
 * per-service defaults, after feed jobs (#7762). Resolved once per
 * doors instance / A2A dispatch: identity from the bound login,
 * providers + broker tuple + delivery channels from the service
 * defaults (never one provider), broker tuple only when the tenant account is
 * known. A supplied context, unknown service, or a provider the
 * context does not name refuses SCREENER_PROVIDER_MISMATCH —
 * never a silent provider substitution.
 */
import { DEPLOYMENT_DEFAULT_TENANT_ID } from "../../../config/tenantDefaults";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import {
  pickerEntry, serviceDefaults,
} from "../../suprareg/catalogue/index";
import {
  createPlatformContext, validatePlatformContext, type PlatformContext,
} from "../../supraset/core/platformContext";

export const SCREENER_PROVIDER_MISMATCH = "SCREENER_PROVIDER_MISMATCH";

export interface ScreenerDoorsInput {
  /** Catalogue research-service id: stockscr, optionsscr, goalscr, … */
  serviceId?: string;
  userLogin?: string;
  tenantId?: string;
  /** Tenant broker account, resolved by the caller; absent ⇒ no broker tuple. */
  accountId?: string;
  environmentName?: string;
  runId?: string;
  trigger?: string;
  /** Explicit provider selection; must be a catalogue provider the context names. */
  providerId?: string;
  /** Caller-resolved context; validated and checked against the selection. */
  platformContext?: PlatformContext;
}

export function screenerPlatformContextFor(
  input: ScreenerDoorsInput = {},
): PlatformContext {
  const serviceId = input.serviceId ?? "stockscr";
  const defaults = serviceDefaults(serviceId);
  if (!defaults || !pickerEntry("researchService", serviceId)) {
    throw new BusinessError(SCREENER_PROVIDER_MISMATCH, {
      serviceId, reason: "service not in SupraReg catalogue",
    });
  }
  if (input.providerId && !pickerEntry("provider", input.providerId)) {
    throw new BusinessError(SCREENER_PROVIDER_MISMATCH, {
      serviceId, providerId: input.providerId,
      reason: "provider not in SupraReg catalogue",
    });
  }
  if (input.platformContext) {
    const ctx = validatePlatformContext(input.platformContext);
    if (
      input.providerId && ctx.providers.length > 0 &&
      !ctx.providers.some((p) => p.providerId === input.providerId)
    ) {
      throw new BusinessError(SCREENER_PROVIDER_MISMATCH, {
        serviceId, providerId: input.providerId,
        contextProviderIds: ctx.providers.map((p) => p.providerId),
      });
    }
    return {
      ...ctx,
      providers: ctx.providers.length > 0
        ? ctx.providers
        : defaults.providerIds.map((providerId) => ({ providerId })),
      execution: {
        ...ctx.execution,
        ...(input.runId ? { runId: input.runId } : {}),
        ...(input.trigger ? { trigger: input.trigger } : {}),
      },
    };
  }
  return createPlatformContext({
    identity: {
      tenantId: input.tenantId ?? DEPLOYMENT_DEFAULT_TENANT_ID,
      principalId: input.userLogin ?? serviceId,
      principalType: input.userLogin ? "user" : "service",
      ...(input.userLogin ? { userLogin: input.userLogin } : {}),
      serviceId,
    },
    environment: { name: input.environmentName ?? "default" },
    brokers: input.accountId
      ? defaults.brokers.map((b) => ({ ...b, accountId: input.accountId as string }))
      : [],
    providers: defaults.providerIds.map((providerId) => ({ providerId })),
    execution: {
      ...(input.runId ? { runId: input.runId } : {}),
      ...(input.trigger ? { trigger: input.trigger } : {}),
    },
    delivery: {
      channels: defaults.channelIds.map((channelId) => ({ channelId })),
    },
    observability: {},
  });
}

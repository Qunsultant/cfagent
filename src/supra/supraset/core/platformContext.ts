/**
 * Issue #7743 — the ONE PlatformContext.
 *
 * STABLE context only: identity scope, environment/modes and
 * broker/provider/channel selections. Created once, cached and
 * reused throughout the platform; run state (run/job/chain/
 * schedule/trigger/trace/correlation) is run record/parameters,
 * never context. Invalidated only on identity/tenant/role/
 * subscription/config/selection change. Authorization
 * revalidation is separate (PDP at point of use).
 * Every other
 * context folds into these sections or stops being a context
 * (run state, injected dependencies and domain payload are
 * parameters/records, not context). Versioned and additive: new
 * fields are optional, only consumers using them change.
 *
 * brokers[] carries brokerId + mode + assetType + accountType +
 * accountId together — research and execution alike, because
 * research can lead to execution on that asset/account (owner
 * 2026-12-14). Selections are catalogue ids (SupraReg
 * catalogue); definitions stay in the catalogue.
 */
import { pickerEntry } from "../../suprareg/catalogue/index";
import type { PersonaId } from "./personaSettings";

export interface PlatformBrokerSelection {
  brokerId: string;
  mode: "paper" | "live";
  assetType: string;
  accountType: string;
  accountId: string;
}

export interface PlatformContext {
  version: 1;
  identity: {
    tenantId: string;
    workspaceId?: string;
    principalId: string;
    principalType: string;
    userLogin?: string;
    /** #7838: the classified persona (consumer/tenant/platform/admin); part of the stable identity + cache key. */
    persona?: PersonaId;
    actingLogin?: string;
    delegationId?: string;
    serviceId?: string;
    policyVersion?: string;
    sessionId?: string;
  };
  environment: {
    platformId?: string;
    name: string;
    modes?: Record<string, string>;
  };
  brokers: PlatformBrokerSelection[];
  providers: Array<{ providerId: string }>;
  delivery: {
    channels: Array<{ channelId: string; target?: string }>;
  };
}

export class PlatformContextError extends Error {
  readonly code = "platform_context_invalid";
  constructor(message: string) {
    super(`platform_context_invalid: ${message}`);
    this.name = "PlatformContextError";
  }
}

/** Validate selections against the one catalogue; unknown ids fail closed. */
export function validatePlatformContext(ctx: PlatformContext): PlatformContext {
  if (ctx.version !== 1) throw new PlatformContextError(`unsupported version ${ctx.version}`);
  if (!ctx.identity.tenantId || !ctx.identity.principalId) {
    throw new PlatformContextError("identity.tenantId and identity.principalId are required");
  }
  for (const b of ctx.brokers) {
    if (!pickerEntry("broker", b.brokerId)) throw new PlatformContextError(`unknown broker ${b.brokerId}`);
    if (!pickerEntry("assetType", b.assetType)) throw new PlatformContextError(`unknown assetType ${b.assetType}`);
    if (!pickerEntry("accountType", b.accountType)) throw new PlatformContextError(`unknown accountType ${b.accountType}`);
    if (!b.accountId) throw new PlatformContextError("brokers[].accountId is required");
  }
  for (const p of ctx.providers) {
    if (!pickerEntry("provider", p.providerId)) throw new PlatformContextError(`unknown provider ${p.providerId}`);
  }
  for (const c of ctx.delivery.channels) {
    if (!pickerEntry("channel", c.channelId)) throw new PlatformContextError(`unknown channel ${c.channelId}`);
  }
  return ctx;
}

export function createPlatformContext(
  input: Omit<PlatformContext, "version" | "brokers" | "providers" | "delivery"> &
    Partial<Pick<PlatformContext, "brokers" | "providers" | "delivery">>,
): PlatformContext {
  const ctx = validatePlatformContext({
    version: 1,
    brokers: [],
    providers: [],
    delivery: { channels: [] },
    ...input,
  });
  // Stable context is immutable: reuse, never derive/mutate per run.
  Object.freeze(ctx.identity); Object.freeze(ctx.environment);
  Object.freeze(ctx.brokers); Object.freeze(ctx.providers);
  Object.freeze(ctx.delivery); Object.freeze(ctx.delivery.channels);
  return Object.freeze(ctx);
}

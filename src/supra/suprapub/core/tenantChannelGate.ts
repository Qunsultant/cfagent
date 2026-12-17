/**
 * Issue #3169 (program #2218) — tenant delivery-channel gate.
 *
 * Pure gate + best-effort resolution. A tenant's channel
 * config decides, per channel, whether dispatch may proceed:
 *
 *  - An explicit operator disable refuses the channel at
 *    dispatch with a typed error; the sender is never
 *    attempted, and other channels still send.
 *  - Anything else permits: no row (all-enabled defaults),
 *    an enabled flag, or a channel with no push dispatch
 *    funnel (Copilot card, Docs — configuration only until a
 *    funnel exists for them).
 *
 * Resolution failure is NOT a refusal: when the store is
 * unbound, identity cannot be resolved, or the config cannot
 * be read, resolveTenantChannelGate returns null and the
 * caller keeps prior behavior. A refusal requires a
 * successfully-read explicit disable — delivery stays
 * best-effort (a store outage must not silently drop every
 * delivery, and must never fail the run).
 *
 * Session scoping always: the tenant comes from
 * resolvePlatformIdentity (the commercial account row for
 * the verified login), never from a client-supplied value.
 * A login with no account row has no tenant, so no gate.
 */
import { createCommercialAdapter } from "../../../data/createCommercialPorts";
import type { CommercialStore } from "../../../data/commercialPorts";
import { createSubscriptionAdapter } from "../../../data/createSubscriptionPorts";
import type { SubscriptionStore } from "../../../data/subscriptionPorts";
import { createTenantChannelAdapter } from "../../../data/createTenantChannelPorts";
import type { TenantChannelStore } from "../../../data/tenantChannelPorts";
import type { TenantChannelConfig, TenantChannelId } from "../../../data/tenantChannelPorts";
import { resolvePlatformIdentity } from "../../../services/platformIdentity";

/** The gate one dispatch call consults. */
export interface TenantChannelGate {
  tenantId: string;
  isEnabled(channel: TenantChannelId): boolean;
  /**
   * Issue #4610 (G15): per-tenant mapped Slack channel.
   * - `string`: tenant is mapped to this Slack channel id
   * - `null`: tenant is explicitly unmapped (Slack delivery must be refused + audited)
   * - `undefined`: mapping was not consulted (legacy 2-arg gate construction)
   */
  slackChannel?: string | null;
  /**
   * Issue #4611 (G21): per-tenant bound outbound webhook URL.
   * - `string`: tenant is bound to this outbound webhook URL
   * - `null`: tenant has no default bound webhook URL (must match a per-schedule URL or be refused + audited)
   * - `undefined`: webhook URL binding was not consulted (legacy gate construction)
   */
  webhookUrl?: string | null;
  /**
   * Issue #4611 (G21): per-schedule outbound webhook URL bindings for this tenant (`scheduleId -> webhookUrl`).
   */
  scheduleWebhookUrls?: Readonly<Record<string, string>>;
}

/** Build a gate from an already-read config (and optional #4610 Slack channel / #4611 webhook URL bindings). */
export function channelGateFromConfig(
  tenantId: string,
  config: TenantChannelConfig,
  slackChannel?: string | null,
  webhookUrl?: string | null,
  scheduleWebhookUrls?: Readonly<Record<string, string>>,
): TenantChannelGate {
  return {
    tenantId,
    isEnabled: (channel: TenantChannelId) => config[channel] === true,
    ...(slackChannel !== undefined ? { slackChannel } : {}),
    ...(webhookUrl !== undefined ? { webhookUrl } : {}),
    ...(scheduleWebhookUrls !== undefined ? { scheduleWebhookUrls } : {}),
  };
}

/** Typed refusal text for a disabled channel (one place, every funnel). */
export function channelDisabledError(channel: TenantChannelId, tenantId: string): string {
  return `Channel "${channel}" is disabled for tenant "${tenantId}" by tenant channel configuration.`;
}

/**
 * Map a push dispatch channel to the tenant channel it is
 * governed by. Voice is conversational, not a push transport,
 * so it maps to nothing and is never gated. Copilot card and
 * Docs never arrive here — no push funnel dispatches them.
 */
export function mapScreeningChannelToTenantChannel(
  channel: string,
): TenantChannelId | null {
  if (channel === "email" || channel === "slack" || channel === "webhook") return channel;
  return null;
}

/** Test seam / override for gate resolution (mirrors the route ctx idiom). */
export interface TenantChannelGateAdapters {
  commercial?: CommercialStore | null;
  subscriptions?: SubscriptionStore | null;
  channels?: TenantChannelStore | null;
}

/**
 * Resolve the gate for a verified login's tenant, or null when
 * no gate applies (unbound store, no account row / no tenant,
 * or any resolution failure — see the module header).
 */
export async function resolveTenantChannelGate(
  env: unknown,
  userLogin: string,
  adapters?: TenantChannelGateAdapters,
): Promise<TenantChannelGate | null> {
  try {
    const e = (env ?? {}) as { AGENT_DB?: unknown };
    const commercial = adapters?.commercial ?? createCommercialAdapter(e);
    const subscriptions = adapters?.subscriptions ?? createSubscriptionAdapter(e);
    if (!commercial || !subscriptions) return null;
    const identity = await resolvePlatformIdentity(
      { commercial, subscriptions },
      { userId: userLogin, nowMs: Date.now() },
    );
    if (!identity.tenantId) return null;
    return resolveTenantChannelGateForTenant(env, identity.tenantId, adapters);
  } catch {
    return null;
  }
}

/**
 * Resolve the gate for an already-validated tenant (#7890
 * slice C): the caller carries the tenant from the validated
 * ExecutionContext (@supra/sec/doors/executionContext), so no
 * login -> tenant re-resolution happens on this path. Same
 * fail-open contract as the login path: null when no gate
 * applies, never a refusal by itself.
 */
export async function resolveTenantChannelGateForTenant(
  env: unknown,
  tenantId: string,
  adapters?: TenantChannelGateAdapters,
): Promise<TenantChannelGate | null> {
  try {
    const e = (env ?? {}) as { AGENT_DB?: unknown };
    const channels = adapters?.channels ?? createTenantChannelAdapter(e);
    if (!channels) return null;
    const config = await channels.getTenantChannels(tenantId);
    const slackChannel =
      typeof channels.getTenantSlackChannel === "function"
        ? await channels.getTenantSlackChannel(tenantId)
        : undefined;
    const webhookUrl =
      typeof channels.getTenantWebhookUrl === "function"
        ? await channels.getTenantWebhookUrl(tenantId)
        : undefined;
    const scheduleWebhookUrls =
      typeof channels.getTenantScheduleWebhookUrls === "function"
        ? await channels.getTenantScheduleWebhookUrls(tenantId)
        : undefined;
    return channelGateFromConfig(
      tenantId,
      config,
      slackChannel,
      webhookUrl,
      scheduleWebhookUrls,
    );
  } catch {
    return null;
  }
}

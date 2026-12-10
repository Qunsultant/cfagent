/**
 * Client for the tenant delivery-channel administration
 * endpoints (issue #3169):
 * GET /api/platform-channels/:id,
 * PATCH /api/platform-channels/:id/channels.
 *
 * Operator-only: a 403 here means the server refused (the
 * caller is not a store operator), never a client bug.
 * Enablement flags only — this module never sends a URL,
 * token, or secret (the v1 store holds none).
 *
 * All calls go through the typed platform client (#7390 slice 3).
 */
import { platformApiClient } from "./v2/apiClient";
import { PLATFORM_CHANNELS_BASE } from "../data/platformUrlCatalog";
import type { TenantChannelConfig } from "../data/tenantChannelPorts";

export type { TenantChannelConfig };

export const TENANT_CHANNEL_META: Array<{
  id: keyof TenantChannelConfig;
  label: string;
  description: string;
}> = [
  { id: "email", label: "Email", description: "Outbound email delivery for this tenant." },
  { id: "slack", label: "Slack", description: "Slack delivery for this tenant." },
  { id: "webhook", label: "Webhook", description: "Outbound webhook delivery for this tenant." },
  { id: "copilot", label: "Copilot card", description: "Copilot card rendering for this tenant (configuration only — no push dispatch consults this flag yet)." },
  { id: "docs", label: "Docs", description: "Docs delivery for this tenant (configuration only — no push dispatch consults this flag yet)." },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isChannels(value: unknown): value is TenantChannelConfig {
  if (!isRecord(value)) return false;
  return (["email", "slack", "webhook", "copilot", "docs"] as const).every(
    (key) => typeof value[key] === "boolean",
  );
}

/** Throw the server's error (or the status) for a failed typed-client call. */
function throwForFailure(result: { error: unknown; response: Response }): never {
  const data = result.error as { error?: string } | undefined;
  throw new Error(data?.error || `Request failed (${result.response.status})`);
}

export async function fetchTenantChannels(tenantId: string): Promise<TenantChannelConfig> {
  const { data, error, response } = await platformApiClient.GET(`${PLATFORM_CHANNELS_BASE}/{tenantId}`, {
    params: { path: { tenantId } },
  });
  if (!response.ok) throwForFailure({ error, response });
  if (!isChannels(data?.channels)) throw new Error("Unexpected channel config response.");
  return data.channels;
}

export type TenantChannelPatch = Partial<TenantChannelConfig>;

export async function updateTenantChannels(
  tenantId: string,
  patch: TenantChannelPatch,
): Promise<TenantChannelConfig> {
  const { data, error, response } = await platformApiClient.PATCH(
    `${PLATFORM_CHANNELS_BASE}/{tenantId}/channels`,
    {
      params: { path: { tenantId } },
      body: { channels: patch },
    },
  );
  if (!response.ok) throwForFailure({ error, response });
  if (!isChannels(data?.channels)) throw new Error("Unexpected channel config response.");
  return data.channels;
}

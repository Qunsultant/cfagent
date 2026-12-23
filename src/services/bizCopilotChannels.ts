/**
 * Issue #4517 (BizCopilot slice 3, umbrella #4514) — delivery-channel
 * enablement through the BizCopilot chat tab, extending the slice-1
 * tenant branch (src/services/bizCopilotTenants.ts) and the slice-2
 * account branch (src/services/bizCopilotAccounts.ts) with the same
 * deterministic shape: the turn's BizCopilot branch parses the
 * user's text for the channel activities (view enablement /
 * enable / disable / view enforcement state) and executes them by
 * calling the SAME server path the Channels page uses —
 * handlePlatformChannelRoutes in-process, with the same
 * store-operator gate, session-scoped identity, and audit as the
 * page path. No second implementation, no new server capability,
 * no change to the Channels page.
 *
 * The branch runs in OrchestratorAgent.portBeforeTurn (the
 * auto-options-research branch's shape): the deterministic result
 * is injected into the system prompt as retrieved content and the
 * model only narrates it (activeTools: []), exactly as the
 * auto-research job context is narrated.
 *
 * BOUNDED WAIT (#4513): the chat channel path never fetches. The
 * executor calls the route handler in-process against the D1
 * ports — a fixed small number of store calls, the same calls the
 * page path makes (one read, or one patch), no polling, no
 * retries, no unbounded loop. A failure anywhere surfaces as an
 * explicit BIZCOPILOT_CHANNEL_ERROR outcome, never a silent spin.
 *
 * HONEST CONFIGURATION-ONLY FLAGS (#3178): Copilot card and Docs
 * have no push dispatch funnel — no dispatch site consults those
 * flags, so enabling or disabling one sends nothing. The branch
 * never fakes a dispatch: every result carries the enforcement
 * state derived from the gate's own primitives
 * (channelGateFromConfig / mapScreeningChannelToTenantChannel /
 * channelDisabledError), which states plainly, per channel,
 * whether dispatch is permitted, refused (never attempted), or
 * configuration-only. Building the Copilot/Docs dispatch funnels
 * is #3178's decision, not this slice's. The narration
 * instruction in chatPrompt repeats the configuration-only truth
 * for Copilot card / Docs results.
 *
 * CONSERVATIVE PARSING: only explicit commands parse. A
 * recognizable-but-incomplete command — the command shape with
 * its tenant id missing (#4701) — parses to a deterministic
 * needs-identifier outcome: the turn answers asking for the
 * missing id, with the Channels page link. No route call is made
 * and no mutation is ever guessed. Anything ambiguous or
 * unrecognized returns null and the turn proceeds as a normal
 * LLM turn. An unknown channel name parses to nothing, never to
 * a guessed channel.
 *
 * RSI posture (slice 1): BizCopilot turns already flow through the
 * generic evaluation path (judge.evaluate + VectorMemory in
 * portOnChatResponse) and the turn audit records every executed
 * action (bizcopilot.channel_action_executed/failed). Behavior
 * changes only through governed adoption (code change + CI),
 * never silently — the governed RSI loop's observation step is
 * the audit trail, and adoption is a PR.
 */

import { handlePlatformChannelRoutes } from "../server/routes/handlers/platformChannels";
import { platformPathParams } from "../data/platformUrlCatalog";
import type { AuditStore } from "@supra/sec/audit/iaaaAudit";
import type { Env } from "../types";
import type { StoreOperators } from "../data/storeOperatorsPorts";
import type { TenantDirectory } from "../data/tenantDirectoryPorts";
import {
  TENANT_CHANNEL_IDS,
  type TenantChannelConfig,
  type TenantChannelId,
  type TenantChannelStore,
} from "../data/tenantChannelPorts";
import { channelDisabledError, channelGateFromConfig, mapScreeningChannelToTenantChannel } from "@supra/pub/delivery";

/** The Channels page every BizCopilot channel result links, so the user can open and verify what was done. */
export const BIZCOPILOT_CHANNELS_PAGE_URL =
  "https://agent.openaimp.com/?tab=platform-admin&view=channels";

/**
 * Display labels for the five channels, mirroring the Channels
 * panel's TENANT_CHANNEL_META (src/client/channelAdminApi.ts) —
 * the panel's copy is the display source of truth; this map
 * exists so the narration payload can name "Copilot card"
 * instead of the bare "copilot" id. Keep the two in sync.
 */
export const BIZCOPILOT_CHANNEL_LABELS: Record<TenantChannelId, string> = {
  email: "Email",
  slack: "Slack",
  webhook: "Webhook",
  copilot: "Copilot card",
  docs: "Docs",
};

/** The command shape a needs-identifier outcome recognized: the action the user asked for, minus its tenant id. */
export type BizCopilotChannelAskCommand = "show" | "enforcement" | "enable" | "disable";

export type BizCopilotChannelIntent =
  | { action: "show"; tenantId: string }
  | { action: "enforcement"; tenantId: string; channel?: TenantChannelId }
  | { action: "enable"; tenantId: string; channel: TenantChannelId }
  | { action: "disable"; tenantId: string; channel: TenantChannelId }
  | {
      action: "needs-identifier";
      command: BizCopilotChannelAskCommand;
      tenantId: null;
      /** For channel-specific asks: the channel the user named, so the ask names it. */
      channel?: TenantChannelId;
    };


/** Map a user-named channel to its id, or null for anything unrecognized — never a guess. */


/** One channel's enforcement state: the flag, plus what dispatch does for it today. */
export interface BizCopilotChannelEnforcement {
  channel: TenantChannelId;
  label: string;
  enabled: boolean;
  /** permitted: a push funnel may dispatch. refused: an explicit disable refuses dispatch, sender never attempted. configuration-only: no push funnel exists, so the flag sends nothing either way. */
  dispatch: "permitted" | "refused" | "configuration-only";
  /** Plain-language enforcement state for the narration. */
  state: string;
}

/**
 * Derive the enforcement state from an already-read config,
 * using the gate's own primitives — the same vocabulary the
 * dispatch funnels refuse with. No dispatch is attempted here;
 * this only reports what dispatch would do.
 */
export function describeChannelEnforcement(
  tenantId: string,
  config: TenantChannelConfig,
): BizCopilotChannelEnforcement[] {
  // Flag-state reporting only — this gate never dispatches, so
  // its bindings are stated explicitly as unmapped/unbound (#7885).
  const gate = channelGateFromConfig(tenantId, config, null, null, {});
  return TENANT_CHANNEL_IDS.map((channel) => {
    const label = BIZCOPILOT_CHANNEL_LABELS[channel];
    const enabled = gate.isEnabled(channel);
    if (mapScreeningChannelToTenantChannel(channel) === null) {
      // Copilot card / Docs: no push funnel dispatches them
      // (#3178 owns that decision) — configuration only, in
      // either flag state, stated plainly, never a dispatch.
      return {
        channel,
        label,
        enabled,
        dispatch: "configuration-only" as const,
        state: `${label} is configuration only — no dispatch exists for it yet, so this flag sends nothing.`,
      };
    }
    if (!enabled) {
      return {
        channel,
        label,
        enabled,
        dispatch: "refused" as const,
        state: `${channelDisabledError(channel, tenantId)} The sender is never attempted.`,
      };
    }
    return {
      channel,
      label,
      enabled,
      dispatch: "permitted" as const,
      state: `${label} is enabled — dispatch may proceed.`,
    };
  });
}

interface BizCopilotChannelExecutorDeps {
  /** Worker env (carries the AGENT_DB binding) — the same env the HTTP dispatch passes. */
  env: Env;
  /** The turn's verified login (from the session, never client-supplied) — the operator identity the route gates on. */
  userLogin: string;
  /**
   * Issue #5608 (G-11) — audit funnel (the branch's 2-arg shape; adapted to
   * each handler's 3-arg ctx.audit below). The route handler's
   * auditBestEffort is a no-op without it, so a BizCopilot channel mutation
   * would emit only the turn-level `bizcopilot.channel_action_executed`
   * event and no `platform-channel-admin` record — the same pass-through the
   * Accounts executor already does (bizCopilotAccounts.ts). Optional so
   * direct `executeBizCopilotChannelIntent` callers without a turn audit
   * keep working; absent means no route-level record, as before.
   */
  audit?: (type: string, payload: Record<string, unknown>) => void;
  /**
   * Issue #5867 — test seam: the IAAA audit store the route handler
   * writes its before-write record to. Absent, the handler composes
   * the wired store from env, exactly as the HTTP dispatch does.
   */
  auditStore?: AuditStore | null;
  /** Test seams: the route handler composes the adapters from env when these are absent, exactly as the HTTP dispatch does. */
  channels?: TenantChannelStore | null;
  directory?: TenantDirectory | null;
  operators?: Pick<StoreOperators, "listOperators"> | null;
}

type ChannelRouteResult = { ok: boolean; status: number; body: Record<string, unknown> };

async function callChannelRoute(
  method: string,
  path: string,
  body: Record<string, unknown> | undefined,
  deps: BizCopilotChannelExecutorDeps,
): Promise<ChannelRouteResult> {
  const url = new URL(`https://bizcopilot.internal${path}`);
  const request = new Request(url.toString(), {
    method,
    headers: {
      "content-type": "application/json",
      "x-user-login": deps.userLogin,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const response = await handlePlatformChannelRoutes(undefined, undefined, {
    env: deps.env,
    // Issue #5608 (G-11): pass the turn audit through as the route
    // handler's funnel, so a BizCopilot mutation emits the
    // `platform-channel-admin` record as well as the turn-level
    // `bizcopilot.channel_action_executed` event below — the Accounts
    // executor's shape (bizCopilotAccounts.ts).
    audit: (type, _agent, payload) => deps.audit?.(type, payload),
    // Issue #5867: pass the IAAA audit store seam through so the
    // route handler's before-write record lands in the caller's
    // store in tests; production composes the wired store from env.
    auditStore: deps.auditStore,
    channels: deps.channels,
    directory: deps.directory,
    operators: deps.operators,
  }, request, url, url.pathname, "bizcopilot-chat");
  if (!response) {
    return { ok: false, status: 500, body: { error: "Channel administration did not match a route." } };
  }
  const parsed = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  return { ok: response.ok, status: response.status, body: parsed ?? {} };
}

function resultContext(
  intent: Exclude<BizCopilotChannelIntent, { action: "needs-identifier" }>,
  result: ChannelRouteResult,
): string {
  const base = {
    action: intent.action,
    tenantId: intent.tenantId,
    ...("channel" in intent && intent.channel ? { channel: intent.channel } : {}),
    pageUrl: BIZCOPILOT_CHANNELS_PAGE_URL,
  };
  if (!result.ok) {
    return `BIZCOPILOT_CHANNEL_ERROR: ${JSON.stringify({ ...base, status: result.status, error: result.body })}`;
  }
  const config = result.body["channels"] as TenantChannelConfig | undefined;
  const enforcement =
    config && typeof config === "object"
      ? describeChannelEnforcement(intent.tenantId, config)
      : undefined;
  return `BIZCOPILOT_CHANNEL_RESULT: ${JSON.stringify({
    ...base,
    result: { ...result.body, ...(enforcement ? { enforcement } : {}) },
  })}`;
}

/**
 * The ask message for a needs-identifier intent: the question the
 * turn answers with, naming the recognized command and showing a
 * complete example the parser accepts. No route call is made.
 */
function channelAskMessage(
  intent: Extract<BizCopilotChannelIntent, { action: "needs-identifier" }>,
): string {
  switch (intent.command) {
    case "show":
      return "Show the channels for which tenant? Name the tenant id — for example: Show channels for tenant acme.";
    case "enforcement":
      return intent.channel
        ? `Is ${BIZCOPILOT_CHANNEL_LABELS[intent.channel]} enabled for which tenant? Name the tenant id — for example: Is ${intent.channel} enabled for tenant acme?`
        : "Show the enforcement state for which tenant? Name the tenant id — for example: Show enforcement for tenant acme.";
    case "enable":
      if (!intent.channel) {
        return "Enable which channel for which tenant? Name the channel and the tenant id — for example: Enable email for tenant acme.";
      }
      return `Enable ${BIZCOPILOT_CHANNEL_LABELS[intent.channel]} for which tenant? Name the tenant id — for example: Enable ${intent.channel} for tenant acme.`;
    case "disable":
      if (!intent.channel) {
        return "Disable which channel for which tenant? Name the channel and the tenant id — for example: Disable slack for tenant acme.";
      }
      return `Disable ${BIZCOPILOT_CHANNEL_LABELS[intent.channel]} for which tenant? Name the tenant id — for example: Disable ${intent.channel} for tenant acme.`;
  }
}

/**
 * Execute a parsed channel intent through the Channels page's own
 * routes, in-process. Returns the deterministic context block the
 * turn injects into the system prompt — success or failure, always
 * with the Channels page link and the enforcement state. Throws
 * only on an unexpected transport failure inside the handler;
 * route-level failures (401/403/404/400) are outcomes, returned
 * as ERROR context.
 */
export async function executeBizCopilotChannelIntent(
  intent: BizCopilotChannelIntent,
  deps: BizCopilotChannelExecutorDeps,
): Promise<string> {
  if (!deps.userLogin) {
    return `BIZCOPILOT_CHANNEL_ERROR: ${JSON.stringify({
      action: intent.action,
      tenantId: intent.tenantId,
      ...("channel" in intent && intent.channel ? { channel: intent.channel } : {}),
      pageUrl: BIZCOPILOT_CHANNELS_PAGE_URL,
      status: 401,
      error: { error: "Unauthorized: a signed-in session is required." },
    })}`;
  }

  if (intent.action === "show" || intent.action === "enforcement") {
    return resultContext(
      intent,
      await callChannelRoute(
        "GET",
        platformPathParams("channelRead", { tenantId: intent.tenantId }),
        undefined,
        deps,
      ),
    );
  }

  if (intent.action === "needs-identifier") {
    return `BIZCOPILOT_CHANNEL_RESULT: ${JSON.stringify({
      action: intent.action,
      command: intent.command,
      tenantId: null,
      ...(intent.channel ? { channel: intent.channel } : {}),
      needsIdentifier: true,
      ask: channelAskMessage(intent),
      pageUrl: BIZCOPILOT_CHANNELS_PAGE_URL,
    })}`;
  }

  // enable / disable: one PATCH with the single named flag — the
  // same partial patch the Channels page sends. For Copilot card /
  // Docs the flag change is itself legitimate (the page allows
  // it); the result's enforcement state states plainly that the
  // flag is configuration-only and no dispatch exists.
  return resultContext(
    intent,
    await callChannelRoute(
      "PATCH",
      platformPathParams("channelPatch", { tenantId: intent.tenantId }),
      { channels: { [intent.channel]: intent.action === "enable" } },
      deps,
    ),
  );
}


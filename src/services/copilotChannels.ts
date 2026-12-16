/**
 * Issue #3738 — externalized per-copilot CHANNEL switches (on/off).
 *
 * The channel vocabulary is the capability standard's
 * (CAPABILITY_CHANNELS in src/actors/capabilityManifest.ts: chat,
 * webhooks, email, slack, voice). Capabilities are built once on
 * the shared PortThink base so every Think agent inherits them;
 * this module is the per-REGISTRATION counterpart: whether a given
 * copilot registration (general / options / stock / biz — the client
 * registry in src/client/chat/copilotRegistry.ts) may be reached
 * through a given channel is a configuration decision, externalized
 * in the platform's AOP idiom and resolved, per (registration,
 * channel) pair:
 *
 *   stored  — the login's own stored setting (mas_settings key
 *             `copilot_channels:<registration>`, entries
 *             `<channel>=on|off`), written through the copilot
 *             settings door (POST /stock-copilot/control). The
 *             user's own decision wins.
 *   env     — the deployment default in wrangler vars
 *             (COPILOT_CHANNELS, entries
 *             `<registration>:<channel>=on|off`), the #3727
 *             externalization precedent.
 *   default — the code default below, which records each pair's
 *             CURRENT effective behavior (see the table).
 *
 * The resolution result names its source, so a surface can show
 * WHY a channel is on or off (the #3690 precedence pattern). A
 * switch is a configuration state ABOVE the class-level machinery:
 * for a channel to serve, the switch must be ON and the agent
 * class's own capability machinery must also serve it (e.g. for
 * stock×voice, the #3720 manifest activation —
 * resolveStockCopilotVoiceActivation — must resolve enabled; the
 * consumers compose the two, this module decides only the switch).
 *
 * Code defaults — today's effective states, pair by pair:
 * - chat: ON for every registration. Chat is the base channel:
 *   all four registrations render the one conversation today.
 * - voice: ON for stock only — the #3720 activation serves
 *   stock-context voice turns; no voice channel is wired for the
 *   general, options, or biz registrations.
 * - webhooks / email / slack: OFF for every registration. Those
 *   channels terminate on the agent CLASS (the PortThink webhook
 *   tail, the shared channel desks) — no registration-scoped
 *   surface exists for any copilot, so there is nothing for a
 *   per-registration switch to enable yet. The class channels
 *   themselves are untouched by these switches.
 *
 * Malformed entries never decide anything: they are collected
 * into `issues` and surfaced in the resolution (the manifest
 * resolver's fail-visible posture), never silently applied.
 */

import {
  CAPABILITY_CHANNELS,
  type CapabilityChannelId,
} from "../actors/capabilityManifest";
import {
  registerAgentConfigEntry,
  resolveAgentConfigAsync,
  type AgentConfigSource,
} from "./agentConfigResolver";
import type { Env } from "../types";

/** The copilot registrations (ids pin against the client registry). */
export const COPILOT_REGISTRATION_IDS = ["general", "options", "stock", "biz"] as const;
export type CopilotRegistrationId = (typeof COPILOT_REGISTRATION_IDS)[number];

export function isCopilotRegistrationId(
  value: unknown,
): value is CopilotRegistrationId {
  return (
    typeof value === "string" &&
    (COPILOT_REGISTRATION_IDS as readonly string[]).includes(value)
  );
}

/**
 * Each registration's context carrier — the sourceTab value its
 * turns carry (the client registry declares the same literals;
 * the #3738 suite pins the pair, as the #3720/#3721 suites pin
 * theirs).
 */
export const COPILOT_REGISTRATION_SOURCE_TABS: Record<
  CopilotRegistrationId,
  string
> = {
  general: "Chat & Agents",
  options: "Broker · Auto Options Research",
  stock: "Stock Copilot",
  biz: "BizCopilot",
};

/**
 * The inverse of COPILOT_REGISTRATION_SOURCE_TABS: the
 * registration a turn belongs to, from the sourceTab carrier
 * its turn carries (undefined for a non-copilot turn).
 */
export function copilotRegistrationForSourceTab(
  sourceTab: string | undefined,
): CopilotRegistrationId | undefined {
  if (!sourceTab) return undefined;
  for (const id of COPILOT_REGISTRATION_IDS) {
    if (COPILOT_REGISTRATION_SOURCE_TABS[id] === sourceTab) return id;
  }
  return undefined;
}

/** The deployment-layer var (wrangler vars): entries `<registration>:<channel>=on|off`. */
export const COPILOT_CHANNELS_ENV = "COPILOT_CHANNELS";

/** The named refusal code for a turn on a switched-off channel. */
export const COPILOT_CHANNEL_DISABLED = "COPILOT_CHANNEL_DISABLED";

/** The per-login stored-settings key for one registration's channel decisions. */
export function copilotChannelsSettingKey(
  registrationId: CopilotRegistrationId,
): string {
  return `copilot_channels:${registrationId}`;
}

/**
 * Phase 5 (#6983) — the switch source vocabulary is the ONE
 * registry vocabulary (`AgentConfigSource`); no parallel union.
 * These entries have no carriers layer, so run/session/user
 * never decide here, but the type stays the registry's own.
 */
export type CopilotChannelSwitchSource = AgentConfigSource;

export interface CopilotChannelResolution {
  registrationId: CopilotRegistrationId;
  channel: CapabilityChannelId;
  /** The switch state (the class-level machinery composes separately). */
  enabled: boolean;
  /** Which layer decided: the login's stored setting, the deployment env, or the code default. */
  source: CopilotChannelSwitchSource;
  /** Malformed entries encountered while resolving — surfaced, never applied. */
  issues: string[];
}

/**
 * THE code-default layer: one named table holding every
 * (registration × channel) code default — today's effective
 * states (see the module header for the per-pair reasoning).
 * This table is the ONLY place a code default lives; the
 * resolver reads it and nothing else falls back ad hoc. It is
 * exported as the seam the per-agent configuration slice
 * (#3741) generalizes: a future defaults change is a table
 * edit here, never a new fallback at a call site.
 */
export const COPILOT_CHANNEL_DEFAULTS: Record<
  CopilotRegistrationId,
  Record<CapabilityChannelId, boolean>
> = {
  general: { chat: true, webhooks: false, email: false, slack: false, voice: false },
  options: { chat: true, webhooks: false, email: false, slack: false, voice: false },
  stock: { chat: true, webhooks: false, email: false, slack: false, voice: true },
  biz: { chat: true, webhooks: false, email: false, slack: false, voice: false },
};

function parseSwitchValue(token: string): boolean | null {
  const normalized = token.trim().toLowerCase();
  if (normalized === "on") return true;
  if (normalized === "off") return false;
  return null;
}

function isChannelId(value: string): value is CapabilityChannelId {
  return (CAPABILITY_CHANNELS as readonly string[]).includes(value);
}

/**
 * Parse the STORED form — entries `<channel>=on|off>` under one
 * registration's settings key. Unknown channels and unparseable
 * values decide nothing and are reported as issues.
 */
export function parseStoredCopilotChannelEntries(
  raw: string | null | undefined,
): {
  decisions: Partial<Record<CapabilityChannelId, boolean>>;
  issues: string[];
} {
  const decisions: Partial<Record<CapabilityChannelId, boolean>> = {};
  const issues: string[] = [];
  if (typeof raw !== "string") return { decisions, issues };
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf("=");
    const channel = eq > 0 ? trimmed.slice(0, eq).trim().toLowerCase() : "";
    const value = eq > 0 ? parseSwitchValue(trimmed.slice(eq + 1)) : null;
    if (!isChannelId(channel) || value === null) {
      issues.push(
        `copilot channel setting: malformed entry "${trimmed}" (expected "<channel>=on|off")`,
      );
      continue;
    }
    decisions[channel] = value;
  }
  return { decisions, issues };
}

/**
 * Parse the ENV form — entries `<registration>:<channel>=on|off>`
 * in the single COPILOT_CHANNELS var. Keys are
 * `${registration}:${channel}`. Malformed entries decide nothing
 * and are reported as issues.
 */
export function parseEnvCopilotChannelEntries(
  raw: string | null | undefined,
): { decisions: Map<string, boolean>; issues: string[] } {
  const decisions = new Map<string, boolean>();
  const issues: string[] = [];
  if (typeof raw !== "string") return { decisions, issues };
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.lastIndexOf("=");
    const lhs = eq > 0 ? trimmed.slice(0, eq).trim() : "";
    const value = eq > 0 ? parseSwitchValue(trimmed.slice(eq + 1)) : null;
    const sep = lhs.indexOf(":");
    const registration = sep > 0 ? lhs.slice(0, sep).trim().toLowerCase() : "";
    const channel = sep > 0 ? lhs.slice(sep + 1).trim().toLowerCase() : "";
    if (!isCopilotRegistrationId(registration) || !isChannelId(channel) || value === null) {
      issues.push(
        `${COPILOT_CHANNELS_ENV}: malformed entry "${trimmed}" (expected "<registration>:<channel>=on|off")`,
      );
      continue;
    }
    decisions.set(`${registration}:${channel}`, value);
  }
  return { decisions, issues };
}

/** Serialize stored decisions in canonical channel order (`voice=off,slack=on`). */
export function serializeStoredCopilotChannelEntries(
  decisions: Partial<Record<CapabilityChannelId, boolean>>,
): string {
  return CAPABILITY_CHANNELS.filter((channel) => decisions[channel] !== undefined)
    .map((channel) => `${channel}=${decisions[channel] ? "on" : "off"}`)
    .join(",");
}

/**
 * Issue #3741 — the channel switches are entries of the ONE
 * resolver (src/services/agentConfigResolver.ts): one entry per
 * channel, keyed by registration. The layers are this module's
 * own parsers and defaults table — the generalization changes
 * WHO walks the chain, never what a layer decides: stored
 * (the login's `copilot_channels:<registration>` map) > env
 * (COPILOT_CHANNELS) > the code defaults above. A tenant write
 * through the resolver's write door merges into the stored map
 * — a channel write never erases a decision it did not name
 * (the control route's merge discipline, kept).
 */
for (const channel of CAPABILITY_CHANNELS) {
  registerAgentConfigEntry<boolean>({
    id: `channel:${channel}`,
    storedBackend: "d1",
    layers: ["stored", "env"],
    storedKeys: (identity) =>
      isCopilotRegistrationId(identity.registrationId)
        ? [copilotChannelsSettingKey(identity.registrationId)]
        : [],
    parseStored: (raw) => {
      const { decisions, issues } = parseStoredCopilotChannelEntries(raw);
      const decision = decisions[channel];
      return {
        parse:
          decision !== undefined
            ? { kind: "decision", value: decision }
            : { kind: "absent" },
        issues,
      };
    },
    envVar: COPILOT_CHANNELS_ENV,
    parseEnv: (raw, identity) => {
      const { decisions, issues } = parseEnvCopilotChannelEntries(
        typeof raw === "string" ? raw : undefined,
      );
      const decision = decisions.get(`${identity.registrationId}:${channel}`);
      return {
        parse:
          decision !== undefined
            ? { kind: "decision", value: decision }
            : { kind: "absent" },
        issues,
      };
    },
    codeDefault: (identity) =>
      isCopilotRegistrationId(identity.registrationId)
        ? COPILOT_CHANNEL_DEFAULTS[identity.registrationId][channel]
        : false,
    formatValue: (value) => (value ? "on" : "off"),
    parseWriteValue: (raw) => {
      const normalized = raw.trim().toLowerCase();
      return normalized === "on" ? true : normalized === "off" ? false : undefined;
    },
    valueDomain: '"on" or "off"',
    writeStoredKey: (identity) =>
      isCopilotRegistrationId(identity.registrationId)
        ? copilotChannelsSettingKey(identity.registrationId)
        : null,
    mergeStoredWrite: (existingRaw, value) => {
      const { decisions } = parseStoredCopilotChannelEntries(existingRaw);
      return serializeStoredCopilotChannelEntries({
        ...decisions,
        [channel]: value,
      });
    },
  });
}

/**
 * Resolve one (registration × channel) switch: the login's stored
 * decision wins, then the deployment env, then the code default.
 * Never throws; malformed config is reported in `issues`.
 * (#3741: delegated to the one resolver — the `channel:<id>`
 * entry above; this function's result shape is unchanged.)
 */
export async function resolveCopilotChannel(deps: {
  registrationId: CopilotRegistrationId;
  channel: CapabilityChannelId;
  /** The hosting instance's settings reader (absent ⇒ no stored layer). */
  readSettingRaw?: (key: string) => string | null | Promise<string | null>;
  /** The deployment env (absent ⇒ no env layer). */
  env?: Env | Record<string, unknown> | null;
}): Promise<CopilotChannelResolution> {
  const { registrationId, channel } = deps;
  const resolved = await resolveAgentConfigAsync(
    `channel:${channel}`,
    { registrationId },
    { readSettingRawAsync: async (key) => (await deps.readSettingRaw?.(key)) ?? null, env: deps.env },
  );
  return {
    registrationId,
    channel,
    enabled: resolved.value as boolean,
    source: resolved.source as CopilotChannelSwitchSource,
    issues: resolved.issues,
  };
}

/** Resolve every channel switch for one registration. */
export async function resolveCopilotChannels(deps: {
  registrationId: CopilotRegistrationId;
  readSettingRaw?: (key: string) => string | null | Promise<string | null>;
  env?: Env | Record<string, unknown> | null;
}): Promise<Record<CapabilityChannelId, CopilotChannelResolution>> {
  const out = {} as Record<CapabilityChannelId, CopilotChannelResolution>;
  for (const channel of CAPABILITY_CHANNELS) {
    out[channel] = await resolveCopilotChannel({ ...deps, channel });
  }
  return out;
}

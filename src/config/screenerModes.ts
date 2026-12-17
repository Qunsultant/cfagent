/**
 * Issue #2530 — ONE runtime config switch for the screener
 * workflow's non-deterministic mode, in the CHAT_NLQ_MODE
 * (#2488) / NLQ_MODE (#1722) pattern.
 *
 * Owner direction (2026-10-31): screener workflows exist as
 * BOTH deterministic and non-deterministic. The settled §8
 * doctrine confines non-determinism to a closed list and
 * rules that prompt output crosses into execution only as a
 * validated proposal — so the non-deterministic mode is an
 * interpretation step at the head of the parent workflow run
 * (design option (a), recorded on #2530): a prompt proposes
 * screen criteria as a DATA artifact, a deterministic
 * validator gates it, and the existing deterministic
 * pipeline executes it. Execution and replay stay
 * deterministic in both modes.
 *
 * Switch (Worker env var, non-secret, owner-set; this slice
 * sets NO production value — the built-in default IS the
 * shipped state):
 *   SCREENER_ND_MODE
 * Values: "on" | "off" (case-insensitive, surrounding
 * whitespace ignored). Built-in default: "off" — no seam may
 * start a non-deterministic screen run, and a workflow
 * command carrying the mode is refused at the workflow
 * boundary.
 *
 * What the switch governs (the AVAILABILITY of the ND mode,
 * never a run's mode by itself — a run's mode is the explicit
 * per-command `screenMode` selection, validated by
 * assertWorkflowJobCommand):
 * - "off": seams refuse ND requests before any start;
 *   tryStartScreenerWorkflow throws for an ND command instead
 *   of taking its null-fallback (no silent downgrade to a
 *   synchronous deterministic screen); the parent flow
 *   refuses an ND command whose deps report the gate closed.
 * - "on": ND runs are admissible; each still requires an
 *   explicit screenMode + screenIntent on its command, a
 *   journaled interpretation step, deterministic validation,
 *   and the mas_events audit record before any shard runs.
 *
 * Fail-closed: an unrecognized value resolves to "off" with
 * invalid=true — it never enables the mode. Callers must log
 * + audit `screener_nd.config_error` on invalid.
 *
 * The production flag flip (setting SCREENER_ND_MODE=on) is
 * an owner action gated on CISO review of the
 * prompt-injection surface (#2530 acceptance item 4); it is
 * NOT part of the slice that introduces this switch.
 */

import {
  normalizeSwitchString,
  type BooleanMode,
  type ResolvedSwitch,
} from "./modeSwitch";
import {
  registerAgentConfigEntry,
  resolveAgentConfig, resolveAgentConfigAsync,
  type AgentConfigResolution,
  type AgentConfigSource,
} from "../services/agentConfigResolver";

/** The switch's Worker env var name. */
export const SCREENER_ND_MODE_SWITCH = "SCREENER_ND_MODE" as const;

/**
 * The capability identity the ND gate governs (#5828): the
 * screener workflow's owning capability, SupraRes — the identity
 * scope the one resolver keys this choice by (#3741). The retired
 * agent class name no longer scopes config; the stored key is
 * per-capability (`screener_nd_mode:SupraRes`, bare key fallback).
 */
export const SCREENER_ND_CAPABILITY_IDENTITY = "SupraRes" as const;

/**
 * @deprecated #5828 — superseded by SCREENER_ND_CAPABILITY_IDENTITY in this file; the gate is scoped by capability identity,
 * not agent class. Kept as an alias so existing hosts keep
 * compiling; new code uses SCREENER_ND_CAPABILITY_IDENTITY.
 */
export const SCREENER_ND_AGENT_CLASS = SCREENER_ND_CAPABILITY_IDENTITY;

/**
 * Issue #3741 — the gate's STORED layer (the tenant layer of
 * the one resolver): mas_settings keys, most granular first —
 * `screener_nd_mode:<capability>` (#5828; was per-class), then
 * the bare tenant key. Hosts
 * that supply a settings reader resolve through it; the
 * env-only hosts (the workflow seams) are unchanged.
 */
export const SCREENER_ND_MODE_SETTING_KEY = "screener_nd_mode" as const;

export function screenerNdModeSettingKey(capabilityIdentity: string): string {
  return `${SCREENER_ND_MODE_SETTING_KEY}:${capabilityIdentity}`;
}

/** The gate's two states, as the one resolver's value domain. */
export type ScreenerNdMode = BooleanMode;

function normalizeScreenerNdValue(raw: unknown): ScreenerNdMode | "invalid" | null {
  return normalizeSwitchString(raw, ["on", "off"]) as ScreenerNdMode | "invalid" | null;
}

/**
 * Issue #3741 — the screener mode choice is an entry of the
 * ONE resolver (src/services/agentConfigResolver.ts), resolved
 * per capability identity: stored (`screener_nd_mode:<capability>`, then
 * the bare key) > runtime (no production supplier yet) > env
 * (SCREENER_ND_MODE, the deployment default; a file-backed
 * value reports source "file") > built-in "off". The env layer
 * keeps this switch's fail-closed posture exactly: an
 * unrecognized value resolves to "off" with invalid=true — it
 * never enables the mode. The per-run selection (the command's
 * explicit screenMode) and the replay rules are not this gate's
 * and are untouched.
 */
registerAgentConfigEntry<ScreenerNdMode>({
  id: "screenerNdMode",
  layers: ["carriers", "stored", "runtime", "env"],
  storedKeys: (identity) => {
    const keys: string[] = [];
    if (identity.className) keys.push(screenerNdModeSettingKey(identity.className));
    // #5828 legacy stored key: settings written under the retired
    // agent class name keep serving until rewritten per-capability.
    keys.push(screenerNdModeSettingKey("ScreenerAgent"));
    keys.push(SCREENER_ND_MODE_SETTING_KEY);
    return [...new Set(keys)];
  },
  parseStored: (raw) => {
    if (typeof raw !== "string" || !raw.trim()) return { parse: { kind: "absent" }, issues: [] };
    const normalized = normalizeScreenerNdValue(raw);
    if (normalized === null || normalized === "invalid") {
      return {
        parse: { kind: "absent" },
        issues: [
          `screener ND mode setting: malformed value "${raw.trim()}" (expected "on" or "off")`,
        ],
      };
    }
    return { parse: { kind: "decision", value: normalized }, issues: [] };
  },
  envVar: SCREENER_ND_MODE_SWITCH,
  parseEnv: (raw) => {
    const normalized = normalizeScreenerNdValue(raw);
    if (normalized === null) return { parse: { kind: "absent" }, issues: [] };
    if (normalized === "invalid") {
      return {
        parse: { kind: "invalid", raw: typeof raw === "string" ? raw : undefined },
        issues: [],
      };
    }
    return {
      parse: {
        kind: "decision",
        value: normalized,
        raw: typeof raw === "string" ? raw : undefined,
      },
      issues: [],
    };
  },
  envInvalid: "fail-closed",
  failClosedValue: () => "off",
  codeDefault: () => "off",
  formatValue: (value) => value,
  parseWriteValue: (raw) => {
    const normalized = normalizeScreenerNdValue(raw);
    return normalized === "on" || normalized === "off" ? normalized : undefined;
  },
  valueDomain: '"on" or "off"',
  writeStoredKey: (identity) =>
    identity.className
      ? screenerNdModeSettingKey(identity.className)
      : SCREENER_ND_MODE_SETTING_KEY,
});

/** Audit event emitted when a switch value fails closed. */
export function screenerNdConfigErrorEvent(): string {
  return "screener_nd.config_error";
}

/**
 * The gate's public shape: `enabled` is the value field (the
 * generic switch's TField), `source` names the deciding layer.
 */
export type ResolvedScreenerNdGate = ResolvedSwitch<boolean, AgentConfigSource, "enabled">;

/** Map the one resolver's result onto this gate's public shape. */
function toResolvedScreenerNdGate(resolved: AgentConfigResolution): ResolvedScreenerNdGate {
  return {
    enabled: resolved.value === "on",
    invalid: resolved.invalid ?? false,
    raw: resolved.raw,
    source: resolved.source,
  };
}

/**
 * Resolves the gate from one env value. Unset → the file value
 * (Phase 3, #6550: defaults.screenerNdMode, "on" in production);
 * blank (null/""/whitespace) → off (the built-in default);
 * "on" → enabled; "off" → off; any other non-blank value → off
 * with invalid=true.
 * (#3741: delegated to the one resolver — the `screenerNdMode`
 * entry above, env layer only; this shape is unchanged.)
 */
export function resolveScreenerNdGate(envValue: unknown): ResolvedScreenerNdGate {
  return toResolvedScreenerNdGate(
    resolveAgentConfig(
      "screenerNdMode",
      { className: SCREENER_ND_CAPABILITY_IDENTITY },
      { env: { [SCREENER_ND_MODE_SWITCH]: envValue } },
    ),
  );
}

/**
 * Issue #3741 — the gate's FULL resolution through the one
 * resolver, for hosts that can supply the stored layer (a
 * settings reader) and want the named source: stored > runtime >
 * env > built-in off, per capability identity. The env-only seams keep
 * using resolveScreenerNdGate, whose behavior is unchanged.
 */
export async function resolveScreenerNdGateResolved(deps: {
  env?: unknown;
  readSettingRaw?: (key: string) => string | null | Promise<string | null>;
  className?: string;
}): Promise<AgentConfigResolution> {
  return await resolveAgentConfigAsync(
    "screenerNdMode",
    { className: deps.className ?? SCREENER_ND_CAPABILITY_IDENTITY },
    {
      env: (deps.env ?? undefined) as Record<string, unknown> | undefined,
      readSettingRaw: deps.readSettingRaw ? async (k: string) => (await deps.readSettingRaw!(k)) ?? undefined : undefined,
    },
  );
}

/** The gate's public shape plus the one resolver's named source. */
export interface ResolvedScreenerNdGateForHost extends ResolvedScreenerNdGate {
  /** The layer that decided: "stored" | "runtime" | "env" | "file" | "builtin" | "pin". */
  source: AgentConfigResolution["source"];
}

/**
 * Issue #3922 — the gate resolution for a production host: the
 * full layered entry when the host supplies a settings reader
 * (stored > runtime > env > built-in off, source named), and
 * exactly the env-only resolution when it does not — the
 * resolver skips the stored layer without a reader, so a reader
 * that finds no stored value resolves byte-identically to
 * resolveScreenerNdGate. Hosts wire their per-login reader
 * through this one helper so every seam reads the gate the same
 * way.
 */
export async function resolveScreenerNdGateForHost(deps: {
  env?: unknown;
  readSettingRaw?: (key: string) => string | null | Promise<string | null>;
  className?: string;
}): Promise<ResolvedScreenerNdGateForHost> {
  const resolved = await resolveScreenerNdGateResolved(deps);
  return { ...toResolvedScreenerNdGate(resolved), source: resolved.source };
}

export function resolveScreenerNdGateForHostSync(deps: { env?: unknown; readSettingRaw?: (key: string) => string | null; className?: string }): ResolvedScreenerNdGateForHost { const resolved = resolveAgentConfig("screenerNdMode", { className: deps.className ?? SCREENER_ND_CAPABILITY_IDENTITY }, { env: (deps.env ?? undefined) as Record<string, unknown> | undefined, readSettingRaw: deps.readSettingRaw ? (k: string) => deps.readSettingRaw!(k) ?? undefined : undefined }); return { ...toResolvedScreenerNdGate(resolved), source: resolved.source }; }

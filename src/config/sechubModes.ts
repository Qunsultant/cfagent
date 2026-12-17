/**
 * SecHub consumption mode (#7781): how SupraHub consumes the
 * security capability — `in-process` (the doors dispatch inside
 * the SupraHub Worker, the default) or `standalone` (the same
 * doors served by the independently deployable SecHub service,
 * consumed over its API through the client port in
 * `src/supra/suprasec/doors/sechubClient.ts`).
 *
 * Never either/or: both paths stay, behind this one switch.
 * Resolution: env SECHUB_MODE wins over the file default
 * (`defaults.sechub` in environment.config.json); unset resolves
 * in-process. An unrecognized winning value fails closed to
 * standalone — never silently local — and the client port then
 * refuses 503 until base URL + internal token are configured.
 * The switch is server-controlled only (env/file), never request
 * input: a caller must not select its own enforcement path.
 */
import environmentConfig from "./environment.config.json";
import {
  normalizeSwitchString,
  resolveSwitchWalk,
  type ResolvedSwitch,
} from "./modeSwitch";
import type { OtelResolutionSource } from "./otelModes";

export type SechubMode = "in-process" | "standalone";
export type ResolvedSechubMode = ResolvedSwitch<
  SechubMode,
  OtelResolutionSource
>;

export interface SechubFileConfig {
  mode?: string;
  baseUrl?: string;
  timeoutMs?: number;
}

/** The file default: `defaults.sechub` in environment.config.json. */
export function sechubFileConfig(): SechubFileConfig {
  const defaults = (
    environmentConfig as { defaults?: { sechub?: SechubFileConfig } }
  ).defaults;
  return defaults?.sechub ?? {};
}

export function resolveSechubMode(
  env: { SECHUB_MODE?: string },
  fileMode?: string,
): ResolvedSechubMode {
  const r = resolveSwitchWalk<SechubMode>(
    { env: env.SECHUB_MODE, file: fileMode ?? sechubFileConfig().mode },
    (raw) =>
      normalizeSwitchString(raw, ["in-process", "standalone"]) as
        | SechubMode
        | "invalid"
        | null,
    "in-process",
  );
  return r.invalid ? { ...r, mode: "standalone" } : r;
}

export interface SechubConfig {
  mode: SechubMode;
  invalid: boolean;
  baseUrl?: string;
  internalToken?: string;
  timeoutMs: number;
}

export function sechubConfig(
  env: Record<string, string | undefined>,
  file?: SechubFileConfig,
): SechubConfig {
  const fileCfg = file ?? sechubFileConfig();
  const r = resolveSechubMode(env, fileCfg.mode);
  return {
    mode: r.mode,
    invalid: r.invalid,
    baseUrl: env.SECHUB_BASE_URL?.trim() || fileCfg.baseUrl,
    internalToken: env.SECHUB_INTERNAL_TOKEN?.trim() || undefined,
    timeoutMs:
      Number(env.SECHUB_TIMEOUT_MS) > 0
        ? Number(env.SECHUB_TIMEOUT_MS)
        : (fileCfg.timeoutMs ?? 10000),
  };
}

/**
 * Standalone without a usable base URL + internal token is
 * unconfigured: the client port refuses (503), never falls back
 * to in-process doors.
 */
export function sechubUnconfigured(c: SechubConfig): boolean {
  if (c.mode !== "standalone") return false;
  try {
    return !c.baseUrl || !c.internalToken || !new URL(c.baseUrl);
  } catch {
    return true;
  }
}

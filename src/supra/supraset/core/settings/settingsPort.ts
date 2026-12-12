/**
 * #7577 (Thin Orchestrator slice 3, #7456) — SupraSet settings port.
 * One responsibility: D1 settings access + login scoping + key policy.
 *
 * The D1 mas_settings table has no login column (the #7481 lesson), so
 * per-login keys are stored login-prefixed (`login:<login>:<key>` —
 * option b; a dedicated per-login table needs drizzle-kit generate
 * from a real checkout, unavailable on the connector route, and
 * hand-written migrations are forbidden). The port enforces the
 * prefix: a bare per-login key is never written.
 *
 * Key policy: the adaptation kill switch is NOT writable through the
 * generic port — only setGovernedHaltD1 (suprasec) writes it (the
 * kill-switch verification pin). A generic write of that key is
 * refused with a named error, never stored.
 *
 * Read contract (carried from the DO readSettingRaw): a failed read
 * returns null and logs loudly — callers keep their documented
 * defaults (HITL ON, chat mode HITL). A failed WRITE throws — a
 * setting the operator believed was stored must never be silently
 * lost.
 */
import { ADAPTATION_KILL_SWITCH_KEY } from "../../../../services/adaptationAudit";
import {
  resolveSettingsD1,
  type AsyncSettingsPort,
} from "../../../../data/d1RetentionAdapters";
import {
  LoginIdSchema,
  scopedSettingsKey,
} from "../../config/settingsSchemas";
import { createStructuredLogger } from "../../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../../observability/createObservabilityPorts";

export type { AsyncSettingsPort };

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/supraset/settingsPort",
});

/** Resolve the global D1 settings port, or null when AGENT_DB is unbound. */
export function resolveSupraSetSettings(
  env: { AGENT_DB?: unknown } | null | undefined,
): AsyncSettingsPort | null {
  return resolveSettingsD1(env);
}

/** The login a scoped port is bound to (validated, GitHub-login shape). */
export function assertLoginId(login: string): string {
  const parsed = LoginIdSchema.safeParse(login);
  if (!parsed.success) {
    throw new Error(
      `settings_login_invalid: login ${JSON.stringify(login)} is not a valid scoped login`,
    );
  }
  return parsed.data;
}

/**
 * A port scoped to one login: every key is stored login-prefixed, so
 * two logins can never collide in the shared D1 mas_settings table.
 * The scope is enforced here, not by callers.
 */
export function loginSettingsPort(
  port: AsyncSettingsPort,
  login: string,
): AsyncSettingsPort {
  const owner = assertLoginId(login);
  return {
    get: (key: string) => port.get(scopedSettingsKey(owner, key)),
    set: (key: string, value: string) =>
      port.set(scopedSettingsKey(owner, key), value),
    has: (key: string) => port.has(scopedSettingsKey(owner, key)),
    delete: (key: string) => port.delete(scopedSettingsKey(owner, key)),
  };
}

/**
 * Fail-soft read for one key: absent OR unreadable reads as null
 * (the old readSettingRaw contract), logged loudly on error — never
 * a silent half-read, never a throw into a chat turn or cycle.
 */
export async function readManagedSetting(
  port: AsyncSettingsPort,
  key: string,
): Promise<string | null> {
  try {
    return await port.get(key);
  } catch (err) {
    structuredLog.warn("supraset.settings_read_failed", {
      message: "[SupraSet] D1 settings read failed; reading as absent:",
      key,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

/** Fail-soft read for one login-scoped key (same contract). */
export async function readLoginSetting(
  port: AsyncSettingsPort,
  login: string,
  key: string,
): Promise<string | null> {
  return readManagedSetting(loginSettingsPort(port, login), key);
}

/** Refuse the kill-switch key through the generic port (named error). */
export function assertWritableSettingKey(key: string): void {
  if (key === ADAPTATION_KILL_SWITCH_KEY) {
    throw new Error(
      "settings_key_forbidden: adaptation.killSwitch is writable only through setGovernedHaltD1 (suprasec) — never through the generic settings port",
    );
  }
}

/** Write one global key (refuses the kill-switch key; throws on failure). */
export async function writeManagedSetting(
  port: AsyncSettingsPort,
  key: string,
  value: string,
): Promise<void> {
  assertWritableSettingKey(key);
  await port.set(key, value);
}

/** Write one login-scoped key (same refusal + prefixing). */
export async function writeLoginSetting(
  port: AsyncSettingsPort,
  login: string,
  key: string,
  value: string,
): Promise<void> {
  assertWritableSettingKey(key);
  await loginSettingsPort(port, login).set(key, value);
}

/**
 * SupraSet startup-gate family (#7882): operator switch for the
 * SupraFlo startup jobs (migration+seeding). Global scope — one
 * platform switch, managed in Platform Admin (Engine Tuning),
 * read at startup before jobs run. Precedence: SupraSet setting >
 * STARTUP_GATE_ENABLED env > environment.config.json default.
 * Disabling proves the app serves without startup jobs; readiness
 * then reports state "disabled", never triggers a job.
 */
export const STARTUP_GATE_SETTING_KEYS: ReadonlyArray<string> = [
  "startupGate.enabled",
];
export const STARTUP_GATE_SETTING_DEFAULTS: Record<string, string> = {
  "startupGate.enabled": "1",
};
export function validateStartupGateSetting(key: string, value: string): string | null {
  if (!STARTUP_GATE_SETTING_KEYS.includes(key)) {
    return `unknown startupGate setting: ${key}`;
  }
  if (!["0", "1", "true", "false"].includes(value.trim().toLowerCase())) {
    return `startupGate.enabled must be 0 or 1, got: ${value}`;
  }
  return null;
}
export function parseStartupGateEnabled(value: string | undefined): boolean | null {
  if (value === undefined) return null;
  const v = value.trim().toLowerCase();
  if (["1", "true"].includes(v)) return true;
  if (["0", "false"].includes(v)) return false;
  return null;
}

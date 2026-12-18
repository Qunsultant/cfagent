/**
 * Issue #7949 — the one APP_BASE_URL resolution (SupraSet/config
 * home per AOP gate #2363). Callers pass their env-shaped record;
 * no direct env reads outside src/config/.
 */
export function resolveAppBaseUrl(
  bindings: object | null | undefined,
): string | undefined {
  const value = (bindings as Record<string, unknown> | null | undefined)?.APP_BASE_URL;
  return typeof value === "string" && value ? value : undefined;
}

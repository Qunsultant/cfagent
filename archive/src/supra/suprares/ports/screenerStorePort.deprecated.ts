/**
 * @deprecated Superseded by the SupraRes screener service preset store seam (src/supra/suprares/core/screenerPresetService.ts, D1 only) (#7949 merge reconciliation,
 * 2026-12-18). Archived path-mirrored per gitops §22; zero callers
 * in src at archive time; never imported, never built.
 */
/**
 * Issue #7949 — screener store port.
 *
 * The one place screener gateway obtain their D1/R2 bindings:
 * gateway/handler code consumes this port, never direct
 * the AGENT_DB / REPORTS_BUCKET bindings reads. The adapter is the
 * composition root's binding read; everything downstream is
 * deterministic Worker + D1/R2 through the port.
 */
export interface ScreenerStorePort {
  /** D1 database handle (AGENT_DB), or undefined when unbound. */
  db: unknown;
  /** R2 bucket handle (REPORTS_BUCKET), or undefined when unbound. */
  bucket: unknown;
  /** The raw env record for config resolvers that take env shape. */
  env: Record<string, unknown>;
}

export function createScreenerStorePort(
  env: Record<string, unknown> | null | undefined,
): ScreenerStorePort {
  const record = env ?? {};
  return {
    db: record.AGENT_DB,
    bucket: record.REPORTS_BUCKET,
    env: record,
  };
}

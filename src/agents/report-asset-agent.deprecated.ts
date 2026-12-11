/**
 * Superseded by the SupraDoc engine (src/supra/supradoc/engine.ts,
 * generate.apply) for generation, the one SupraDoc fetch
 * (src/supra/supradoc/fetch.ts, R2-direct by key) for reads, and the D1
 * read projection (agentdb.reports.list) for canonical-asset listing.
 *
 * DEPRECATED — renamed per gitops §22 (#7214, decides #7153): this file is
 * frozen — no new features, no new consumers; deletion needs zero
 * consumers plus an owner decision plus a gate amendment. The
 * REPORT_ASSET_AGENT DO binding stays (separate sequenced decision).
 *
 * @deprecated Superseded by the SupraDoc engine + the one SupraDoc fetch
 * and the D1 read projection.
 */

/**
 * Inert retired helpers (#7214).
 *
 * Nothing in production imports this file. The bound class name is
 * served only by the inert tombstone in
 * src/agents/reportAssetAgentTombstone.ts so the existing binding
 * resolves; every helper here throws the coded deprecation error
 * without touching storage, R2, D1, the generation pipeline, the
 * network, or a logger.
 */

const DEPRECATED_MESSAGE =
  "REPORT_ASSET_AGENT_DEPRECATED: ReportAssetAgent is retired; use the SupraDoc engine for generation, the one SupraDoc fetch for reads, and the D1 read projection for listing.";

function deprecated(): never {
  throw new Error(DEPRECATED_MESSAGE);
}

/** Frozen report-family vocabulary; live types live in the SupraDoc seam. */
export type AssetType = "research" | "screener" | "options" | "opportunity-hunt";

/** Frozen request shape; live types live in the SupraDoc seam. */
export interface AssetRequest {
  type: AssetType;
  data: unknown;
  key?: string;
  fileName?: string;
  userLogin?: string;
  pdfOptions?: unknown;
}

/** Frozen result shape; live types live in the SupraDoc seam. */
export interface AssetResult {
  key: string;
  fileName: string;
}

/** Frozen metadata shape; live types live in the SupraDoc seam. */
export interface ReportAssetMeta {
  key: string;
  fileName: string;
  storedAt: string;
}

/** @deprecated Superseded by the SupraDoc seam; always throws. */
export function reportAssetAgentName(_userLogin?: string): never {
  return deprecated();
}

/** @deprecated Superseded by the SupraDoc engine; always throws. */
export async function generatePdfAsset(
  _env: unknown,
  _userLogin: string | undefined,
  _request: AssetRequest,
): Promise<never> {
  return deprecated();
}

/** @deprecated Superseded by the SupraDoc engine; always throws. */
export async function generatePdfAssetWithBytes(
  _env: unknown,
  _userLogin: string | undefined,
  _request: AssetRequest,
): Promise<never> {
  return deprecated();
}

/** @deprecated Superseded by the one SupraDoc fetch; always throws. */
export async function getPdfAsset(
  _env: unknown,
  _userLogin: string | undefined,
  _key: string,
): Promise<never> {
  return deprecated();
}

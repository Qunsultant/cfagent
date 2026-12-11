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
 * Inert retired dispatch (#7214).
 *
 * Nothing in production imports this file. The live dispatch is
 * src/a2a/reportAssetDispatch.ts over the SupraDoc report-asset
 * seam. Every function here throws the coded deprecation error
 * without calling an executor, storage, R2, D1, the network, or a
 * logger.
 */

const DEPRECATED_MESSAGE =
  "REPORT_ASSET_AGENT_DEPRECATED: ReportAssetAgent is retired; use the SupraDoc engine for generation, the one SupraDoc fetch for reads, and the D1 read projection for listing.";

function deprecated(): never {
  throw new Error(DEPRECATED_MESSAGE);
}

/** Frozen operation vocabulary; the live dispatch owns the current set. */
export const REPORT_ASSET_A2A_OPERATIONS = [
  "report_asset.generate",
  "report_asset.get",
  "report_asset.list",
] as const;

export type ReportAssetA2AOperation = (typeof REPORT_ASSET_A2A_OPERATIONS)[number];

export interface ReportAssetA2ADataResult {
  ok: boolean;
  operation?: string;
  code?: string;
  errorToken?: string;
  correlationId: string;
  result?: unknown;
  error?: string;
}

export interface ReportAssetA2AOutcome {
  text: string;
  data: ReportAssetA2ADataResult;
}

/** @deprecated Superseded by src/a2a/reportAssetDispatch.ts; always throws. */
export async function dispatchReportAssetA2A(
  _body: unknown,
  _origin: string,
  _env: unknown,
  _deps?: unknown,
): Promise<never> {
  return deprecated();
}

/** @deprecated Superseded by src/a2a/reportAssetDispatch.ts; always throws. */
export function reportAssetA2AOutcome(
  _body: unknown,
  _origin: string,
  _data: ReportAssetA2ADataResult,
): never {
  return deprecated();
}

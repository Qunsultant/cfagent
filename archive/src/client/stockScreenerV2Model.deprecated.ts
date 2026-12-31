/**
 * @deprecated Superseded by src/client/EquityHub.tsx (#7838): its only consumer was the retired stock-screener-v2 pilot page.
 * Archived path-mirrored per gitops §22; zero callers.
 */
/**
 * Stock Screener v2 (#7788) — pure model helpers for the Fluent
 * pilot page. No fetching, no rendering: catalogue-to-gateway universe
 * mapping and defensive row parsing, unit-pinned in
 * tests/stock_screener_v2_7788.test.tsx.
 *
 * SupraReg catalogue universes are exactly the screen gateway universes
 * (#7838 reconciliation); catalogue ids are lowercase, gateway values
 * uppercase. Unknown ids refuse by name (null), never substituted.
 */
export const CATALOGUE_TO_SCREEN_GATEWAY_UNIVERSE: Readonly<
  Record<string, string | null>
> = {
  nasdaq100: "NASDAQ100",
  sp100: "SP100",
  sp500: "SP500",
  russell2000: "RUSSELL2000",
  etf: "ETF",
  lev_etf: "LEV_ETF",
  all: "ALL",
};

export function screenGatewayUniverse(catalogueUniverseId: string): string | null {
  return CATALOGUE_TO_SCREEN_GATEWAY_UNIVERSE[catalogueUniverseId] ?? null;
}

export interface OpportunityRow {
  symbol: string;
  companyName: string | null;
  signal: string | null;
  momentumScore: number | null;
  lastPrice: number | null;
  changePercent: number | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

/**
 * Opportunity rows from either gateway shape: the screen gateway answers
 * `{ opportunities: [...] }`; the screener-latest gateway wraps the run
 * record in `{ ok, result }`. A row without a symbol is dropped; a
 * missing field stays null (rendered as not reported, never zero).
 */
export function opportunitiesFromPayload(payload: unknown): OpportunityRow[] {
  const body = isRecord(payload) && isRecord(payload.result) ? payload.result : payload;
  if (!isRecord(body) || !Array.isArray(body.opportunities)) return [];
  const rows: OpportunityRow[] = [];
  for (const raw of body.opportunities) {
    if (!isRecord(raw)) continue;
    const symbol = asString(raw.symbol);
    if (!symbol) continue;
    rows.push({
      symbol,
      companyName: asString(raw.companyName),
      signal: asString(raw.signal),
      momentumScore: asNumber(raw.momentumScore),
      lastPrice: asNumber(raw.lastPrice),
      changePercent: asNumber(raw.changePercent),
    });
  }
  return rows;
}

export interface ScreenRunMeta {
  universe: string | null;
  provider: string | null;
  totalScanned: number | null;
  matchedCount: number | null;
  scannedAt: string | null;
}

export function screenRunMetaFromPayload(payload: unknown): ScreenRunMeta {
  const body = isRecord(payload) && isRecord(payload.result) ? payload.result : payload;
  if (!isRecord(body)) {
    return { universe: null, provider: null, totalScanned: null, matchedCount: null, scannedAt: null };
  }
  return {
    universe: asString(body.universe),
    provider: asString(body.provider),
    totalScanned: asNumber(body.totalScanned),
    matchedCount: asNumber(body.matchedCount),
    scannedAt: asString(body.scannedAt) ?? asString(body.timestamp),
  };
}

/**
 * Raw row records for the generated table (#7838 Slice 2): the gateway's
 * row schema is untyped today, so rows pass through untouched and the
 * generated section derives columns from the keys actually returned.
 */
export function rawRowsFromPayload(
  payload: unknown,
  key: string,
): Array<Record<string, unknown>> {
  const body = isRecord(payload) && isRecord(payload.result) ? payload.result : payload;
  if (!isRecord(body) || !Array.isArray(body[key])) return [];
  return body[key].filter(isRecord);
}

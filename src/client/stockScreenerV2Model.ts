/**
 * Stock Screener v2 (#7788) — pure model helpers for the Fluent
 * pilot page. No fetching, no rendering: catalogue-to-door universe
 * mapping and defensive row parsing, unit-pinned in
 * tests/stock_screener_v2_7788.test.tsx.
 *
 * Universe mismatch, handled explicitly: the SupraReg catalogue ids
 * are lowercase (nasdaq100 / sp500 / dow30) while the screen door
 * enum is NASDAQ100 | SP100 | SP500 | RUSSELL2000 | ETF | LEV_ETF |
 * ALL. dow30 has no door equivalent today, so it maps to null and
 * the page disables it with the reason shown — never silently
 * substituted with another universe.
 */
export const CATALOGUE_TO_SCREEN_DOOR_UNIVERSE: Readonly<
  Record<string, string | null>
> = {
  nasdaq100: "NASDAQ100",
  sp500: "SP500",
  dow30: null,
};

export function screenDoorUniverse(catalogueUniverseId: string): string | null {
  return CATALOGUE_TO_SCREEN_DOOR_UNIVERSE[catalogueUniverseId] ?? null;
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
 * Opportunity rows from either door shape: the screen door answers
 * `{ opportunities: [...] }`; the screener-latest door wraps the run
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

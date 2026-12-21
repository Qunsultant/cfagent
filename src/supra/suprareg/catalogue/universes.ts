/** Issue #7743 — catalogue: universe picker. Reconciled #7838: catalogue
 * universes are exactly the screener door universes (SupraReg governs);
 * Dow 30 is an index (catalogue/indexes.ts), not a screen universe.
 * Issue #8016: the one universe definition — the trading registry
 * (src/trading/universes.ts) derives its id/name/description table from
 * this list and keeps only selector logic; the server vocabulary
 * universe axis and the client pickers derive from here too. The
 * historical upper-case submitted spelling (NASDAQ100) is the case
 * fold of the id, never a second table. */
import { picker } from "./types";

export const UNIVERSES = [
  picker("universe", "nasdaq100", "Nasdaq-100", "Top 100 Nasdaq listings by market cap", "screenUniverse", 1),
  picker("universe", "sp100", "S&P 100", "Top 100 US listings by market cap (mega-cap)", "screenUniverse", 2),
  picker("universe", "sp500", "S&P 500", "Top 500 US listings by market cap", "screenUniverse", 3),
  picker("universe", "russell2000", "Russell 2000", "US small-caps: market-cap ranks 1001–3000", "screenUniverse", 4),
  picker("universe", "etf", "ETFs", "Exchange traded funds", "screenUniverse", 5),
  picker("universe", "lev_etf", "Leveraged ETFs", "2x/3x leveraged index, sector, and vol products", "screenUniverse", 6),
  picker("universe", "all", "All universes", "Auto-sharded into parallel per-universe runs", "screenUniverse", 7),
] as const;

export type UniverseSlug = (typeof UNIVERSES)[number]["id"];

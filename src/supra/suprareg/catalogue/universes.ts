/** Issue #7743 — catalogue: universe picker. Reconciled #7838: catalogue
 * universes are exactly the screener door universes (SupraReg governs);
 * Dow 30 is an index (catalogue/indexes.ts), not a screen universe. */
import { picker, type PickerEntry } from "./types";

export const UNIVERSES: readonly PickerEntry[] = [
  picker("universe", "nasdaq100", "Nasdaq-100", "Nasdaq-100 constituents.", "screenUniverse", 1),
  picker("universe", "sp100", "S&P 100", "S&P 100 constituents.", "screenUniverse", 2),
  picker("universe", "sp500", "S&P 500", "S&P 500 constituents.", "screenUniverse", 3),
  picker("universe", "russell2000", "Russell 2000", "Russell 2000 constituents.", "screenUniverse", 4),
  picker("universe", "etf", "ETFs", "Exchange-traded funds.", "screenUniverse", 5),
  picker("universe", "lev_etf", "Leveraged ETFs", "Leveraged index, sector, and vol products.", "screenUniverse", 6),
  picker("universe", "all", "All universes", "Auto-sharded into parallel per-universe runs.", "screenUniverse", 7),
];

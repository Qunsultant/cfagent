/** Issue #7743 — catalogue: universe picker. */
import { picker, type PickerEntry } from "./types";

export const UNIVERSES: readonly PickerEntry[] = [
  picker("universe", "nasdaq100", "Nasdaq-100", "Nasdaq-100 constituents.", "screenUniverse", 1),
  picker("universe", "sp500", "S&P 500", "S&P 500 constituents.", "screenUniverse", 2),
  picker("universe", "dow30", "Dow 30", "Dow Jones Industrial Average constituents.", "screenUniverse", 3),
];

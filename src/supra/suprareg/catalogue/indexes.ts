/** Issue #7743 — catalogue: index picker. */
import { picker, type PickerEntry } from "./types";

export const INDEXES: readonly PickerEntry[] = [
  picker("index", "nasdaq100", "Nasdaq-100", "Index definition.", "index", 1),
  picker("index", "sp500", "S&P 500", "Index definition.", "index", 2),
  picker("index", "dow30", "Dow 30", "Index definition.", "index", 3),
];

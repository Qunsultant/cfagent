/** Issue #7743 — catalogue: pattern picker. */
import { picker, type PickerEntry } from "./types";

export const PATTERNS: readonly PickerEntry[] = [
  picker("pattern", "stock-patterns", "Stock patterns", "Equity pattern catalogue (SupraRes assets).", "pattern", 1),
];

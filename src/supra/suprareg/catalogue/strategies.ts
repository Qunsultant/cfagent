/** Issue #7743 — catalogue: strategy picker. */
import { picker, type PickerEntry } from "./types";

export const STRATEGIES: readonly PickerEntry[] = [
  picker("strategy", "options-strategies", "Options strategies", "Options strategy catalogue (SupraRes assets).", "strategy", 1),
];

/** Issue #7743 — catalogue: horizon picker. */
import { picker, type PickerEntry } from "./types";

export const HORIZONS: readonly PickerEntry[] = [
  picker("horizon", "intraday", "intraday", "Trading horizon intraday.", "horizon", 1),
  picker("horizon", "day", "day", "Trading horizon day.", "horizon", 2),
  picker("horizon", "swing", "swing", "Trading horizon swing.", "horizon", 3),
  picker("horizon", "position", "position", "Trading horizon position.", "horizon", 4),
];

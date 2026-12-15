/** Issue #7743 — catalogue: session picker. */
import { picker, type PickerEntry } from "./types";

export const SESSIONS: readonly PickerEntry[] = [
  picker("session", "pre-market", "Pre-market", "Pre-market session.", "session", 1),
  picker("session", "regular", "Regular", "Regular trading session.", "session", 2),
  picker("session", "after-hours", "After-hours (EXTO)", "Extended-hours trading.", "session", 3),
  picker("session", "overnight", "Overnight 24h", "Round-the-clock session.", "session", 4),
];

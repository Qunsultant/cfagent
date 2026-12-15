/** Issue #7743 — catalogue: job picker. */
import { picker, type PickerEntry } from "./types";

export const JOBS: readonly PickerEntry[] = [
  picker("job", "feed-pull", "Feed pull", "Standalone feed job family.", "feed", 1),
  picker("job", "stock-screen", "Stock screen", "Stock screener job.", "screen", 2),
  picker("job", "options-screen", "Options screen", "Options screener job.", "screen", 3),
  picker("job", "goal-screen", "Goal screen", "Goal screen job.", "screen", 4),
  picker("job", "ooda-research", "OODA research", "Nightly OODA research job.", "research", 5),
  picker("job", "opportunity-hunt", "Opportunity Hunt", "Opportunity Hunt job.", "research", 6),
];

### Watchdog markers move off DO storage onto D1 (#7424)

- The schedule watchdog's first-seen map and the goal-firing markers
  now live in D1 (`schedule_watchdog_first_seen`,
  `goal_firing_markers`, schema file 0010) behind the
  `FirstSeenStore` / `GoalFiringMarkerStore` ports
  (`src/supra/supratik/core/goals.ts`, D1 factories
  `createFirstSeenStoreD1` / `createGoalFiringMarkerStoreD1`).
  The #7215 DO-backed factories stay deprecated in place behind
  the same ports; no call site uses them.
- `ScheduledAgent.runScheduleWatchdog`, the `onCron` goal-firing
  claim/release, and `scheduleWatchdogContext()` read/write the D1
  stores; the orchestrator sweep prefers the D1 store when passed
  and keeps the DO-backed `storage` path only as a deprecated
  fallback for legacy callers.
- New D1 tables start empty (no-copy rule). First-seen empty reads
  as "unseen" for one sweep (safe direction). A goal-firing marker
  in flight across the cutover lives only in the orphaned DO
  storage, so a second submitter after the cutover would not see
  it; the window is one firing's remaining run.
- Catalogue pin tests updated for version 11 (0010 watchdog
  markers): migration version arrays, fixture records, schema
  equality and recreate step counts.
- This cutover does not touch Operator Halt / kill-switch state.

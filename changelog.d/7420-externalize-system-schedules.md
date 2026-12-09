### Externalize system schedule definitions (#7420)

- The seven system schedules (six stored duties + the Options
  Market Screen baseline) are now defined in
  `config/system-schedules.json` and read by the one reader
  `src/config/systemSchedules.ts` (the #4253 precedent). Values
  move unchanged: same cadences, universes, callbacks, states.
- The reconcile seeds from config, plants the config state and
  cadence directly (nightly active/nightly), and enforces
  config: a duty removed from config (or enabled:false) has its
  live alarm cancelled and its row tombstoned, and returns when
  the entry returns.
- A panel-deleted system duty is tombstoned (deletedBy
  "operator") and never re-seeded; a panel-deleted baseline is
  suppressed by a stable per-user marker and never re-armed.
- The old literal sites survive only as derived aliases, marked
  @deprecated: `STRATEGY_SCAN_CRON`,
  `NIGHTLY_RESEARCH_INTERVAL_SECONDS`. No files deleted.
- Off-DO rule (2026-12-08): the config lives outside any DO and
  is read only from Worker/D1 code. The reconcile's definitions
  come only from config + the D1 store — no DO reads for
  definitions. Two DO seams remain, recorded as open decisions:
  SDK alarm arm/cancel/list lives on the DO (#7007; the
  dispatcher move is deferred) and the managed floor override
  reads DO mas_settings (needs a #7216/#7217-family store move).

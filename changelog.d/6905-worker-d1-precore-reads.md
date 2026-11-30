### Changed
- Move `readMergedLedgerRuns` (`/api/ledger/runs`, `/api/schedule/runs`) and `/api/schedules*` in `src/server/routes/trading.ts` from `ORCHESTRATOR_AGENT` / `SCHEDULED_AGENT` DO dispatch to Worker + D1 (`createJobRunRecordAdapter` and `handleCopilotSchedulesWorkerRoutes`) (#6905, Epic #6904).

### Added
- Added `tests/api_precore_d1_reads_6905.test.ts` verifying zero DO dispatch for `/api/schedules` and `/api/ledger/runs` (#6905, Epic #6904).

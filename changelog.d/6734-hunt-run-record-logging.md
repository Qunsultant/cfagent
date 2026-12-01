### Added

- Opportunity Hunt runs now write one run record and emit structured logs (#6734): the Worker route, the scheduled 07:00 run, and the deprecated DO route all record every run (success and failure) on the D1 run ledger with the counts, the rule references (null until the catalog lands), and the bars' asOf + staleness; the service emits `opportunity_hunt.run_started` / `run_finished` / `run_failed` through the structured-logger seam. Migration 0098 adds `rules_json`, `bars_as_of`, and `bars_stale` to `job_run_records`.

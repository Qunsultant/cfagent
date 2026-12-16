### Fixed

- Migration planner is schema-aware for ALTER ADD COLUMN: existing columns are skipped and the migration stamped applied, ending duplicate-column restart loops (parent_job_id / 0008).

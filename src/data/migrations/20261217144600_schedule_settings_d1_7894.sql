-- #7894 decision (b): schedule settings move to D1 unified schema.
-- No-copy rule: new table starts empty; DO mas_settings rows are not copied.
-- Schedule tasks already live in unified_schedules (0000_initial_schema).
CREATE TABLE IF NOT EXISTS unified_schedule_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

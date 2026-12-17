// #7894 decision (b): schedule settings in D1 unified schema.
// No-copy rule: unified_schedule_settings starts empty; DO mas_settings
// rows are not copied. Schedule tasks live in unified_schedules.
export interface D1ScheduleSettingsDb {
  prepare(query: string): {
    bind(...values: unknown[]): {
      first<T>(): Promise<T | null>;
      run(): Promise<unknown>;
    };
  };
}
export async function readScheduleSetting(db: D1ScheduleSettingsDb, key: string): Promise<string | null> {
  const row = await db.prepare("SELECT value FROM unified_schedule_settings WHERE key = ?").bind(key).first<{ value: string }>();
  return row?.value ?? null;
}
export async function writeScheduleSetting(db: D1ScheduleSettingsDb, key: string, value: string): Promise<void> {
  await db.prepare("INSERT INTO unified_schedule_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(key, value, new Date().toISOString()).run();
}

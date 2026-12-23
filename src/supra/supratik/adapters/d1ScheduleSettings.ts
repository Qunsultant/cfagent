// D1 schedule settings service (#7894 decision b): unified_schedule_settings
// in D1 via the DML catalogue, no DO settings table, no-copy empty start.
import { createDrizzleD1Db } from "../../../data/d1QueryLogger";
import { unifiedScheduleSettings } from "../../../data/drizzleSchema";
import { DML_CATALOGUE } from "../../../data/schemaComponent/dmlCatalogue";
import { executeDml } from "../../../data/schemaComponent/dmlExecutor";

export interface D1ScheduleSettingsDb {
  prepare(query: string): unknown;
}

function settingsDb(db: D1ScheduleSettingsDb) {
  return createDrizzleD1Db(db as never, { schema: { unifiedScheduleSettings } });
}

export async function readScheduleSetting(
  db: D1ScheduleSettingsDb,
  key: string,
): Promise<string | null> {
  const rows = await executeDml(DML_CATALOGUE, settingsDb(db), "dml.d1.unified_schedule_settings.read", { key });
  const row = Array.isArray(rows) ? rows[0] as { value?: string } | undefined : undefined;
  return row?.value ?? null;
}

export async function writeScheduleSetting(
  db: D1ScheduleSettingsDb,
  key: string,
  value: string,
): Promise<void> {
  await executeDml(DML_CATALOGUE, settingsDb(db), "dml.d1.unified_schedule_settings.upsert", {
    key,
    value,
    updatedAt: new Date().toISOString(),
  });
}

/** Every schedule setting as one snapshot map (Worker context preload). */
export async function readAllScheduleSettings(
  db: D1ScheduleSettingsDb,
): Promise<Map<string, string>> {
  const rows = await settingsDb(db).select().from(unifiedScheduleSettings);
  return new Map(rows.map((row) => [row.key, row.value]));
}

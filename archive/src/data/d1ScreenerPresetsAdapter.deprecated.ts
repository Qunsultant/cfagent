/** @deprecated superseded-by: src/supra/suprares/adapters/d1ScreenerPresetsAdapter.ts (#7665 residency slice 3; consumers import @supra/res; zero callers of this path). Archived path-mirrored, content preserved. */
/**
 * Issue #6883 (Epic #6853) — Data-layer D1 adapter for screener presets.
 * Uses Drizzle ORM (zero raw .prepare() or inline DDL).
 */
import { and, desc, eq, or } from "drizzle-orm";
import { sqliteTable, text } from "drizzle-orm/sqlite-core";
import { createDrizzleD1Db } from "./d1QueryLogger";
import type { ScreenerPresetRow } from "./orchestratorTablePorts";

const masScreenerPresetsTable = sqliteTable("mas_screener_presets", {
  id: text("id").primaryKey(),
  userLogin: text("user_login").notNull(),
  name: text("name").notNull(),
  assetClass: text("asset_class").notNull(),
  criteriaJson: text("criteria_json").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  scope: text("scope").notNull().default("user"),
  clonedFrom: text("cloned_from"),
});

export async function listD1ScreenerPresets(
  d1: D1Database,
  userLogin: string,
): Promise<ScreenerPresetRow[]> {
  try {
    const db = createDrizzleD1Db(d1 as never, {
      schema: { masScreenerPresets: masScreenerPresetsTable },
    });
    const rows = await db
      .select()
      .from(masScreenerPresetsTable)
      .where(
        or(
          eq(masScreenerPresetsTable.scope, "system"),
          eq(masScreenerPresetsTable.userLogin, userLogin),
        ),
      )
      .orderBy(desc(masScreenerPresetsTable.createdAt));
    return rows.map((r) => ({
      id: r.id,
      user_login: r.userLogin,
      name: r.name,
      asset_class: r.assetClass as "stocks" | "options",
      criteria_json: r.criteriaJson,
      created_at: r.createdAt,
      updated_at: r.updatedAt,
      scope: r.scope,
      cloned_from: r.clonedFrom,
    }));
  } catch {
    return [];
  }
}

export async function insertD1ScreenerPreset(
  d1: D1Database,
  row: ScreenerPresetRow,
): Promise<void> {
  const db = createDrizzleD1Db(d1 as never, {
    schema: { masScreenerPresets: masScreenerPresetsTable },
  });
  await db.insert(masScreenerPresetsTable).values({
    id: row.id,
    userLogin: row.user_login,
    name: row.name,
    assetClass: row.asset_class,
    criteriaJson: row.criteria_json,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    scope: row.scope ?? "user",
    clonedFrom: row.cloned_from ?? null,
  });
}

export async function deleteD1ScreenerPreset(
  d1: D1Database,
  id: string,
  userLogin: string,
): Promise<boolean> {
  const db = createDrizzleD1Db(d1 as never, {
    schema: { masScreenerPresets: masScreenerPresetsTable },
  });
  const deleted = await db
    .delete(masScreenerPresetsTable)
    .where(and(eq(masScreenerPresetsTable.id, id), eq(masScreenerPresetsTable.userLogin, userLogin), eq(masScreenerPresetsTable.scope, "user")))
    .returning({ id: masScreenerPresetsTable.id });
  return deleted.length > 0;
}

/** #7893/#8015: run-time resolution row from the ONE D1 ledger;
 * system-scope defaults resolve for every user, user rows only for
 * their owner (no existence oracle). */
export async function getD1ScreenerPresetResolutionRow(
  d1: D1Database,
  presetId: string,
  userLogin: string,
): Promise<{ asset_class: string; criteria_json: string } | null> {
  const db = createDrizzleD1Db(d1 as never, {
    schema: { masScreenerPresets: masScreenerPresetsTable },
  });
  const rows = await db
    .select({
      assetClass: masScreenerPresetsTable.assetClass,
      criteriaJson: masScreenerPresetsTable.criteriaJson,
    })
    .from(masScreenerPresetsTable)
    .where(
      and(
        eq(masScreenerPresetsTable.id, presetId),
        or(
          eq(masScreenerPresetsTable.scope, "system"),
          eq(masScreenerPresetsTable.userLogin, userLogin),
        ),
      ),
    )
    .limit(1);
  const row = rows[0];
  return row ? { asset_class: row.assetClass, criteria_json: row.criteriaJson } : null;
}

/**
 * Issue #8015 — seed the catalogue default presets as scope='system'
 * rows. Idempotent upsert by stable id: reseeding refreshes the
 * system row from the one catalogue definition and never touches
 * user clones. System rows carry user_login='system' (no owner).
 */
export async function seedSystemScreenerPresets(
  d1: D1Database,
  defaults: ReadonlyArray<{
    id: string;
    name: string;
    assetClass: "stocks" | "options";
    criteria: Record<string, unknown>;
  }>,
  now: string,
): Promise<void> {
  const db = createDrizzleD1Db(d1 as never, {
    schema: { masScreenerPresets: masScreenerPresetsTable },
  });
  for (const preset of defaults) {
    await db
      .insert(masScreenerPresetsTable)
      .values({
        id: preset.id,
        userLogin: "system",
        name: preset.name,
        assetClass: preset.assetClass,
        criteriaJson: JSON.stringify(preset.criteria),
        createdAt: now,
        updatedAt: now,
        scope: "system",
        clonedFrom: null,
      })
      .onConflictDoUpdate({
        target: masScreenerPresetsTable.id,
        set: {
          name: preset.name,
          assetClass: preset.assetClass,
          criteriaJson: JSON.stringify(preset.criteria),
          updatedAt: now,
          scope: "system",
        },
      });
  }
}

/**
 * Issue #7381 (#7379, #6803 DO-exit slice) — the privacy
 * preferences on D1 (migration 0117, table
 * `iaaa_privacy_preferences`).
 *
 * The preferences record a subject sets on the privacy routes
 * (`privacy:prefs:<internalUserId>`) lived on the SessionQuota
 * DO, reached through `sessionQuota(env)` in
 * `src/server/routes/privacy.ts`. It moves to D1 as a KvLike
 * over the new table, so the existing load/save shape
 * (`loadPrefs` / `savePrefs` in privacy.ts, the erasure
 * "session" leg) is unchanged — only its backing kv changes.
 * The columns carry the record the prefs store produces
 * (sale_sharing_opt_out, admt_opt_out) so the table is
 * queryable without parsing JSON; the KvLike translates
 * between the prefixed key and the `internal_user_id` primary
 * key, and between the JSON record and the columns.
 *
 * Operations stay caller-agnostic service-layer functions
 * per the SecurityAgent-ready rule — no SecurityAgent and
 * no MCP tools are built in this slice.
 *
 * Zero data migration: the table starts empty. Preferences
 * default (`{saleSharingOptOut: false, admtOptOut: false}`)
 * until the user re-sets them via UX; genesis is unaffected.
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { eq } from "drizzle-orm";
import { iaaaPrivacyPreferences } from "./drizzleSchema";
import type { KvLike } from "@supra/sec/ports/kvResilience";

/**
 * The key prefix for the privacy-preferences family. Defined
 * here (not in the route module) so the route module can
 * import this adapter without a circular import.
 */
export const PRIVACY_PREFS_KEY_PREFIX = "privacy:prefs:";

/** Drizzle D1 database object carrying the privacy preferences table. */
export type IaaaPrivacyPreferencesDb = DrizzleD1Database<{
  iaaaPrivacyPreferences: typeof iaaaPrivacyPreferences;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1PrivacyPreferencesDb(
  d1: D1Database,
): IaaaPrivacyPreferencesDb {
  return createDrizzleD1Db(d1, {
    schema: { iaaaPrivacyPreferences },
  });
}

/** Idempotent schema-ensure: applies migration 0117 if unapplied.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureIaaaPrivacyPreferencesSchema(
  db: IaaaPrivacyPreferencesDb,
): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

/** Row shape (Drizzle select). */
export type IaaaPrivacyPreferencesRow =
  typeof iaaaPrivacyPreferences.$inferSelect;

/**
 * The D1-backed KvLike for the privacy-preferences family.
 * Keys are the prefs keys (`privacy:prefs:<internalUserId>`);
 * values are the JSON prefs record the routes produce
 * (`{saleSharingOptOut, admtOptOut}`). The adapter translates
 * both ways so the table stays queryable by column.
 */
export class D1PrivacyPreferencesKv implements KvLike {
  private ensured: Promise<void> | null = null;

  constructor(protected readonly db: IaaaPrivacyPreferencesDb) {}

  private ensureSchema(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureIaaaPrivacyPreferencesSchema(this.db).then(
        () => undefined,
      );
    }
    return this.ensured;
  }

  private subjectOf(key: string): string | null {
    if (!key.startsWith(PRIVACY_PREFS_KEY_PREFIX)) return null;
    const subject = key.slice(PRIVACY_PREFS_KEY_PREFIX.length);
    return subject.length > 0 ? subject : null;
  }

  async get(key: string): Promise<string | null> {
    const subject = this.subjectOf(key);
    if (subject === null) return null;
    await this.ensureSchema();
    const rows = await this.db
      .select()
      .from(iaaaPrivacyPreferences)
      .where(eq(iaaaPrivacyPreferences.internalUserId, subject));
    const row = rows[0];
    if (!row) return null;
    return JSON.stringify({
      saleSharingOptOut: row.saleSharingOptOut === 1,
      admtOptOut: row.admtOptOut === 1,
    });
  }

  async put(key: string, value: string): Promise<void> {
    const subject = this.subjectOf(key);
    if (subject === null) {
      throw new Error(
        `D1PrivacyPreferencesKv: key "${key}" does not carry the ${PRIVACY_PREFS_KEY_PREFIX} prefix.`,
      );
    }
    let record: unknown;
    try {
      record = JSON.parse(value) as unknown;
    } catch {
      throw new Error(
        "D1PrivacyPreferencesKv: value is not a JSON record.",
      );
    }
    if (
      record === null ||
      typeof record !== "object" ||
      typeof (record as { saleSharingOptOut?: unknown }).saleSharingOptOut !==
        "boolean" ||
      typeof (record as { admtOptOut?: unknown }).admtOptOut !== "boolean"
    ) {
      throw new Error(
        "D1PrivacyPreferencesKv: value is not a privacy preferences record.",
      );
    }
    const parsed = record as {
      saleSharingOptOut: boolean;
      admtOptOut: boolean;
    };
    await this.ensureSchema();
    await this.db
      .insert(iaaaPrivacyPreferences)
      .values({
        internalUserId: subject,
        saleSharingOptOut: parsed.saleSharingOptOut ? 1 : 0,
        admtOptOut: parsed.admtOptOut ? 1 : 0,
      })
      .onConflictDoUpdate({
        target: iaaaPrivacyPreferences.internalUserId,
        set: {
          saleSharingOptOut: parsed.saleSharingOptOut ? 1 : 0,
          admtOptOut: parsed.admtOptOut ? 1 : 0,
        },
      });
  }

  async delete(key: string): Promise<void> {
    const subject = this.subjectOf(key);
    if (subject === null) return;
    await this.ensureSchema();
    await this.db
      .delete(iaaaPrivacyPreferences)
      .where(eq(iaaaPrivacyPreferences.internalUserId, subject));
  }
}

/** Build the D1 KvLike for the privacy-preferences family. */
export function createD1PrivacyPreferencesKv(
  db: IaaaPrivacyPreferencesDb,
): KvLike {
  return new D1PrivacyPreferencesKv(db);
}

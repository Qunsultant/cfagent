/**
 * Issue #7380 (#7379, #6803 DO-exit slice) — the mail-suppression
 * flag on D1 (migration 0116, table `iaaa_mail_suppressions`).
 *
 * The suppression record an offboard sets for a deactivated
 * principal (`iaaa-mail-suppression:<internalUserId>`) lived on
 * the SessionQuota DO, reached through the D1 family kv's DO
 * fallback. It moves to D1 as a KvLike over the new table, so
 * the existing flag (`setMailSuppression` / `isMailSuppressed`
 * in src/supra/suprasec/core/membership/iaaaLifecycleWiring.ts) is unchanged — only
 * its backing kv changes. The columns carry the record the flag
 * produces (suppressed_at_ms, reason) so the table is queryable
 * without parsing JSON; the KvLike translates between the
 * prefixed key and the `internal_user_id` primary key, and
 * between the JSON record and the columns.
 *
 * Operations stay caller-agnostic service-layer functions
 * per the SecurityAgent-ready rule — no SecurityAgent and
 * no MCP tools are built in this slice.
 *
 * Zero data migration: the table starts empty. Suppression
 * flags are re-set by offboarding; genesis is unaffected.
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { eq } from "drizzle-orm";
import { iaaaMailSuppressions } from "./drizzleSchema";
import type { KvLike } from "@supra/sec/ports/kvResilience";

/**
 * The key prefix for the mail-suppression family. Defined
 * here (not in the wiring module) so the wiring module can
 * import this adapter without a circular import; the wiring
 * module re-exports it for its existing importers.
 */
export const MAIL_SUPPRESSION_KEY_PREFIX = "iaaa-mail-suppression:";

/** Drizzle D1 database object carrying the mail suppressions table. */
export type IaaaMailSuppressionsDb = DrizzleD1Database<{
  iaaaMailSuppressions: typeof iaaaMailSuppressions;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1MailSuppressionDb(
  d1: D1Database,
): IaaaMailSuppressionsDb {
  return createDrizzleD1Db(d1, {
    schema: { iaaaMailSuppressions },
  });
}

/** Idempotent schema-ensure: applies migration 0116 if unapplied.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureIaaaMailSuppressionsSchema(
  db: IaaaMailSuppressionsDb,
): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

/** Row shape (Drizzle select). */
export type IaaaMailSuppressionRow =
  typeof iaaaMailSuppressions.$inferSelect;

/**
 * The D1-backed KvLike for the mail-suppression family.
 * Keys are the flag's prefixed keys
 * (`iaaa-mail-suppression:<internalUserId>`); values are the JSON
 * record the flag produces. The adapter translates both ways
 * so the table stays queryable by column.
 */
export class D1MailSuppressionKv implements KvLike {
  private ensured: Promise<void> | null = null;

  constructor(protected readonly db: IaaaMailSuppressionsDb) {}

  private ensureSchema(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureIaaaMailSuppressionsSchema(this.db).then(
        () => undefined,
      );
    }
    return this.ensured;
  }

  private userIdOf(key: string): string | null {
    if (!key.startsWith(MAIL_SUPPRESSION_KEY_PREFIX)) return null;
    const internalUserId = key.slice(MAIL_SUPPRESSION_KEY_PREFIX.length);
    return internalUserId.length > 0 ? internalUserId : null;
  }

  async get(key: string): Promise<string | null> {
    const internalUserId = this.userIdOf(key);
    if (internalUserId === null) return null;
    await this.ensureSchema();
    const rows = await this.db
      .select()
      .from(iaaaMailSuppressions)
      .where(eq(iaaaMailSuppressions.internalUserId, internalUserId));
    const row = rows[0];
    if (!row) return null;
    return JSON.stringify({
      internalUserId: row.internalUserId,
      suppressedAtMs: row.suppressedAtMs,
      reason: row.reason,
    });
  }

  async put(key: string, value: string): Promise<void> {
    const internalUserId = this.userIdOf(key);
    if (internalUserId === null) {
      throw new Error(
        `D1MailSuppressionKv: key "${key}" does not carry the ${MAIL_SUPPRESSION_KEY_PREFIX} prefix.`,
      );
    }
    let record: unknown;
    try {
      record = JSON.parse(value) as unknown;
    } catch {
      throw new Error(
        "D1MailSuppressionKv: value is not a JSON record.",
      );
    }
    if (
      record === null ||
      typeof record !== "object" ||
      typeof (record as { internalUserId?: unknown }).internalUserId !==
        "string" ||
      typeof (record as { suppressedAtMs?: unknown }).suppressedAtMs !==
        "number" ||
      typeof (record as { reason?: unknown }).reason !== "string"
    ) {
      throw new Error(
        "D1MailSuppressionKv: value is not a mail suppression record.",
      );
    }
    const parsed = record as {
      internalUserId: string;
      suppressedAtMs: number;
      reason: string;
    };
    if (parsed.internalUserId !== internalUserId) {
      throw new Error(
        "D1MailSuppressionKv: record internalUserId does not match the key.",
      );
    }
    await this.ensureSchema();
    await this.db
      .insert(iaaaMailSuppressions)
      .values({
        internalUserId,
        suppressedAtMs: parsed.suppressedAtMs,
        reason: parsed.reason,
      })
      .onConflictDoUpdate({
        target: iaaaMailSuppressions.internalUserId,
        set: {
          suppressedAtMs: parsed.suppressedAtMs,
          reason: parsed.reason,
        },
      });
  }

  async delete(key: string): Promise<void> {
    const internalUserId = this.userIdOf(key);
    if (internalUserId === null) return;
    await this.ensureSchema();
    await this.db
      .delete(iaaaMailSuppressions)
      .where(eq(iaaaMailSuppressions.internalUserId, internalUserId));
  }
}

/** Build the D1 KvLike for the mail-suppression family. */
export function createD1MailSuppressionKv(
  db: IaaaMailSuppressionsDb,
): KvLike {
  return new D1MailSuppressionKv(db);
}

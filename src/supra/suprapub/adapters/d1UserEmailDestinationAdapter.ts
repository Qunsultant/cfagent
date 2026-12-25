/**
 * Issue #7195 (#6803 DO-exit slice) — the user email
 * destination store on D1 (migration 0113, table
 * `iaaa_user_email_destinations`).
 *
 * The destination a user set for delivery paths (see
 * src/supra/suprapub/adapters/userEmailDestination.ts) lived on the
 * SessionQuota DO. It moves to D1 as a KvLike over the new
 * table, so the existing store (`createUserEmailDestinationStore`)
 * is unchanged — only its backing kv changes. The columns
 * carry the record the store produces (email, updated_at_ms,
 * updated_by) so the table is queryable without parsing
 * JSON; the KvLike translates between the prefixed key
 * (`user-email-destination:<login>`) and the `user_login`
 * primary key, and between the JSON record and the columns.
 *
 * Operations stay caller-agnostic service-layer functions
 * per the SecurityAgent-ready rule — no SecurityAgent and
 * no MCP tools are built in this slice.
 *
 * Zero data migration: the table starts empty. Destinations
 * are re-set through the UX. Genesis is unaffected.
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "../../../data/d1QueryLogger";
import { eq } from "drizzle-orm";
import { iaaaUserEmailDestinations } from "../../../data/drizzleSchema";
import type { KvLike } from "@supra/sec/ports/kvResilience";

/**
 * The key prefix for the email destination family. Defined
 * here (not in the store module) so the store module can
 * import this adapter without a circular import; the store
 * module re-exports it for its existing importers.
 */
export const USER_EMAIL_DESTINATION_KEY_PREFIX =
  "user-email-destination:";

/** Drizzle D1 database object carrying the email destinations table. */
export type IaaaUserEmailDestinationsDb = DrizzleD1Database<{
  iaaaUserEmailDestinations: typeof iaaaUserEmailDestinations;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1UserEmailDestinationDb(
  d1: D1Database,
): IaaaUserEmailDestinationsDb {
  return createDrizzleD1Db(d1, {
    schema: { iaaaUserEmailDestinations },
  });
}

/** Idempotent schema-ensure: applies migration 0113 if unapplied.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureIaaaUserEmailDestinationsSchema(
  db: IaaaUserEmailDestinationsDb,
): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

/** Row shape (Drizzle select). */
export type IaaaUserEmailDestinationRow =
  typeof iaaaUserEmailDestinations.$inferSelect;

/**
 * The D1-backed KvLike for the email destination family.
 * Keys are the store's prefixed keys
 * (`user-email-destination:<login>`); values are the JSON
 * record the store produces. The adapter translates both
 * ways so the table stays queryable by column.
 */
export class D1UserEmailDestinationKv implements KvLike {
  private ensured: Promise<void> | null = null;

  constructor(protected readonly db: IaaaUserEmailDestinationsDb) {}

  private ensureSchema(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureIaaaUserEmailDestinationsSchema(this.db).then(
        () => undefined,
      );
    }
    return this.ensured;
  }

  private loginOf(key: string): string | null {
    if (!key.startsWith(USER_EMAIL_DESTINATION_KEY_PREFIX)) return null;
    const login = key.slice(USER_EMAIL_DESTINATION_KEY_PREFIX.length);
    return login.length > 0 ? login : null;
  }

  async get(key: string): Promise<string | null> {
    const login = this.loginOf(key);
    if (login === null) return null;
    await this.ensureSchema();
    const rows = await this.db
      .select()
      .from(iaaaUserEmailDestinations)
      .where(eq(iaaaUserEmailDestinations.userLogin, login));
    const row = rows[0];
    if (!row) return null;
    return JSON.stringify({
      email: row.email,
      updatedAt: new Date(row.updatedAtMs).toISOString(),
      updatedBy: row.updatedBy,
    });
  }

  async put(key: string, value: string): Promise<void> {
    const login = this.loginOf(key);
    if (login === null) {
      throw new Error(
        `D1UserEmailDestinationKv: key "${key}" does not carry the ${USER_EMAIL_DESTINATION_KEY_PREFIX} prefix.`,
      );
    }
    let record: unknown;
    try {
      record = JSON.parse(value) as unknown;
    } catch {
      throw new Error(
        "D1UserEmailDestinationKv: value is not a JSON record.",
      );
    }
    if (
      record === null ||
      typeof record !== "object" ||
      typeof (record as { email?: unknown }).email !== "string" ||
      typeof (record as { updatedAt?: unknown }).updatedAt !== "string" ||
      typeof (record as { updatedBy?: unknown }).updatedBy !== "string"
    ) {
      throw new Error(
        "D1UserEmailDestinationKv: value is not an email destination record.",
      );
    }
    const parsed = record as {
      email: string;
      updatedAt: string;
      updatedBy: string;
    };
    const updatedAtMs = Date.parse(parsed.updatedAt);
    if (Number.isNaN(updatedAtMs)) {
      throw new Error(
        "D1UserEmailDestinationKv: updatedAt is not a valid timestamp.",
      );
    }
    await this.ensureSchema();
    await this.db
      .insert(iaaaUserEmailDestinations)
      .values({
        userLogin: login,
        email: parsed.email,
        updatedAtMs,
        updatedBy: parsed.updatedBy,
      })
      .onConflictDoUpdate({
        target: iaaaUserEmailDestinations.userLogin,
        set: {
          email: parsed.email,
          updatedAtMs,
          updatedBy: parsed.updatedBy,
        },
      });
  }

  async delete(key: string): Promise<void> {
    const login = this.loginOf(key);
    if (login === null) return;
    await this.ensureSchema();
    await this.db
      .delete(iaaaUserEmailDestinations)
      .where(eq(iaaaUserEmailDestinations.userLogin, login));
  }
}

/** Build the D1 KvLike for the email destination family. */
export function createD1UserEmailDestinationKv(
  db: IaaaUserEmailDestinationsDb,
): KvLike {
  return new D1UserEmailDestinationKv(db);
}

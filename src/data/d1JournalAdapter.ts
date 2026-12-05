/**
 * Issue #2155 — Drizzle D1 adapter for the journal port. This
 * module is the ONLY place journal code touches a store client:
 * all SQL-adjacent code (the Drizzle query builder) lives here,
 * behind the port interface (ADR 0002 R2).
 *
 * Transactions: every operation is a single statement (one
 * INSERT, one SELECT), which is atomic on any store — except
 * postEntries, which writes one row per entry. Issue #5605
 * (G-2): the post's inserts run as ONE unit through the
 * transaction aspect's D1 batch leg (`withTransaction` over
 * `d1BatchTransactionBackend` on this db's `$client`): all
 * statements in one batch, or none applied. The replay probe
 * reads before the unit opens and the landing re-read runs
 * after it applies — a D1 unit is write-only, so no read runs
 * inside it. No multi-statement transaction is used anywhere
 * else here, for the reason recorded in migrationRunner.ts
 * (drizzle-orm/d1's `db.transaction()` is sequential
 * BEGIN/COMMIT, not Postgres-equivalent atomicity on D1). The
 * replay guard is a read-before-write on transactionRef: a
 * replayed post returns the existing entries without writing.
 * A crash between the two statements of one post leaves a
 * partial set, which reconcileJournal reports (never silently
 * corrects) — that window is pre-#5605 posts only; a batched
 * post cannot leave one.
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import type { ForeignKeysEnv } from "./d1ForeignKeys";
import { and, asc, eq } from "drizzle-orm";
import {
  d1BatchTransactionBackend,
  withTransaction,
} from "../aspects/transactionAspect";
import {
  bindTenantScope,
  tenantEq,
  TenantScopeError,
} from "./tenantScope";
import { agentJournalAccounts, agentJournalEntries } from "./drizzleSchema";
import {
  applyMigrations,
  MIGRATION_0007_COMMERCIAL_STORE,
  MIGRATION_0008_SUBSCRIPTIONS,
  MIGRATION_0012_NATIVE_LEDGER,
  MIGRATION_0009_JOURNAL,
  MIGRATION_0011_PRICE_CATALOGUE,
  MIGRATION_0027_PRICE_CATALOGUE_APPROVAL,
  MIGRATION_0058_PRODUCT_VERSIONS,
  MIGRATION_0062_OFFER_SUPPRESSIONS_RANK,
  type MigrationDb,
} from "./migrationRunner";
import {
  assertBalancedPost,
  journalEntryId,
  MINIMAL_CHART,
  type JournalAccount,
  type JournalEntry,
  type JournalEntryInput,
  type JournalPort,
} from "./journalPorts";

/** Drizzle D1 database object carrying the journal schema. */
export type JournalDb = DrizzleD1Database<{
  agentJournalAccounts: typeof agentJournalAccounts;
  agentJournalEntries: typeof agentJournalEntries;
}> & { $client: D1Database };

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1JournalDb(d1: D1Database, env?: ForeignKeysEnv): JournalDb {
  return createDrizzleD1Db(d1, {
    schema: {
      agentJournalAccounts,
      agentJournalEntries,
    },
  }, { env });
}

/**
 * Idempotent schema-ensure: applies migration 0009 if unapplied,
 * then seeds the minimal chart (INSERT OR IGNORE — re-seeding is
 * a no-op). Money paths ensure; read paths may skip ensure when
 * the caller already ensured. Issue #3289: 0058 adds the
 * per-charge recording columns to the journal entries, so its
 * prerequisites (0007 accounts, 0008 plans, 0011 + 0027
 * catalogue, 0012 native ledger) ride along.
 */
export async function ensureJournalSchema(db: JournalDb): Promise<number[]> {
  const applied = await applyMigrations(db as unknown as MigrationDb, [
    MIGRATION_0007_COMMERCIAL_STORE,
    MIGRATION_0008_SUBSCRIPTIONS,
    MIGRATION_0009_JOURNAL,
    MIGRATION_0011_PRICE_CATALOGUE,
    MIGRATION_0027_PRICE_CATALOGUE_APPROVAL,
    MIGRATION_0012_NATIVE_LEDGER,
    MIGRATION_0058_PRODUCT_VERSIONS,
    MIGRATION_0062_OFFER_SUPPRESSIONS_RANK,
  ]);
  const now = Date.now();
  for (const account of MINIMAL_CHART) {
    await db
      .insert(agentJournalAccounts)
      .values({ code: account.code, name: account.name, type: account.type, createdAtMs: now })
      .onConflictDoNothing();
  }
  return applied;
}

function toEntry(raw: typeof agentJournalEntries.$inferSelect): JournalEntry {
  return {
    id: raw.id,
    transactionRef: raw.transactionRef,
    accountCode: raw.accountCode,
    debitUSD: raw.debitUSD,
    creditUSD: raw.creditUSD,
    currency: raw.currency,
    tenantId: raw.tenantId,
    runRequestId: raw.runRequestId,
    family: raw.family,
    // Issue #3289: null on legacy rows (written before 0058)
    // and on entries with no product/version (top-up).
    productId: raw.productId ?? null,
    versionId: raw.versionId ?? null,
    priceUSD: raw.priceUSD ?? null,
    createdAtMs: raw.createdAtMs,
  };
}

/** Journal over D1 via Drizzle. */
export class D1JournalAdapter implements JournalPort {
  constructor(readonly db: JournalDb) {}

  async postEntries(entries: JournalEntryInput[]): Promise<JournalEntry[]> {
    assertBalancedPost(entries);
    const ref = entries[0].transactionRef;
    // #1761: the idempotency probe is tenant-scoped — a replay in
    // another tenant must write, never inherit the first tenant's rows.
    const existing = await this.getEntriesByRef(ref, entries[0].tenantId);
    if (existing.length > 0) return existing;
    const now = Date.now();
    const written: JournalEntry[] = [];
    // Issue #5605 (G-2): the post's inserts are ONE batch unit —
    // the statements are rendered with .toSQL() into the unit
    // and applied by a single D1 batch() when the unit succeeds.
    // A throw anywhere discards the buffer: no partial set can
    // land. The probe above read before the unit opened and the
    // landing re-read below runs after it applies (a D1 unit is
    // write-only). `$client` is the logger-wrapped binding from
    // createDrizzleD1Db — its batch() unwraps the prepared
    // statements before the real batch (d1QueryLogger header).
    await withTransaction(
      d1BatchTransactionBackend(this.db.$client),
      { operationName: "journal.postEntries", domain: "journal" },
      (unit) => {
        for (const e of entries) {
          const record: JournalEntry = {
            id: journalEntryId(e.transactionRef, e.accountCode),
            transactionRef: e.transactionRef,
            accountCode: e.accountCode,
            debitUSD: e.debitUSD,
            creditUSD: e.creditUSD,
            currency: e.currency,
            tenantId: e.tenantId,
            runRequestId: e.runRequestId,
            family: e.family,
            // Issue #3289: per-charge recording — null when the
            // mapping carries none (top-up, legacy replays).
            productId: e.productId ?? null,
            versionId: e.versionId ?? null,
            priceUSD: e.priceUSD ?? null,
            createdAtMs: now,
          };
          const { sql, params } = this.db
            .insert(agentJournalEntries)
            .values({
              id: record.id,
              transactionRef: record.transactionRef,
              accountCode: record.accountCode,
              debitUSD: record.debitUSD,
              creditUSD: record.creditUSD,
              currency: record.currency,
              tenantId: record.tenantId,
              runRequestId: record.runRequestId,
              family: record.family,
              productId: record.productId,
              versionId: record.versionId,
              priceUSD: record.priceUSD,
              createdAtMs: record.createdAtMs,
            })
            .onConflictDoNothing()
            .toSQL();
          unit.exec(sql, ...params);
          written.push(record);
        }
      },
    );
    // #1761: the entry id is tenant-blind (`ref:account`), so a
    // post under another tenant for an already-posted ref would
    // silently no-op on the id conflict and return phantom rows
    // that were never stored. Fail closed instead: if the scoped
    // re-read finds nothing the post landed, the ref belongs to
    // another tenant — throw rather than report a write that
    // did not happen (posting is best-effort upstream, so the
    // ledger write itself is unaffected).
    const landed = await this.getEntriesByRef(ref, entries[0].tenantId);
    if (landed.length === 0) {
      throw new TenantScopeError(
        `Journal post for transactionRef ${ref} did not land for tenant ${entries[0].tenantId}: the ref is already posted under another tenant; refusing cross-tenant replay (issue #1761).`,
      );
    }
    return written;
  }

  async listEntries(tenantId: string): Promise<JournalEntry[]> {
    const rows = await this.db
      .select()
      .from(agentJournalEntries)
      .where(eq(agentJournalEntries.tenantId, tenantId))
      .orderBy(asc(agentJournalEntries.createdAtMs), asc(agentJournalEntries.id));
    return rows.map(toEntry);
  }

  async getEntriesByRef(
    transactionRef: string,
    tenantId: string,
  ): Promise<JournalEntry[]> {
    // #1761: tenant-scoped via the bound scope — a blank tenant
    // throws (fail closed) and a mismatched tenant reads empty.
    const scope = bindTenantScope(tenantId);
    const rows = await this.db
      .select()
      .from(agentJournalEntries)
      .where(
        and(
          eq(agentJournalEntries.transactionRef, transactionRef),
          tenantEq(agentJournalEntries, scope),
        ),
      )
      .orderBy(asc(agentJournalEntries.id));
    return rows.map(toEntry);
  }

  async listAccounts(): Promise<JournalAccount[]> {
    const rows = await this.db
      .select()
      .from(agentJournalAccounts)
      .orderBy(asc(agentJournalAccounts.code));
    return rows.map((r) => ({
      code: r.code,
      name: r.name,
      type: r.type as JournalAccount["type"],
    }));
  }
}

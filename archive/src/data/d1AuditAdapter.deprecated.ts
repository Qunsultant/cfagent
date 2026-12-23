// @deprecated Archived 2026-12-23 (#8125 slice 2): superseded by src/supra/supraaud/adapters/d1AuditAdapter.ts; consumers import @supra/aud. Zero-caller proof in PR pin test. #CISO-bhdm
/**
 * Issue #7080 (#6803 Audit family) — the canonical IAAA audit
 * events on D1, out of the SessionQuota DO.
 *
 * Built on the foundation's drizzle D1 pattern (the
 * d1SessionAdapter / d1MembershipAdapter family): the table is
 * the foundation's (src/data/drizzleSchema.ts; DDL authority
 * migration 0104 in src/data/migrationRunner.ts), the schema is
 * ensured through the foundation's versioned migration runner,
 * and all query-builder sites live here, inside src/data/ —
 * never above the layer.
 *
 * What this adapter owns (the Audit family only):
 *  - the canonical audit store: AuditStore over
 *    iaaa_audit_events (append-atomic with the hash chain,
 *    list in chain order).
 *
 * Event record shape: the typed columns are the queryable
 * projection (seq the 1-based chain position, prev_hash /
 * event_hash the async SHA-256 chain, created_at_ms,
 * tenant_id / actor_id / action indexes); event_json holds
 * the full IaaaAuditEvent so no field is lost (same shape as
 * session_json on iaaa_sessions, #6837, and membership_json
 * on iaaa_memberships, #7036).
 *
 * Concurrency: the seq PRIMARY KEY is the arbiter. appendAtomic
 * reads the tail, chains, and inserts seq = tail.seq + 1; a
 * seq-conflict insert failure (a second appender won the same
 * seq) retries the whole step bounded (re-read tail, recompute
 * hash, re-insert; max 5 attempts), so parallel appends
 * serialize into one unforked chain instead of forking it or
 * losing an event. The retry is bounded and the failure is
 * AUDIT_WRITE_FAILED data, never a thrown exception into
 * recordAuditEvent's caller.
 *
 * No capacity cap: unlike the DO store's 22,000-event bound
 * (liveMax + archive segments, AUDIT_STORE_FULL), the D1
 * table is append-only with no cap — appends never refuse for
 * capacity. Retention is the Q7 owner decision, not a storage
 * bound.
 *
 * Corruption is loud, never silent: an event_json that is not
 * a parseable event, or whose eventHash disagrees with its
 * typed column, fails the read, and the corrupt bytes are left
 * untouched for investigation — never overwritten with a fresh
 * log, never skipped.
 *
 * Zero data migration: the table starts empty. The DO audit
 * history is retained in place by default; no rows are carried
 * to D1.
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { desc, gte } from "drizzle-orm";
import { iaaaAuditEvents } from "./drizzleSchema";
import { computeEventHash, type AuditResult, type CreateIaaaAuditEventInput, type IaaaAuditEvent } from "@supra/sec/audit/iaaaAudit";
import type { AuditStore } from "./auditLogPorts";

/** Drizzle D1 database object carrying the Audit family schema. */
export type IaaaAuditDb = DrizzleD1Database<{
  iaaaAuditEvents: typeof iaaaAuditEvents;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1AuditDb(d1: D1Database): IaaaAuditDb {
  return createDrizzleD1Db(d1, {
    schema: {
      iaaaAuditEvents,
    },
  });
}

/** Idempotent schema-ensure: applies migration 0104 if unapplied.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by scripts/ci/predeploy-d1-migrate.mjs (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureIaaaAuditSchema(
  db: IaaaAuditDb,
): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

/** Row shape for iaaa_audit_events (Drizzle select). */
type IaaaAuditEventRow = typeof iaaaAuditEvents.$inferSelect;

/** Bounded seq-conflict retries for one appendAtomic call. */
export const D1_AUDIT_MAX_APPEND_ATTEMPTS = 5;

function corruptError(): Error {
  return new Error(
    "iaaa audit event is corrupt; refusing to overwrite audit evidence",
  );
}

/**
 * True when the error is a seq PRIMARY KEY conflict (a second
 * appender won the same seq) — the retryable case. Walks the
 * message + cause chain: drizzle wraps the SQLite/D1 error
 * ("Failed query: ..." with the constraint in `cause`), and
 * the cause shape differs by engine — D1 surfaces
 * "UNIQUE constraint failed: ...", node:sqlite surfaces
 * errcode 1555 (SQLITE_CONSTRAINT_PRIMARYKEY) with errstr
 * "constraint failed". The table carries no other UNIQUE
 * constraint, so any constraint failure on this insert IS a
 * seq conflict.
 */
function isSeqConflict(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current !== null && current !== undefined; depth++) {
    if (seen.has(current)) return false;
    seen.add(current);
    if (typeof current === "string") {
      if (/UNIQUE constraint failed/i.test(current)) return true;
      return false;
    }
    if (typeof current === "object") {
      const record = current as Record<string, unknown>;
      const message = record.message;
      if (typeof message === "string" && /UNIQUE constraint failed/i.test(message)) {
        return true;
      }
      const errcode = record.errcode;
      if (errcode === 1555 || errcode === 2067) return true;
      const errstr = record.errstr;
      if (typeof errstr === "string" && /constraint failed/i.test(errstr)) return true;
      current = record.cause;
      continue;
    }
    return false;
  }
  return false;
}

/**
 * Parse a row's event_json back to an IaaaAuditEvent. The
 * parsed eventHash must agree with the typed event_hash
 * column: a row whose JSON and projection disagree is corrupt
 * evidence, not a readable event.
 */
export function rowToAuditEvent(row: IaaaAuditEventRow): IaaaAuditEvent {
  let parsed: unknown;
  try {
    parsed = JSON.parse(row.eventJson);
  } catch {
    throw corruptError();
  }
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    typeof (parsed as IaaaAuditEvent).eventHash !== "string" ||
    (parsed as IaaaAuditEvent).eventHash !== row.eventHash
  ) {
    throw corruptError();
  }
  return { ...(parsed as IaaaAuditEvent) };
}

/**
 * The D1 audit store: AuditStore over iaaa_audit_events.
 * append() throws by design (a caller-chained event cannot be
 * stored verbatim without bypassing the atomic chaining —
 * append through recordAuditEvent, which uses appendAtomic).
 * appendAtomic returns AUDIT_WRITE_FAILED data on failure,
 * never a thrown exception into recordAuditEvent's caller.
 */
export class D1AuditStore implements AuditStore {
  private ensured: Promise<void> | null = null;
  /**
   * Same-instance serialization gate (the in-memory adapter's
   * shape): appends on ONE store instance run one at a time, so
   * same-instance parallel appends never collide with each
   * other. The gate does NOT replace the seq-conflict retry —
   * distinct store instances (distinct requests, distinct
   * workers) still race on the seq PRIMARY KEY, and the retry
   * is what orders those. The gate only removes the
   * self-contention that would otherwise burn the bounded
   * retry budget under load.
   */
  private gate: Promise<unknown> = Promise.resolve();

  constructor(private readonly db: IaaaAuditDb) {}

  private ensure(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureIaaaAuditSchema(this.db).then(() => undefined);
    }
    return this.ensured;
  }

  async append(): Promise<void> {
    throw new Error(
      "atomic audit store: append through recordAuditEvent (appendAtomic), not append(); " +
        "a caller-chained event cannot be stored verbatim on this backend",
    );
  }

  async appendAtomic(
    input: CreateIaaaAuditEventInput,
  ): Promise<AuditResult> {
    const run = this.gate.then(() => this.appendAtomicInner(input));
    this.gate = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async appendAtomicInner(
    input: CreateIaaaAuditEventInput,
  ): Promise<AuditResult> {
    try {
      await this.ensure();
    } catch {
      return {
        ok: false,
        code: "AUDIT_WRITE_FAILED",
        error:
          "audit event could not be recorded: the audit schema could not be ensured",
      };
    }
    for (let attempt = 1; attempt <= D1_AUDIT_MAX_APPEND_ATTEMPTS; attempt++) {
      try {
        const tail = await this.readTail();
        const unsigned: Omit<IaaaAuditEvent, "eventHash"> = {
          ...input,
          id: crypto.randomUUID(),
          previousEventHash: tail ? tail.eventHash : null,
        };
        const event: IaaaAuditEvent = {
          ...unsigned,
          eventHash: await computeEventHash(unsigned),
        };
        const seq = (tail ? tail.seq : 0) + 1;
        await this.db.insert(iaaaAuditEvents).values({
          seq,
          eventJson: JSON.stringify(event),
          prevHash: event.previousEventHash,
          eventHash: event.eventHash,
          createdAtMs: event.timestamp,
          tenantId: event.tenantId,
          actorId: event.actorPrincipalId,
          action: event.action,
        });
        return { ok: true, event };
      } catch (error) {
        // A seq conflict means a second appender won this seq:
        // re-read the tail and chain from it. Any other failure
        // (or the retry budget spent) is AUDIT_WRITE_FAILED data.
        if (isSeqConflict(error) && attempt < D1_AUDIT_MAX_APPEND_ATTEMPTS) {
          continue;
        }
        return {
          ok: false,
          code: "AUDIT_WRITE_FAILED",
          error:
            "audit event could not be recorded; the action must not be reported as audited",
        };
      }
    }
    return {
      ok: false,
      code: "AUDIT_WRITE_FAILED",
      error:
        "audit event could not be recorded; the action must not be reported as audited",
    };
  }

  async list(): Promise<IaaaAuditEvent[]> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(iaaaAuditEvents)
      .orderBy(iaaaAuditEvents.seq);
    return rows.map((row) => rowToAuditEvent(row));
  }

  /**
   * #7385 — platform clean-state only. Normal audit operation
   * remains append-only; this explicit capability exists so
   * the operator-gated platform wipe clears the canonical D1
   * chain it claims to clear, instead of deleting retired DO
   * segment keys while the live chain survives. The clean
   * operation appends its own record afterward, becoming the
   * fresh chain's first surviving event. Corrupt rows fail
   * loud through list() before any delete is attempted.
   */
  async clearAllForPlatformCleanState(): Promise<number> {
    const existing = await this.list();
    if (existing.length === 0) return 0;
    await this.db.delete(iaaaAuditEvents).where(gte(iaaaAuditEvents.seq, 1)); // explicit all-rows: platform clean-state only
    return existing.length;
  }

  /**
   * The highest-seq row (the chain tail), or null when the store is empty.
   * The tail's event_json is parsed and checked against its typed
   * event_hash column: a corrupt tail refuses the append loud (the
   * DO op's "audit log corrupt" refusal), so the chain is never
   * extended past corrupt evidence.
   */
  private async readTail(): Promise<{ seq: number; eventHash: string } | null> {
    const rows = await this.db
      .select({
        seq: iaaaAuditEvents.seq,
        eventJson: iaaaAuditEvents.eventJson,
        eventHash: iaaaAuditEvents.eventHash,
      })
      .from(iaaaAuditEvents)
      .orderBy(desc(iaaaAuditEvents.seq))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(row.eventJson);
    } catch {
      throw corruptError();
    }
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      (parsed as IaaaAuditEvent).eventHash !== row.eventHash
    ) {
      throw corruptError();
    }
    return { seq: row.seq, eventHash: row.eventHash };
  }
}

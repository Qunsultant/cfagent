/**
 * Issue #7195 (#6803 DO-exit slice) — the atomic claim store
 * on D1 (migration 0113, table `iaaa_claims`).
 *
 * The named ClaimPort's consume contract (Q-6, see
 * src/data/bucketPorts.ts) moved off the SessionQuota DO.
 * The DO's serialized consume op was one way to get
 * atomicity — not the only way. D1's atomic primitive is
 * batch(): the claim is ONE batch() call — DELETE any
 * expired claim for the key, then INSERT ... ON CONFLICT
 * DO NOTHING — applied atomically, or nothing applied.
 * db.transaction() is never used (forbidden by pin
 * #4937: drizzle-orm/d1 implements it as sequential
 * BEGIN/COMMIT, not atomic on D1's request-per-statement
 * API). The transaction aspect's D1 leg (withTransaction)
 * is also not used here: it is write-only by design (a
 * statement's result does not exist until the batch
 * applies), and the claim's win/lose decision NEEDS the
 * INSERT's outcome — two claimants may pass the same
 * value (the renewal lock's value is the constant "1"),
 * so re-reading the row's value cannot tell the winner
 * from the loser. The batch's own result does: the
 * INSERT's meta.changes is 1 when this caller's INSERT
 * landed ("consumed") and 0 when it conflicted with a
 * live claim ("duplicate"). The #7126 note that the
 * renewal claim "stays on the DO ClaimPort BY DESIGN —
 * D1 has no atomic compare-and-swap" was about a native
 * CAS primitive; it is not a proof that D1 cannot
 * serialize a claim. This adapter proves it: the
 * concurrency test (tests/iaaa_do_exit_7195.test.ts)
 * fires N concurrent consumes for one key and asserts
 * exactly one wins.
 *
 * One claim mechanism for the whole platform: every
 * claimant (the broker-token renewal, the payments
 * claims, the intake code claims, the draft-owner
 * registrations) goes through this port via
 * createBucketPorts — built once, consumed uniformly.
 * No DO dependency remains.
 *
 * Operations stay caller-agnostic service-layer functions
 * per the SecurityAgent-ready rule — no SecurityAgent and
 * no MCP tools are built in this slice.
 *
 * Zero data migration: the table starts empty. The DO
 * ClaimPort's live claims are not carried over (a claim
 * lives at most 120s; a renewal in flight at cutover
 * simply re-claims). Genesis is unaffected.
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { and, eq, lte } from "drizzle-orm";
import { iaaaClaims } from "./drizzleSchema";
import {
  CLAIM_BUCKETS,
  type ClaimBucket,
  type ClaimOutcome,
  type ClaimPort,
} from "./bucketPorts";

/** Drizzle D1 database object carrying the claims table. */
export type IaaaClaimsDb = DrizzleD1Database<{
  iaaaClaims: typeof iaaaClaims;
}> & { $client: D1Database };

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1ClaimDb(d1: D1Database): IaaaClaimsDb {
  return createDrizzleD1Db(d1, {
    schema: { iaaaClaims },
  });
}

/** Idempotent schema-ensure: applies migration 0113 if unapplied.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureIaaaClaimsSchema(
  db: IaaaClaimsDb,
): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

/** Row shape (Drizzle select). */
export type IaaaClaimRow = typeof iaaaClaims.$inferSelect;

/** A claim with no TTL never expires (far-future deadline). */
const NO_EXPIRY_MS = Number.MAX_SAFE_INTEGER;

/** Bounded retry for SQLITE_BUSY under contention. */
const CLAIM_BUSY_ATTEMPTS = 5;
const CLAIM_BUSY_BACKOFF_MS = [10, 25, 50, 100, 200];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** True when the error is a SQLite busy/locked contention failure. */
function isBusyError(err: unknown): boolean {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : "";
  const code = (err as { code?: unknown } | null)?.code;
  const text = `${String(code ?? "")} ${message}`.toLowerCase();
  return (
    text.includes("sqlite_busy") ||
    text.includes("database is locked") ||
    text.includes("database table is locked") ||
    // A single-connection SQLite stand-in (the MockD1Database)
    // throws this when two batches interleave on its one
    // connection — the connection is busy with the other
    // batch's transaction. Real D1 serializes concurrent
    // batches server-side and never surfaces it; the retry
    // is the correct response in both cases.
    text.includes("cannot start a transaction within a transaction")
  );
}

/** True when the error is a uniqueness-constraint violation. */
function isConstraintError(err: unknown): boolean {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : "";
  const code = (err as { code?: unknown } | null)?.code;
  const text = `${String(code ?? "")} ${message}`.toLowerCase();
  return (
    text.includes("sqlite_constraint") ||
    text.includes("unique constraint") ||
    text.includes("constraint failed")
  );
}

/**
 * The D1-backed ClaimPort. `consume` runs ONE D1 batch():
 * DELETE any expired claim for the key, then INSERT ...
 * ON CONFLICT DO NOTHING — applied atomically, or nothing
 * applied. The INSERT's meta.changes decides the outcome:
 * 1 = this caller's INSERT landed ("consumed"), 0 = a live
 * claim already holds the key ("duplicate"). A uniqueness
 * violation on the insert (the PRIMARY KEY backstop) also
 * reads as "duplicate". A busy failure retries with
 * backoff; a store failure reads as "unavailable" (fail
 * closed — the caller must not treat it as a win or as a
 * duplicate).
 */
export class D1ClaimPort implements ClaimPort {
  private ensured: Promise<void> | null = null;

  constructor(protected readonly db: IaaaClaimsDb) {}

  private ensureSchema(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureIaaaClaimsSchema(this.db).then(() => undefined);
    }
    return this.ensured;
  }

  async consume(
    bucket: ClaimBucket,
    key: string,
    value: string,
    ttlSeconds?: number,
  ): Promise<ClaimOutcome> {
    if (!CLAIM_BUCKETS.includes(bucket)) {
      throw new Error(
        `ClaimPort: unknown bucket "${bucket}" — a claim in any other bucket is a programming error, refused loud, never silently routed.`,
      );
    }
    if (typeof key !== "string" || key.length === 0) {
      throw new Error("ClaimPort: key must be a non-empty string.");
    }
    if (typeof value !== "string" || value.length === 0) {
      throw new Error("ClaimPort: value must be a non-empty string.");
    }
    const now = Date.now();
    const expiresAtMs =
      typeof ttlSeconds === "number" && ttlSeconds > 0
        ? now + ttlSeconds * 1000
        : NO_EXPIRY_MS;
    for (let attempt = 0; attempt < CLAIM_BUSY_ATTEMPTS; attempt++) {
      try {
        await this.ensureSchema();
        // Issue #7195: the claim is ONE D1 batch() — D1's
        // atomic primitive. db.transaction() is forbidden by
        // pin #4937 (sequential BEGIN/COMMIT, not atomic),
        // and the transaction aspect's D1 leg is write-only
        // (it cannot return the INSERT's outcome). The batch
        // holds two Drizzle-built statements, so the
        // table/column names have one home: DELETE any
        // expired claim for the key, then INSERT ... ON
        // CONFLICT DO NOTHING. The batch applies atomically
        // (all or nothing) and D1 serializes concurrent
        // batches, so exactly one claimant's INSERT lands.
        // The INSERT's meta.changes decides: 1 = this
        // caller's INSERT landed ("consumed"), 0 = it
        // conflicted with a live claim ("duplicate"). The
        // row's value alone cannot decide — two claimants
        // may pass the same value (the renewal lock's value
        // is the constant "1"). Drizzle's db.batch() renders
        // and prepares the statements internally, so no
        // .prepare( call lives in this file (pin #4384:
        // zero inline raw DML outside the catalogue) and
        // the batch's mapped run results still carry the
        // raw D1 meta (mapRunResult returns the result
        // unchanged), so meta.changes survives.
        const results = await this.db.batch([
          this.db
            .delete(iaaaClaims)
            .where(
              and(
                eq(iaaaClaims.bucket, bucket),
                eq(iaaaClaims.key, key),
                lte(iaaaClaims.expiresAtMs, now),
              ),
            ),
          this.db
            .insert(iaaaClaims)
            .values({ bucket, key, value, expiresAtMs })
            .onConflictDoNothing(),
        ]);
        const insertMeta = (
          results?.[1] as { meta?: { changes?: unknown } } | undefined
        )?.meta;
        const changes = insertMeta?.changes;
        if (typeof changes !== "number") {
          // The store did not report the INSERT's outcome —
          // fail closed rather than guess consumed/duplicate.
          return "unavailable";
        }
        return changes === 1 ? "consumed" : "duplicate";
      } catch (err) {
        if (isConstraintError(err)) return "duplicate";
        if (isBusyError(err) && attempt < CLAIM_BUSY_ATTEMPTS - 1) {
          await sleep(CLAIM_BUSY_BACKOFF_MS[attempt] ?? 200);
          continue;
        }
        return "unavailable";
      }
    }
    return "unavailable";
  }

  async release(bucket: ClaimBucket, key: string): Promise<void> {
    // Best-effort: releasing a key that was never claimed is a
    // no-op, and a store failure must not throw out of release.
    try {
      await this.ensureSchema();
      await this.db
        .delete(iaaaClaims)
        .where(
          and(eq(iaaaClaims.bucket, bucket), eq(iaaaClaims.key, key)),
        );
    } catch {
      // No-op.
    }
  }

  /**
   * Read a live claim's value (issue #7195). The draft-owner
   * registry (src/supra/suprapay/core/draftOwners.ts) records its owner
   * by claiming `draftowner:<draftId>` and resolves it by
   * reading that claim's value — the claim IS the record, so
   * the resolution reads the same D1 table the registration
   * wrote. An expired claim (or no claim) reads as null.
   * This is a read on the adapter's own table, not part of
   * the ClaimPort's atomic-consume contract (bucketPorts.ts).
   */
  async getClaim(bucket: ClaimBucket, key: string): Promise<string | null> {
    if (!CLAIM_BUCKETS.includes(bucket)) {
      throw new Error(
        `ClaimPort: unknown bucket "${bucket}" — a claim in any other bucket is a programming error, refused loud, never silently routed.`,
      );
    }
    if (typeof key !== "string" || key.length === 0) {
      throw new Error("ClaimPort: key must be a non-empty string.");
    }
    try {
      await this.ensureSchema();
      const rows = await this.db
        .select()
        .from(iaaaClaims)
        .where(
          and(eq(iaaaClaims.bucket, bucket), eq(iaaaClaims.key, key)),
        );
      const row = rows[0];
      if (!row || row.expiresAtMs <= Date.now()) return null;
      return row.value;
    } catch {
      // A store failure reads as no live claim (fail closed
      // for a read — the caller treats null as unknown).
      return null;
    }
  }
}

/** Build the D1 ClaimPort from a Drizzle D1 database object. */
export function createD1ClaimPort(db: IaaaClaimsDb): D1ClaimPort {
  return new D1ClaimPort(db);
}

/**
 * Issue #7385 — the claim composition root, moved here from
 * createBucketPorts.ts (deleted with the SessionQuota DO):
 * claims compose from D1 unconditionally; an unbound
 * AGENT_DB fails closed through the port's own
 * "unavailable" outcome, never a DO fallback.
 */
const UNAVAILABLE_CLAIM_PORT: ClaimPort = {
  async consume() {
    return "unavailable";
  },
  async release() {
    // No-op: no claim store exists to release from.
  },
};

/**
 * The concrete D1 ClaimPort for an env (null when AGENT_DB
 * is unbound). For callers that read a claim's value
 * (draft-owner resolution, slack link codes) — the
 * ClaimPort interface is the atomic-consume contract and
 * carries no read.
 */
export function d1ClaimPortFromEnv(env: {
  AGENT_DB?: D1Database;
}): D1ClaimPort | null {
  if (!env.AGENT_DB) return null;
  return createD1ClaimPort(createD1ClaimDb(env.AGENT_DB));
}

/** Compose the ClaimPort from an env, or the unreachable port when AGENT_DB is unbound. */
export function claimPortFromEnv(env: {
  AGENT_DB?: D1Database;
}): ClaimPort {
  return d1ClaimPortFromEnv(env) ?? UNAVAILABLE_CLAIM_PORT;
}

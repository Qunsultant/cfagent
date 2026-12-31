/**
 * Issue #3289 (sub-issue of #3241) — Drizzle D1 adapter for the
 * product port. This module is the ONLY place product-store code
 * touches a store client: all SQL-adjacent code (the Drizzle
 * query builder) lives here, behind the port interface.
 *
 * Transactions: every operation is a single statement, which is
 * atomic on any store — except recordMove, which a version move
 * composes with the subscription planId update into one pair.
 * Issue #5605 (G-2): the audit insert buffers into an ambient
 * D1 batch unit when the caller opened one
 * (bufferD1Statement in transactionRunnerProvider, the client-safe seam over the aspect) and is applied
 * by one D1 batch() with the planId update; without an ambient
 * unit it executes immediately, exactly as before. No
 * multi-statement transaction is used here, for the reason
 * recorded in migrationRunner.ts (drizzle-orm/d1's
 * `db.transaction()` is sequential BEGIN/COMMIT, not
 * Postgres-equivalent atomicity on D1).
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import type { ForeignKeysEnv } from "./d1ForeignKeys";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { bufferD1Statement   } from "@supra/tap/data/core/transactionRunnerProvider";
import { agentBulkMoveTargets, agentBulkMoves, agentProducts, agentVersionMoves } from "./drizzleSchema";
import {
  assertBulkMoveStatus,
  assertProduct,
  assertProductRank,
  assertSegment,
  type BulkMoveRecord,
  type ProductKind,
  type ProductRecord,
  type ProductStore,
  type VersionMoveRecord,
} from "./productPorts";
import { BusinessError } from "../outcomes/outcomeAspects";

/** Drizzle D1 database object carrying the product schema. */
export type ProductDb = DrizzleD1Database<{
  agentProducts: typeof agentProducts;
  agentVersionMoves: typeof agentVersionMoves;
  agentBulkMoves: typeof agentBulkMoves;
  agentBulkMoveTargets: typeof agentBulkMoveTargets;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1ProductDb(d1: D1Database, env?: ForeignKeysEnv): ProductDb {
  return createDrizzleD1Db(d1, {
    schema: {
      agentProducts,
      agentVersionMoves,
      agentBulkMoves,
      agentBulkMoveTargets,
    },
  }, { env });
}

/**
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 * Idempotent schema-ensure: applies migration 0058 if
 * unapplied. 0058's backfill reads the plans table and rebuilds
 * the catalogue, and adds columns to the journal and
 * native-ledger tables, so its prerequisites (0007
 * accounts/claims, 0008 plans, 0009 journal, 0011 catalogue,
 * 0012 native ledger, 0027 catalogue approval) ride
 * along — applyMigrations sorts by version, so list order does
 * not matter. The products seed lives in 0058 itself, not here.
 */
export async function ensureProductSchema(db: ProductDb): Promise<number[]> {
  // S1 (#6115): recordMove inserts agent_version_moves.tenant_id,
  // a column that exists only in the 0109 re-created shape — and
  // 0109 re-creates 26 tables, so it can only run on the full
  // 0001–0105 shape. The old subset list is replaced by
  // ALL_MIGRATIONS (the chain-schedule and telemetry ensures
  // already do this); _migrations gating keeps it idempotent.
  // (The #3246 note below still holds: 0062 must ride every
  // ensure list that creates agent_products.)
  return []; // D1 DDL runs pre-deployment (#7331)
}

function toProduct(raw: typeof agentProducts.$inferSelect): ProductRecord {
  return {
    id: raw.id,
    name: raw.name,
    kind: raw.kind as ProductKind,
    description: raw.description ?? null,
    rank: raw.rank ?? null,
    createdAtMs: raw.createdAtMs,
    updatedAtMs: raw.updatedAtMs,
  };
}

function toMove(raw: typeof agentVersionMoves.$inferSelect): VersionMoveRecord {
  return {
    id: raw.id,
    bulkMoveId: raw.bulkMoveId ?? null,
    tenantId: raw.tenantId,
    userId: raw.userId,
    productId: raw.productId ?? null,
    fromVersionId: raw.fromVersionId ?? null,
    toVersionId: raw.toVersionId,
    segment: raw.segment,
    movedBy: raw.movedBy,
    reason: raw.reason ?? null,
    movedAtMs: raw.movedAtMs,
  };
}

/** S4 (#6118) — a bulk move's targets now live in the
 * `agent_bulk_move_targets` table (one row per segment). One
 * indexed query by `bulk_move_id` returns them as the same
 * segment → version map; no JSON is parsed. */
async function getTargets(db: ProductDb, bulkMoveId: string): Promise<Record<string, string>> {
  const rows = await db
    .select({ segment: agentBulkMoveTargets.segment, targetVersionId: agentBulkMoveTargets.targetVersionId })
    .from(agentBulkMoveTargets)
    .where(eq(agentBulkMoveTargets.bulkMoveId, bulkMoveId));
  const targets: Record<string, string> = {};
  for (const row of rows) targets[row.segment] = row.targetVersionId;
  return targets;
}

/** S4 (#6118) — targets for a product's bulk moves in one indexed
 * query (no N+1 per move when listing, no bound id list — the
 * #7523 census forbids unbounded inArray; a subquery binds one
 * parameter). Returns move id → targets map. */
async function getTargetsForProduct(
  db: ProductDb,
  productId: string,
): Promise<Map<string, Record<string, string>>> {
  const byMove = new Map<string, Record<string, string>>();
  const keep = db
    .select({ id: agentBulkMoves.id })
    .from(agentBulkMoves)
    .where(eq(agentBulkMoves.productId, productId));
  const rows = await db
    .select({ bulkMoveId: agentBulkMoveTargets.bulkMoveId, segment: agentBulkMoveTargets.segment, targetVersionId: agentBulkMoveTargets.targetVersionId })
    .from(agentBulkMoveTargets)
    .where(inArray(agentBulkMoveTargets.bulkMoveId, keep));
  for (const row of rows) {
    if (!byMove.has(row.bulkMoveId)) byMove.set(row.bulkMoveId, {});
    byMove.get(row.bulkMoveId)![row.segment] = row.targetVersionId;
  }
  return byMove;
}

function toBulkMove(raw: typeof agentBulkMoves.$inferSelect, targets: Record<string, string>): BulkMoveRecord {
  return {
    id: raw.id,
    productId: raw.productId,
    segmentScope: raw.segmentScope ?? null,
    targets,
    movedBy: raw.movedBy,
    reason: raw.reason ?? null,
    status: assertBulkMoveStatus(raw.status),
    movedCount: raw.movedCount,
    skippedCount: raw.skippedCount,
    failedCount: raw.failedCount,
    startedAtMs: raw.startedAtMs,
    finishedAtMs: raw.finishedAtMs ?? null,
  };
}

/** Product store over D1 via Drizzle. */
export class D1ProductAdapter implements ProductStore {
  constructor(readonly db: ProductDb) {}

  async createProduct(input: {
    id?: unknown;
    name?: unknown;
    kind?: unknown;
    description?: unknown;
    rank?: unknown;
  }): Promise<ProductRecord> {
    const product = assertProduct(input);
    const id = product.id || `prod-${crypto.randomUUID().slice(0, 8)}`;
    const now = Date.now();
    const record: ProductRecord = { ...product, id, createdAtMs: now, updatedAtMs: now };
    try {
      await this.db.insert(agentProducts).values({
        id: record.id,
        name: record.name,
        kind: record.kind,
        description: record.description,
        rank: record.rank,
        createdAtMs: record.createdAtMs,
        updatedAtMs: record.updatedAtMs,
      });
    } catch {
      const existing = await this.getProduct(id);
      if (existing) throw new BusinessError("FAILURE_COMMERCIAL_CONFLICT"); // #5606 (G-3)
      throw new BusinessError("FAILURE_UNEXPECTED_ERROR"); // #5606 (G-3)
    }
    return record;
  }

  async getProduct(productId: string): Promise<ProductRecord | null> {
    const rows = await this.db
      .select()
      .from(agentProducts)
      .where(eq(agentProducts.id, productId))
      .limit(1);
    return rows.length === 0 ? null : toProduct(rows[0]);
  }

  async findProductByName(name: string, kind: ProductKind): Promise<ProductRecord | null> {
    const rows = await this.db
      .select()
      .from(agentProducts)
      .where(eq(agentProducts.name, name))
      .limit(10);
    const match = rows.find((r) => r.kind === kind);
    return match ? toProduct(match) : null;
  }

  async getOrCreateProduct(input: {
    name?: unknown;
    kind?: unknown;
    description?: unknown;
    rank?: unknown;
  }): Promise<ProductRecord> {
    const product = assertProduct(input);
    const existing = await this.findProductByName(product.name, product.kind);
    if (existing) return existing;
    return this.createProduct(input);
  }

  async setProductRank(productId: string, rank: number | null): Promise<ProductRecord> {
    const validated = assertProductRank(rank);
    const existing = await this.getProduct(productId);
    if (!existing) throw new BusinessError("FAILURE_COMMERCIAL_NOT_FOUND"); // #5606 (G-3)
    await this.db
      .update(agentProducts)
      .set({ rank: validated, updatedAtMs: Date.now() })
      .where(eq(agentProducts.id, productId));
    const updated = await this.getProduct(productId);
    if (!updated) throw new BusinessError("FAILURE_COMMERCIAL_NOT_FOUND"); // #5606 (G-3)
    return updated;
  }

  async listProducts(): Promise<ProductRecord[]> {
    const rows = await this.db
      .select()
      .from(agentProducts)
      .orderBy(asc(agentProducts.createdAtMs), asc(agentProducts.id));
    return rows.map(toProduct);
  }

  async recordMove(move: {
    id?: string;
    bulkMoveId?: string | null;
    tenantId: string;
    userId: string;
    productId?: string | null;
    fromVersionId?: string | null;
    toVersionId?: string | null;
    segment: string;
    movedBy: string;
    reason?: string | null;
    movedAtMs?: number;
  }): Promise<VersionMoveRecord> {
    if (!move.userId) throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
    if (!move.tenantId) throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // S1 (#6115, item 4): a move without a tenant is refused, never recorded tenant-less.
    if (!move.movedBy) throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
    const segment = assertSegment(move.segment);
    // The (bulkMoveId, userId) backstop, mirrored from the
    // in-memory adapter: a retry returns the EXISTING row,
    // never a phantom record whose id was never persisted.
    // The onConflictDoNothing below stays as the race backstop.
    if (move.bulkMoveId) {
      const existing = await this.db
        .select()
        .from(agentVersionMoves)
        .where(and(eq(agentVersionMoves.bulkMoveId, move.bulkMoveId), eq(agentVersionMoves.userId, move.userId)))
        .limit(1);
      if (existing.length > 0) return toMove(existing[0]);
    }
    const record: VersionMoveRecord = {
      id:
        typeof move.id === "string" && move.id.trim()
          ? move.id.trim()
          : `move-${crypto.randomUUID().slice(0, 8)}`,
      bulkMoveId: move.bulkMoveId ?? null,
      tenantId: move.tenantId,
      userId: move.userId,
      productId: move.productId ?? null,
      fromVersionId: move.fromVersionId ?? null,
      toVersionId: move.toVersionId ?? null,
      segment,
      movedBy: move.movedBy,
      reason: move.reason ?? null,
      movedAtMs: move.movedAtMs ?? Date.now(),
    };
    // Issue #5605 (G-2): when the caller opened a D1 batch unit
    // (a version move), the audit insert buffers into it and the
    // computed record returns. The (bulkMoveId, userId) backstop
    // read above ran before the unit opened and sees committed
    // state. Without an ambient unit the insert executes
    // immediately, exactly as before.
    const query = this.db
      .insert(agentVersionMoves)
      .values({
        id: record.id,
        bulkMoveId: record.bulkMoveId,
        tenantId: record.tenantId,
        userId: record.userId,
        productId: record.productId,
        fromVersionId: record.fromVersionId,
        toVersionId: record.toVersionId,
        segment: record.segment,
        movedBy: record.movedBy,
        reason: record.reason,
        movedAtMs: record.movedAtMs,
      })
      .onConflictDoNothing();
    const { sql, params } = query.toSQL();
    if (bufferD1Statement(sql, ...params)) return record;
    await query;
    return record;
  }

  async listMovesForProduct(productId: string): Promise<VersionMoveRecord[]> {
    const rows = await this.db
      .select()
      .from(agentVersionMoves)
      .where(eq(agentVersionMoves.productId, productId))
      .orderBy(asc(agentVersionMoves.movedAtMs), asc(agentVersionMoves.id));
    return rows.map(toMove);
  }

  async listMovesForUser(userId: string): Promise<VersionMoveRecord[]> {
    const rows = await this.db
      .select()
      .from(agentVersionMoves)
      .where(eq(agentVersionMoves.userId, userId))
      .orderBy(asc(agentVersionMoves.movedAtMs), asc(agentVersionMoves.id));
    return rows.map(toMove);
  }

  async createBulkMove(input: {
    id?: string;
    productId: unknown;
    segmentScope?: string | null;
    targets: unknown;
    movedBy: unknown;
    reason?: string | null;
    startedAtMs?: number;
  }): Promise<BulkMoveRecord> {
    const productId = typeof input.productId === "string" && input.productId.trim() ? input.productId.trim() : "";
    if (!productId) throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
    const movedBy = typeof input.movedBy === "string" && input.movedBy.trim() ? input.movedBy.trim() : "";
    if (!movedBy) throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
    // S4 (#6118) — targets arrive as a segment → version map, not a
    // JSON string; every key and value must be a non-empty string.
    if (typeof input.targets !== "object" || input.targets === null || Array.isArray(input.targets)) {
      throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
    }
    const targets: Record<string, string> = {};
    for (const [segment, versionId] of Object.entries(input.targets as Record<string, unknown>)) {
      if (typeof segment !== "string" || !segment.trim() || typeof versionId !== "string" || !versionId.trim()) {
        throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
      }
      targets[segment] = versionId;
    }
    const segmentScope =
      input.segmentScope === undefined || input.segmentScope === null ? null : assertSegment(input.segmentScope);
    const record: BulkMoveRecord = {
      id:
        typeof input.id === "string" && input.id.trim()
          ? input.id.trim()
          : `bulk-${crypto.randomUUID().slice(0, 8)}`,
      productId,
      segmentScope,
      targets,
      movedBy,
      reason: input.reason ?? null,
      status: "running",
      movedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      startedAtMs: input.startedAtMs ?? Date.now(),
      finishedAtMs: null,
    };
    try {
      // S4 (#6118) — the move row and its target rows land in ONE
      // batch (atomic): a move with no target rows is not written.
      // The targets are rows in `agent_bulk_move_targets`, never JSON.
      await this.db.batch([
        this.db.insert(agentBulkMoves).values({
          id: record.id,
          productId: record.productId,
          segmentScope: record.segmentScope,
          movedBy: record.movedBy,
          reason: record.reason,
          status: record.status,
          movedCount: record.movedCount,
          skippedCount: record.skippedCount,
          failedCount: record.failedCount,
          startedAtMs: record.startedAtMs,
          finishedAtMs: record.finishedAtMs,
        }),
        ...Object.entries(record.targets).map(([segment, targetVersionId]) =>
          this.db.insert(agentBulkMoveTargets).values({ bulkMoveId: record.id, segment, targetVersionId }),
        ),
      ]);
    } catch {
      // Same mapping as createProduct: a failed insert on an
      // existing id is a duplicate, not a raw query error.
      const existing = await this.getBulkMove(record.id);
      if (existing) throw new BusinessError("FAILURE_COMMERCIAL_CONFLICT"); // #5606 (G-3)
      throw new BusinessError("FAILURE_COMMERCIAL_STORE_UNAVAILABLE"); // #5606 (G-3)
    }
    return record;
  }

  async getBulkMove(bulkMoveId: string): Promise<BulkMoveRecord | null> {
    const rows = await this.db
      .select()
      .from(agentBulkMoves)
      .where(eq(agentBulkMoves.id, bulkMoveId))
      .limit(1);
    if (rows.length === 0) return null;
    const targets = await getTargets(this.db, bulkMoveId);
    return toBulkMove(rows[0], targets);
  }

  async updateBulkMove(
    bulkMoveId: string,
    patch: {
      status?: BulkMoveRecord["status"];
      movedCount?: number;
      skippedCount?: number;
      failedCount?: number;
      finishedAtMs?: number | null;
    },
  ): Promise<BulkMoveRecord> {
    const set: Partial<typeof agentBulkMoves.$inferInsert> = {};
    if (patch.status !== undefined) set.status = assertBulkMoveStatus(patch.status);
    if (patch.movedCount !== undefined) set.movedCount = patch.movedCount;
    if (patch.skippedCount !== undefined) set.skippedCount = patch.skippedCount;
    if (patch.failedCount !== undefined) set.failedCount = patch.failedCount;
    if (patch.finishedAtMs !== undefined) set.finishedAtMs = patch.finishedAtMs;
    if (Object.keys(set).length > 0) {
      await this.db.update(agentBulkMoves).set(set).where(eq(agentBulkMoves.id, bulkMoveId));
    }
    const updated = await this.getBulkMove(bulkMoveId);
    if (!updated) throw new BusinessError("FAILURE_COMMERCIAL_NOT_FOUND"); // #5606 (G-3)
    return updated;
  }

  async listBulkMoves(productId: string): Promise<BulkMoveRecord[]> {
    const rows = await this.db
      .select()
      .from(agentBulkMoves)
      .where(eq(agentBulkMoves.productId, productId))
      .orderBy(desc(agentBulkMoves.startedAtMs), desc(agentBulkMoves.id));
    const targetsByMove = await getTargetsForProduct(this.db, productId);
    return rows.map((row) => toBulkMove(row, targetsByMove.get(row.id) ?? {}));
  }

  async listMovesForBulkMove(bulkMoveId: string): Promise<VersionMoveRecord[]> {
    const rows = await this.db
      .select()
      .from(agentVersionMoves)
      .where(eq(agentVersionMoves.bulkMoveId, bulkMoveId))
      .orderBy(asc(agentVersionMoves.movedAtMs), asc(agentVersionMoves.id));
    return rows.map(toMove);
  }
}

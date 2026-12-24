/**
 * Issue #7221 (#6935 S7 pre-work) — Drizzle D1 adapter for the
 * trade drafts home. This module is the ONLY place trades code
 * touches a store client: all query-builder code lives here,
 * behind the TradePort interface. Services take the port, never
 * a D1 binding (Mars's ruling 2026-12-05 ~07:56 EST: service
 * code must run on any isolate).
 *
 * Shape follows D1MeshProposalAdapter / D1ChainScheduleAdapter /
 * D1IvHistoryStore: Drizzle query builder over the `masTrades`
 * drizzle table, `createD1TradeDb` via the shared
 * `createDrizzleD1Db`, and a memoized lazy schema-ensure per
 * instance (the #6926 pattern — the composition root must NOT
 * await the migration pass at setup; first use ensures, inside
 * the caller's own awaited operation).
 *
 * D-E semantics mirror the DO core (ormRepositoryCore.ts) exactly:
 * create is insert-or-throw (a PK conflict surfaces as the
 * store's own error); update re-reads and verifies every applied
 * field, returning null when the row does not exist; delete
 * returns true only when a row was actually removed (existence
 * probe + post-delete re-read); updateWhere/deleteWhere refuse
 * an empty predicate and return a VERIFIED count (matched rows
 * re-read by id and counted only when they carry the update;
 * deleteWhere is before-count minus after-count); createOrIgnore
 * returns whether a row was inserted; createOrReplace INSERTs OR
 * REPLACEs. Upsert is check-then-act (findById → update | create).
 *
 * Where language: the Repository where language (equality,
 * $lt/$lte/$gt/$gte/$like, $or — repositoryPorts.ts), keyed by
 * camelCase record prop or snake_case column name
 * (`priceSourceJson` is accepted and maps to the `price_source`
 * column). `$like` is case-insensitive, the twin of the DO leg's
 * `lower(col) LIKE ?`.
 *
 * Tenancy is enforced by callers scoping every read by
 * `sessionId` in the where clause; this adapter offers no
 * unscoped read beyond the port's own methods (findById is the
 * PK re-read inside an operation the gate already scoped).
 * The `raw` read option is NOT implemented on this leg — no
 * trades consumer uses it, and returning camelCase records for
 * a raw read would be a silent wrong shape, so it throws
 * fail-closed instead.
 */
import {
  and,
  asc,
  count as drizzleCount,
  desc,
  eq,
  gt,
  gte,
  ilike,
  lt,
  lte,
  or,
  type AnyColumn,
  type SQL,
} from "drizzle-orm";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { masTrades } from "./drizzleSchema";
import type { TradeRecord } from "../types";
import type {
  RepositoryQueryOptions,
  RepositoryWhere,
} from "./repositoryPorts";
import type { TradePort } from "./tradePorts";

/** Drizzle D1 database object carrying the trades schema. */
export type TradeDb = ReturnType<typeof createD1TradeDb>;

/** Build the Drizzle D1 database object from a bound D1 client. (No explicit return annotation: TradeDb below is the inferred ReturnType, and annotating it here would circularly reference the alias.) */
export function createD1TradeDb(d1: D1Database) {
  return createDrizzleD1Db(d1, { schema: { masTrades } });
}

/** Idempotent schema-ensure: applies pending migrations, if any.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureTradeSchema(db: TradeDb): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

type TradeRow = typeof masTrades.$inferSelect;
type TradeInsert = typeof masTrades.$inferInsert;

/**
 * Column map: every accepted where/orderBy key → its drizzle
 * column. Both spellings are accepted (camelCase record prop
 * and snake_case column name); `priceSourceJson` is the
 * TradeRecord field name for the `price_source` column.
 */
const COLUMNS: Record<string, AnyColumn> = {
  id: masTrades.id,
  sessionId: masTrades.sessionId,
  session_id: masTrades.sessionId,
  symbol: masTrades.symbol,
  action: masTrades.action,
  orderType: masTrades.orderType,
  order_type: masTrades.orderType,
  quantity: masTrades.quantity,
  price: masTrades.price,
  totalValue: masTrades.totalValue,
  total_value: masTrades.totalValue,
  status: masTrades.status,
  orderRef: masTrades.orderRef,
  order_ref: masTrades.orderRef,
  proposerDid: masTrades.proposerDid,
  proposer_did: masTrades.proposerDid,
  authorizerDid: masTrades.authorizerDid,
  authorizer_did: masTrades.authorizerDid,
  proofSignature: masTrades.proofSignature,
  proof_signature: masTrades.proofSignature,
  previewNotes: masTrades.previewNotes,
  preview_notes: masTrades.previewNotes,
  expirationScheduleId: masTrades.expirationScheduleId,
  expiration_schedule_id: masTrades.expirationScheduleId,
  broker: masTrades.broker,
  priceSource: masTrades.priceSource,
  price_source: masTrades.priceSource,
  priceSourceJson: masTrades.priceSource,
  mode: masTrades.mode,
  stopPrice: masTrades.stopPrice,
  stop_price: masTrades.stopPrice,
  timeInForce: masTrades.timeInForce,
  time_in_force: masTrades.timeInForce,
  accountId: masTrades.accountId,
  account_id: masTrades.accountId,
  accountType: masTrades.accountType,
  account_type: masTrades.accountType,
  bindingScope: masTrades.bindingScope,
  binding_scope: masTrades.bindingScope,
  bindingSource: masTrades.bindingSource,
  binding_source: masTrades.bindingSource,
  createdAt: masTrades.createdAt,
  created_at: masTrades.createdAt,
  updatedAt: masTrades.updatedAt,
  updated_at: masTrades.updatedAt,
};

/** The union of the table's column types (drizzle's AnyColumn — the table's own index type also carries helpers and the row shape, which the comparison overloads reject). */
type TradeColumn = AnyColumn;

function columnFor(key: string): TradeColumn {
  const column = COLUMNS[key];
  if (!column) {
    throw new Error(`D1TradeAdapter: unknown trades column '${key}'`);
  }
  return column;
}

/** One where value → its drizzle condition on one column. */
function valueCondition(
  column: TradeColumn,
  value: unknown,
): SQL | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return eq(column, value as never);
  }
  const ops = value as Record<string, unknown>;
  const conditions: SQL[] = [];
  for (const [op, bound] of Object.entries(ops)) {
    if (bound === undefined || bound === null) continue;
    if (op === "$lt") conditions.push(lt(column, bound as never));
    else if (op === "$lte") conditions.push(lte(column, bound as never));
    else if (op === "$gt") conditions.push(gt(column, bound as never));
    else if (op === "$gte") conditions.push(gte(column, bound as never));
    else if (op === "$like") {
      if (typeof bound !== "string") {
        throw new Error("Repository where $like pattern must be a string");
      }
      conditions.push(ilike(column, bound));
    }
  }
  if (conditions.length === 0) return undefined;
  return conditions.length === 1 ? conditions[0] : and(...conditions)!;
}

/** A where predicate → its drizzle condition (undefined = no constraint). */
function whereCondition(where: RepositoryWhere | undefined): SQL | undefined {
  if (!where) return undefined;
  const conditions: SQL[] = [];
  for (const [key, value] of Object.entries(where)) {
    if (value === undefined || value === null) continue;
    if (key === "$or") {
      if (!Array.isArray(value)) {
        throw new Error("Repository where $or must be an array of where objects");
      }
      const branches = (value as unknown[])
        .filter(
          (branch): branch is RepositoryWhere =>
            branch !== null && typeof branch === "object" && !Array.isArray(branch),
        )
        .map((branch) => whereCondition(branch))
        .filter((condition): condition is SQL => condition !== undefined);
      if (branches.length === 0) continue;
      conditions.push(
        branches.length === 1 ? branches[0] : or(...branches)!,
      );
      continue;
    }
    const condition = valueCondition(columnFor(key), value);
    if (condition) conditions.push(condition);
  }
  if (conditions.length === 0) return undefined;
  return conditions.length === 1 ? conditions[0] : and(...conditions)!;
}

/** `orderBy: "created_at DESC, id ASC"` → drizzle order expressions. */
function orderByExpressions(orderBy: string): SQL[] {
  return orderBy
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => {
      const [field, direction] = part.split(/\s+/);
      const column = columnFor(field);
      return direction?.toUpperCase() === "DESC" ? desc(column) : asc(column);
    });
}

function toRecord(row: TradeRow): TradeRecord {
  return {
    id: row.id,
    sessionId: row.sessionId,
    symbol: row.symbol,
    action: row.action as TradeRecord["action"],
    orderType: row.orderType as TradeRecord["orderType"],
    quantity: row.quantity,
    price: row.price,
    totalValue: row.totalValue,
    status: row.status as TradeRecord["status"],
    orderRef: row.orderRef ?? undefined,
    proposerDid: row.proposerDid,
    authorizerDid: row.authorizerDid ?? undefined,
    proofSignature: row.proofSignature,
    previewNotes: row.previewNotes ?? undefined,
    expirationScheduleId: row.expirationScheduleId ?? undefined,
    broker: row.broker ?? undefined,
    priceSourceJson: row.priceSource ?? undefined,
    mode: (row.mode ?? undefined) as TradeRecord["mode"],
    stopPrice: row.stopPrice ?? undefined,
    timeInForce: (row.timeInForce ?? undefined) as TradeRecord["timeInForce"],
    accountId: row.accountId ?? undefined,
    accountType: row.accountType ?? undefined,
    bindingScope: row.bindingScope ?? undefined,
    bindingSource: row.bindingSource ?? undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toRow(record: TradeRecord): TradeInsert {
  return {
    id: record.id,
    sessionId: record.sessionId,
    symbol: record.symbol,
    action: record.action,
    orderType: record.orderType,
    quantity: record.quantity,
    price: record.price,
    totalValue: record.totalValue,
    status: record.status,
    orderRef: record.orderRef ?? null,
    proposerDid: record.proposerDid,
    authorizerDid: record.authorizerDid ?? null,
    proofSignature: record.proofSignature,
    previewNotes: record.previewNotes ?? null,
    expirationScheduleId: record.expirationScheduleId ?? null,
    broker: record.broker ?? null,
    priceSource: record.priceSourceJson ?? null,
    mode: record.mode ?? null,
    stopPrice: record.stopPrice ?? null,
    timeInForce: record.timeInForce ?? null,
    accountId: record.accountId ?? null,
    accountType: record.accountType ?? null,
    bindingScope: record.bindingScope ?? null,
    bindingSource: record.bindingSource ?? null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

/**
 * Record prop → drizzle set key. Identical except
 * `priceSourceJson`, the TradeRecord field name for the
 * `price_source` column.
 */
const PROP_TO_DRIZZLE_KEY: Record<string, keyof TradeInsert> = {
  sessionId: "sessionId",
  symbol: "symbol",
  action: "action",
  orderType: "orderType",
  quantity: "quantity",
  price: "price",
  totalValue: "totalValue",
  status: "status",
  orderRef: "orderRef",
  proposerDid: "proposerDid",
  authorizerDid: "authorizerDid",
  proofSignature: "proofSignature",
  previewNotes: "previewNotes",
  expirationScheduleId: "expirationScheduleId",
  broker: "broker",
  priceSource: "priceSource",
  priceSourceJson: "priceSource",
  mode: "mode",
  stopPrice: "stopPrice",
  timeInForce: "timeInForce",
  accountId: "accountId",
  accountType: "accountType",
  bindingScope: "bindingScope",
  bindingSource: "bindingSource",
  createdAt: "createdAt",
  updatedAt: "updatedAt",
};

/** A partial update → its drizzle set object (id never set; undefined skipped). */
function toSet(updates: Partial<TradeRecord>): Partial<TradeInsert> {
  const set: Partial<TradeInsert> = {};
  for (const [prop, value] of Object.entries(updates)) {
    if (prop === "id" || value === undefined) continue;
    const key = PROP_TO_DRIZZLE_KEY[prop];
    if (!key) {
      throw new Error(`D1TradeAdapter: unknown trades field '${prop}'`);
    }
    (set as Record<string, unknown>)[key] = value;
  }
  return set;
}

/**
 * The D1 implementation of the TradePort. Tenancy is the caller's
 * job (every read scopes by sessionId); this class enforces the
 * D-E verification rules, never the tenancy.
 */
export class D1TradeAdapter implements TradePort {
  readonly tableName = "mas_trades";
  private ensured: Promise<void> | null = null;

  constructor(readonly db: TradeDb) {}

  private ensure(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureTradeSchema(this.db).then(() => undefined);
    }
    return this.ensured;
  }

  async findMany(options: RepositoryQueryOptions = {}): Promise<TradeRecord[]> {
    await this.ensure();
    if (options.raw) {
      throw new Error(
        "D1TradeAdapter: the raw read option is not implemented on the D1 leg (no trades consumer uses it)",
      );
    }
    const query = this.db.select().from(masTrades);
    const condition = whereCondition(options.where);
    const withWhere = condition ? query.where(condition) : query;
    const withOrder = options.orderBy
      ? withWhere.orderBy(...orderByExpressions(options.orderBy))
      : withWhere;
    const withLimit =
      options.limit !== undefined ? withOrder.limit(options.limit) : withOrder;
    const rows =
      options.offset !== undefined
        ? await withLimit.offset(options.offset)
        : await withLimit;
    return rows.map(toRecord);
  }

  async findById(id: string): Promise<TradeRecord | null> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(masTrades)
      .where(eq(masTrades.id, id))
      .limit(1);
    return rows.length > 0 ? toRecord(rows[0]) : null;
  }

  async findOne(where: RepositoryWhere): Promise<TradeRecord | null> {
    const rows = await this.findMany({ where, limit: 1 });
    return rows.length > 0 ? rows[0] : null;
  }

  async create(record: TradeRecord): Promise<TradeRecord> {
    await this.ensure();
    await this.db.insert(masTrades).values(toRow(record));
    return record;
  }

  async update(
    id: string,
    updates: Partial<TradeRecord>,
  ): Promise<TradeRecord | null> {
    await this.ensure();
    const set = toSet(updates);
    if (Object.keys(set).length === 0) return this.findById(id);
    await this.db.update(masTrades).set(set).where(eq(masTrades.id, id));
    const after = await this.findById(id);
    if (!after) return null;
    for (const [prop, value] of Object.entries(updates)) {
      if (prop === "id" || value === undefined) continue;
      if ((after as unknown as Record<string, unknown>)[prop] !== value) {
        throw new Error(
          `D1TradeAdapter.update verification failed on mas_trades: field ${prop} did not read back as written`,
        );
      }
    }
    return after;
  }

  async upsert(record: TradeRecord): Promise<TradeRecord> {
    if (record.id && (await this.findById(record.id))) {
      await this.update(record.id, record);
      return record;
    }
    return this.create(record);
  }

  async delete(id: string): Promise<boolean> {
    await this.ensure();
    const existed = (await this.findById(id)) !== null;
    await this.db.delete(masTrades).where(eq(masTrades.id, id));
    if (!existed) return false;
    return (await this.findById(id)) === null;
  }

  async count(where?: RepositoryWhere): Promise<number> {
    await this.ensure();
    const condition = whereCondition(where);
    const base = this.db
      .select({ value: drizzleCount() })
      .from(masTrades);
    const rows = condition
      ? await base.where(condition)
      : await base;
    return Number(rows[0]?.value ?? 0);
  }

  async updateWhere(
    where: RepositoryWhere,
    set: Partial<TradeRecord>,
  ): Promise<number> {
    await this.ensure();
    const matched = await this.findMany({ where });
    const setRow = toSet(set);
    if (Object.keys(setRow).length === 0) return 0;
    const condition = whereCondition(where);
    if (!condition) {
      throw new Error(
        "D1TradeAdapter.updateWhere refused on mas_trades: an empty predicate would update every row",
      );
    }
    await this.db.update(masTrades).set(setRow).where(condition);
    let verified = 0;
    for (const row of matched) {
      const after = await this.findById(row.id);
      if (!after) continue;
      let carries = true;
      for (const [prop, value] of Object.entries(set)) {
        if (prop === "id" || value === undefined) continue;
        if ((after as unknown as Record<string, unknown>)[prop] !== value) {
          carries = false;
          break;
        }
      }
      if (carries) verified++;
    }
    return verified;
  }

  async deleteWhere(where: RepositoryWhere): Promise<number> {
    await this.ensure();
    const before = await this.count(where);
    const condition = whereCondition(where);
    if (!condition) {
      throw new Error(
        "D1TradeAdapter.deleteWhere refused on mas_trades: an empty predicate would delete every row",
      );
    }
    await this.db.delete(masTrades).where(condition);
    return before - (await this.count(where));
  }

  async createOrIgnore(record: TradeRecord): Promise<boolean> {
    await this.ensure();
    if (await this.findById(record.id)) return false;
    await this.db
      .insert(masTrades)
      .values(toRow(record))
      .onConflictDoNothing();
    // First-write-wins: true only when the row now exists (a
    // concurrent insert between the check and the write is the
    // one disclosed race on this per-user draft table — the DO
    // leg reads rowsWritten from the store instead).
    return (await this.findById(record.id)) !== null;
  }

  async createOrReplace(record: TradeRecord): Promise<TradeRecord> {
    await this.ensure();
    const row = toRow(record);
    await this.db
      .insert(masTrades)
      .values(row)
      .onConflictDoUpdate({ target: masTrades.id, set: row });
    return record;
  }
}

/**
 * src/data/d1RepositoryAdapter.ts — issue #7980 (#7456 PR3):
 * the ONE generic async D1 repository engine for the ORM-core
 * families (memory, watchlists, transactions, promotions,
 * options-chain cache, webhook replay, events reader).
 *
 * Why one engine: D1TradeAdapter (#7221) proved the shape —
 * Drizzle query builder over the family's drizzle table, the
 * RepositoryPort where/order vocabulary, D-E verification
 * rules — but as a 511-line per-family copy. Seven more copies
 * would be seven implementations of one contract (drift).
 * This module generalizes that adapter: a family binds its
 * drizzle table + id field (+ optional serialize/deserialize
 * for JSON-text columns) and inherits the full
 * AsyncFullRepositoryPort vocabulary. Column maps are derived
 * from the drizzle table itself (getTableColumns) — the
 * schema in drizzleSchema.ts stays the single source of
 * truth, no second hand-maintained column list.
 *
 * D-E semantics mirror the DO core (ormRepositoryCore.ts) and
 * D1TradeAdapter exactly: create is insert-or-throw (a PK
 * conflict surfaces as the store's own error); update re-reads
 * and verifies every applied field, returning null when the
 * row does not exist; delete returns true only when a row was
 * actually removed; updateWhere/deleteWhere refuse an empty
 * predicate and return VERIFIED counts; createOrIgnore is
 * first-write-wins; createOrReplace INSERTs OR REPLACEs the
 * full record (absent optional fields bind NULL, the #3182
 * replace semantics). Upsert is check-then-act.
 *
 * Where language: equality, $lt/$lte/$gt/$gte/$like
 * (case-insensitive), $or — keyed by camelCase record prop or
 * snake_case column name, identical to RepositoryPort.
 *
 * No runtime DDL, no schema ensure: D1 DDL runs pre-deploy
 * (#7331); the tables already exist in drizzleSchema.ts and
 * the migration chain. No DO fallback, no in-memory fallback:
 * composition (createOrmFamilyPorts.ts) fails closed when
 * AGENT_DB is unbound.
 *
 * Tenancy is enforced by callers scoping reads (sessionId /
 * userLogin / tenantId in the where clause), exactly as on
 * the DO leg and the trades D1 leg; this engine offers no
 * unscoped-read shortcut beyond the port's own methods.
 */
import {
  and,
  asc,
  count as drizzleCount,
  desc,
  eq,
  getTableColumns,
  gt,
  gte,
  like,
  lt,
  lte,
  or,
  type AnyColumn,
  type SQL,
} from "drizzle-orm";
import { BusinessError } from "../outcomes/outcomeAspects";
import type {
  AsyncFullRepositoryPort,
  RepositoryQueryOptions,
  RepositoryWhere,
} from "./repositoryPorts";

/** The drizzle D1 database handle the engine runs over (structural). */
export interface D1RepositoryDb {
  select: (...args: any[]) => any;
  insert: (table: any) => any;
  update: (table: any) => any;
  delete: (table: any) => any;
}

/** One family's binding to the generic engine. */
export interface D1RepositoryConfig<T extends Record<string, any>> {
  /** Storage table name (the port's tableName). */
  tableName: string;
  /** The drizzle table from drizzleSchema.ts (schema truth). */
  table: any;
  /** Record prop that is the primary key (id / key / nonce). */
  idField: string;
  /** Record prop → stored value (e.g. payload object → JSON text). */
  serialize?: Partial<Record<keyof T & string, (value: unknown) => unknown>>;
  /** Stored value → record prop (e.g. JSON text → payload object). */
  deserialize?: Partial<Record<keyof T & string, (value: unknown) => unknown>>;
  /** Table props that are not record props: never read back,
   *  never written (a full replace must not NULL a column the
   *  record does not carry, e.g. mas_watchlists.tenant_id). */
  omitFromRecord?: string[];
}

export class D1RepositoryAdapter<T extends Record<string, any>>
  implements AsyncFullRepositoryPort<T>
{
  readonly tableName: string;
  private readonly columnsByKey: Record<string, AnyColumn> = {};
  private readonly tableProps: string[] = [];

  constructor(
    protected readonly db: D1RepositoryDb,
    protected readonly config: D1RepositoryConfig<T>,
  ) {
    this.tableName = config.tableName;
    const columns = getTableColumns(config.table) as Record<string, AnyColumn>;
    for (const [prop, column] of Object.entries(columns)) {
      this.tableProps.push(prop);
      this.columnsByKey[prop] = column;
      // snake_case column name is an accepted alias, as on the DO leg.
      this.columnsByKey[(column as { name: string }).name] = column;
    }
  }

  protected columnFor(key: string): AnyColumn {
    const column = this.columnsByKey[key];
    if (!column) {
      throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
        reason: `D1RepositoryAdapter: unknown ${this.tableName} column '${key}'`,
      });
    }
    return column;
  }

  /** Record → drizzle insert row. Absent props are omitted on
   *  plain insert (DB defaults apply); full=true binds NULL for
   *  absent props (createOrReplace, the #3182 semantics). */
  protected toRow(record: T, full = false): Record<string, unknown> {
    const row: Record<string, unknown> = {};
    const omit = new Set(this.config.omitFromRecord ?? []);
    for (const prop of this.tableProps) {
      if (omit.has(prop)) continue;
      const value = (record as Record<string, unknown>)[prop];
      if (value === undefined) {
        if (full) row[prop] = null;
        continue;
      }
      const serialize = this.config.serialize?.[prop as keyof T & string];
      row[prop] = serialize ? serialize(value) : value;
    }
    return row;
  }

  /** Drizzle row → record. Nulls stay null, as on the DO leg. */
  protected toRecord(row: Record<string, unknown>): T {
    const record: Record<string, unknown> = {};
    const omit = new Set(this.config.omitFromRecord ?? []);
    for (const prop of this.tableProps) {
      if (omit.has(prop)) continue;
      const value = row[prop];
      const deserialize = this.config.deserialize?.[prop as keyof T & string];
      record[prop] = deserialize ? deserialize(value) : value;
    }
    return record as T;
  }

  /** Partial update → drizzle set object (id never set; undefined skipped). */
  protected toSet(updates: Partial<T>): Record<string, unknown> {
    const set: Record<string, unknown> = {};
    for (const [prop, value] of Object.entries(updates)) {
      if (prop === this.config.idField || value === undefined) continue;
      if (!this.tableProps.includes(prop)) {
        throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
          reason: `D1RepositoryAdapter: unknown ${this.tableName} field '${prop}'`,
        });
      }
      const serialize = this.config.serialize?.[prop as keyof T & string];
      set[prop] = serialize ? serialize(value) : value;
    }
    return set;
  }

  private valueCondition(column: AnyColumn, value: unknown): SQL | undefined {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      return eq(column, value as never);
    }
    const conditions: SQL[] = [];
    for (const [op, bound] of Object.entries(value as Record<string, unknown>)) {
      if (bound === undefined || bound === null) continue;
      if (op === "$lt") conditions.push(lt(column, bound as never));
      else if (op === "$lte") conditions.push(lte(column, bound as never));
      else if (op === "$gt") conditions.push(gt(column, bound as never));
      else if (op === "$gte") conditions.push(gte(column, bound as never));
      else if (op === "$like") {
        if (typeof bound !== "string") {
          throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
            reason: "Repository where $like pattern must be a string",
          });
        }
        // Case-insensitive $like (#4751): SQLite LIKE folds
        // ASCII case on both sides, and the pattern is lowered
        // at bind time exactly as the DO leg binds it — the
        // same result as lower(col) LIKE ? without an inline
        // sql template tag (banned in d1*.ts by the DML
        // catalogue pin, #4384; drizzle's ilike emits a literal
        // ILIKE, which SQLite/D1 rejects).
        conditions.push(like(column, bound.toLowerCase()));
      }
    }
    if (conditions.length === 0) return undefined;
    return conditions.length === 1 ? conditions[0] : and(...conditions)!;
  }

  protected whereCondition(
    where: RepositoryWhere | undefined,
  ): SQL | undefined {
    if (!where) return undefined;
    const conditions: SQL[] = [];
    for (const [key, value] of Object.entries(where)) {
      if (value === undefined || value === null) continue;
      if (key === "$or") {
        if (!Array.isArray(value)) {
          throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
            reason: "Repository where $or must be an array of where objects",
          });
        }
        const branches = (value as unknown[])
          .filter(
            (branch): branch is RepositoryWhere =>
              branch !== null && typeof branch === "object" && !Array.isArray(branch),
          )
          .map((branch) => this.whereCondition(branch))
          .filter((condition): condition is SQL => condition !== undefined);
        if (branches.length === 0) continue;
        conditions.push(branches.length === 1 ? branches[0] : or(...branches)!);
        continue;
      }
      const condition = this.valueCondition(this.columnFor(key), value);
      if (condition) conditions.push(condition);
    }
    if (conditions.length === 0) return undefined;
    return conditions.length === 1 ? conditions[0] : and(...conditions)!;
  }

  private orderByExpressions(orderBy: string): SQL[] {
    return orderBy
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0)
      .map((part) => {
        const [field, direction] = part.split(/\s+/);
        const column = this.columnFor(field);
        return direction?.toUpperCase() === "DESC" ? desc(column) : asc(column);
      });
  }

  async findMany(options: RepositoryQueryOptions = {}): Promise<T[]> {
    if (options.raw) {
      throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
        reason: `D1RepositoryAdapter: the raw read option is not implemented on the D1 leg for ${this.tableName} (no consumer uses it)`,
      });
    }
    const query = this.db.select().from(this.config.table);
    const condition = this.whereCondition(options.where);
    const withWhere = condition ? query.where(condition) : query;
    const withOrder = options.orderBy
      ? withWhere.orderBy(...this.orderByExpressions(options.orderBy))
      : withWhere;
    const withLimit =
      options.limit !== undefined ? withOrder.limit(options.limit) : withOrder;
    const rows =
      options.offset !== undefined
        ? await withLimit.offset(options.offset)
        : await withLimit;
    return (rows as Record<string, unknown>[]).map((row) => this.toRecord(row));
  }

  async findById(id: string): Promise<T | null> {
    const rows = await this.db
      .select()
      .from(this.config.table)
      .where(eq(this.columnFor(this.config.idField), id))
      .limit(1);
    return rows.length > 0 ? this.toRecord(rows[0]) : null;
  }

  async findOne(where: RepositoryWhere): Promise<T | null> {
    const rows = await this.findMany({ where, limit: 1 });
    return rows.length > 0 ? rows[0] : null;
  }

  async create(record: T): Promise<T> {
    await this.db.insert(this.config.table).values(this.toRow(record));
    return record;
  }

  /** Field equality for update verification (objects compare by JSON). */
  private static fieldEquals(actual: unknown, expected: unknown): boolean {
    if (actual === expected) return true;
    if (
      actual !== null &&
      expected !== null &&
      typeof actual === "object" &&
      typeof expected === "object"
    ) {
      return JSON.stringify(actual) === JSON.stringify(expected);
    }
    return false;
  }

  async update(id: string, updates: Partial<T>): Promise<T | null> {
    const set = this.toSet(updates);
    if (Object.keys(set).length === 0) return this.findById(id);
    await this.db
      .update(this.config.table)
      .set(set)
      .where(eq(this.columnFor(this.config.idField), id));
    const after = await this.findById(id);
    if (!after) return null;
    for (const [prop, value] of Object.entries(updates)) {
      if (prop === this.config.idField || value === undefined) continue;
      if (
        !D1RepositoryAdapter.fieldEquals(
          (after as Record<string, unknown>)[prop],
          value,
        )
      ) {
        throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
          reason: `D1RepositoryAdapter.update verification failed on ${this.tableName}: field ${prop} did not read back as written`,
        });
      }
    }
    return after;
  }

  async upsert(record: T): Promise<T> {
    const id = (record as Record<string, unknown>)[this.config.idField];
    if (typeof id === "string" && id && (await this.findById(id))) {
      await this.update(id, record);
      return record;
    }
    return this.create(record);
  }

  async delete(id: string): Promise<boolean> {
    const existed = (await this.findById(id)) !== null;
    await this.db
      .delete(this.config.table)
      .where(eq(this.columnFor(this.config.idField), id));
    if (!existed) return false;
    return (await this.findById(id)) === null;
  }

  async count(where?: RepositoryWhere): Promise<number> {
    const condition = this.whereCondition(where);
    const base = this.db
      .select({ value: drizzleCount() })
      .from(this.config.table);
    const rows = condition ? await base.where(condition) : await base;
    return Number(rows[0]?.value ?? 0);
  }

  async updateWhere(
    where: RepositoryWhere,
    set: Partial<T>,
  ): Promise<number> {
    const condition = this.whereCondition(where);
    if (!condition) {
      throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
        reason: `D1RepositoryAdapter.updateWhere refused on ${this.tableName}: an empty predicate would update every row`,
      });
    }
    const setRow = this.toSet(set);
    if (Object.keys(setRow).length === 0) return 0;
    const matched = await this.findMany({ where });
    await this.db.update(this.config.table).set(setRow).where(condition);
    let verified = 0;
    for (const row of matched) {
      const id = (row as Record<string, unknown>)[this.config.idField];
      if (typeof id !== "string") continue;
      const after = await this.findById(id);
      if (!after) continue;
      let carries = true;
      for (const [prop, value] of Object.entries(set)) {
        if (prop === this.config.idField || value === undefined) continue;
        if (
          !D1RepositoryAdapter.fieldEquals(
            (after as Record<string, unknown>)[prop],
            value,
          )
        ) {
          carries = false;
          break;
        }
      }
      if (carries) verified++;
    }
    return verified;
  }

  async deleteWhere(where: RepositoryWhere): Promise<number> {
    const condition = this.whereCondition(where);
    if (!condition) {
      throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
        reason: `D1RepositoryAdapter.deleteWhere refused on ${this.tableName}: an empty predicate would delete every row`,
      });
    }
    const before = await this.count(where);
    await this.db.delete(this.config.table).where(condition);
    return before - (await this.count(where));
  }

  async createOrIgnore(record: T): Promise<boolean> {
    const id = (record as Record<string, unknown>)[this.config.idField];
    if (typeof id === "string" && (await this.findById(id))) return false;
    await this.db
      .insert(this.config.table)
      .values(this.toRow(record))
      .onConflictDoNothing();
    // First-write-wins: true only when the row now exists (the
    // one disclosed race vs the DO leg's rowsWritten read, as
    // on the trades D1 leg).
    return typeof id === "string" && (await this.findById(id)) !== null;
  }

  async createOrReplace(record: T): Promise<T> {
    const row = this.toRow(record, true);
    await this.db
      .insert(this.config.table)
      .values(row)
      .onConflictDoUpdate({
        target: this.columnFor(this.config.idField),
        set: row,
      });
    return record;
  }
}

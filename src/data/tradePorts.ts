/**
 * src/data/tradePorts.ts — #7221 (#6935 S7 pre-work): the mas_trades
 * port, now D1-resident.
 *
 * Was (#2345, ADR 0022 D-A): `TradePort extends
 * RepositoryPort<TradeRecord>`, the sync DO repository. D1 is
 * async-only (Workers D1 has no sync execution; every D1 adapter
 * in the repo is async), so the sync contract cannot be
 * implemented over the D1 home. TradePort is therefore the ASYNC
 * MIRROR of RepositoryPort's method vocabulary: the same 12
 * methods, the same D-E rules (create = insert-or-throw; update
 * returns the re-read row or null; delete returns true only when
 * a row was removed; updateWhere/deleteWhere refuse an empty
 * predicate; createOrIgnore returns whether a row was inserted;
 * createOrReplace INSERTs OR REPLACEs), all Promise-wrapped.
 * No second contract: the names and shapes are identical to
 * RepositoryPort, only async. (The repo's blessed async form is
 * AsyncRepositoryPort, marketplacePorts.ts:53 — but that contract
 * drops the four bulk methods and adds incrementCounter, which
 * trades does not need; the full 12-method vocabulary is
 * preserved here so the contract does not narrow.)
 *
 * The DO leg (the existing sync `orm.trades`,
 * `RepositoryPort<TradeRecord>`) is adapted by the thin
 * SyncTradePortAdapter below — reuse, not re-implementation.
 * It lives HERE, in the client-safe types module, so the two
 * client-reachable consumers (ETradeService,
 * ETradeTradingPlatform) can fall back to it directly when no
 * builder is registered (tests and any direct import — the
 * provider is registered only by the worker entry, which
 * tests never load): registered builder first, else the DO
 * adapter over the instance's own sync trades handle, else
 * undefined. The D1 adapter is the only file that touches
 * the D1 binding, and the composition root (createTradePorts.ts)
 * is the one place env → adapter wiring lives. The in-memory
 * twin lives in production code under src/
 * (src/data/inMemoryTradeAdapter.ts — Mars's ruling 2026-12-05
 * ~08:46 EST, #7224 corrected: it stays in src/ as the port's
 * in-memory implementation, selected ONLY through the
 * externalized managed setting `trades.inMemoryEnabled`, OFF
 * by default — never silently, never by default) and delegates
 * to InMemoryRepository.
 *
 * Tenancy: TradeRecord carries `sessionId` — the tenancy key.
 * Every D1 trades read is scoped by the caller's own identity
 * set (sessionScopeWhere below — the session key and/or the
 * login, which denote the same principal: the route/NLQ
 * session key is the per-login instance key, the MCP session
 * id IS the login). There is no unscoped read method on
 * either adapter.
 *
 * Mars's ruling 2026-12-05 (~07:56 EST): service code lives in
 * src/services (or the API/MCP layers) and takes its dependencies
 * as ports — it must never reach for an environment-specific
 * binding directly. This file is types only (ADR 0022 D-B): the
 * D1 adapter is the only file that touches the D1 binding, and
 * the composition root (createTradePorts.ts) is the one place
 * env → adapter wiring lives. Services resolve the port through
 * the registered provider (tradePortsProvider.ts), never a static
 * import of the D1 graph.
 *
 * #CDO-mha7
 */
import type { TradeRecord } from "../types";
import type {
  RepositoryPort,
  RepositoryQueryOptions,
  RepositoryWhere,
} from "./repositoryPorts";

/**
 * The async repository contract for the D1-resident trades
 * table — the Promise-wrapped mirror of RepositoryPort's
 * 12-method vocabulary (see the module header).
 */
export interface TradePort {
  readonly tableName: string;
  findMany(options?: RepositoryQueryOptions): Promise<TradeRecord[]>;
  findById(id: string): Promise<TradeRecord | null>;
  findOne(where: RepositoryWhere): Promise<TradeRecord | null>;
  create(record: TradeRecord): Promise<TradeRecord>;
  update(id: string, updates: Partial<TradeRecord>): Promise<TradeRecord | null>;
  upsert(record: TradeRecord): Promise<TradeRecord>;
  delete(id: string): Promise<boolean>;
  count(where?: RepositoryWhere): Promise<number>;
  /** UPDATE … SET … WHERE <predicate>; returns rows written (D-E.2). */
  updateWhere(where: RepositoryWhere, set: Partial<TradeRecord>): Promise<number>;
  /** DELETE … WHERE <predicate>; returns rows written (D-E.2). */
  deleteWhere(where: RepositoryWhere): Promise<number>;
  /** INSERT OR IGNORE; true when a row was inserted. */
  createOrIgnore(record: TradeRecord): Promise<boolean>;
  /** INSERT OR REPLACE the full record; returns the record. */
  createOrReplace(record: TradeRecord): Promise<TradeRecord>;
}

/**
 * The thin async wrapper over the existing sync DO repository —
 * reuse, not re-implementation: every method awaits the sync
 * call it wraps, so the DO leg satisfies the async TradePort
 * without a second repository. Lives here (client-safe, types
 * only) so the client-reachable consumers can fall back to it
 * when no builder is registered; the composition root uses the
 * same class for the lever-off leg.
 */
export class SyncTradePortAdapter implements TradePort {
  readonly tableName = "mas_trades";

  constructor(private readonly sync: RepositoryPort<TradeRecord>) {}

  async findMany(options?: RepositoryQueryOptions): Promise<TradeRecord[]> {
    return this.sync.findMany(options);
  }
  async findById(id: string): Promise<TradeRecord | null> {
    return this.sync.findById(id);
  }
  async findOne(where: RepositoryWhere): Promise<TradeRecord | null> {
    return this.sync.findOne(where);
  }
  async create(record: TradeRecord): Promise<TradeRecord> {
    return this.sync.create(record);
  }
  async update(
    id: string,
    updates: Partial<TradeRecord>,
  ): Promise<TradeRecord | null> {
    return this.sync.update(id, updates);
  }
  async upsert(record: TradeRecord): Promise<TradeRecord> {
    return this.sync.upsert(record);
  }
  async delete(id: string): Promise<boolean> {
    return this.sync.delete(id);
  }
  async count(where?: RepositoryWhere): Promise<number> {
    return this.sync.count(where);
  }
  async updateWhere(
    where: RepositoryWhere,
    set: Partial<TradeRecord>,
  ): Promise<number> {
    return this.sync.updateWhere(where, set);
  }
  async deleteWhere(where: RepositoryWhere): Promise<number> {
    return this.sync.deleteWhere(where);
  }
  async createOrIgnore(record: TradeRecord): Promise<boolean> {
    return this.sync.createOrIgnore(record);
  }
  async createOrReplace(record: TradeRecord): Promise<TradeRecord> {
    return this.sync.createOrReplace(record);
  }
}

/**
 * Tenancy scope for a trades read (#7221).
 *
 * The D1 table is shared across logins, and a draft's
 * `sessionId` is stamped by the surface that previewed it — the
 * orchestrator's instance key on the route/NLQ paths, the
 * login itself on the MCP path. Both values denote the SAME
 * principal (the instance key is the per-login DO id), so a
 * read scopes by the caller's OWN identity set: their session
 * key AND their login, deduped (one identity → plain equality;
 * two → `$or`). A row stamped under any other principal's
 * identity never matches. Callers that hold only one identity
 * pass just that one; a read with NO identity throws
 * fail-closed (an unscoped trades read must never run).
 */
export function sessionScopeWhere(
  sessionId?: string | null,
  login?: string | null,
  extra?: RepositoryWhere,
): RepositoryWhere {
  const ids = [
    ...new Set(
      [sessionId, login].filter(
        (id): id is string => typeof id === "string" && id.length > 0,
      ),
    ),
  ];
  if (ids.length === 0) {
    throw new Error(
      "TradePort: a session-scoped trades read needs a session id or a login",
    );
  }
  const scope: RepositoryWhere =
    ids.length === 1
      ? { sessionId: ids[0] }
      : { $or: ids.map((id) => ({ sessionId: id })) };
  return { ...scope, ...(extra ?? {}) };
}

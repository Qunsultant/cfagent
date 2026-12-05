/**
 * src/data/inMemoryTradeAdapter.ts — #7221 (#6935 S7 pre-work):
 * the in-memory twin behind the TradePort — the conformance
 * double for the D1 adapter, and the port's in-memory
 * implementation in production code.
 *
 * Mars's ruling 2026-12-05 ~08:46 EST (#7224, corrected — it
 * supersedes the ~08:25 "move the twin to tests" direction):
 * the in-memory adapters stay part of production code under
 * src/. What changes is how they are selected: ONLY through
 * the externalized managed setting
 * (`trades.inMemoryEnabled`, src/config/tradesInMemoryMode.ts),
 * OFF by default. The composition root (createTradePorts.ts)
 * is the one place that reads the setting; no other code path
 * may select in-memory, and there is NO silent fallback — when
 * the D1 binding is unbound and the mode is not explicitly
 * enabled, the root fails closed (or falls back to the DO
 * adapter via the #6609 lever), never to this twin.
 *
 * Pattern: the marketplace twin (inMemoryMarketplaceAdapter.ts)
 * — delegate every method to an InMemoryRepository and return
 * promises. The twin stores records as-is, so an absent
 * optional field stays absent there (the #4386 disclosed leg
 * difference: the D1 leg maps absent → NULL → undefined on the
 * way back out).
 */
import type { TradeRecord } from "../types";
import { InMemoryRepository } from "./inMemoryOrmAdapters";
import type {
  RepositoryQueryOptions,
  RepositoryWhere,
} from "./repositoryPorts";
import type { TradePort } from "./tradePorts";

/** The in-memory trades adapter (conformance + in-memory mode). */
export class InMemoryTradeAdapter implements TradePort {
  readonly tableName = "mas_trades";
  private readonly inner: InMemoryRepository<TradeRecord>;

  constructor() {
    this.inner = new InMemoryRepository<TradeRecord>("mas_trades", "id");
  }

  async findMany(options?: RepositoryQueryOptions): Promise<TradeRecord[]> {
    return this.inner.findMany(options);
  }
  async findById(id: string): Promise<TradeRecord | null> {
    return this.inner.findById(id);
  }
  async findOne(where: RepositoryWhere): Promise<TradeRecord | null> {
    return this.inner.findOne(where);
  }
  async create(record: TradeRecord): Promise<TradeRecord> {
    return this.inner.create(record);
  }
  async update(
    id: string,
    updates: Partial<TradeRecord>,
  ): Promise<TradeRecord | null> {
    return this.inner.update(id, updates);
  }
  async upsert(record: TradeRecord): Promise<TradeRecord> {
    return this.inner.upsert(record);
  }
  async delete(id: string): Promise<boolean> {
    return this.inner.delete(id);
  }
  async count(where?: RepositoryWhere): Promise<number> {
    return this.inner.count(where);
  }
  async updateWhere(
    where: RepositoryWhere,
    set: Partial<TradeRecord>,
  ): Promise<number> {
    return this.inner.updateWhere(where, set);
  }
  async deleteWhere(where: RepositoryWhere): Promise<number> {
    return this.inner.deleteWhere(where);
  }
  async createOrIgnore(record: TradeRecord): Promise<boolean> {
    return this.inner.createOrIgnore(record);
  }
  async createOrReplace(record: TradeRecord): Promise<TradeRecord> {
    return this.inner.createOrReplace(record);
  }
}

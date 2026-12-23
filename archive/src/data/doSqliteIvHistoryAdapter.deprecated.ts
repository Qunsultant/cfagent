/** @deprecated superseded by D1 adapter; archived #7531 #CDO-mha7 */
/**
 * Retired DO-SQLite IV-history adapter (#7298 / #6116).
 * Superseded by `D1IvHistoryStore` in `src/data/d1IvHistoryAdapter.ts`.
 */
import type {
  IvBroker,
  IvHistoryCoverage,
  IvHistoryRecord,
  IvHistoryStore,
  IvSqlExecutor,
} from "./ivHistoryPorts";

/**
 * Compatibility export for callers that still name the retired DO adapter.
 * IV history is D1-authoritative; a Durable Object SQL handle is not a valid
 * store for this cross-instance series.
 */
export class SqlIvHistoryStore implements IvHistoryStore {
  constructor(_sql: IvSqlExecutor) {}

  private retired(): never {
    throw new Error(
      "DO-backed IV history is retired; compose the D1 IvHistoryStore instead",
    );
  }

  async record(_record: IvHistoryRecord): Promise<boolean> {
    return this.retired();
  }

  async get(
    _symbol: string,
    _date: string,
    _broker?: IvBroker,
  ): Promise<IvHistoryRecord | null> {
    return this.retired();
  }

  async listSeries(
    _symbol: string,
    _options?: { limit?: number; broker?: IvBroker },
  ): Promise<IvHistoryRecord[]> {
    return this.retired();
  }

  async coverage(_symbol: string, _broker?: IvBroker): Promise<IvHistoryCoverage> {
    return this.retired();
  }

  async listSymbols(_options?: { broker?: IvBroker }): Promise<string[]> {
    return this.retired();
  }
}

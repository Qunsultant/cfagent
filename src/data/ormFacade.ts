/**
 * src/data/ormFacade.ts — #7530 DO-exit: the ORM core's
 * composition facade over D1 (AGENT_DB).
 *
 * DatabaseORM keeps the familiar accessor shape, but every
 * repository property is an async D1 port composed by
 * createOrmPorts (src/data/createOrmPorts.ts); a missing
 * AGENT_DB binding fails closed at construction — there is
 * no Durable Object fallback. The raw DO passthroughs
 * (exec / execQuery / getSql) and initializeSchema are gone:
 * D1 DDL runs pre-deploy and consumers take ports, never a
 * raw handle. src/orm/index.ts is a §22 re-export shim over
 * this module.
 *
 * #CDO-mha7
 */
import { BusinessError } from "../outcomes/outcomeAspects";
import type { RevenueSummary, WatchlistRecord } from "../types";
import type { IndexEnv } from "@supra/doc/storage";
import { D1UsageEventStore } from "@supra/lin";
import { createMarketplacePorts } from "./createMarketplacePorts";
import { createOrmPorts, type OrmPorts } from "./createOrmPorts";
import { computeRevenueSummaryFromRows, type MarketplacePorts } from "./marketplacePorts";
// Import order is load-bearing (#7530): the D1 composition
// roots above must evaluate before scheduledReports, whose
// graph reaches optionsProviderContext; reversing this order
// hits a TDZ cycle (DATA_PROVIDER_IDS undefined at module init).
import {
  storeReportAtGeneration,
  type ScheduledReportInput,
  type CanonicalStoreResult,
} from "../services/scheduledReports";
import {
  diagnoseAuditChain,
  type AuditChainDiagnosis,
  type AuditChainRow,
} from "@supra/sec/audit/auditChain";

export type { SqlStorage } from "./repositoryPorts";
export type { RepositoryQueryOptions as QueryOptions } from "./repositoryPorts";

export interface TableMetadata {
  name: string;
  description: string;
  rowCount: number;
  columns: Array<{ name: string; type: string; isPrimary: boolean }>;
}

/**
 * Issue #781: thrown when a persistence-backed flow runs without an
 * injected DatabaseORM. Failing loud at the point of use is the
 * contract: a caller that cannot persist must say so, never
 * fabricate answers from an empty ledger.
 */
export class MissingOrmError extends Error {
  constructor(context: string) {
    super(
      `${context} requires a DatabaseORM, but none was injected. ` +
        `Refusing to run against a no-op ORM: reads would silently return empty and writes would silently vanish (issue #781).`,
    );
    this.name = "MissingOrmError";
  }
}

/**
 * Issue #781: return the injected ORM or throw {@link MissingOrmError}.
 * `context` names the calling flow so the failure identifies which
 * wiring is missing.
 */
export function requireOrm(orm: DatabaseORM | undefined, context: string): DatabaseORM {
  if (!orm) throw new MissingOrmError(context);
  return orm;
}

/**
 * Issue #2178 (Q7 S1): verify the stored mas_events chain in
 * chain order (created_at, id — the D1 reader's window order).
 * Pre-chain rows are a genesis boundary (see
 * verifyAuditChain); a bypass writer that inserts without
 * chaining after chaining started fails verification.
 */
export async function diagnoseStoredAuditChain(orm: DatabaseORM): Promise<AuditChainDiagnosis> {
  const rows = await orm.events.findMany({ orderBy: "created_at ASC, id ASC" });
  const chainRows: AuditChainRow[] = rows.map((r) => ({
    id: r.id,
    sessionId: r.sessionId,
    type: r.type,
    agent: r.agent,
    payload: typeof r.payload === "string" ? r.payload : JSON.stringify(r.payload ?? {}),
    createdAt: r.createdAt,
    previousEventHash: r.previousEventHash ?? null,
    eventHash: r.eventHash ?? "",
  }));
  return diagnoseAuditChain(chainRows);
}

export async function verifyStoredAuditChain(orm: DatabaseORM): Promise<boolean> {
  return (await diagnoseStoredAuditChain(orm)).valid;
}

export class DatabaseORM {
  public categories: OrmPorts["categories"];
  public referrals: OrmPorts["referrals"];
  public ads: OrmPorts["ads"];
  public externalAds: OrmPorts["externalAds"];
  public transactions: OrmPorts["transactions"];
  /**
   * Issue #5235: the usage_events meter store over D1. The
   * revenue summary reads it for the coverage cut; nothing
   * else reads it through the facade.
   */
  public usageEvents: D1UsageEventStore;
  public messages: OrmPorts["messages"];
  public memory: OrmPorts["memory"];
  /** Read-only mas_events chain reader (no unchained writer). */
  public events: OrmPorts["events"];
  public webhookReplay: OrmPorts["webhookReplay"];
  public trades: OrmPorts["trades"];
  public watchlists: OrmPorts["watchlists"];
  public optionsChainCache: OrmPorts["optionsChainCache"];
  /** Scheduled-run reports (issue #278) over D1 mas_reports. */
  public reports: OrmPorts["reports"];
  public settings: OrmPorts["settings"];
  public settingsRead: OrmPorts["settingsRead"];

  private marketplacePortsPromise: Promise<MarketplacePorts> | null = null;
  private readonly db: D1Database;

  constructor(db: D1Database | undefined | null) {
    if (!db) {
      throw new BusinessError(
        "DatabaseORM requires the D1 AGENT_DB binding " + "(fail closed, no DO fallback, #7530)",
      );
    }
    this.db = db;
    const ports = createOrmPorts(db);
    this.categories = ports.categories;
    this.referrals = ports.referrals;
    this.ads = ports.ads;
    this.externalAds = ports.externalAds;
    this.transactions = ports.transactions;
    this.usageEvents = new D1UsageEventStore(db);
    this.messages = ports.messages;
    this.memory = ports.memory;
    this.events = ports.events;
    this.webhookReplay = ports.webhookReplay;
    this.trades = ports.trades;
    this.watchlists = ports.watchlists;
    this.optionsChainCache = ports.optionsChainCache;
    this.reports = ports.reports;
    this.settings = ports.settings;
    this.settingsRead = ports.settingsRead;
  }

  /**
   * The marketplace ports over D1 (schema-ensured + seeded,
   * memoized per facade instance).
   */
  public marketplacePorts(): Promise<MarketplacePorts> {
    if (!this.marketplacePortsPromise) {
      this.marketplacePortsPromise = createMarketplacePorts(this.db);
    }
    return this.marketplacePortsPromise;
  }

  /**
   * Introspects the D1 schema and returns metadata for the
   * ORM core's tables (marketplace tables under their D1
   * agent_* names).
   */
  async listTables(includeExtensions: boolean = false): Promise<TableMetadata[]> {
    const tableDescriptions: Record<string, string> = {
      agent_categories: "Referral categories taxonomy for partner links",
      agent_referrals: "User-submitted affiliate and community referral links",
      agent_ads: "Direct sponsored offers and partner marketplace promotions",
      agent_external_ads: "External ad network inventory, placements, and live earnings",
      mas_transactions:
        "Financial ledger with Agent DID signatures across Stripe, PayPal, Lemon Squeezy",
      mas_messages: "Persistent conversation history and multi-turn prompt transcripts",
      mas_memory: "Session facts and long-term user preferences key-value store",
      mas_events: "Real-time audit log of router decisions, HITL approvals, and agent executions",
      webhook_replay_nonces:
        "Inbound webhook replay-protection nonces (provider-derived event identities, 24h TTL)",
      mas_trades: "E*TRADE brokerage trading orders with cryptographic Agent DID attestation",
      mas_reports:
        "Durable reports generated by scheduled runs (screener, IV collection, retention), searchable by the NextGenTP agent",
    };

    if (includeExtensions) {
      tableDescriptions.mas_watchlists =
        "E*TRADE and local durable watchlists with saved screen results and stock ticker sets";
    }

    const result: TableMetadata[] = [];
    for (const tbl of Object.keys(tableDescriptions)) {
      try {
        const countRow = await this.db
          .prepare(`SELECT COUNT(*) AS n FROM ${tbl}`)
          .first<{ n: number }>();
        const info = await this.db
          .prepare(`PRAGMA table_info(${tbl})`)
          .all<{ name: string; type: string; pk: number }>();
        result.push({
          name: tbl,
          description: tableDescriptions[tbl],
          rowCount: Number(countRow?.n ?? 0),
          columns: (info.results ?? []).map((col) => ({
            name: col.name,
            type: col.type,
            isPrimary: Boolean(col.pk),
          })),
        });
      } catch {
        // Table may not exist yet
      }
    }
    return result;
  }

  /**
   * Reads raw table data with optional limit, offset, and keyword
   * filter. Rows are the stored (snake_case) shape, newest first
   * when the table has a created_at column.
   */
  async getTableData(
    tableName: string,
    options: { limit?: number; offset?: number; search?: string } = {},
  ): Promise<{ tableName: string; total: number; rows: any[] }> {
    const cleanTable = tableName.replace(/[^a-zA-Z0-9_]/g, "");
    // #7530 DO-exit: the marketplace ports write the agent_* D1
    // tables; the legacy mas_* names (route default, NLQ plans,
    // allow-list) name the same tables and must read the written
    // rows, not the empty duplicate mas_* tables. The requested
    // name is preserved in the result shape.
    const legacyMarketplaceTables: Record<string, string> = {
      mas_categories: "agent_categories",
      mas_referrals: "agent_referrals",
      mas_ads: "agent_ads",
      mas_external_ads: "agent_external_ads",
    };
    const physicalTable = legacyMarketplaceTables[cleanTable] ?? cleanTable;
    const limit = Math.min(Math.max(options.limit || 50, 1), 200);
    const offset = Math.max(options.offset || 0, 0);

    const countRow = await this.db
      .prepare(`SELECT COUNT(*) AS n FROM ${physicalTable}`)
      .first<{ n: number }>();
    const total = Number(countRow?.n ?? 0);

    const info = await this.db
      .prepare(`PRAGMA table_info(${physicalTable})`)
      .all<{ name: string; type: string }>();
    const columns = info.results ?? [];
    const hasCreatedAt = columns.some((c) => c.name === "created_at");

    const params: unknown[] = [];
    let where = "";
    if (options.search && options.search.trim()) {
      const textCols = columns.filter(
        (c) => c.type.toUpperCase().includes("CHAR") || c.type.toUpperCase().includes("TEXT"),
      );
      if (textCols.length > 0) {
        const pattern = `%${options.search.trim().toLowerCase()}%`;
        where = ` WHERE (${textCols.map((c) => `LOWER(${c.name}) LIKE ?`).join(" OR ")})`;
        for (const _col of textCols) params.push(pattern);
      }
    }
    const orderBy = hasCreatedAt ? " ORDER BY created_at DESC" : "";
    const rowsResult = await this.db
      .prepare(`SELECT * FROM ${physicalTable}${where}${orderBy} LIMIT ? OFFSET ?`)
      .bind(...params, limit, offset)
      .all<Record<string, unknown>>();

    return {
      tableName: cleanTable,
      total,
      rows: rowsResult.results ?? [],
    };
  }

  /**
   * Computes comprehensive platform revenue analytics across all
   * streams. Issue #3185: an optional tenantId scopes the meter
   * coverage cut to that tenant; all other cuts stay
   * platform-wide (see computeRevenueSummaryFromRows).
   */
  async getRevenueSummary(tenantId?: string): Promise<RevenueSummary> {
    const [externalAds, ads, transactions, referrals, usageEvents] = await Promise.all([
      this.externalAds.findMany(),
      this.ads.findMany(),
      this.transactions.findMany(),
      this.referrals.findMany(),
      this.usageEvents.listAllWithDetail(),
    ]);
    return computeRevenueSummaryFromRows(
      { externalAds, ads, transactions, referrals, usageEvents },
      tenantId != null ? { tenantId } : undefined,
    );
  }

  // =========================================================================
  // Watchlist Persistence Layer (D1)
  // =========================================================================

  async saveWatchlist(params: {
    id?: string;
    name: string;
    userLogin: string;
    symbols: string[];
    items?: any[];
    source?: string;
  }): Promise<WatchlistRecord> {
    const now = new Date().toISOString();
    const id = params.id || `wl_${crypto.randomUUID().slice(0, 10)}`;
    const existing = await this.watchlists.findById(id);

    const record: WatchlistRecord = {
      id,
      name: params.name.trim(),
      userLogin: params.userLogin,
      symbolsJson: JSON.stringify(
        Array.from(new Set(params.symbols.map((s) => s.toUpperCase().trim()))),
      ),
      itemsJson: params.items ? JSON.stringify(params.items) : undefined,
      source: params.source || "local_durable_sqlite",
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    if (existing) {
      await this.watchlists.update(id, record);
    } else {
      await this.watchlists.create(record);
    }

    return record;
  }

  async getWatchlists(userLogin?: string): Promise<WatchlistRecord[]> {
    if (userLogin) {
      return this.watchlists.findMany({
        where: { userLogin },
        orderBy: "updated_at DESC",
      });
    }
    return this.watchlists.findMany({ orderBy: "updated_at DESC" });
  }

  async getWatchlistById(id: string): Promise<WatchlistRecord | null> {
    return this.watchlists.findById(id);
  }

  async getWatchlistByName(name: string, userLogin?: string): Promise<WatchlistRecord | null> {
    const cleanName = name.trim().toLowerCase();
    const all = await this.getWatchlists(userLogin);
    return all.find((w) => w.name.toLowerCase() === cleanName) || null;
  }

  async deleteWatchlist(id: string): Promise<boolean> {
    return this.watchlists.delete(id);
  }

  // =========================================================================
  // Options Chain Persistence & Caching Layer (D1)
  // =========================================================================

  async getOptionsChain(symbol: string): Promise<{
    expirations: any[];
    chains: any[];
    fetchedAt: number;
    contractCount: number;
  } | null> {
    const sym = symbol.toUpperCase().trim();
    const record = await this.optionsChainCache.findById(sym);
    if (!record) return null;
    if (Date.now() > record.expiresAt) return null;
    try {
      const chains = JSON.parse(record.chainsJson);
      return {
        expirations: JSON.parse(record.expirationsJson),
        chains,
        fetchedAt: record.fetchedAt,
        contractCount: chains.reduce(
          (count: number, chain: any) =>
            count +
            (chain.pairs || []).reduce(
              (pairCount: number, pair: any) =>
                pairCount + Number(Boolean(pair.call)) + Number(Boolean(pair.put)),
              0,
            ),
          0,
        ),
      };
    } catch {
      return null;
    }
  }

  async setOptionsChain(
    symbol: string,
    expirations: any[],
    chains: any[],
    ttlSeconds: number = 600,
  ): Promise<void> {
    const sym = symbol.toUpperCase().trim();
    const now = Date.now();
    const expiresAt = now + ttlSeconds * 1000;
    await this.optionsChainCache.upsert({
      id: sym,
      symbol: sym,
      expirationsJson: JSON.stringify(expirations),
      chainsJson: JSON.stringify(chains),
      fetchedAt: now,
      expiresAt,
    });
  }

  /**
   * Issue #308: single generate→store seam for reports, reached through
   * the ORM. Idempotent on input.generationId — one canonical row per
   * generation, no matter how many channels deliver it. Never throws.
   * Issue #1169 S4-1: the optional env threads the AI/Vectorize
   * bindings to the index hook; callers without bindings omit it and
   * their rows are covered by the backfill route instead.
   * Issue #6101 (step 8): the seam writes D1 agent_reports directly
   * (no DO row, no projector); async — callers must await it.
   */
  async storeCanonicalReport(
    input: ScheduledReportInput,
    env?: IndexEnv,
  ): Promise<CanonicalStoreResult | null> {
    return storeReportAtGeneration(input, env);
  }
}

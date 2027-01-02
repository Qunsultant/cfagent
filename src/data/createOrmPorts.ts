/**
 * src/data/createOrmPorts.ts — #7530 DO-exit: the composition
 * root for the ORM core's ports over D1 (AGENT_DB). A missing
 * binding fails closed; there is no Durable Object fallback.
 * Every port is async (D1 is async-only):
 *
 * - categories/referrals/ads/externalAds: the D1 marketplace
 *   repositories (agent_* fleet tables);
 * - transactions/memory/watchlists/optionsChainCache/
 *   webhookReplay/events: createOrmFamilyPorts (#7980);
 *   events is the READ-ONLY chain reader — mas_events writes
 *   stay with the D1 audit write path (Q7 chain semantics),
 *   there is no unchained writer on this root;
 * - messages/reports: the generic D1 repository engine
 *   (d1RepositoryAdapter) bound to mas_messages/mas_reports;
 * - trades: D1TradeAdapter; settings/settingsRead: the D1
 *   mas_settings port (createSettingsPorts).
 *
 * DatabaseORM (ormFacade.ts) composes the same ports for the
 * accessor shape; consumers that need only ports compose here.
 *
 * #CDO-mha7
 */
import { BusinessError } from "../outcomes/outcomeAspects";
import type { CanonicalReportRecord } from "@supra/doc/storage";
import { createOrmFamilyPorts } from "./createOrmFamilyPorts";
import {
  createSettingsPort,
  type AsyncSettingsFamilyPort,
} from "./createSettingsPorts";
import {
  createD1MarketplaceDb,
  createD1MarketplacePorts,
} from "./d1MarketplaceAdapter";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { D1RepositoryAdapter } from "./d1RepositoryAdapter";
import { createD1TradeDb, D1TradeAdapter } from "./d1TradeAdapter";
import { masMessages, masReports } from "./drizzleSchema";
import type { AsyncEventLogReaderPort } from "./eventLogPorts";
import type {
  AdPort,
  CategoryPort,
  ExternalAdPort,
  ReferralPort,
} from "./marketplacePorts";
import type { AsyncMemoryPort } from "./memoryPorts";
import type { AsyncOptionsChainCachePort   } from "@supra/res/data/ports/optionsChainCachePorts";
import type { AsyncFullRepositoryPort } from "./repositoryPorts";
import type { TradePort } from "./tradePorts";
import type { AsyncTransactionLedgerPort } from "./transactionLedgerPorts";
import type { AsyncWatchlistPort } from "./watchlistPorts";
import type { AsyncWebhookReplayPort } from "@supra/sec";
import type { MessageRecord } from "../types";

/** Async twin of MessagePort over D1 mas_messages. */
export interface AsyncMessagePort
  extends AsyncFullRepositoryPort<MessageRecord> {
  idsCreatedBefore(cutoffIso: string, limit: number): Promise<string[]>;
  deleteBySessionId(sessionId: string): Promise<number>;
}

class D1MessageRepository
  extends D1RepositoryAdapter<MessageRecord>
  implements AsyncMessagePort
{
  async idsCreatedBefore(
    cutoffIso: string,
    limit: number,
  ): Promise<string[]> {
    const rows = await this.findMany({
      where: { createdAt: { $lt: cutoffIso } },
      orderBy: "created_at ASC",
      limit,
    });
    return rows.map((r) => r.id).filter((id) => id.length > 0);
  }

  async deleteBySessionId(sessionId: string): Promise<number> {
    // Verified before/after count, exactly as the DO adapter:
    // the return is the rows actually gone.
    const before = await this.count({ sessionId });
    await this.deleteWhere({ sessionId });
    return before - (await this.count({ sessionId }));
  }
}

/** The D1 port set for one AGENT_DB binding. */
export interface OrmPorts {
  categories: CategoryPort;
  referrals: ReferralPort;
  ads: AdPort;
  externalAds: ExternalAdPort;
  transactions: AsyncTransactionLedgerPort;
  messages: AsyncMessagePort;
  memory: AsyncMemoryPort;
  /** Read-only chain reader; no unchained mas_events writer. */
  events: AsyncEventLogReaderPort;
  webhookReplay: AsyncWebhookReplayPort;
  trades: TradePort;
  watchlists: AsyncWatchlistPort;
  optionsChainCache: AsyncOptionsChainCachePort;
  reports: AsyncFullRepositoryPort<CanonicalReportRecord>;
  settingsRead: AsyncSettingsFamilyPort;
  settings: AsyncSettingsFamilyPort;
}

/** Compose the ORM ports over the bound AGENT_DB. */
export function createOrmPorts(
  d1: D1Database | undefined | null,
): OrmPorts {
  if (!d1) {
    throw new BusinessError(
      "ORM storage requires the D1 AGENT_DB binding " +
        "(fail closed, no DO fallback, #7530)",
    );
  }
  const marketplace = createD1MarketplacePorts(createD1MarketplaceDb(d1));
  const family = createOrmFamilyPorts({ AGENT_DB: d1 });
  const db = createDrizzleD1Db(d1, {
    schema: { masMessages, masReports },
  });
  const settings = createSettingsPort(d1);
  return {
    categories: marketplace.categories,
    referrals: marketplace.referrals,
    ads: marketplace.ads,
    externalAds: marketplace.externalAds,
    transactions: family.transactions,
    messages: new D1MessageRepository(db, {
      tableName: "mas_messages",
      table: masMessages,
      idField: "id",
    }),
    memory: family.memory,
    events: family.events,
    webhookReplay: family.webhookReplay,
    trades: new D1TradeAdapter(createD1TradeDb(d1)),
    watchlists: family.watchlists,
    optionsChainCache: family.optionsChainCache,
    reports: new D1RepositoryAdapter<CanonicalReportRecord>(db, {
      tableName: "mas_reports",
      table: masReports,
      idField: "id",
    }),
    settingsRead: settings,
    settings,
  };
}

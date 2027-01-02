/**
 * src/data/createOrmFamilyPorts.ts — issue #7980 (#7456 PR3):
 * the composition root for the ORM-core families' D1 ports
 * (memory, watchlists, transactions, promotions, options-chain
 * cache, webhook replay, events reader). This is the ONE place
 * env → adapter wiring lives for these families; domain code
 * imports the port types, never a store client.
 *
 * Fail-closed, no bridges (Mars 2026-12-17 full DO exit):
 * AGENT_DB unbound throws — never a DO adapter, never an
 * in-memory twin, never a silent fallback. There is no lever:
 * these ports exist only over D1, and the consumer cutover
 * slice binds consumers here family-by-family, deleting the
 * createOrmPorts(sql)/getOrm() DO compositions as each
 * family's consumers move (partial per-path wiring would be
 * dual DO+D1 residency, which is ruled out).
 *
 * Memoized per AGENT_DB binding (WeakMap), the
 * buildMarketplacePorts discipline: repeat calls from
 * routes/tools are free and share one drizzle db.
 *
 * SERVER-ONLY: the D1 adapters' graph is server-only.
 * Client-reachable modules import port TYPES only.
 */
import { BusinessError } from "../outcomes/outcomeAspects";
import { createDrizzleD1Db } from "./d1QueryLogger";
import {
  masEvents,
  masMemory,
  masOptionsChainCache,
  masPromotions,
  masTransactions,
  masWatchlists,
  webhookReplayNonces,
} from "./drizzleSchema";
import { D1EventLogReaderAdapter } from "./d1EventLogReaderAdapter";
import { D1MemoryAdapter } from "./d1MemoryAdapter";
import { D1OptionsChainCacheAdapter   } from "@supra/res/data/adapters/d1OptionsChainCacheAdapter";
import { D1PromotionsAdapter } from "./d1PromotionsAdapter";
import { D1TransactionLedgerAdapter } from "./d1TransactionLedgerAdapter";
import { D1WatchlistAdapter } from "./d1WatchlistAdapter";
import { D1WebhookReplayAdapter } from "@supra/sec";
import type { AsyncEventLogReaderPort } from "./eventLogPorts";
import type { AsyncMemoryPort } from "./memoryPorts";
import type { AsyncOptionsChainCachePort   } from "@supra/res/data/ports/optionsChainCachePorts";
import type { AsyncPromotionsPort } from "./promotionsPorts";
import type { AsyncTransactionLedgerPort } from "./transactionLedgerPorts";
import type { AsyncWatchlistPort } from "./watchlistPorts";
import type { AsyncWebhookReplayPort } from "@supra/sec";

/** The ORM-core families' D1 port set for one AGENT_DB binding. */
export interface OrmFamilyPorts {
  memory: AsyncMemoryPort;
  watchlists: AsyncWatchlistPort;
  transactions: AsyncTransactionLedgerPort;
  promotions: AsyncPromotionsPort;
  optionsChainCache: AsyncOptionsChainCachePort;
  webhookReplay: AsyncWebhookReplayPort;
  events: AsyncEventLogReaderPort;
}

const cache = new WeakMap<object, OrmFamilyPorts>();

/**
 * Build (or recall) the ORM-family D1 ports for one binding.
 * Throws when AGENT_DB is unbound — fail closed, no fallback.
 */
export function createOrmFamilyPorts(env: {
  AGENT_DB?: unknown;
}): OrmFamilyPorts {
  const binding = env?.AGENT_DB as D1Database | undefined;
  if (!binding) {
    throw new BusinessError("FAILURE_SETTINGS_STORE_UNAVAILABLE", {
      reason:
        "ORM-family storage requires the D1 AGENT_DB binding (fail closed, no DO fallback, #7980)",
    });
  }
  const key = binding as unknown as object;
  let ports = cache.get(key);
  if (!ports) {
    const db = createDrizzleD1Db(binding, {
      schema: {
        masMemory,
        masWatchlists,
        masTransactions,
        masPromotions,
        masOptionsChainCache,
        webhookReplayNonces,
        masEvents,
      },
    });
    ports = {
      memory: new D1MemoryAdapter(db),
      watchlists: new D1WatchlistAdapter(db),
      transactions: new D1TransactionLedgerAdapter(db),
      promotions: new D1PromotionsAdapter(db),
      optionsChainCache: new D1OptionsChainCacheAdapter(db),
      webhookReplay: new D1WebhookReplayAdapter(db),
      events: new D1EventLogReaderAdapter(db),
    };
    cache.set(key, ports);
  }
  return ports;
}

/**
 * Issue #7221 (#6935 S7 pre-work) — composition root for the
 * trades ports. This is the ONLY module that maps a host's
 * storage handles to the trades port implementations: domain
 * code imports this helper and the port types, never a store
 * client.
 *
 * Resolution (the #6609 per-store lever precedent —
 * CATALOG_D1_ENABLED / IV_HISTORY_D1_ENABLED, both `!== "false"`):
 * D1 is the default whenever AGENT_DB is bound, so
 * `tradesD1Enabled` answers "not explicitly opted out" — only
 * the exact string "false" forces the DO adapter (the rollback
 * lever). With the binding absent, or the lever off, the DO
 * adapter serves the port (the pre-move behaviour). With neither
 * a binding nor a DO handle, there is no port (undefined) and
 * callers keep today's no-persist behaviour — exactly the
 * absence discipline of the composition roots.
 *
 * Mars's ruling 2026-12-05 (~07:45 EST): "D1 is the only home
 * for data." There is NO dual-write with DO authoritative: the
 * lever rolls a consumer back to the DO adapter, it never writes
 * both homes. During transition the DO table holds legacy rows
 * being vacated, not a second home. The D1 table starts EMPTY —
 * no backfill, no copy of the DO rows.
 *
 * Mars's ruling 2026-12-05 (~07:56 EST): service code must run
 * on any isolate and never reach for an environment-specific
 * binding. This root is the ONE place env → adapter wiring
 * lives; the D1 adapter is the only file that touches the D1
 * binding. Client-reachable modules (ETradeService,
 * ETradeTradingPlatform) resolve through the registered provider
 * (tradePortsProvider.ts), never by importing this root.
 *
 * Mars's ruling 2026-12-05 (~08:46 EST, #7224 corrected — it
 * supersedes the ~08:25 "move the twin to tests" direction):
 * the in-memory twin stays part of production code under src/,
 * as the port's in-memory implementation. It is selected ONLY
 * through the externalized managed setting
 * (`trades.inMemoryEnabled`, src/config/tradesInMemoryMode.ts),
 * OFF by default — never silently, never by default, never by
 * a code path. This root is the one place that reads the
 * setting (callers hand it their settings reader via opts;
 * callers without one resolve on the env carrier + default).
 * When the D1 binding is unbound and the mode is not
 * explicitly enabled, the root fails closed (or falls back to
 * the DO adapter via the #6609 lever) — never to in-memory.
 *
 * This module is SERVER-ONLY: the D1 adapter's graph is
 * server-only (the #2303 lesson). Client-reachable modules must
 * import the port TYPES from tradePorts.ts (type-only, erased
 * at compile time), never this root.
 */
import { createD1TradeDb, D1TradeAdapter } from "./d1TradeAdapter";
import { InMemoryTradeAdapter } from "./inMemoryTradeAdapter";
import {
  resolveTradesInMemoryEnabled,
  TRADES_IN_MEMORY_SETTING_KEY,
} from "../config/tradesInMemoryMode";
import type { RepositoryPort } from "./repositoryPorts";
import type { TradeRecord } from "../types";
import type { TradePort } from "./tradePorts";
import { SyncTradePortAdapter } from "./tradePorts";

/** The DO adapter, re-exported from the port module (its home). */
export { SyncTradePortAdapter } from "./tradePorts";

/**
 * Env selection for the D1 trades adapter: D1 is the default
 * whenever AGENT_DB is bound — only the exact string "false"
 * forces the DO adapter (the rollback lever). An absent env
 * cannot bind D1, so it answers the lever default (true) and
 * the caller falls through on the missing binding.
 */
export function tradesD1Enabled(env?: {
  TRADES_D1_ENABLED?: string;
}): boolean {
  return env?.TRADES_D1_ENABLED !== "false";
}

/**
 * Options for the composition root: callers that hold a
 * settings reader hand it over so the root can read the
 * in-memory mode setting (the root is the one place that
 * reads it). Callers without a reader resolve on the env
 * carrier + the default (OFF).
 */
export type TradePortsOptions = {
  readSetting?: (key: string) => string | null | undefined | Promise<string | null | undefined>;
};

/**
 * The trades in-memory mode (#7224, corrected 2026-12-05
 * ~08:46 EST, Mars): ONLY an explicit enable — managed
 * setting `trades.inMemoryEnabled` > env carrier
 * `TRADES_IN_MEMORY_ENABLED` > default OFF — selects the
 * in-memory twin. Strict parse (only the literal "true"
 * enables); anything else falls through to OFF.
 */
export async function tradesInMemoryEnabled(
  env?: { TRADES_IN_MEMORY_ENABLED?: string },
  opts?: TradePortsOptions,
): Promise<boolean> {
  return resolveTradesInMemoryEnabled({
    managed: await opts?.readSetting?.(TRADES_IN_MEMORY_SETTING_KEY),
    env: env?.TRADES_IN_MEMORY_ENABLED,
  });
}

/**
 * The in-memory trades port (the twin): selected ONLY by the
 * composition root when the in-memory mode is explicitly
 * enabled (see tradesInMemoryEnabled). Never a fallback —
 * nothing calls this factory except createTradePorts.
 */
export function createInMemoryTradePorts(): TradePort {
  return new InMemoryTradeAdapter();
}

/** The DO trades handle a host passes in (the sync `orm.trades`). */
export type TradeOrmInput = {
  trades?: RepositoryPort<TradeRecord> | null;
} | null | undefined;

/**
 * Compose the trades port over a host's env + DO handle: the
 * in-memory twin when the in-memory mode is explicitly
 * enabled (managed setting / env carrier, default OFF — never
 * a silent fallback), else the D1 adapter when AGENT_DB is
 * bound and the lever is not off, else the DO adapter over
 * the host's sync trades repository, else undefined (no
 * persist — today's absence behaviour).
 */
export async function createTradePorts(
  env?: {
    AGENT_DB?: unknown;
    TRADES_D1_ENABLED?: string;
    TRADES_IN_MEMORY_ENABLED?: string;
  },
  orm?: TradeOrmInput,
  opts?: TradePortsOptions,
): Promise<TradePort | undefined> {
  if (await tradesInMemoryEnabled(env, opts)) {
    return await createInMemoryTradePorts();
  }
  if (tradesD1Enabled(env) && env?.AGENT_DB) {
    return new D1TradeAdapter(createD1TradeDb(env.AGENT_DB as D1Database));
  }
  if (orm?.trades) {
    return new SyncTradePortAdapter(orm.trades);
  }
  return undefined;
}

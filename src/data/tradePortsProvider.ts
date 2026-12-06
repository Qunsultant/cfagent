/**
 * src/data/tradePortsProvider.ts — #7221 (#6935 S7 pre-work):
 * the registered trades-ports builder.
 *
 * Why this exists: the two modules that need the trades port at
 * runtime (ETradeService, ETradeTradingPlatform) are reachable
 * from the CLIENT bundle through the trading barrel, and the
 * builder's module graph (D1 adapters → the shared drizzle
 * wiring) is server-only — a static OR dynamic import from
 * those modules breaks the client build. So the builder is
 * registered once by the worker entry (src/server.ts, the server
 * composition root) and consumers resolve it through here.
 * Unregistered contexts (tests, the client bundle) resolve to
 * undefined, and every consumer keeps its legacy no-persist
 * behaviour — the same absence discipline as the composition
 * roots themselves.
 *
 * This module imports TYPES only and is client-safe.
 *
 * #CDO-mha7
 */

import type { RepositoryPort } from "./repositoryPorts";
import type { TradeRecord } from "../types";
import type { TradePort } from "./tradePorts";

/** The DO trades handle a builder caller passes in (the sync `orm.trades`). */
export type TradePortsOrmInput = {
  trades?: RepositoryPort<TradeRecord> | null;
} | null | undefined;

export type TradePortsBuilder = (
  env: { AGENT_DB?: unknown; TRADES_D1_ENABLED?: string },
  orm?: TradePortsOrmInput,
) => Promise<TradePort | undefined>;

let registeredBuilder: TradePortsBuilder | null = null;

/** Register the production trades-ports builder (server entry only). */
export function registerTradePortsBuilder(builder: TradePortsBuilder): void {
  registeredBuilder = builder;
}

/**
 * Build the trades port through the registered builder, or
 * resolve to undefined when none is registered (legacy
 * no-persist behaviour).
 */
export function buildRegisteredTradePorts(
  env: { AGENT_DB?: unknown; TRADES_D1_ENABLED?: string },
  orm?: TradePortsOrmInput,
): Promise<TradePort | undefined> {
  if (!registeredBuilder) {
    return Promise.resolve(undefined);
  }
  return registeredBuilder(env, orm);
}

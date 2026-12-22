/**
 * Issue #7743 — catalogue: broker picker. Issue #8016: the one broker
 * definition, including which broker modes (./modes.ts BROKER_MODES)
 * each broker offers. The server vocabulary broker axis derives from
 * the brokers that declare at least one mode — a registered broker
 * with no declared mode is in the catalogue but is not a
 * job-selectable broker until its modes are declared here.
 */
import { picker, type PickerLifecycle } from "./types";
import type { BrokerModeId } from "./modes";

const broker = <const I extends string, const C extends string>(
  id: I, shortName: string, description: string, capability: C,
  precedence: number, modes: readonly BrokerModeId[],
  lifecycle: PickerLifecycle = "configured",
) => ({ ...picker("broker", id, shortName, description, capability, precedence, lifecycle), modes });

export const BROKERS = [
  broker("alpaca", "Alpaca", "Broker and market-data provider; paper mode has platform precedence.", "trading+quotes+optionsChains", 1, ["paper", "live"]),
  broker("etrade", "E*TRADE", "Broker and data provider (OAuth per user).", "trading+quotes+optionsChains", 2, ["paper", "live"]),
  broker("public", "Public.com", "Broker descriptor; adapter pending.", "trading", 3, ["live"], "registered"),
  broker("tastytrade", "tastytrade", "Broker and data provider.", "trading+quotes", 4, ["paper", "live"], "registered"),
  broker("ibkr", "IBKR", "Interactive Brokers via hosted MCP; broker registration.", "trading", 5, [], "registered"),
] as const;

export type BrokerSlug = (typeof BROKERS)[number]["id"];

/** Modes each broker offers; empty = registered, not job-selectable. */
export const BROKER_MODES_BY_ID: Record<BrokerSlug, readonly BrokerModeId[]> =
  Object.fromEntries(BROKERS.map((entry) => [entry.id, entry.modes])) as Record<
    BrokerSlug,
    readonly BrokerModeId[]
  >;

/**
 * Issue #8127 — brokers the options-strategy screen accepts, in
 * schema order. Defined once here (SupraReg catalogue) and consumed
 * by the SupraRes door schema; never a local list in a door.
 * "public" stays accepted at the schema layer (adapter pending,
 * registered above); the door's downstream optionChains capability
 * gate refuses it by name until its adapter lands.
 */
export const OPTIONS_STRATEGY_BROKER_IDS = ["etrade", "alpaca", "public"] as const;

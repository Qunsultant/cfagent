// superseded-by: src/supra/suprareg/catalogue/brokers.ts (#8070 archive absorption, Joint-Successors #8763)
/** #7827 item 1 — broker picker DERIVED from the one provider/broker
 * definition list (SupraTap seeds); brokers are providers, defined once.
 * #8016: each broker entry also carries the broker modes it offers for
 * job selection — derived from its execution definition (paper mode
 * declared or not); a registered broker with no execution adapter
 * offers no job-selectable mode until its modes are declared. */
import { BROKER_DEFINITIONS } from "../../supratap/seeds/providers";
import { picker, type PickerEntry } from "./types";
import type { BrokerModeId } from "./modes";

export interface BrokerPickerEntry extends PickerEntry {
  modes: readonly BrokerModeId[];
}

const brokerModes = (d: (typeof BROKER_DEFINITIONS)[number]): readonly BrokerModeId[] =>
  d.execution ? (d.execution.paperMode ? ["paper", "live"] : ["live"]) : [];

export const BROKERS: readonly BrokerPickerEntry[] = BROKER_DEFINITIONS.map((d, i) => ({
  ...picker("broker", d.id, d.displayName, d.description,
    d.id === "alpaca" || d.id === "etrade" ? "trading+quotes+optionsChains"
      : d.id === "tastytrade" ? "trading+quotes" : "trading",
    i + 1, d.lifecycleState === "registered" ? "registered" : "configured"),
  modes: brokerModes(d),
}));

export type BrokerSlug = (typeof BROKER_DEFINITIONS)[number]["id"];

/** Modes each broker offers; empty = registered, not job-selectable. */
export const BROKER_MODES_BY_ID: Record<BrokerSlug, readonly BrokerModeId[]> =
  Object.fromEntries(BROKERS.map((entry) => [entry.id, entry.modes])) as Record<
    BrokerSlug,
    readonly BrokerModeId[]
  >;

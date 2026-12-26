/**
 * #7827 item 1 — broker picker DERIVED from the one broker
 * definition list (SupraTap seeds; every broker is a provider).
 * Modes derive from the execution block: a registered broker with
 * no execution adapter declares no job-selectable mode, so the
 * vocabulary broker axis excludes it until its adapter lands.
 */
import { picker, type PickerEntry } from "./types";
import type { BrokerModeId } from "./modes";
import { BROKER_DEFINITIONS, type BrokerDefinitionId } from "@supra/tap/seed-definitions";

export interface BrokerPickerEntry extends PickerEntry {
  modes: readonly BrokerModeId[];
}

export const BROKERS: readonly BrokerPickerEntry[] = BROKER_DEFINITIONS.map((d) => ({
  ...picker(
    "broker",
    d.id,
    d.shortName ?? d.displayName,
    d.description,
    d.brokerCapability ?? d.capability,
    d.precedence,
    d.lifecycleState === "registered" ? "registered" : "configured",
  ),
  modes: d.execution
    ? d.execution.paperMode
      ? (["paper", "live"] as const)
      : (["live"] as const)
    : [],
}));

export type BrokerSlug = BrokerDefinitionId;

/** Modes each broker offers; empty = registered, not job-selectable. */
export const BROKER_MODES_BY_ID: Record<BrokerSlug, readonly BrokerModeId[]> = Object.fromEntries(
  BROKERS.map((entry) => [entry.id, entry.modes]),
) as Record<BrokerSlug, readonly BrokerModeId[]>;

/**
 * Issue #8127 — brokers the options-strategy screen accepts, in
 * schema order. Defined once here (SupraReg catalogue) and consumed
 * by the SupraRes door schema; never a local list in a door.
 * "public" stays accepted at the schema layer (adapter pending,
 * registered above); the door's downstream optionChains capability
 * gate refuses it by name until its adapter lands.
 */
export const OPTIONS_STRATEGY_BROKER_IDS = ["etrade", "alpaca", "public"] as const;

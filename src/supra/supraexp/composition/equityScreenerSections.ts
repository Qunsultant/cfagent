/**
 * Equity screener section composition (#7838 Slice 2).
 *
 * The composed Stock Screener surface is a list of stable section ids
 * classified generated/custom and by audience. Consumer composition
 * includes the research sections and no machinery (schedules are a
 * tenant surface elsewhere; this page's Schedules tab remains the
 * existing pilot tab until its own composition slice). The full
 * 114-section inventory (82 generated / 32 custom) is preserved:
 * sections not composed here stay reachable on their existing
 * surfaces (EquityHub, ScreenersHub, Reports) — nothing is removed.
 */
export interface ComposedSection {
  id: string;
  kind: "generated" | "custom";
  audience: "consumer" | "tenant" | "platform" | "admin";
  /** Inventory rows (§9 of the plan) this section carries. */
  inventory: ReadonlyArray<number>;
}

export const EQUITY_SCREENER_SECTIONS: ReadonlyArray<ComposedSection> = [
  { id: "equityhub.kpi-cards", kind: "custom", audience: "consumer", inventory: [] },
  { id: "equityhub.run-form", kind: "generated", audience: "consumer", inventory: [15, 16, 18, 19] },
  { id: "equityhub.run-digest", kind: "custom", audience: "consumer", inventory: [1, 4] },
  { id: "equityhub.opportunities-table", kind: "generated", audience: "consumer", inventory: [6] },
  { id: "equityhub.all-symbols-table", kind: "generated", audience: "consumer", inventory: [7] },
];

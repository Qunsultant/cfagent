/**
 * InvHub equity generated sections (#7838): the entire StockHub
 * section set as generated Fluent views. Section ids/titles derive
 * from the EquityHub composition registry (stocks, new-screen,
 * run-screen, research, patterns, opportunity-hunt, presets — the
 * Record below is keyed by EquityHubTabId, so a composition section
 * without generated wiring fails typecheck). Each section names only
 * its published operation + SupraReg picker bindings; form/table/run
 * wiring derives from the operation schema in invhub/surface.ts.
 * Sections whose operation is not published yet carry operation:
 * null and render the honest not-published state.
 */
import {
  EQUITYHUB_TABS_COMPOSITION,
  type EquityHubTabId,
} from "../../../composition/equityHubComposition";
import { STOCK_SCREEN_PROVIDERS } from "@supra/reg/client";
import type { GeneratedSectionDescriptor } from "../../surface";
import { EQUITY_SCREENER_SURFACE_CONTENT } from "../../../config/equityScreenerDelivery";

type SectionWiring = Omit<GeneratedSectionDescriptor, "id" | "area" | "title" | "kind">;

const RUN_FORM: SectionWiring["form"] = {
  submitLabel: "Run screen",
  // #8103: delivery selection is part of the run form. The page
  // form data carries pushToSlack/generatePdf (#8018 config
  // defaults); when the picked properties omitted them, the
  // strict schema's additionalProperties: false made AJV refuse
  // submit ("must NOT have additional properties") before any
  // request. Picked from the operation schema, never re-declared.
  pickProperties: ["universe", "providerId", "dataMode", "pushToSlack", "generatePdf"],
  pickers: [
    { property: "universe", kind: "universe", valueCase: "upper" },
    {
      property: "providerId",
      kind: "provider",
      includeIds: STOCK_SCREEN_PROVIDERS,
    },
  ],
  defaults: { universe: "NASDAQ100" },
};

const WIRING: Record<EquityHubTabId, SectionWiring> = {
  stocks: {
    operation: { path: "/api/v2/screener/runs?view=latest", method: "get" }, // #7949: view is a query, never a path segment
    table: {
      rowProperty: "stocks",
      ariaLabel: "Stocks",
      emptyText: "No screened stocks yet. Run a screen to populate this table.",
    },
  },
  "new-screen": {
    operation: { path: "/api/v2/screener/screens", method: "post" },
    form: RUN_FORM,
    // No table here: full evaluated results render once in the
    // one ScreenerResultsView below the form (live defect: this
    // duplicate table showed "No matches yet." over real results).
  },
  "run-screen": {
    operation: { path: "/api/v2/screener/screens", method: "post" },
    form: RUN_FORM,
    // No table here: full evaluated results render once in the
    // one ScreenerResultsView below the form (live defect: this
    // duplicate table showed "No matches yet." over real results).
  },
  research: {
    operation: { path: "/api/v2/screener/screens", method: "get" },
    table: {
      rowProperty: "stocks",
      ariaLabel: "Market research results",
      emptyText: "No research results yet.",
    },
  },
  patterns: {
    operation: { path: "/api/v2/screener/patterns", method: "get" },
    table: {
      rowProperty: "patterns",
      ariaLabel: "Patterns",
      emptyText: "No patterns yet.",
      presentationOnly: true,
      presentation: [
        { key: "pattern", title: "Pattern" },
        { key: "id", title: "Id" },
        { key: "description", title: "Description" },
        { key: "status", title: "Status" },
      ],
    },
  },
  "opportunity-hunt": {
    operation: { path: "/api/opportunity-hunt/run", method: "post" },
    form: { submitLabel: "Run hunt", pickProperties: [] },
    table: {
      rowProperty: "setups",
      ariaLabel: "Opportunity hunt results",
      emptyText: "No hunt results yet. Run the hunt to evaluate symbols.",
      presentationOnly: true,
      presentation: [
        { key: "symbol", title: "Symbol" },
        { key: "strategy", title: "Strategy" },
        { key: "direction", title: "Direction" },
        { key: "lastClose", title: "Last close" },
        { key: "entryPrice", title: "Entry" },
        { key: "levels.stopLoss", title: "Stop loss" },
        { key: "levels.takeProfit", title: "Take profit" },
        { key: "detail", title: "Detail" },
      ],
    },
  },
  presets: {
    operation: { path: "/api/v2/screener/presets", method: "get" },
    // Professional cards, never a raw table dump: name, description
    // and key criteria only; internal ids/scope/timestamps do not
    // render. Labels/formats are the externalized content catalogue.
    cards: {
      rowProperty: "presets",
      ariaLabel: "Presets",
      titleProperty: "name",
      kindProperty: "assetClass",
      criteriaProperty: "criteria",
      badgeProperties: ["assetClass", "scope"],
      actions: ["run", "edit", "clone"],
      runWhen: { property: "assetClass", value: "stocks" },
      content: {
        emptyText: EQUITY_SCREENER_SURFACE_CONTENT.presets.emptyText,
        descriptions: EQUITY_SCREENER_SURFACE_CONTENT.presets.descriptions,
        valueLabels: {
          assetClass: EQUITY_SCREENER_SURFACE_CONTENT.presets.assetClassLabels,
          scope: EQUITY_SCREENER_SURFACE_CONTENT.presets.scopeLabels,
        },
        actions: EQUITY_SCREENER_SURFACE_CONTENT.presets.actions,
        runUnavailable: EQUITY_SCREENER_SURFACE_CONTENT.presets.runUnavailable,
        nameLabel: EQUITY_SCREENER_SURFACE_CONTENT.presets.nameLabel,
        criteria: EQUITY_SCREENER_SURFACE_CONTENT.presets.criteria,
      },
    },
  },
};

// Rendered tabs only: run-screen is a view alias of new-screen
// (rendered: false in the composition) — including it duplicated
// the "Run a New Screen" tab on the v2 surface.
export const EQUITY_GENERATED_SECTIONS: ReadonlyArray<GeneratedSectionDescriptor> =
  EQUITYHUB_TABS_COMPOSITION.filter((tab) => tab.rendered).map((tab) => ({
    id: `invhub.equity.${tab.id}`,
    area: "equity" as const,
    title: tab.label,
    kind: "generated" as const,
    ...WIRING[tab.id],
  }));

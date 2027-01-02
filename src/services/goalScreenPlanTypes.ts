/**
 * Goal screen plan contract (leaf): the derived stock/options
 * filters and structures shared by goal dispatch and planners.
 */
import type { OptionScreenerFilter, StockScreenerFilter } from "../types";
import type { GoalKind } from "../data/goalScenarioPorts";
import type { Outlook } from "./researchTypes";
import type { ScreeningProviderAssetClass } from "../trading/screeningDescriptors";
import type { StockScreenRunSpec } from "../supra/supraflo/workflows/stockScreenSpecTypes";

export interface GoalScreenPlan {
  goalKind: GoalKind;
  outlook: Outlook;
  /** Taxonomy default structures for the goal (gate-admissible families). */
  structures: string[];
  stockFilter: StockScreenerFilter;
  optionsFilter: OptionScreenerFilter;
}

export interface GoalScreenHit {
  assetClass: ScreeningProviderAssetClass;
  providerId: string;
  symbol: string;
  /** Plan structures this underlying is a candidate for (options hits). */
  structures?: string[];
}

export interface GoalDrivenScreenResult {
  goalKind: GoalKind;
  outlook: Outlook;
  plan: GoalScreenPlan;
  /** Issue #2882: canonical stock-leg spec, present when stocks were requested. Additive record only — execution stays goal-owned. */
  stockSpec?: StockScreenRunSpec;
  status: "complete" | "partial" | "failed";
  hits: GoalScreenHit[];
  counts: {
    stocksScanned: number;
    stocksMatched: number;
    optionsUnderlyingsScanned: number;
    optionsContractsMatched: number;
    hits: number;
  };
  /** Present whenever any requested asset class failed (screenerEvents qualification). */
  partial?: {
    failedClasses: ScreeningProviderAssetClass[];
    reasons: Record<string, string>;
  };
  completedAt: string;
  /** Issue #1571: the data provider that produced this run's stock
   *  leg. Absent keeps the default (listings-feed) shape. */
  provider?: string;
  /** Issue #4436: the run's explicit Yahoo data mode, when the stock
   *  leg ran under one — carried so the PDF provenance and the Runs
   *  read surface name the mode (delayed quotes, stocks only,
   *  testing framing for full-dataset), never a broker's live run.
   *  Replaces the #1571 E*TRADE-named fallback marker. */
  yahooDataMode?: import("../supra/supraflo/workflows/stockScreenPlanner").YahooDataMode;
  /** Issue #1998: persisted-gather summary for the stock leg, when
   *  the leg ran through the gather hook. Absent = no gather (the
   *  leg refused technical filters or did not need them). */
  gather?: import("../types").StockScreenGatherSummary;
  /** Issue #1335: stored report artifacts (PDF + XLSX + CSV), set by
   *  the agent after the run completes — 0-hit runs included. Each
   *  format records its own generated/failed state; a failed artifact
   *  never fails the run. */
  pdfKey?: string;
  pdfStatus?: "generated" | "failed";
  pdfError?: string;
  xlsxKey?: string;
  xlsxStatus?: "generated" | "failed";
  xlsxError?: string;
  csvKey?: string;
  csvStatus?: "generated" | "failed";
  csvError?: string;
}

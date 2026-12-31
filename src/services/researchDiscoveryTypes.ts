/**
 * Research discovery result contracts (leaf): the candidate / fit /
 * result shapes shared by researchDiscovery, the kernel mapping,
 * and fit discovery — without the pipeline graph.
 */
import type { ResearchLeg, StructureEconomics } from "./researchEconomics";
import type { ChainProvenance, IdeaStatus, Outlook } from "./researchGates";
import type { GoalKind } from "../data/goalScenarioPorts";
import type { ScenarioDefinition } from "./scenarioTypes";

export interface DiscoveryCandidate {
  symbol: string;
  /** Dominant economics family / pipeline structure id used for gating. */
  structure: string;
  /** Full identity (hybrid names live here, e.g. "Iron Condor + Call Butterfly"). */
  label: string;
  source: "catalog" | "composed";
  operator?: string;
  legs: ResearchLeg[];
  /**
   * #1256 remainder — nullable: the kernel candidate contract allows
   * economics null (unpriced ⇒ Unverified, never fabricated), and the
   * discovery contract must be able to carry such a candidate back
   * from a kernel run instead of dropping it or inventing figures.
   * Every consumer must handle null explicitly (absent, never zero).
   */
  economics: StructureEconomics | null;
  status: IdeaStatus;
  provenance: ChainProvenance;
  definedRisk: boolean;
  marginEstimate: number | null;
  assignmentRisk: boolean;
  gateReasons: string[];
  limitations: string[];
  scenario: {
    worstPnlTotal: number;
    meanPnlTotal: number;
    bestPnlTotal: number;
    withinConstraints: boolean;
  };
}

export interface DiscoveryRejected {
  structure: string;
  reason: string;
}

export interface NameDiscoveryResult {
  symbol: string;
  outlook: Outlook;
  provenance: ChainProvenance;
  candidates: DiscoveryCandidate[];
  rejected: DiscoveryRejected[];
  /** Catalog ids admissible for the outlook that this phase cannot yet construct from a provider chain. */
  notConstructible: string[];
  /** Catalog ids the thesis gate does not admit for this outlook (counted, listed in full). */
  inadmissibleCatalogIds: string[];
  limitations: string[];
}

export type FitComponent =
  "liquidity" | "ivFit" | "termStructureFit" | "earningsDistance" | "correlation" | "trackRecord";

export interface NameFit {
  symbol: string;
  structure: string;
  status: IdeaStatus;
  provenance: ChainProvenance;
  fitScore: number;
  components: Record<FitComponent, number | null>;
  missingComponents: FitComponent[];
  /**
   * #1256 remainder — nullable, mirroring DiscoveryCandidate: a fit
   * whose candidate carries no economics reports economics absent,
   * never a zero-filled summary.
   */
  economics: {
    netDebit: number;
    netCredit: number;
    maxLoss: number;
    maxGain: number | null;
  } | null;
  /**
   * #1256 — genuine falsification evidence for this fit, built by
   * buildFitFalsificationEvidence at discovery time from the fit's
   * own evaluated record (gate verdict + live chain/quote session +
   * evaluated components). Absent ⇒ the kernel's falsify stage
   * demotes the fit to unverified (never silently qualified).
   */
  falsificationEvidence?: string;
}

/**
 * #1256 — build genuine falsification evidence for a strategy→name
 * fit. This is NOT a placeholder: every element names an evaluation
 * that actually ran in discoverNamesForStrategy for this symbol —
 * the structure passed gateComposedCandidate (falsificationPresent)
 * against the live quote + chain, and the fit components were
 * computed from that same session. A ranked fit has passed every
 * falsifying condition the path checks (no quote, no chain,
 * unbuildable structure, gate rejection, null economics — each lands
 * the symbol in `rejected`, never in `ranked`), so the evidence
 * records those checks as evaluated-and-not-triggered, with their
 * inputs. Two fits with different evaluated records produce
 * different strings; a fit with no evaluated record carries no
 * evidence at all (undefined), and falsify demotes it.
 */
export interface StrategyDiscoveryResult {
  structure: string;
  ranked: NameFit[];
  rejected: Array<{ symbol: string; reason: string }>;
  limitations: string[];
}
export type DiscoveryModeRequest =
  | {
      direction: "name_to_strategies";
      symbol: string;
      outlook: Outlook;
      goalKind?: GoalKind;
      scenario?: ScenarioDefinition;
      now?: number;
      repairPosition?: { legs: ResearchLeg[]; currentPnlPerUnit: number };
    }
  | {
      direction: "strategy_to_names";
      structure: string;
      outlook: Outlook;
      symbols?: string[];
      universe?: string;
      goalKind?: GoalKind;
      now?: number;
    };

export type DiscoveryModeResult =
  | { direction: "name_to_strategies"; result: NameDiscoveryResult }
  | { direction: "strategy_to_names"; result: StrategyDiscoveryResult };

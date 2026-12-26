/**
 * Goal scenario contract types (leaf): shared by the scenario
 * engine and workflow ports without pulling the engine graph.
 */
import type { GoalKind } from "../data/goalScenarioPorts";
import type { Outlook } from "./researchTypes";

export interface ScenarioShockGrid {
  /** Underlying price shocks, in percent (e.g. -10 = −10%). */
  pricePct: number[];
  /** Relative IV shifts (e.g. -0.3 = −30% IV), as valueAtHorizon takes them. */
  ivShift: number[];
  /** Horizon offsets, in days forward. */
  daysForward: number[];
}

export interface ScenarioConstraints {
  /** Total budget for the scenario, in dollars. */
  budget?: number;
  /** Maximum acceptable loss over the grid, in dollars. */
  maxLoss?: number;
  /** Risk budget as a fraction of portfolio value (0–1). */
  riskBudgetPct?: number;
  /** Contracts assumed for total-P&L figures. */
  contracts?: number;
  dteWindow?: { min: number; max: number };
  liquidityFloor?: {
    minOpenInterest?: number;
    minVolume?: number;
    /** Max (ask−bid)/mid per leg, in percent. */
    maxSpreadPct?: number;
  };
}

/** The ResearchConfig values a scenario depends on, snapshotted at build time. */
export interface ScenarioConfigSnapshot {
  riskFreeRate: number;
  dividendYield: number;
  feePerContract: number;
  slippagePerContract: number;
  minDte: number;
  minOpenInterest: number;
  minOptionVolume: number;
  maxSpreadPct: number;
  assignmentRiskDte: number;
  rulesVersion: string;
}

export interface ScenarioDefinition {
  goalKind: GoalKind;
  /** Direction the scenario evaluates; defaults to the goal's outlook. */
  direction: Outlook;
  portfolioRef: { kind: "real" | "hypothetical"; ref?: string };
  shocks: ScenarioShockGrid;
  constraints: ScenarioConstraints;
  configSnapshot: ScenarioConfigSnapshot;
}

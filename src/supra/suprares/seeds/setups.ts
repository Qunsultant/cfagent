/**
 * #7955 — market setups defined once as SupraRes pattern seed
 * definitions (assets/equity/patterns/*.json); this module is the
 * derived MarketSetup projection consumers read. The former
 * src/trading/setupCatalog.ts literal list is deleted outright —
 * a setup is a pattern definition, not a second catalogue.
 * Screener surface untouched: same ids, labels, guardrails,
 * paired strategies and risk notes, now read from the seed files.
 */
import trendBreakout from "../assets/equity/patterns/trend_breakout.json";
import pullbackReversion from "../assets/equity/patterns/pullback_reversion.json";

export type SetupFamily = "trend_breakout" | "pullback_reversion";

export interface SetupSignature {
  description: string;
  indicators: string[];
  guardrails?: Record<string, number>;
}

export interface MarketSetup {
  id: SetupFamily;
  label: string;
  description: string;
  assetClass: "stock" | "options" | "both";
  signature: SetupSignature;
  pairedStrategies: string[];
  riskNotes: string[];
}

interface PatternSeed {
  id: string;
  name: string;
  definition: { details: Record<string, unknown> };
  gates?: Record<string, number>;
}

function toSetup(seed: PatternSeed): MarketSetup {
  const d = seed.definition.details;
  const paired = (d.pairedStrategies as Array<{ id: string }>).map((p) => p.id);
  return {
    id: seed.id as SetupFamily,
    label: seed.name,
    description: d.description as string,
    assetClass: d.assetClass as MarketSetup["assetClass"],
    signature: {
      description: d.signatureDescription as string,
      indicators: [...(d.setupIndicators as string[])],
      guardrails: { ...(seed.gates ?? {}) },
    },
    pairedStrategies: paired,
    riskNotes: [...(d.riskNotes as string[])],
  };
}

const SETUPS: MarketSetup[] = [
  toSetup(trendBreakout as PatternSeed),
  toSetup(pullbackReversion as PatternSeed),
];

export function listSetups(): MarketSetup[] {
  return [...SETUPS];
}

export function getSetup(id: SetupFamily): MarketSetup | null {
  return SETUPS.find((s) => s.id === id) ?? null;
}

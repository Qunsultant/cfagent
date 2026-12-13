/**
 * Client cached view of the options catalog (#7543, slice 2).
 *
 * The one live source is the server catalog: canonical JSON
 * definitions loaded into D1 and served by
 * GET /api/catalog/entries?kind=options. This module fetches that
 * endpoint, validates it fail-closed, and caches the mapped
 * definitions under the server's catalogVersion stamp — a changed
 * stamp rebuilds the view, an unchanged stamp reuses it. There is
 * no hard-coded strategy list and no fallback: an empty or
 * malformed catalog is a named error, never a silent stale list.
 *
 * Data layer only. The unified StrategyPicker control is slice 6
 * (#7547); surfaces keep their current presentation and consume
 * these definitions.
 */
import { useEffect, useState } from "react";
import { fetchCatalogEntries, type CatalogEntry } from "./catalogApi";
import { blackScholes } from "../../../client/options/blackScholes";
import type { SentimentType, StrategyLegItem } from "../../../client/options/strategyDiscoveryEngine";

export interface StrategyDefinition {
  id: string;
  name: string;
  category: "Bullish" | "Bearish" | "Neutral" | "Volatility" | "Synthetics & Spreads";
  subtitle: string;
  description: string;
  theses: SentimentType[];
  riskType: "Defined" | "Undefined" | "Covered";
  legsCount: number;
  pnlSvgPath: string;
  buildLegs: (spot: number, dte: number, expiryDate: string, iv: number, r?: number) => StrategyLegItem[];
}

export class StrategyCatalogViewError extends Error {
  readonly code = "catalog_view_unavailable";
  constructor(message: string) {
    super(message);
    this.name = "StrategyCatalogViewError";
  }
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function roundStrike(price: number, step: number): number {
  return Math.round(price / step) * step;
}

function getStrikeStep(spot: number): number {
  if (spot > 500) return 10;
  if (spot > 200) return 5;
  if (spot > 100) return 2.5;
  if (spot > 50) return 1;
  if (spot > 20) return 0.5;
  return 0.25;
}

function createLeg(
  side: "BUY" | "SELL",
  optionType: "CALL" | "PUT",
  strike: number,
  spot: number,
  dte: number,
  expirationDate: string,
  iv: number,
  quantity = 1,
  r = 0.04,
): StrategyLegItem {
  const t = Math.max(0.5, dte) / 365;
  const bs = blackScholes(spot, strike, t, iv, r, 0, optionType);
  const mid = bs.price;
  const spreadHalf = Math.max(0.05, mid * 0.03);
  const bid = Math.max(0.01, Number((mid - spreadHalf).toFixed(2)));
  const ask = Number((mid + spreadHalf).toFixed(2));
  return {
    id: `${optionType}_${strike}_${side}_${Math.random().toString(36).slice(2, 7)}`,
    side,
    optionType,
    strike,
    quantity,
    expirationDate,
    dte,
    entryPrice: side === "BUY" ? ask : bid,
    bid,
    ask,
    impliedVolatility: iv,
    delta: bs.delta,
    gamma: bs.gamma,
    theta: bs.theta,
    vega: bs.vega,
    rho: bs.rho,
    vanna: bs.vanna,
    charm: bs.charm,
    vomma: bs.vomma,
  };
}

function createStockLeg(
  side: "BUY" | "SELL",
  spot: number,
  quantity = 100,
  expirationDate = "",
  dte = 0,
): StrategyLegItem {
  return {
    id: `STOCK_${side}_${quantity}_${Math.random().toString(36).slice(2, 7)}`,
    side,
    optionType: "STOCK",
    strike: spot,
    quantity,
    expirationDate,
    dte,
    entryPrice: spot,
    bid: spot - 0.02,
    ask: spot + 0.02,
    impliedVolatility: 0,
    delta: side === "BUY" ? 1 : -1,
    gamma: 0,
    theta: 0,
    vega: 0,
    rho: 0,
    vanna: 0,
    charm: 0,
    vomma: 0,
  };
}

interface StrikeRule {
  type: "CALL" | "PUT" | "STOCK";
  side: "BUY" | "SELL";
  qty: number;
  strike: Record<string, unknown>;
  expiry: string;
  nearDteFactor?: number;
}

function legDte(rule: StrikeRule, dte: number): number {
  if (rule.expiry === "near" && typeof rule.nearDteFactor === "number") {
    return Math.max(7, Math.round(dte * rule.nearDteFactor));
  }
  return dte;
}

function buildFromStrikeRules(rules: StrikeRule[]): StrategyDefinition["buildLegs"] {
  return (spot, dte, expiryDate, iv, r) => {
    const step = getStrikeStep(spot);
    return rules.map((rule) => {
      const legExpiryDte = legDte(rule, dte);
      if (rule.type === "STOCK") {
        return createStockLeg(rule.side, spot, rule.qty, expiryDate, legExpiryDte);
      }
      let strike: number;
      if (rule.strike.kind === "spotMultiple" && typeof rule.strike.factor === "number") {
        strike = roundStrike(spot * rule.strike.factor, step);
      } else if (
        rule.strike.kind === "centerOffset" &&
        typeof rule.strike.centerFactor === "number" &&
        typeof rule.strike.offsetSteps === "number"
      ) {
        strike = roundStrike(spot * rule.strike.centerFactor, step) + rule.strike.offsetSteps * step;
      } else {
        strike = roundStrike(spot, step);
      }
      return createLeg(rule.side, rule.type, strike, spot, legExpiryDte, expiryDate, iv, rule.qty, r);
    });
  };
}

/** Generic leg builder from the canonical leg specs (entries with no client form). */
function buildFromSpecs(specs: Record<string, unknown>[]): StrategyDefinition["buildLegs"] {
  const spec = specs[0] ?? {};
  const strikes = typeof spec.strikes === "number" ? spec.strikes : 1;
  const legs = Array.isArray(spec.legs) ? spec.legs.map(record) : [];
  return (spot, dte, expiryDate, iv, r) => {
    const step = getStrikeStep(spot);
    const center = (strikes - 1) / 2;
    return legs.map((leg) => {
      const type = leg.type as "CALL" | "PUT" | "STOCK";
      const side = leg.side as "BUY" | "SELL";
      const qty = typeof leg.qty === "number" ? leg.qty : 1;
      const legExpiryDte = leg.expiry === "far" ? dte * 2 : dte;
      if (type === "STOCK") {
        return createStockLeg(side, spot, qty * 100, expiryDate, legExpiryDte);
      }
      const k = typeof leg.k === "number" ? leg.k : 0;
      const strike = roundStrike(spot + (k - center) * step * 2, step);
      return createLeg(side, type, strike, spot, legExpiryDte, expiryDate, iv, qty, r);
    });
  };
}

const CLIENT_CATEGORIES = new Set([
  "Bullish",
  "Bearish",
  "Neutral",
  "Volatility",
  "Synthetics & Spreads",
]);

function clientCategory(
  form: Record<string, unknown>,
  details: Record<string, unknown>,
): StrategyDefinition["category"] {
  if (typeof form.category === "string" && CLIENT_CATEGORIES.has(form.category)) {
    return form.category as StrategyDefinition["category"];
  }
  const theses = strings(details.theses);
  if (theses.includes("large_move")) return "Volatility";
  if (theses.includes("bullish") && !theses.includes("bearish")) return "Bullish";
  if (theses.includes("bearish") && !theses.includes("bullish")) return "Bearish";
  if (details.category === "synthetic" || details.category === "arbitrage") {
    return "Synthetics & Spreads";
  }
  return "Neutral";
}

function clientTheses(
  form: Record<string, unknown>,
  details: Record<string, unknown>,
): SentimentType[] {
  const fromForm = strings(form.theses);
  if (fromForm.length > 0) return fromForm as SentimentType[];
  const map: Record<string, SentimentType> = {
    bullish: "bullish",
    bearish: "bearish",
    range_bound: "neutral",
    large_move: "directional",
  };
  return strings(details.theses)
    .map((thesis) => map[thesis])
    .filter((thesis): thesis is SentimentType => Boolean(thesis));
}

/** Map one D1 catalog entry onto the client definition shape. */
export function catalogEntryToStrategyDefinition(entry: CatalogEntry): StrategyDefinition {
  const details = record(entry.definition.details);
  const forms = Array.isArray(details.clientForms)
    ? details.clientForms.map(record)
    : [];
  const form =
    forms.find((candidate) => candidate.name === entry.name) ?? forms[0] ?? {};
  const strikeRules = Array.isArray(form.strikeRules)
    ? (form.strikeRules as StrikeRule[])
    : [];
  const specs = Array.isArray(details.legs) ? details.legs.map(record) : [];
  if (strikeRules.length === 0 && specs.length === 0) {
    throw new StrategyCatalogViewError(
      `catalog entry "${entry.id}" carries no leg definition`,
    );
  }
  const riskType =
    typeof details.riskType === "string"
      ? details.riskType
      : typeof form.riskType === "string"
        ? form.riskType
        : "Defined";
  return {
    id: entry.id,
    name: entry.name,
    category: clientCategory(form, details),
    subtitle:
      typeof form.subtitle === "string"
        ? form.subtitle
        : typeof details.subtitle === "string"
          ? details.subtitle
          : strings(details.aliases)[0] ?? entry.name,
    description:
      typeof form.description === "string"
        ? form.description
        : entry.definition.outputContract.thesis,
    theses: clientTheses(form, details),
    riskType: riskType as StrategyDefinition["riskType"],
    legsCount:
      typeof details.legsCount === "number"
        ? details.legsCount
        : typeof form.legsCount === "number"
          ? form.legsCount
          : strikeRules.length,
    pnlSvgPath:
      typeof form.thumbnail === "string"
        ? form.thumbnail
        : typeof details.thumbnail === "string"
          ? details.thumbnail
          : "M 0 25 L 90 25",
    buildLegs:
      strikeRules.length > 0 ? buildFromStrikeRules(strikeRules) : buildFromSpecs(specs),
  };
}

export interface StrategyCatalogView {
  catalogVersion: string;
  definitions: StrategyDefinition[];
}

let cached: StrategyCatalogView | null = null;
let inflight: Promise<StrategyCatalogView> | null = null;

/**
 * Load (or refresh) the cached view. Every call checks the server
 * version stamp; definitions are rebuilt only when it changes.
 * Fail-closed: fetch/validation errors propagate as named errors.
 */
export async function loadStrategyCatalog(): Promise<StrategyCatalogView> {
  if (inflight) return inflight;
  inflight = (async () => {
    const { entries, catalogVersion } = await fetchCatalogEntries("options");
    const active = entries.filter((entry) => entry.status === "active");
    if (active.length === 0) {
      throw new StrategyCatalogViewError(
        "catalog_not_loaded: no active options entries served by /api/catalog/entries?kind=options",
      );
    }
    if (cached && cached.catalogVersion === catalogVersion) return cached;
    cached = {
      catalogVersion,
      definitions: active.map(catalogEntryToStrategyDefinition),
    };
    return cached;
  })();
  try {
    return await inflight;
  } finally {
    inflight = null;
  }
}

/** Test seam: drop the cached view. */
export function resetStrategyCatalogCache(): void {
  cached = null;
  inflight = null;
}

export interface StrategyCatalogState {
  definitions: StrategyDefinition[];
  catalogVersion: string | null;
  error: string | null;
  loading: boolean;
}

/** React hook over the cached view; error is surfaced, never masked. */
export function useStrategyCatalog(): StrategyCatalogState {
  const [state, setState] = useState<StrategyCatalogState>({
    definitions: cached?.definitions ?? [],
    catalogVersion: cached?.catalogVersion ?? null,
    error: null,
    loading: !cached,
  });
  useEffect(() => {
    let cancelled = false;
    loadStrategyCatalog()
      .then((view) => {
        if (!cancelled) {
          setState({
            definitions: view.definitions,
            catalogVersion: view.catalogVersion,
            error: null,
            loading: false,
          });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setState((prev) => ({
            ...prev,
            error: err instanceof Error ? err.message : "catalog_view_unavailable",
            loading: false,
          }));
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return state;
}

/**
 * Scanner label backstop (#1334): never render a blank label.
 * Resolution order: the entry's own label, the cached catalog's
 * name for that id, the entry's server name, the id itself.
 */
export function resolveCatalogStrategyLabels<
  T extends { id: string; name?: string; label?: string },
>(entries: T[], definitions: StrategyDefinition[] = cached?.definitions ?? []): (T & { label: string })[] {
  const byId = new Map(definitions.map((d) => [d.id, d.name]));
  return entries.map((e) => ({
    ...e,
    label: e.label ?? byId.get(e.id) ?? e.name ?? e.id,
  }));
}

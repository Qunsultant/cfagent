/**
 * Issue #6604 (P0 amendment, #6593) — the catalog definition source:
 * JSON files first in the repo, D1 keeps the versions.
 *
 * The files under config/catalog/<layer>/<id>.json are the one source
 * of truth for definitions. This module imports them so they are
 * bundled into the Worker at build/deploy time, and exposes them with
 * reference validation. It writes nothing to D1 — loading into D1
 * happens through the catalog API (the Patterns panel's one-click
 * load), never at startup and never from a script.
 *
 * File shape = exactly the CatalogEntryInput shape the UX form sends
 * (id, kind, name, status, owner, definition, gates). Layer is
 * definition.details.entryKind — required, one of the four layers.
 * References are first-class: a pattern's details.indicators, a
 * strategy's details.pattern, and details.pairedStrategies resolve by
 * id through this file set; an unknown referenced id raises the same
 * named error as an unknown entry id (catalog_unknown_id).
 *
 * No two sources of truth: the old test fixture
 * (tests/fixtures/catalog-p0-seed-entries.ts) DERIVES from this
 * module (it re-exports the 5 stock patterns + strategies) — it is
 * a view, not a second copy. It is kept as a file because Policy
 * Gate (i) forbids any file deletion in a PR (owner direction
 * 2026-10-27, #1894); a fixture with no test names cannot use the
 * test-rename allowance. Tests read the JSON files through this
 * module, directly or via the fixture.
 */
import {
  CatalogUnknownIdError,
  type CatalogDefinition,
  type CatalogEntryInput,
} from "./catalogPorts";
import { validateCatalogDefinition } from "../services/catalogService";

import trendBreakout from "../../config/catalog/patterns/trend_breakout.json";
import pullbackReversion from "../../config/catalog/patterns/pullback_reversion.json";
import baseBreakout from "../../config/catalog/patterns/baseBreakout.json";
import smaCrossover from "../../config/catalog/strategies/sma_crossover.json";
import meanReversion from "../../config/catalog/strategies/mean_reversion.json";
import bearCallLadder from "../../config/catalog/strategies/bear_call_ladder.json";
import bigLizard from "../../config/catalog/strategies/big_lizard.json";
import boxSpread from "../../config/catalog/strategies/box_spread.json";
import brokenWingButterfly from "../../config/catalog/strategies/broken_wing_butterfly.json";
import bullPutLadder from "../../config/catalog/strategies/bull_put_ladder.json";
import callBackspread from "../../config/catalog/strategies/call_backspread.json";
import callCalendar from "../../config/catalog/strategies/call_calendar.json";
import callCreditSpread from "../../config/catalog/strategies/call_credit_spread.json";
import callDebitSpread from "../../config/catalog/strategies/call_debit_spread.json";
import callDiagonal from "../../config/catalog/strategies/call_diagonal.json";
import callLadder from "../../config/catalog/strategies/call_ladder.json";
import callRatioSpread from "../../config/catalog/strategies/call_ratio_spread.json";
import callRatioWrite from "../../config/catalog/strategies/call_ratio_write.json";
import cashSecuredPut from "../../config/catalog/strategies/cash_secured_put.json";
import conversion from "../../config/catalog/strategies/conversion.json";
import coveredCall from "../../config/catalog/strategies/covered_call.json";
import coveredPut from "../../config/catalog/strategies/covered_put.json";
import coveredShortStraddle from "../../config/catalog/strategies/covered_short_straddle.json";
import coveredStrangle from "../../config/catalog/strategies/covered_strangle.json";
import doubleCalendar from "../../config/catalog/strategies/double_calendar.json";
import doubleDiagonal from "../../config/catalog/strategies/double_diagonal.json";
import inverseCallBrokenWing from "../../config/catalog/strategies/inverse_call_broken_wing.json";
import inversePutBrokenWing from "../../config/catalog/strategies/inverse_put_broken_wing.json";
import ironButterfly from "../../config/catalog/strategies/iron_butterfly.json";
import ironCondor from "../../config/catalog/strategies/iron_condor.json";
import ironCondorUnbalanced from "../../config/catalog/strategies/iron_condor_unbalanced.json";
import jadeLizard from "../../config/catalog/strategies/jade_lizard.json";
import jellyRoll from "../../config/catalog/strategies/jelly_roll.json";
import leapsCall from "../../config/catalog/strategies/leaps_call.json";
import leapsPut from "../../config/catalog/strategies/leaps_put.json";
import longCallButterfly from "../../config/catalog/strategies/long_call_butterfly.json";
import longCallCondor from "../../config/catalog/strategies/long_call_condor.json";
import longGuts from "../../config/catalog/strategies/long_guts.json";
import longPut from "../../config/catalog/strategies/long_put.json";
import longPutButterfly from "../../config/catalog/strategies/long_put_butterfly.json";
import longPutCondor from "../../config/catalog/strategies/long_put_condor.json";
import longStraddle from "../../config/catalog/strategies/long_straddle.json";
import longStrangle from "../../config/catalog/strategies/long_strangle.json";
import poorMansCoveredCall from "../../config/catalog/strategies/poor_mans_covered_call.json";
import poorMansCoveredPut from "../../config/catalog/strategies/poor_mans_covered_put.json";
import protectiveCall from "../../config/catalog/strategies/protective_call.json";
import protectiveCollar from "../../config/catalog/strategies/protective_collar.json";
import protectivePut from "../../config/catalog/strategies/protective_put.json";
import putBackspread from "../../config/catalog/strategies/put_backspread.json";
import putCalendar from "../../config/catalog/strategies/put_calendar.json";
import putCreditSpread from "../../config/catalog/strategies/put_credit_spread.json";
import putDebitSpread from "../../config/catalog/strategies/put_debit_spread.json";
import putDiagonal from "../../config/catalog/strategies/put_diagonal.json";
import putLadder from "../../config/catalog/strategies/put_ladder.json";
import putRatioSpread from "../../config/catalog/strategies/put_ratio_spread.json";
import putRatioWrite from "../../config/catalog/strategies/put_ratio_write.json";
import reverseConversion from "../../config/catalog/strategies/reverse_conversion.json";
import reverseIronButterfly from "../../config/catalog/strategies/reverse_iron_butterfly.json";
import reverseIronCondor from "../../config/catalog/strategies/reverse_iron_condor.json";
import reverseJadeLizard from "../../config/catalog/strategies/reverse_jade_lizard.json";
import riskReversal from "../../config/catalog/strategies/risk_reversal.json";
import seagull from "../../config/catalog/strategies/seagull.json";
import shortBoxSpread from "../../config/catalog/strategies/short_box_spread.json";
import shortCall from "../../config/catalog/strategies/short_call.json";
import shortCallButterfly from "../../config/catalog/strategies/short_call_butterfly.json";
import shortCallCondor from "../../config/catalog/strategies/short_call_condor.json";
import shortGuts from "../../config/catalog/strategies/short_guts.json";
import shortPutButterfly from "../../config/catalog/strategies/short_put_butterfly.json";
import shortPutCondor from "../../config/catalog/strategies/short_put_condor.json";
import shortStraddle from "../../config/catalog/strategies/short_straddle.json";
import shortStrangle from "../../config/catalog/strategies/short_strangle.json";
import skipStrikeButterfly from "../../config/catalog/strategies/skip_strike_butterfly.json";
import strap from "../../config/catalog/strategies/strap.json";
import strip from "../../config/catalog/strategies/strip.json";
import syntheticLongStock from "../../config/catalog/strategies/synthetic_long_stock.json";
import syntheticShortStock from "../../config/catalog/strategies/synthetic_short_stock.json";
import unbalancedButterfly from "../../config/catalog/strategies/unbalanced_butterfly.json";
import unbalancedCondor from "../../config/catalog/strategies/unbalanced_condor.json";
import rsi from "../../config/catalog/indicators/rsi.json";
import macd from "../../config/catalog/indicators/macd.json";
import atr from "../../config/catalog/indicators/atr.json";
import bollinger from "../../config/catalog/indicators/bollinger.json";
import vwap from "../../config/catalog/indicators/vwap.json";
import sma from "../../config/catalog/indicators/sma.json";
import volumeRatio from "../../config/catalog/indicators/volume_ratio.json";
import high52wDistance from "../../config/catalog/indicators/high_52w_distance.json";
import smaDistance from "../../config/catalog/indicators/sma_distance.json";
import screenerOverbought from "../../config/catalog/signals/screener_overbought.json";
import screenerOversoldBounce from "../../config/catalog/signals/screener_oversold_bounce.json";
import screenerBullishMomentum from "../../config/catalog/signals/screener_bullish_momentum.json";
import screenerRangeBound from "../../config/catalog/signals/screener_range_bound.json";
import rangezoneOverbought from "../../config/catalog/signals/rangezone_overbought.json";
import rangezoneNeutral from "../../config/catalog/signals/rangezone_neutral.json";
import rangezoneOversold from "../../config/catalog/signals/rangezone_oversold.json";
import valuezoneUndervalued from "../../config/catalog/signals/valuezone_undervalued.json";
import valuezoneFair from "../../config/catalog/signals/valuezone_fair.json";
import valuezoneOvervalued from "../../config/catalog/signals/valuezone_overvalued.json";
import factorGradeValue from "../../config/catalog/signals/factor_grade_value.json";
import factorGradeMomentum from "../../config/catalog/signals/factor_grade_momentum.json";

/** One layer of the four-layer model (indicator / pattern / strategy / signal). */
export type CatalogLayer = "indicator" | "pattern" | "strategy" | "signal";

export const CATALOG_LAYERS: CatalogLayer[] = [
  "indicator",
  "pattern",
  "strategy",
  "signal",
];

/** One file definition: the entry input shape, without the stamped timestamps. */
export type CatalogFileDefinition = Omit<
  CatalogEntryInput,
  "createdAt" | "updatedAt"
>;

const RAW_DEFINITIONS: unknown[] = [
  trendBreakout,
  pullbackReversion,
  baseBreakout,
  smaCrossover,
  meanReversion,
  bearCallLadder,
  bigLizard,
  boxSpread,
  brokenWingButterfly,
  bullPutLadder,
  callBackspread,
  callCalendar,
  callCreditSpread,
  callDebitSpread,
  callDiagonal,
  callLadder,
  callRatioSpread,
  callRatioWrite,
  cashSecuredPut,
  conversion,
  coveredCall,
  coveredPut,
  coveredShortStraddle,
  coveredStrangle,
  doubleCalendar,
  doubleDiagonal,
  inverseCallBrokenWing,
  inversePutBrokenWing,
  ironButterfly,
  ironCondor,
  ironCondorUnbalanced,
  jadeLizard,
  jellyRoll,
  leapsCall,
  leapsPut,
  longCallButterfly,
  longCallCondor,
  longGuts,
  longPut,
  longPutButterfly,
  longPutCondor,
  longStraddle,
  longStrangle,
  poorMansCoveredCall,
  poorMansCoveredPut,
  protectiveCall,
  protectiveCollar,
  protectivePut,
  putBackspread,
  putCalendar,
  putCreditSpread,
  putDebitSpread,
  putDiagonal,
  putLadder,
  putRatioSpread,
  putRatioWrite,
  reverseConversion,
  reverseIronButterfly,
  reverseIronCondor,
  reverseJadeLizard,
  riskReversal,
  seagull,
  shortBoxSpread,
  shortCall,
  shortCallButterfly,
  shortCallCondor,
  shortGuts,
  shortPutButterfly,
  shortPutCondor,
  shortStraddle,
  shortStrangle,
  skipStrikeButterfly,
  strap,
  strip,
  syntheticLongStock,
  syntheticShortStock,
  unbalancedButterfly,
  unbalancedCondor,
  rsi,
  macd,
  atr,
  bollinger,
  vwap,
  sma,
  volumeRatio,
  high52wDistance,
  smaDistance,
  screenerOverbought,
  screenerOversoldBounce,
  screenerBullishMomentum,
  screenerRangeBound,
  rangezoneOverbought,
  rangezoneNeutral,
  rangezoneOversold,
  valuezoneUndervalued,
  valuezoneFair,
  valuezoneOvervalued,
  factorGradeValue,
  factorGradeMomentum,
];

/** All file definitions, id order (deterministic for the load). */
export const CATALOG_FILE_DEFINITIONS: CatalogFileDefinition[] = (
  RAW_DEFINITIONS as CatalogFileDefinition[]
)
  .slice()
  .sort((a, b) => a.id.localeCompare(b.id));

/** The file-backed ids — the server marks list entries against this set. */
export const FILE_DEFINITION_IDS: ReadonlySet<string> = new Set(
  CATALOG_FILE_DEFINITIONS.map((d) => d.id),
);

/** One file definition by id, or undefined. */
export function getFileDefinition(id: string): CatalogFileDefinition | undefined {
  return CATALOG_FILE_DEFINITIONS.find((d) => d.id === id);
}

/** File definitions, optionally filtered by layer and/or kind, id order. */
export function listFileDefinitions(
  layer?: CatalogLayer,
  kind?: CatalogEntryInput["kind"],
): CatalogFileDefinition[] {
  return CATALOG_FILE_DEFINITIONS.filter(
    (d) =>
      (layer === undefined || getLayer(d) === layer) &&
      (kind === undefined || d.kind === kind),
  );
}

/**
 * The layer of a file definition — definition.details.entryKind,
 * required. Throws the named invalid-definition error when it is
 * missing or not one of the four layers.
 */
export function getLayer(def: CatalogFileDefinition): CatalogLayer {
  const entryKind = (def.definition.details as Record<string, unknown> | undefined)
    ?.entryKind;
  if (typeof entryKind === "string" && (CATALOG_LAYERS as string[]).includes(entryKind)) {
    return entryKind as CatalogLayer;
  }
  throw new Error(
    `catalog definition "${def.id}" has no valid details.entryKind — expected one of: ${CATALOG_LAYERS.join(", ")}`,
  );
}

/**
 * The entry input a file feeds to POST /api/catalog/entries (the
 * route stamps createdAt/updatedAt). The file already is that shape;
 * this validates the layer and returns the file's content.
 */
export function toEntryInput(
  def: CatalogFileDefinition,
): Omit<CatalogEntryInput, "createdAt" | "updatedAt"> {
  getLayer(def);
  return def;
}

/** A reference target: a file id, or a raw data field of the entry. */
function resolvesReference(
  referencedId: string,
  definitions: CatalogFileDefinition[],
  entry: CatalogFileDefinition,
): boolean {
  const target = definitions.find((d) => d.id === referencedId);
  if (target) return true;
  // Raw data fields are not catalog entries — "close" / "volume" are
  // fields of the entry's own data requirements, not indicators.
  return entry.definition.dataRequirements.fields.includes(referencedId);
}

/**
 * Validate the whole file set: structural validity (the service's
 * rules), unique ids, a valid layer per file, and resolvable
 * references. Unknown referenced id → the same named error as an
 * unknown entry id (catalog_unknown_id) — never a silent drop.
 *
 * Reference rules:
 * - details.indicators[]: an indicator file id, or a raw field of the
 *   entry's own dataRequirements.fields.
 * - details.pairedStrategies[]: entries with status "active" must
 *   resolve to a strategy file id; "pending_p2" is skipped (not yet
 *   catalogued — P2).
 * - details.pattern (when present): must resolve to a pattern file id.
 * - details.canonicalFor[]: NOT validated — retired ids by design.
 * - signals' details.emittedBy: an evaluation name, not a catalog id.
 */
export function validateFileDefinitions(
  definitions: CatalogFileDefinition[] = CATALOG_FILE_DEFINITIONS,
): void {
  const seen = new Set<string>();
  for (const def of definitions) {
    if (seen.has(def.id)) {
      throw new Error(`duplicate catalog file definition id "${def.id}"`);
    }
    seen.add(def.id);
    validateCatalogDefinition(def.id, def.definition as CatalogDefinition);
    const layer = getLayer(def);
    if (def.kind !== "stock" && def.kind !== "options") {
      throw new Error(`catalog definition "${def.id}" has kind "${def.kind}"`);
    }
    const details = (def.definition.details ?? {}) as Record<string, unknown>;
    const indicators = details.indicators;
    if (indicators !== undefined) {
      if (!Array.isArray(indicators)) {
        throw new Error(`catalog definition "${def.id}" details.indicators must be an array`);
      }
      for (const ref of indicators) {
        if (typeof ref !== "string") {
          throw new Error(`catalog definition "${def.id}" details.indicators must be strings`);
        }
        if (!resolvesReference(ref, definitions, def)) {
          throw new CatalogUnknownIdError(ref);
        }
      }
    }
    const paired = details.pairedStrategies;
    if (paired !== undefined) {
      if (!Array.isArray(paired)) {
        throw new Error(
          `catalog definition "${def.id}" details.pairedStrategies must be an array`,
        );
      }
      for (const p of paired) {
        if (!p || typeof p !== "object") {
          throw new Error(
            `catalog definition "${def.id}" details.pairedStrategies entries must be objects`,
          );
        }
        const { id, status } = p as { id?: unknown; status?: unknown };
        if (typeof id !== "string") {
          throw new Error(
            `catalog definition "${def.id}" paired strategy needs a string id`,
          );
        }
        if (status === "pending_p2") continue;
        const target = definitions.find((d) => d.id === id);
        if (!target || getLayer(target) !== "strategy") {
          throw new CatalogUnknownIdError(id);
        }
      }
    }
    const pattern = details.pattern;
    if (pattern !== undefined) {
      if (typeof pattern !== "string") {
        throw new Error(`catalog definition "${def.id}" details.pattern must be a string`);
      }
      const target = definitions.find((d) => d.id === pattern);
      if (!target || getLayer(target) !== "pattern") {
        throw new CatalogUnknownIdError(pattern);
      }
    }
    // Layer-specific shape: a signal is emitted by an evaluation.
    if (layer === "signal" && typeof details.emittedBy !== "string") {
      throw new Error(`signal "${def.id}" needs details.emittedBy (the evaluation)`);
    }
  }
}

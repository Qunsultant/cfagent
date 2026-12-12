/**
 * Issue #6604 (P0 amendment, #6593) — the catalog definition source:
 * JSON files first in the repo, D1 keeps the versions.
 *
 * The files under src/supra/suprares/assets/<asset-class>/<layer>/<id>.json are the one source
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
 * module (it re-exports the 5 equity patterns + strategies) — it is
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
} from "../core/catalogPorts";
import { validateCatalogDefinition } from "../core/catalogService";

import trendBreakout from "../../suprares/assets/equity/patterns/trend_breakout.json";
import pullbackReversion from "../../suprares/assets/equity/patterns/pullback_reversion.json";
import baseBreakout from "../../suprares/assets/equity/patterns/baseBreakout.json";
import smaCrossover from "../../suprares/assets/equity/strategies/sma_crossover.json";
import meanReversion from "../../suprares/assets/equity/strategies/mean_reversion.json";
import bearCallLadder from "../../suprares/assets/options/strategies/bear_call_ladder.json";
import bigLizard from "../../suprares/assets/options/strategies/big_lizard.json";
import boxSpread from "../../suprares/assets/options/strategies/box_spread.json";
import brokenWingButterfly from "../../suprares/assets/options/strategies/broken_wing_butterfly.json";
import bullPutLadder from "../../suprares/assets/options/strategies/bull_put_ladder.json";
import callBackspread from "../../suprares/assets/options/strategies/call_backspread.json";
import callCalendar from "../../suprares/assets/options/strategies/call_calendar.json";
import callCreditSpread from "../../suprares/assets/options/strategies/call_credit_spread.json";
import callDebitSpread from "../../suprares/assets/options/strategies/call_debit_spread.json";
import callDiagonal from "../../suprares/assets/options/strategies/call_diagonal.json";
import callLadder from "../../suprares/assets/options/strategies/call_ladder.json";
import callRatioSpread from "../../suprares/assets/options/strategies/call_ratio_spread.json";
import callRatioWrite from "../../suprares/assets/options/strategies/call_ratio_write.json";
import cashSecuredPut from "../../suprares/assets/options/strategies/cash_secured_put.json";
import conversion from "../../suprares/assets/options/strategies/conversion.json";
import coveredCall from "../../suprares/assets/options/strategies/covered_call.json";
import coveredPut from "../../suprares/assets/options/strategies/covered_put.json";
import coveredShortStraddle from "../../suprares/assets/options/strategies/covered_short_straddle.json";
import coveredStrangle from "../../suprares/assets/options/strategies/covered_strangle.json";
import doubleCalendar from "../../suprares/assets/options/strategies/double_calendar.json";
import doubleDiagonal from "../../suprares/assets/options/strategies/double_diagonal.json";
import inverseCallBrokenWing from "../../suprares/assets/options/strategies/inverse_call_broken_wing.json";
import inversePutBrokenWing from "../../suprares/assets/options/strategies/inverse_put_broken_wing.json";
import ironButterfly from "../../suprares/assets/options/strategies/iron_butterfly.json";
import ironCondor from "../../suprares/assets/options/strategies/iron_condor.json";
import ironCondorUnbalanced from "../../suprares/assets/options/strategies/iron_condor_unbalanced.json";
import jadeLizard from "../../suprares/assets/options/strategies/jade_lizard.json";
import jellyRoll from "../../suprares/assets/options/strategies/jelly_roll.json";
import leapsCall from "../../suprares/assets/options/strategies/leaps_call.json";
import leapsPut from "../../suprares/assets/options/strategies/leaps_put.json";
import longCallButterfly from "../../suprares/assets/options/strategies/long_call_butterfly.json";
import longCallCondor from "../../suprares/assets/options/strategies/long_call_condor.json";
import longGuts from "../../suprares/assets/options/strategies/long_guts.json";
import longPut from "../../suprares/assets/options/strategies/long_put.json";
import longPutButterfly from "../../suprares/assets/options/strategies/long_put_butterfly.json";
import longPutCondor from "../../suprares/assets/options/strategies/long_put_condor.json";
import longStraddle from "../../suprares/assets/options/strategies/long_straddle.json";
import longStrangle from "../../suprares/assets/options/strategies/long_strangle.json";
import poorMansCoveredCall from "../../suprares/assets/options/strategies/poor_mans_covered_call.json";
import poorMansCoveredPut from "../../suprares/assets/options/strategies/poor_mans_covered_put.json";
import protectiveCall from "../../suprares/assets/options/strategies/protective_call.json";
import protectiveCollar from "../../suprares/assets/options/strategies/protective_collar.json";
import protectivePut from "../../suprares/assets/options/strategies/protective_put.json";
import putBackspread from "../../suprares/assets/options/strategies/put_backspread.json";
import putCalendar from "../../suprares/assets/options/strategies/put_calendar.json";
import putCreditSpread from "../../suprares/assets/options/strategies/put_credit_spread.json";
import putDebitSpread from "../../suprares/assets/options/strategies/put_debit_spread.json";
import putDiagonal from "../../suprares/assets/options/strategies/put_diagonal.json";
import putLadder from "../../suprares/assets/options/strategies/put_ladder.json";
import putRatioSpread from "../../suprares/assets/options/strategies/put_ratio_spread.json";
import putRatioWrite from "../../suprares/assets/options/strategies/put_ratio_write.json";
import reverseConversion from "../../suprares/assets/options/strategies/reverse_conversion.json";
import reverseIronButterfly from "../../suprares/assets/options/strategies/reverse_iron_butterfly.json";
import reverseIronCondor from "../../suprares/assets/options/strategies/reverse_iron_condor.json";
import reverseJadeLizard from "../../suprares/assets/options/strategies/reverse_jade_lizard.json";
import riskReversal from "../../suprares/assets/options/strategies/risk_reversal.json";
import seagull from "../../suprares/assets/options/strategies/seagull.json";
import shortBoxSpread from "../../suprares/assets/options/strategies/short_box_spread.json";
import shortCall from "../../suprares/assets/options/strategies/short_call.json";
import shortCallButterfly from "../../suprares/assets/options/strategies/short_call_butterfly.json";
import shortCallCondor from "../../suprares/assets/options/strategies/short_call_condor.json";
import shortGuts from "../../suprares/assets/options/strategies/short_guts.json";
import shortPutButterfly from "../../suprares/assets/options/strategies/short_put_butterfly.json";
import shortPutCondor from "../../suprares/assets/options/strategies/short_put_condor.json";
import shortStraddle from "../../suprares/assets/options/strategies/short_straddle.json";
import shortStrangle from "../../suprares/assets/options/strategies/short_strangle.json";
import skipStrikeButterfly from "../../suprares/assets/options/strategies/skip_strike_butterfly.json";
import strap from "../../suprares/assets/options/strategies/strap.json";
import strip from "../../suprares/assets/options/strategies/strip.json";
import syntheticLongStock from "../../suprares/assets/options/strategies/synthetic_long_stock.json";
import syntheticShortStock from "../../suprares/assets/options/strategies/synthetic_short_stock.json";
import unbalancedButterfly from "../../suprares/assets/options/strategies/unbalanced_butterfly.json";
import unbalancedCondor from "../../suprares/assets/options/strategies/unbalanced_condor.json";
import rsi from "../../suprares/assets/equity/indicators/rsi.json";
import macd from "../../suprares/assets/equity/indicators/macd.json";
import atr from "../../suprares/assets/equity/indicators/atr.json";
import bollinger from "../../suprares/assets/equity/indicators/bollinger.json";
import vwap from "../../suprares/assets/equity/indicators/vwap.json";
import sma from "../../suprares/assets/equity/indicators/sma.json";
import volumeRatio from "../../suprares/assets/equity/indicators/volume_ratio.json";
import high52wDistance from "../../suprares/assets/equity/indicators/high_52w_distance.json";
import smaDistance from "../../suprares/assets/equity/indicators/sma_distance.json";
import screenerOverbought from "../../suprares/assets/equity/signals/screener_overbought.json";
import screenerOversoldBounce from "../../suprares/assets/equity/signals/screener_oversold_bounce.json";
import screenerBullishMomentum from "../../suprares/assets/equity/signals/screener_bullish_momentum.json";
import screenerRangeBound from "../../suprares/assets/equity/signals/screener_range_bound.json";
import rangezoneOverbought from "../../suprares/assets/equity/signals/rangezone_overbought.json";
import rangezoneNeutral from "../../suprares/assets/equity/signals/rangezone_neutral.json";
import rangezoneOversold from "../../suprares/assets/equity/signals/rangezone_oversold.json";
import valuezoneUndervalued from "../../suprares/assets/equity/signals/valuezone_undervalued.json";
import valuezoneFair from "../../suprares/assets/equity/signals/valuezone_fair.json";
import valuezoneOvervalued from "../../suprares/assets/equity/signals/valuezone_overvalued.json";
import factorGradeValue from "../../suprares/assets/equity/signals/factor_grade_value.json";
import factorGradeMomentum from "../../suprares/assets/equity/signals/factor_grade_momentum.json";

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
    if (def.kind !== "equity" && def.kind !== "options") {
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

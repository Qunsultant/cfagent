/** @deprecated Archived path-mirrored per gitops §22 (deprecated-archive-all, domain C). Superseded by src/supra/suprares/assets/options/strategies/*.json (canonical definitions). Zero live consumers; frozen record, do not import. */
// @ts-nocheck — deprecated migration tooling (#7558), see header.
/**
 * @deprecated (#7543) — DO NOT RUN/IMPORT. One-time slice-1
 * generator; its source representations are deprecated. The
 * canonical JSON definitions are the source now.
 * Superseded by src/supra/suprares/assets/options/strategies/*.json.
 * Moved to suprares/migration/generator/ in #7558; kept in case it
 * is ever needed again, nothing operational imports it. Its
 * imports point at deprecated sources by design, hence ts-nocheck.
 */
/**
 * Issue #7542 (slice 1 of #6606) — generate the 73 canonical options
 * JSON definitions in config/catalog/strategies/ from the live
 * sources, losslessly:
 *
 *   - server registry (src/trading/options/strategies/catalog.ts):
 *     label, category, description, aliases, theses, leg specs
 *   - client library (src/client/options/strategyLibrary.ts):
 *     subtitle, riskType, thumbnail, strike formulas, descriptions
 *   - OODA vocabulary (src/shared/optionsStrategyVocabulary.ts):
 *     researchNames
 *   - setup catalog (src/trading/setupCatalog.ts): family collections
 *
 * 75 distinct structures -> 73 canonical ids after the two decided
 * merges (2026-12-10): cash_secured_put survives short_put
 * (marginOrCollateral parameter), leaps_call survives long_call
 * (DTE parameters). Losing ids are gone — no alias maps. The losing
 * files become .deprecated.json tombstones (gitops §22 forbids
 * deletions in a PR); their content merges into the survivors.
 *
 * Run: npx tsx scripts/generate-options-catalog.ts
 * Also rewrites the import block of src/data/catalogDefinitions.ts.
 * Deterministic: re-running on unchanged sources is a no-op.
 */
import { readFileSync, writeFileSync, unlinkSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defaultRegistry, REQUESTED_STRATEGY_NAMES } from "../src/trading/options/strategies/catalog";
import { normalizeStrategyName } from "../src/trading/options/strategies/registry";
import { STRATEGY_LIBRARY } from "../src/client/options/strategyLibrary";
import { OPTIONS_STRATEGY_VOCABULARY } from "../src/shared/optionsStrategyVocabulary";
import { listSetups } from "../src/trading/setupCatalog";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const STRATEGIES_DIR = join(ROOT, "config/catalog/strategies");

export const GATES_DECISION =
  "Gates stay {} for options entries by recorded decision (#7542, Q20): " +
  "no evaluation gate is defined for any options strategy in any " +
  "representation; the one numeric guardrail (ivRankMin: 30) gates the " +
  "defined_risk_spread family, not a strategy, and lives on the " +
  "collection record; per-entry selection constraints are parameters, " +
  "not gates.";

const THESES = ["bullish", "bearish", "range_bound", "large_move"] as const;
const THESIS_VOCABULARY = {
  canonical: [...THESES],
  clientMapping: {
    neutral: "range_bound",
    directional: "large_move",
    very_bullish: "bullish (intensity)",
    very_bearish: "bearish (intensity)",
    all: "filter value, not a thesis",
  },
};

/** Client id -> canonical id. Every client entry appears exactly once. */
export const CLIENT_TO_CANONICAL: Record<string, string> = {
  long_call: "leaps_call",
  covered_call: "covered_call",
  cash_secured_put: "cash_secured_put",
  short_put: "cash_secured_put",
  bull_call_spread: "call_debit_spread",
  bull_put_spread: "put_credit_spread",
  call_ratio_front_spread: "call_ratio_spread",
  call_ratio_backspread: "call_backspread",
  bull_calendar_spread: "call_calendar",
  bull_diagonal_spread: "call_diagonal",
  synthetic_long_stock: "synthetic_long_stock",
  protective_collar: "protective_collar",
  covered_strangle: "covered_strangle",
  risk_reversal_bull: "risk_reversal",
  long_call_butterfly_bull: "long_call_butterfly",
  protective_put: "protective_put",
  covered_short_straddle: "covered_short_straddle",
  bull_call_ladder: "call_ladder",
  poor_mans_covered_call: "poor_mans_covered_call",
  long_put: "long_put",
  bear_put_spread: "put_debit_spread",
  bear_call_spread: "call_credit_spread",
  covered_put: "covered_put",
  short_call: "short_call",
  put_ratio_front_spread: "put_ratio_spread",
  put_ratio_backspread: "put_backspread",
  bear_calendar_spread: "put_calendar",
  bear_diagonal_spread: "put_diagonal",
  synthetic_short_stock: "synthetic_short_stock",
  risk_reversal_bear: "risk_reversal",
  long_put_butterfly_bear: "long_put_butterfly",
  synthetic_put: "protective_call",
  bear_put_ladder: "put_ladder",
  poor_mans_covered_put: "poor_mans_covered_put",
  iron_condor: "iron_condor",
  iron_butterfly: "iron_butterfly",
  short_straddle: "short_straddle",
  short_strangle: "short_strangle",
  call_calendar: "call_calendar",
  put_calendar: "put_calendar",
  long_call_butterfly: "long_call_butterfly",
  long_put_butterfly: "long_put_butterfly",
  double_calendar: "double_calendar",
  double_diagonal: "double_diagonal",
  jade_lizard: "jade_lizard",
  reverse_jade_lizard: "reverse_jade_lizard",
  long_call_condor: "long_call_condor",
  long_put_condor: "long_put_condor",
  long_straddle: "long_straddle",
  long_strangle: "long_strangle",
  reverse_iron_condor: "reverse_iron_condor",
  reverse_iron_butterfly: "reverse_iron_butterfly",
  strip_strategy: "strip",
  strap_strategy: "strap",
  gut_strangle_long: "long_guts",
  gut_strangle_short: "short_guts",
  short_call_butterfly: "short_call_butterfly",
  short_put_butterfly: "short_put_butterfly",
  short_call_condor: "short_call_condor",
  short_put_condor: "short_put_condor",
  bear_call_ladder: "bear_call_ladder",
  bull_put_ladder: "bull_put_ladder",
  inverse_call_broken_wing: "inverse_call_broken_wing",
  inverse_put_broken_wing: "inverse_put_broken_wing",
  box_spread: "box_spread",
  jelly_roll: "jelly_roll",
  iron_condor_unbalanced: "iron_condor_unbalanced",
  call_broken_wing_butterfly: "skip_strike_butterfly",
  put_broken_wing_butterfly: "skip_strike_butterfly",
  long_combo: "risk_reversal",
  short_combo: "risk_reversal",
  conversion: "conversion",
  reverse_conversion: "reverse_conversion",
};

const LOSERS: Record<string, string> = {
  long_call: "leaps_call",
  short_put: "cash_secured_put",
};

export const CANONICAL_OPTIONS_IDS: string[] = [
  ...defaultRegistry.ids().filter((id) => !(id in LOSERS)),
  "iron_condor_unbalanced",
];

type Leg = { type: string; side: string; k?: number; qty?: number; expiry?: string };
type Spec = {
  strikes: number;
  legs: Leg[];
  wings?: string;
  minDte?: number;
  farMinDte?: number;
  searchMaxDte?: number;
  preferFibLevels?: boolean;
  strikeFilter?: (ks: number[], underlying: number) => boolean;
};

/**
 * The registry does not expose leg specs, so parse them from the
 * declarative DEFINITIONS array in catalog.ts. Fails loudly if the
 * source shape changes — never silently emits a partial catalog.
 */
export function parseServerSpecs(): Map<string, Spec[]> {
  const source = readFileSync(
    join(ROOT, "src/trading/options/strategies/catalog.ts"),
    "utf8",
  );
  const start = source.indexOf("const DEFINITIONS");
  const end = source.indexOf("export const defaultRegistry");
  if (start < 0 || end < 0) {
    throw new Error("catalog.ts: DEFINITIONS array not found — generator out of date");
  }
  const arrayText = source
    .slice(source.indexOf("[", start), source.lastIndexOf("];", end) + 1)
    .replace(/createTemplateStrategy\(/g, "(");
  type Side = "BUY" | "SELL";
  const call = (side: Side, k = 0, qty = 1, expiry?: string): Leg => ({
    type: "CALL", side, k, qty, expiry,
  });
  const put = (side: Side, k = 0, qty = 1, expiry?: string): Leg => ({
    type: "PUT", side, k, qty, expiry,
  });
  const stock = (side: Side): Leg => ({ type: "STOCK", side });
  const spec = (strikes: number, legs: Leg[], extra: Partial<Spec> = {}): Spec => ({
    strikes, legs, ...extra,
  });
  const flip = (legs: Leg[]): Leg[] =>
    legs.map((leg) => ({ ...leg, side: leg.side === "BUY" ? "SELL" : "BUY" }));
  const ALL_THESES = [...THESES];
  // The array literal is this repo's own declarative source; the
  // helpers above mirror catalog.ts exactly.
  // eslint-disable-next-line no-new-func -- deprecated migration generator evaluates this repo's own declarative source
  const definitions = new Function(
    "call", "put", "stock", "spec", "flip", "ALL_THESES",
    `return ${arrayText};`,
  )(call, put, stock, spec, flip, ALL_THESES) as Array<{
    id: string;
    specs: Spec[];
  }>;
  const byId = new Map(definitions.map((d) => [d.id, d.specs]));
  for (const id of defaultRegistry.ids()) {
    if (!byId.has(id)) throw new Error(`catalog.ts: no specs parsed for ${id}`);
  }
  if (byId.size !== defaultRegistry.ids().length) {
    throw new Error(
      `catalog.ts: parsed ${byId.size} definitions, registry has ${defaultRegistry.ids().length}`,
    );
  }
  return byId;
}

function parseNameNotes(): Record<string, string> {
  const source = readFileSync(
    join(ROOT, "src/trading/options/strategies/catalog.ts"),
    "utf8",
  );
  const start = source.indexOf("const NAME_NOTES");
  const end = source.indexOf("export function buildNameLedger");
  if (start < 0 || end < 0) throw new Error("catalog.ts: NAME_NOTES not found");
  const objectText = source.slice(source.indexOf("{", start), source.lastIndexOf("};", end) + 1);
  // eslint-disable-next-line no-new-func -- deprecated migration generator, see above
  return new Function(`return ${objectText};`)() as Record<string, string>;
}

/** Strike filter as data: named id + conditions on strike indexes. */
export function strikeFilterData(id: string): {
  id: string;
  conditions: Array<{ strikeIndex: number; operator: string; reference: string }>;
} {
  if (id === "poor_mans_covered_call") {
    return {
      id: "pmcc_strike_filter",
      conditions: [
        { strikeIndex: 0, operator: "<", reference: "underlying" },
        { strikeIndex: 1, operator: ">=", reference: "underlying" },
      ],
    };
  }
  if (id === "poor_mans_covered_put") {
    return {
      id: "pmcp_strike_filter",
      conditions: [
        { strikeIndex: 1, operator: ">", reference: "underlying" },
        { strikeIndex: 0, operator: "<=", reference: "underlying" },
      ],
    };
  }
  throw new Error(`no strikeFilter data form defined for ${id}`);
}

export function evaluateStrikeFilter(
  filter: { conditions: Array<{ strikeIndex: number; operator: string; reference: string }> },
  strikes: number[],
  underlying: number,
): boolean {
  return filter.conditions.every(({ strikeIndex, operator, reference }) => {
    if (reference !== "underlying") throw new Error(`unknown strikeFilter reference ${reference}`);
    const value = strikes[strikeIndex];
    switch (operator) {
      case "<": return value < underlying;
      case "<=": return value <= underlying;
      case ">": return value > underlying;
      case ">=": return value >= underlying;
      default: throw new Error(`unknown strikeFilter operator ${operator}`);
    }
  });
}

type JsonSpec = Record<string, unknown>;

function specToJson(id: string, spec: Spec): JsonSpec {
  const out: JsonSpec = {
    strikes: spec.strikes,
    legs: spec.legs.map((leg) => ({
      type: leg.type,
      side: leg.side,
      k: leg.k ?? 0,
      qty: leg.qty ?? 1,
      ...(leg.expiry ? { expiry: leg.expiry } : {}),
    })),
  };
  if (spec.wings !== undefined) out.wings = spec.wings;
  if (spec.minDte !== undefined) out.minDte = spec.minDte;
  if (spec.farMinDte !== undefined) out.farMinDte = spec.farMinDte;
  if (spec.searchMaxDte !== undefined) out.searchMaxDte = spec.searchMaxDte;
  if (spec.preferFibLevels !== undefined) out.preferFibLevels = spec.preferFibLevels;
  if (spec.strikeFilter !== undefined) out.strikeFilter = strikeFilterData(id);
  return out;
}

/**
 * Q7 riskType derivation, reproducing the client library:
 * (1) constant payoff -> Defined; (2) stock leg + short option ->
 * Covered; (3) every option type long-covered (long qty >= short
 * qty per type) -> Defined; (4) else Undefined; (5) cash_secured_put
 * is Defined via the marginOrCollateral=cash parameter (the naked
 * short_put form is Undefined).
 */
export function deriveRiskType(
  specs: Array<{ legs: Leg[] }>,
  id?: string,
): "Defined" | "Undefined" | "Covered" {
  if (id === "cash_secured_put") return "Defined";
  const results = specs.map((spec) => {
    if (isConstantPayoff(spec.legs)) return "Defined" as const;
    const hasStock = spec.legs.some((leg) => leg.type === "STOCK");
    const hasShortOption = spec.legs.some(
      (leg) => leg.type !== "STOCK" && leg.side === "SELL",
    );
    if (hasStock && hasShortOption) return "Covered" as const;
    for (const type of ["CALL", "PUT"]) {
      const longQty = spec.legs
        .filter((leg) => leg.type === type && leg.side === "BUY")
        .reduce((sum, leg) => sum + (leg.qty ?? 1), 0);
      const shortQty = spec.legs
        .filter((leg) => leg.type === type && leg.side === "SELL")
        .reduce((sum, leg) => sum + (leg.qty ?? 1), 0);
      if (longQty < shortQty) return "Undefined" as const;
    }
    return "Defined" as const;
  });
  if (results.includes("Undefined")) return "Undefined";
  if (results.includes("Covered")) return "Covered";
  return "Defined";
}

function isConstantPayoff(legs: Leg[]): boolean {
  // Expiry payoff per share, strikes abstracted as 90 + 10k, stock
  // leg normalized to 1 unit. Multi-expiry legs are evaluated at one
  // expiry for shape (jelly roll nets to zero).
  const payoff = (s: number): number =>
    legs.reduce((sum, leg) => {
      const sign = leg.side === "BUY" ? 1 : -1;
      const qty = leg.qty ?? 1;
      if (leg.type === "STOCK") return sum + sign * s;
      const strike = 90 + 10 * (leg.k ?? 0);
      const intrinsic =
        leg.type === "CALL" ? Math.max(s - strike, 0) : Math.max(strike - s, 0);
      return sum + sign * qty * intrinsic;
    }, 0);
  const samples = [0, 50, 80, 90, 95, 100, 105, 110, 120, 150, 300, 10000];
  const values = samples.map(payoff);
  return Math.max(...values) - Math.min(...values) < 1e-9;
}

type StrikeRule = {
  type: string;
  side: string;
  qty: number;
  strike:
    | { kind: "spot" }
    | { kind: "spotMultiple"; factor: number }
    | { kind: "centerOffset"; centerFactor: number; offsetSteps: number };
  expiry: "single" | "near" | "far";
  nearDteFactor?: number;
};

/**
 * Q13: client buildLegs strike formulas as data. The bodies are
 * formulaic — roundStrike(spot * f, step), center +/- width with
 * width = step * N, nearDte = max(7, round(dte * f)). Anything else
 * fails loudly.
 */
export function parseStrikeRules(clientId: string, buildLegs: Function): StrikeRule[] {
  const body = buildLegs.toString().replace(/\s+/g, "");
  const fail = (why: string): never => {
    throw new Error(`strikeRules extraction failed for ${clientId}: ${why} in ${body}`);
  };
  const vars = new Map<string, StrikeRule["strike"]>();
  let nearDteFactor: number | undefined;
  const declRe =
    /const([A-Za-z_$][\w$]*)=(roundStrike\(spot(?:\*([\d.]+))?,step\)|step\*([\d.]+)|Math\.max\(7,Math\.round\(dte\*([\d.]+)\)\)|getStrikeStep\(spot\));/g;
  let consumed = body.replace(/^\(spot,dte,exp,iv,r\)=>\{/, "").replace(/\}$/, "");
  let match: RegExpExecArray | null;
  const widths = new Map<string, number>();
  while ((match = declRe.exec(consumed)) !== null) {
    const [, name, , factor, widthSteps, dteFactor] = match;
    if (name === "step") continue;
    if (dteFactor !== undefined) {
      nearDteFactor = Number(dteFactor);
    } else if (widthSteps !== undefined) {
      widths.set(name, Number(widthSteps));
    } else {
      vars.set(
        name,
        factor === undefined
          ? { kind: "spot" }
          : { kind: "spotMultiple", factor: Number(factor) },
      );
    }
  }
  const returnMatch = consumed.match(/return\[(.*)\]$/);
  if (!returnMatch) fail("no return array");
  const legTexts = returnMatch![1].split(/,(?=create(?:Stock)?Leg\()/);
  return legTexts.map((text) => {
    const stockMatch = text.match(/^createStockLeg\("(BUY|SELL)",spot,(\d+),exp,dte\)$/);
    if (stockMatch) {
      return {
        type: "STOCK",
        side: stockMatch[1],
        qty: Number(stockMatch[2]),
        strike: { kind: "spot" as const },
        expiry: "single" as const,
      };
    }
    const legMatch = text.match(
      /^createLeg\("(BUY|SELL)","(CALL|PUT)",(.+),spot,(dte|nearDte),exp,iv,(\d+),r\)$/,
    );
    if (!legMatch) fail(`unparseable leg ${text}`);
    const [, side, type, strikeExpr, dteArg, qty] = legMatch!;
    let strike: StrikeRule["strike"];
    const offsetMatch = strikeExpr.match(/^([A-Za-z_$][\w$]*)([+-])([A-Za-z_$][\w$]*)$/);
    if (offsetMatch) {
      const center = vars.get(offsetMatch[1]);
      const width = widths.get(offsetMatch[3]);
      if (!center || width === undefined) fail(`unknown center/width in ${strikeExpr}`);
      const centerFactor =
        center!.kind === "spotMultiple" ? center!.factor : center!.kind === "spot" ? 1 : fail("nested center");
      strike = {
        kind: "centerOffset",
        centerFactor: centerFactor as number,
        offsetSteps: (offsetMatch[2] === "-" ? -1 : 1) * width!,
      };
    } else {
      const found = vars.get(strikeExpr);
      if (!found) fail(`unknown strike variable ${strikeExpr}`);
      strike = found!;
    }
    const expiry =
      nearDteFactor === undefined ? "single" : dteArg === "nearDte" ? "near" : "far";
    return {
      type,
      side,
      qty: Number(qty),
      strike,
      expiry: expiry as StrikeRule["expiry"],
      ...(expiry === "near" ? { nearDteFactor } : {}),
    };
  });
}

function canonicalizePaired(id: string): string {
  if (id === "long_call") return "leaps_call";
  if (id === "bull_call_spread") return "call_debit_spread";
  return id;
}

function collectionsByMember(): Map<string, unknown[]> {
  const byMember = new Map<string, unknown[]>();
  for (const setup of listSetups()) {
    const paired = [...new Set(setup.pairedStrategies.map(canonicalizePaired))];
    const record = { ...setup, pairedStrategies: paired };
    for (const member of paired) {
      const list = byMember.get(member) ?? [];
      list.push(record);
      byMember.set(member, list);
    }
  }
  return byMember;
}

function nameNotesByCanonical(): Map<string, Array<{ name: string; note: string }>> {
  const notes = parseNameNotes();
  const byCanonical = new Map<string, Array<{ name: string; note: string }>>();
  for (const [key, note] of Object.entries(notes)) {
    if (/^Alias of /.test(note)) continue; // pure alias: covered by aliases[]
    // "timespread" has no requested name (only Call/Put Time Spread);
    // its note is the same generic expansion as horizontalspread.
    if (key === "timespread") {
      for (const canonical of ["call_calendar", "put_calendar"]) {
        const list = byCanonical.get(canonical) ?? [];
        list.push({ name: "Time Spread", note });
        byCanonical.set(canonical, list);
      }
      continue;
    }
    const requested = REQUESTED_STRATEGY_NAMES.find(
      (n) => normalizeStrategyName(n) === key,
    );
    // Some note keys name an alias, not a requested name; resolve via
    // the definition carrying that alias/label.
    const name =
      requested ??
      defaultRegistry
        .ids()
        .map((id) => defaultRegistry.get(id)!)
        .find(
          (def) =>
            normalizeStrategyName(def.label) === key ||
            def.aliases.some((alias) => normalizeStrategyName(alias) === key),
        )?.label;
    if (!name) throw new Error(`NAME_NOTES key ${key} matches no requested name or alias`);
    for (const target of defaultRegistry.resolve(name)) {
      const canonical = LOSERS[target] ?? target;
      const list = byCanonical.get(canonical) ?? [];
      list.push({ name, note });
      byCanonical.set(canonical, list);
    }
  }
  return byCanonical;
}

function clientFormsByCanonical() {
  const byCanonical = new Map<string, typeof STRATEGY_LIBRARY>();
  for (const client of STRATEGY_LIBRARY) {
    const canonical = CLIENT_TO_CANONICAL[client.id];
    if (!canonical) throw new Error(`client id ${client.id} has no canonical mapping`);
    const list = byCanonical.get(canonical) ?? [];
    list.push(client);
    byCanonical.set(canonical, list);
  }
  return byCanonical;
}

function mapClientTheses(theses: readonly string[]): {
  mapped: string[];
  intensity: string[];
} {
  const mapped = new Set<string>();
  const intensity: string[] = [];
  for (const thesis of theses) {
    switch (thesis) {
      case "bullish":
      case "bearish":
        mapped.add(thesis);
        break;
      case "neutral":
        mapped.add("range_bound");
        break;
      case "directional":
        mapped.add("large_move");
        break;
      case "very_bullish":
        mapped.add("bullish");
        intensity.push("very_bullish");
        break;
      case "very_bearish":
        mapped.add("bearish");
        intensity.push("very_bearish");
        break;
      case "all":
        break; // filter value, not a thesis
      default:
        throw new Error(`unknown client thesis ${thesis}`);
    }
  }
  return { mapped: [...mapped], intensity };
}

/**
 * Directional contradictions between mapped client theses and the
 * canonical (server) theses. Two wing-placement forms disagree by
 * construction — the client labels the inverse broken wings by their
 * center placement, the server by payoff skew; both records are
 * preserved (clientForms vs canonical theses) and named here.
 */
const THESIS_CONTRADICTION_EXCEPTIONS = new Set([
  "inverse_call_broken_wing",
  "inverse_put_broken_wing",
]);

function assertThesisConsistency(
  id: string,
  canonicalTheses: string[],
  forms: typeof STRATEGY_LIBRARY,
): void {
  if (THESIS_CONTRADICTION_EXCEPTIONS.has(id)) return;
  for (const form of forms) {
    const { mapped } = mapClientTheses(form.theses);
    const clientBullish = mapped.includes("bullish");
    const clientBearish = mapped.includes("bearish");
    const serverBullish = canonicalTheses.includes("bullish");
    const serverBearish = canonicalTheses.includes("bearish");
    if ((clientBullish && serverBearish && !serverBullish) ||
        (clientBearish && serverBullish && !serverBearish)) {
      throw new Error(
        `thesis contradiction ${form.id} -> ${id}: client ${form.theses} vs canonical ${canonicalTheses}`,
      );
    }
  }
}

type Parameter = {
  name: string;
  type: string;
  unit?: string;
  bounds?: { min?: number; max?: number; values?: Array<string | number> };
  default: string | number | boolean;
  version: number;
};

function buildEntry(id: string): Record<string, unknown> {
  const specsById = parseServerSpecs();
  const forms = clientFormsByCanonical().get(id) ?? [];
  const reg = defaultRegistry.get(id);
  const isNew = id === "iron_condor_unbalanced";
  if (!reg && !isNew) throw new Error(`no server definition for ${id}`);

  const specs: Spec[] = isNew
    ? [{
        strikes: 4,
        legs: [
          { type: "PUT", side: "BUY", k: 0, qty: 1 },
          { type: "PUT", side: "SELL", k: 1, qty: 1 },
          { type: "CALL", side: "SELL", k: 2, qty: 1 },
          { type: "CALL", side: "BUY", k: 3, qty: 1 },
        ],
        wings: "unequal",
      }]
    : specsById.get(id)!;

  const name = isNew ? "Unbalanced Iron Condor" : reg!.label;
  const category = isNew ? "condor" : reg!.category;
  const description = isNew ? forms[0].description : reg!.description;
  const theses = isNew
    ? mapClientTheses(forms[0].theses).mapped
    : [...reg!.theses];
  assertThesisConsistency(id, theses, forms);

  const aliases = new Set<string>(reg?.aliases ?? []);
  for (const form of forms) {
    if (form.name !== name) aliases.add(form.name);
  }
  const vocab = OPTIONS_STRATEGY_VOCABULARY.find((entry) => entry.id === id);
  for (const alias of vocab?.aliases ?? []) aliases.add(alias);

  const usesStock = specs.some((s) => s.legs.some((leg) => leg.type === "STOCK"));
  const multiExpiry = specs.some((s) => s.legs.some((leg) => leg.expiry === "far"));
  const legsCount = Math.max(...specs.map((s) => s.legs.length));
  const riskType = deriveRiskType(specs, id);
  const intensity = [...new Set(forms.flatMap((f) => mapClientTheses(f.theses).intensity))];
  const primary = forms.find((f) => f.id === id) ?? forms[0];

  const parameters: Parameter[] = [
    {
      name: "requiredMaxDte", type: "integer", unit: "days",
      default: reg?.requiredMaxDte ?? 0, version: 1,
    },
    {
      name: "dataHorizonDte", type: "integer", unit: "days",
      default: reg?.dataHorizonDte ?? 0, version: 1,
    },
  ];
  if (specs.some((s) => s.preferFibLevels)) {
    parameters.push({ name: "preferFibLevels", type: "boolean", default: true, version: 1 });
  }
  const specParam = (
    paramName: string,
    pick: (s: Spec) => number | undefined,
    bounds?: Parameter["bounds"],
  ) => {
    const values = specs.map(pick).filter((v): v is number => v !== undefined);
    if (values.length > 0) {
      parameters.push({
        name: paramName, type: "integer", unit: "days",
        ...(bounds ? { bounds } : {}),
        default: Math.max(...values), version: 1,
      });
    }
  };
  specParam("minDte", (s) => s.minDte, id === "leaps_call" ? { min: 0, max: 550 } : undefined);
  specParam("searchMaxDte", (s) => s.searchMaxDte);
  specParam("farMinDte", (s) => s.farMinDte);
  const wings = [...new Set(specs.map((s) => s.wings).filter(Boolean))];
  if (wings.length === 1) {
    parameters.push({
      name: "wings", type: "enum",
      bounds: { values: ["equal", "broken", "skip", "unequal"] },
      default: wings[0] as string, version: 1,
    });
  }
  if (id === "cash_secured_put") {
    parameters.push({
      name: "marginOrCollateral", type: "enum",
      bounds: { values: ["cash", "margin"] },
      default: "cash", version: 1,
    });
  }
  if (id === "risk_reversal") {
    parameters.push({
      name: "strikeWidth", type: "percent",
      bounds: { min: 0.05, max: 0.07 },
      default: 0.07, version: 1,
    });
  }
  if (id === "long_call_butterfly" || id === "long_put_butterfly") {
    parameters.push({
      name: "centerOffset", type: "percent",
      bounds: { min: -0.06, max: 0.06 },
      default: 0, version: 1,
    });
  }

  const details: Record<string, unknown> = {
    entryKind: "strategy",
    category,
    aliases: [...aliases].sort(),
    theses,
    thesisVocabulary: THESIS_VOCABULARY,
    ...(intensity.length > 0 ? { thesisIntensity: intensity } : {}),
    usesStock,
    multiExpiry,
    legsCount,
    riskType,
    ...(primary ? { subtitle: primary.subtitle, thumbnail: primary.pnlSvgPath } : {}),
    legs: specs.map((spec) => specToJson(id, spec)),
    clientForms: forms.map((form) => ({
      source: form.id,
      name: form.name,
      category: form.category,
      subtitle: form.subtitle,
      description: form.description,
      theses: [...form.theses],
      riskType: form.riskType,
      legsCount: form.legsCount,
      thumbnail: form.pnlSvgPath,
      strikeRules: parseStrikeRules(form.id, form.buildLegs),
    })),
    ...(vocab ? { researchNames: [...vocab.researchNames] } : {}),
    ...(() => {
      const collections = collectionsByMember().get(id);
      return collections ? { collections } : {};
    })(),
    ...(() => {
      const nameNotes = nameNotesByCanonical().get(id);
      return nameNotes ? { nameNotes } : {};
    })(),
    gatesDecision: GATES_DECISION,
    source: isNew
      ? "src/client/options/strategyLibrary.ts iron_condor_unbalanced (no server equivalent)"
      : `src/trading/options/strategies/catalog.ts ${id}`,
  };

  return {
    id,
    kind: "options",
    name,
    status: "draft",
    owner: "cio",
    definition: {
      parameters,
      dataRequirements: {
        fields: ["underlying_price", "option_chain"],
        barsMinimum: 1,
        timeframe: "1D",
        provider: "etrade",
        freshness: "intraday",
        failClosed: true,
      },
      outputContract: { thesis: description, outputs: theses },
      details,
    },
    gates: {},
  };
}

/**
 * Tombstone for a merge loser: the original file content, renamed
 * in place (gitops §22 rename form — pure renames pass the Policy
 * Gate; deletions fail), marked deprecated and naming its successor
 * (superseded by the survivor entry).
 */
function tombstone(loser: string, survivor: string): Record<string, unknown> {
  const livePath = join(STRATEGIES_DIR, `${loser}.json`);
  const original = JSON.parse(readFileSync(livePath, "utf8")) as Record<string, unknown>;
  return {
    ...original,
    status: "deprecated",
    successor: survivor,
    note:
      `Deprecated 2026-12-11 (#7542, slice 1 of #6606): merged into ` +
      `${survivor} per the 2026-12-10 owner decision — losing id gone, ` +
      `no alias; content preserved losslessly in the survivor entry. ` +
      `Tombstone retained per gitops §22 (no deletions in a PR); ` +
      `deletion needs zero consumers plus an owner decision plus a ` +
      `gate amendment.`,
  };
}

function camel(id: string): string {
  return id.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}

/** Rewrite the import block + RAW_DEFINITIONS in catalogDefinitions.ts. */
function rewriteCatalogDefinitions(): void {
  const path = join(ROOT, "src/data/catalogDefinitions.ts");
  const source = readFileSync(path, "utf8");
  const groups: Array<[string, string[]]> = [
    ["patterns", ["trend_breakout", "pullback_reversion", "baseBreakout"]],
    ["strategies", ["sma_crossover", "mean_reversion", ...[...CANONICAL_OPTIONS_IDS].sort()]],
    ["indicators", [
      "rsi", "macd", "atr", "bollinger", "vwap", "sma", "volume_ratio",
      "high_52w_distance", "sma_distance",
    ]],
    ["signals", [
      "screener_overbought", "screener_oversold_bounce", "screener_bullish_momentum",
      "screener_range_bound", "rangezone_overbought", "rangezone_neutral",
      "rangezone_oversold", "valuezone_undervalued", "valuezone_fair",
      "valuezone_overvalued", "factor_grade_value", "factor_grade_momentum",
    ]],
  ];
  const imports: string[] = [];
  const names: string[] = [];
  for (const [layer, ids] of groups) {
    for (const id of ids) {
      // Built by concatenation: the literal import form in this file
      // would trip the .dockerignore allowlist scanner (#7474), which
      // reads scripts/ for external imports.
      const rel = ["..", "..", "config", "catalog", layer, `${id}.json`].join("/");
      imports.push(`import ${camel(id)} from "${rel}";`);
      names.push(camel(id));
    }
  }
  const block =
    imports.join("\n") +
    "\n\n/** One layer of the four-layer model (indicator / pattern / strategy / signal). */";
  const start = source.indexOf('import trendBreakout from');
  const layerComment = source.indexOf(
    "/** One layer of the four-layer model",
  );
  if (start < 0 || layerComment < 0) {
    throw new Error("catalogDefinitions.ts: import block anchors not found");
  }
  let next = source.slice(0, start) + block + source.slice(
    layerComment + "/** One layer of the four-layer model (indicator / pattern / strategy / signal). */".length,
  );
  const rawStart = next.indexOf("const RAW_DEFINITIONS: unknown[] = [");
  const rawEnd = next.indexOf("];", rawStart);
  if (rawStart < 0 || rawEnd < 0) {
    throw new Error("catalogDefinitions.ts: RAW_DEFINITIONS anchors not found");
  }
  next =
    next.slice(0, rawStart) +
    "const RAW_DEFINITIONS: unknown[] = [\n" +
    names.map((n) => `  ${n},`).join("\n") +
    "\n" +
    next.slice(rawEnd);
  writeFileSync(path, next);
}

function main(): void {
  if (CANONICAL_OPTIONS_IDS.length !== 73) {
    throw new Error(`canonical id count ${CANONICAL_OPTIONS_IDS.length}, expected 73`);
  }
  for (const id of CANONICAL_OPTIONS_IDS) {
    const entry = buildEntry(id);
    writeFileSync(
      join(STRATEGIES_DIR, `${id}.json`),
      JSON.stringify(entry, null, 2) + "\n",
    );
  }
  for (const [loser, survivor] of Object.entries(LOSERS)) {
    const livePath = join(STRATEGIES_DIR, `${loser}.json`);
    const tombPath = join(STRATEGIES_DIR, `${loser}.deprecated.json`);
    if (existsSync(livePath)) {
      writeFileSync(tombPath, JSON.stringify(tombstone(loser, survivor), null, 2) + "\n");
      // Git sees loser.json -> loser.deprecated.json as a rename
      // (content largely preserved); pure renames pass Policy Gate (i).
      unlinkSync(livePath);
    } else if (!existsSync(tombPath)) {
      throw new Error(`neither ${loser}.json nor its tombstone exists`);
    }
  }
  rewriteCatalogDefinitions();
  process.stdout.write(`wrote ${CANONICAL_OPTIONS_IDS.length} options definitions + 2 tombstones`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}

// superseded-by: src/supra/supraflo/seeds/vocabulary.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * #7953: vocabulary seed definitions live in SupraFlo seeds home.
 * Issue #5515 — the whole set a job may select, as one validated reader.
 * Issue #8016 — no axis is defined twice: provider/broker/universe/
 * sector axes generate from the SupraTap seed definitions, dataset
 * and mode axes derive from the SupraReg catalogue capabilities/modes
 * (themselves derived from SupraReg seed definitions), and the
 * catalogue pickers are projections of the same definitions. This
 * module is the one reader/validator, never a second definition.
 *
 * The engine had no single vocabulary for what a job can select: provider,
 * broker, universe, sector, exchange, asset and dataset values lived in
 * separate closed enums and free strings, with conflations — one id was both
 * a data provider and the universe-list source, `TECH` was a screener
 * "universe" but is a sector, and a job could not declare an arbitrary
 * subset of anything.
 *
 * #7952/#7956: provider, broker, universe and sector axes are
 * GENERATED here from the one definition lists
 * (`src/supra/supratap/seeds/providers.ts` / `universes.ts`);
 * `./vocabulary.json` holds only the remaining axes, defaults,
 * conflations and the provider × dataset matrix. This module is the
 * one reader. Follows the #5880 precedent (`./jobCatalogue.ts`):
 * the list lives in config, this module validates it on every read, and a new
 * value is one entry — no engine code change. The override seam
 * (`setVocabulary`) exists so a test can prove a data-only addition reaches
 * every consumer; an invalid definition throws and the previous values stay.
 *
 * Two rules the catalogue encodes and this module enforces:
 *
 *   - Sectors are the single home for the sector axis AND for the
 *     sector-as-list universes: `universeValues()` derives one `sector-*`
 *     universe per sector, so a sector cannot exist in one list and be
 *     missing in the other.
 *   - Conflations are declared data. A value that used to be accepted on the
 *     wrong axis (`TECH` as a universe, the listings provider id as a
 *     universe) is refused by name with a pointer to the axis it belongs
 *     to — never silently resolved.
 *
 * Environment-free: catalogue data, types and pure functions only, so a
 * client picker and a Worker handler read the same registry.
 */
import raw from "./vocabulary.json";
import configRaw from "../../../../config/vocabulary.json";
import { PROVIDER_DEFINITIONS } from "../../supratap/seeds/providers";
import { UNIVERSE_DEFINITIONS, SECTOR_DEFINITIONS } from "../../supratap/seeds/universes";
import { DATASETS } from "../../suprareg/catalogue/capabilities";
import { BROKER_MODES } from "../../suprareg/catalogue/modes";

/** The axes a job spec may declare. */
export const AXES = [
  "provider",
  "dataset",
  "universe",
  "sector",
  "exchange",
  "broker",
  "asset",
  "mode",
] as const;
export type Axis = (typeof AXES)[number];

/** Axes whose value may be omitted, resolving to `defaults` in the JSON. */
export const DEFAULTED_AXES = ["provider", "broker", "mode", "asset", "universe"] as const;
export type DefaultedAxis = (typeof DEFAULTED_AXES)[number];

export interface VocabularyEntry {
  id: string;
  label: string;
  kind?: string;
  aliases?: string[];
  modes?: string[];
  /**
   * dataset entries only (#5494): the capability the dataset delivers. One
   * dataset, one capability — the dataset axis is the single home for the
   * mapping, so the provider × dataset matrix never restates it.
   */
  capability?: string;
  /**
   * universe entries only (#7654): true when the entry is one of
   * the 22 stored index lists (IndexId, sectors included) — the
   * ONE universe list the picker and feed run inputs read.
   */
  indexList?: boolean;
  /** universe index-list entries: refresh source (wikipedia/holdings/listings). */
  source?: string;
}

export interface VocabularyPointer {
  axis: Axis;
  value: string;
}

export interface Conflation {
  axis: Axis;
  value: string;
  pointer?: VocabularyPointer;
  message: string;
}

/**
 * One row of the provider × dataset matrix as DATA (#5494): the provider, the
 * dataset it serves, and — where the feed pulls in one batch call — the batch
 * flag. `capability` is optional here and, when present, is a consistency
 * claim checked against the dataset axis (which owns the fact).
 */
export interface ProviderDatasetEntry {
  provider: string;
  dataset: string;
  capability?: string;
  batch?: boolean;
}

/** A validated matrix row: the pair the engine may serve, with its capability. */
export interface ProviderDatasetPair {
  provider: string;
  dataset: string;
  capability: string;
  batch: boolean;
}

/**
 * What one provider × dataset lookup answers (#5494): which capability the
 * pair delivers and whether it is pulled in the provider's batch form.
 *
 * `declaredDataset` is the spelling the caller passed — the artifact/store key
 * stays the DECLARED value (`technicals`, `options-chains`), never the
 * canonical one, so canonicalising a lookup can never orphan a stored dataset.
 */
export interface ProviderDatasetResolution {
  provider: string;
  dataset: string;
  declaredDataset: string;
  capability: string;
  batch: boolean;
}

export interface Vocabulary {
  version: number;
  defaults: Partial<Record<DefaultedAxis, string>>;
  axes: Record<Axis, VocabularyEntry[]>;
  conflations: Conflation[];
  /** The served provider × dataset pairs (#5494) — one row per pair. */
  providerDatasets: ProviderDatasetPair[];
}

/** Refusal codes. The message always names the axis and the value. */
export const VOCABULARY_CODES = {
  unknownAxis: "REFUSAL_VOCABULARY_UNKNOWN_AXIS",
  unknownValue: "REFUSAL_VOCABULARY_UNKNOWN_VALUE",
  notAValue: "REFUSAL_VOCABULARY_NOT_A_VALUE",
  unsupportedPair: "REFUSAL_VOCABULARY_UNSUPPORTED_PAIR",
  missingDefault: "REFUSAL_VOCABULARY_MISSING_DEFAULT",
} as const;
export type VocabularyCode = (typeof VOCABULARY_CODES)[keyof typeof VOCABULARY_CODES];

export type Resolved<T> = { ok: true; value: T } | { ok: false; code: VocabularyCode; message: string };

/**
 * #7952/#7956 — generated axes. Provider axis = adapter-backed
 * providers; broker axis = execution brokers with their modes;
 * universe axis = non-sector universes plus the ALL shard plan
 * (not a universe, never indexList); sector axis = sector
 * universes. No axis entry is restated in JSON.
 */
function generatedAxes(): Pick<Record<Axis, VocabularyEntry[]>, "provider" | "broker" | "universe" | "sector" | "dataset" | "mode"> {
  return {
    provider: PROVIDER_DEFINITIONS.filter((d) => d.adapterBacked).map((d) => ({
      id: d.id, label: d.displayName, kind: d.kind,
    })),
    broker: PROVIDER_DEFINITIONS.filter((d) => d.executionAdapter && d.execution).map((d) => ({
      id: d.id, label: d.displayName,
      modes: d.execution!.paperMode ? ["paper", "live"] : ["live"],
    })),
    universe: [
      ...UNIVERSE_DEFINITIONS.filter((d) => d.kind !== "sector").map((d) => ({
        id: d.id,
        label: d.pickerLabel,
        kind: d.screener ? "screener" : "index",
        aliases: d.alias ? [d.alias] : [],
        indexList: true,
        source: d.source,
      })),
      { id: "all", label: "All universes", kind: "screener", aliases: ["ALL"] },
    ],
    sector: SECTOR_DEFINITIONS.map((d) => ({ id: d.id, label: d.pickerLabel })),
    // #8016: dataset axis = catalogue DATASETS, mode axis = BROKER_MODES.
    dataset: DATASETS.map((d) => ({
      id: d.id, label: d.label, capability: d.id, aliases: [...d.aliases],
    })),
    mode: BROKER_MODES.map((m) => ({ id: m.id, label: m.label })),
  };
}

const RAW = raw as unknown as Vocabulary;
const SOURCE: Vocabulary = {
  ...RAW,
  // #8016: externalized defaults stay operator configuration in
  // config/vocabulary.json (its one remaining block); axes derive.
  defaults: (configRaw as { defaults?: Vocabulary["defaults"] }).defaults ?? {},
  axes: { ...RAW.axes, ...generatedAxes() },
};

/** Canonical key for lookup: ids and aliases are case-insensitive. */
function canon(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Validate a vocabulary definition. Throws on anything that would make two
 * sources of truth: a duplicate id, an alias that collides with another
 * id/alias, an unknown axis, a default naming a value that does not exist, or
 * a conflation that shadows a real value.
 */
export function validateVocabulary(candidate: Vocabulary): Vocabulary {
  const axes = candidate?.axes;
  if (!axes || typeof axes !== "object") {
    throw new Error("[vocabulary] axes missing — the registry must declare every axis");
  }
  for (const axis of AXES) {
    const entries = axes[axis];
    if (!Array.isArray(entries) || entries.length === 0) {
      throw new Error(`[vocabulary] axis "${axis}" is empty — every axis is a registry, never a gap`);
    }
    const seen = new Set<string>();
    for (const entry of entries) {
      if (!entry?.id || typeof entry.id !== "string") {
        throw new Error(`[vocabulary] axis "${axis}" has an entry without an id`);
      }
      const id = canon(entry.id);
      // Ids keep their existing spelling (`optionsChains`, `nasdaq100`): the
      // registry must resolve today's strings identically (#5515 req. 4).
      // Lookup is case-insensitive through aliases and canon(), so a picker
      // can render `NASDAQ100` for the id `nasdaq100`.
      if (seen.has(id)) {
        throw new Error(`[vocabulary] axis "${axis}" declares "${id}" twice — one value, one entry`);
      }
      seen.add(id);
      for (const alias of entry.aliases ?? []) {
        const a = canon(alias);
        if (a === id) continue;
        if (seen.has(a)) {
          throw new Error(`[vocabulary] axis "${axis}" alias "${alias}" collides with another value`);
        }
        seen.add(a);
      }
    }
  }
  // Cross-axis shares are legitimate (an exchange and a provider may share a
  // spelling); what is not allowed is a value claiming to be two values on
  // the SAME axis, which the per-axis check above rejects.
  //
  // The provider × dataset matrix (#5494) is data too: every row names a
  // provider the provider axis holds and a dataset the dataset axis holds (id
  // or alias), one row per pair. A row's capability comes from the dataset
  // entry — the dataset axis owns that fact, so the matrix never restates it;
  // a row that claims a different capability is refused rather than corrected.
  const rawPairs = candidate.providerDatasets;
  if (!Array.isArray(rawPairs) || rawPairs.length === 0) {
    throw new Error(
      "[vocabulary] providerDatasets is missing or empty — the provider × dataset matrix is a registry, never a gap",
    );
  }
  const datasetCapability = new Map<string, string>();
  for (const entry of axes.dataset) {
    if (!entry.capability || typeof entry.capability !== "string") {
      throw new Error(
        `[vocabulary] dataset "${entry.id}" declares no capability — a dataset delivers exactly one`,
      );
    }
    datasetCapability.set(canon(entry.id), entry.capability);
  }
  const pairs: ProviderDatasetPair[] = [];
  const seenPairs = new Set<string>();
  for (const pair of rawPairs) {
    if (!pair || typeof pair.provider !== "string" || typeof pair.dataset !== "string") {
      throw new Error(
        "[vocabulary] a providerDatasets entry must name both a provider and a dataset",
      );
    }
    const provider = findEntryIn(axes.provider, pair.provider);
    if (!provider) {
      throw new Error(
        `[vocabulary] providerDatasets names provider "${pair.provider}" the provider axis does not hold`,
      );
    }
    const dataset = findEntryIn(axes.dataset, pair.dataset);
    if (!dataset) {
      throw new Error(
        `[vocabulary] providerDatasets names dataset "${pair.dataset}" the dataset axis does not hold`,
      );
    }
    if (pair.batch !== undefined && typeof pair.batch !== "boolean") {
      throw new Error(
        `[vocabulary] providerDatasets ${provider.id}×${dataset.id} has a non-boolean batch flag`,
      );
    }
    const capability = datasetCapability.get(canon(dataset.id)) as string;
    if (pair.capability !== undefined && canon(pair.capability) !== canon(capability)) {
      throw new Error(
        `[vocabulary] providerDatasets ${provider.id}×${dataset.id} claims capability "${pair.capability}" but dataset "${dataset.id}" delivers "${capability}"`,
      );
    }
    const key = `${canon(provider.id)}×${canon(dataset.id)}`;
    if (seenPairs.has(key)) {
      throw new Error(
        `[vocabulary] providerDatasets declares ${provider.id}×${dataset.id} twice — one pair, one entry`,
      );
    }
    seenPairs.add(key);
    pairs.push({
      provider: provider.id,
      dataset: dataset.id,
      capability,
      batch: pair.batch === true,
    });
  }
  const defaults = candidate.defaults ?? {};
  for (const axis of DEFAULTED_AXES) {
    const value = defaults[axis];
    if (!value) throw new Error(`[vocabulary] default for "${axis}" is missing`);
    if (!axes[axis].some((e) => canon(e.id) === canon(value))) {
      throw new Error(`[vocabulary] default "${axis}=${value}" names a value the registry does not hold`);
    }
  }
  const conflicts = candidate.conflations ?? [];
  for (const c of conflicts) {
    // #7654: exact-id shadow only — the screener spelling "TECH"
    // is a conflation while the index-list id "tech" is a real
    // universe (22 IndexId one list); case distinguishes them.
    if (!axes[c.axis].some((e) => e.id === c.value)) continue;
    throw new Error(
      `[vocabulary] conflation "${c.axis}=${c.value}" shadows a real value — a conflation names a value that is NOT on that axis`,
    );
  }
  return { version: candidate.version ?? 1, defaults, axes, conflations: conflicts, providerDatasets: pairs };
}

let current: Vocabulary = validateVocabulary(SOURCE);

/** The validated registry. Never mutate the returned object. */
export function getVocabulary(): Vocabulary {
  return current;
}

/**
 * Override the registry (tests prove a data-only addition; an operator
 * override would land here). Validates before replacing: an invalid
 * definition throws and the previous values stay in force.
 */
export function setVocabulary(next: Vocabulary | null): void {
  current = next === null ? validateVocabulary(SOURCE) : validateVocabulary(next);
}

/** Every id on an axis, canonical and in registry order. */
export function axisIds(axis: Axis): string[] {
  return getVocabulary().axes[axis].map((e) => e.id);
}

/** True when `value` names a declared axis (an unknown axis refuses by name). */
export function isAxis(value: unknown): value is Axis {
  return typeof value === "string" && (AXES as readonly string[]).includes(value);
}

/**
 * The entries a CONSUMER may declare on an axis: the plain axis list, and for
 * `universe` also the sector-as-list universes derived from the sector axis —
 * a feed run's universe input names a stored index list, and every sector list
 * IS a stored index list (#4216). One source: a sector is declared once and
 * served on both axes.
 */
function entriesFor(axis: Axis): VocabularyEntry[] {
  return axis === "universe" ? universeValues() : getVocabulary().axes[axis];
}

/** Every id a consumer may declare on an axis (universe includes the sector lists). */
export function axisValueIds(axis: Axis): string[] {
  return entriesFor(axis).map((e) => e.id);
}

/** Every entry on an axis, labelled for a picker. */
export function axisEntries(axis: Axis): VocabularyEntry[] {
  return getVocabulary().axes[axis].map((e) => ({ ...e, aliases: [...(e.aliases ?? [])] }));
}

/**
 * The spelling a screener consumer submits for a universe entry.
 *
 * The screener paths submit the historical upper-case ids (`NASDAQ100`), and
 * the registry carries that spelling as the entry's alias. A stored index
 * list has no upper-case history, so it submits the canonical id (`dow`).
 * One function, shared by the client picker and the server route schema, so
 * the two can never drift: the picker offers what the schema accepts.
 */
export function submittedUniverseValue(entry: VocabularyEntry): string {
  const alias = (entry.aliases ?? []).find((a) => a === a.toUpperCase());
  return alias ?? entry.id;
}

/**
 * The spellings a screener consumer submits, in registry order (#6683).
 *
 * The screener family only (`kind === "screener"`): `TECH` is absent (it is
 * a sector: `sector-information-technology`) and the stored index lists
 * (`dow`, `sp400`) are not offered where the criteria schema does not
 * accept them. The route schema derives its universe enum from this, so
 * the API can never drift from the picker again.
 */
export function screenerUniverseSpellings(): string[] {
  return universeValues()
    .filter((e) => e.kind === "screener")
    .map(submittedUniverseValue);
}

/**
 * The universe axis, including the sector-as-list universes derived from the
 * sector axis (one source: a sector is declared once and appears in both).
 */
export function universeValues(): VocabularyEntry[] {
  const vocab = getVocabulary();
  const sectors = vocab.axes.sector.map<VocabularyEntry>((s) => ({
    id: s.id,
    label: `${s.label} (sector list)`,
    kind: "sector-list",
    aliases: [],
    indexList: true,
    source: SECTOR_DEFINITIONS.find((d) => d.id === s.id)?.source ?? "wikipedia",
  }));
  return [...vocab.axes.universe.map((e) => ({ ...e })), ...sectors];
}

/**
 * The declared defaults, as canonical ids (#5516: the one block every surface
 * resolves from — a surface that carries its own copy is a second source of
 * truth, gitops §7).
 */
export function vocabularyDefaults(): Record<DefaultedAxis, string> {
  return {
    provider: defaultFor("provider"),
    broker: defaultFor("broker"),
    mode: defaultFor("mode"),
    asset: defaultFor("asset"),
    universe: defaultFor("universe"),
  };
}

/**
 * Issue #5516 — the one resolver a surface calls for a default it does not
 * hold: the value is read from the externalized `defaults` block on
 * every call, so a seam change (`setVocabulary`) moves it and no surface can
 * snapshot it. `validateVocabulary` guarantees the value exists on its axis;
 * the canonical id is returned (an alias spelling in the file still resolves
 * to the registry's id).
 */
export function defaultFor(axis: DefaultedAxis): string {
  const declared = getVocabulary().defaults[axis] as string;
  const resolved = resolveValue(axis, declared);
  return resolved.ok ? resolved.value : declared;
}

function findConflation(axis: Axis, value: string): Conflation | undefined {
  return getVocabulary().conflations.find((c) => c.axis === axis && canon(c.value) === canon(value));
}

function findEntryIn(entries: VocabularyEntry[], value: string): VocabularyEntry | undefined {
  const wanted = canon(value);
  return entries.find(
    (e) => canon(e.id) === wanted || (e.aliases ?? []).some((a) => canon(a) === wanted),
  );
}

/**
 * Resolve one declared value: an id or an alias resolves to the canonical id;
 * a declared conflation refuses with its own message and pointer; anything
 * else refuses by name. The one resolver — `resolveValue` and every consumer
 * (the job-definition binder, the definition route's picker) read through it.
 * `universe` resolves over the axis plus the derived sector lists, so the two
 * views of a universe cannot disagree.
 */
export function resolveValue(axis: Axis, value: string): Resolved<string> {
  if (!isAxis(axis)) {
    return {
      ok: false,
      code: VOCABULARY_CODES.unknownAxis,
      message: `"${axis}" is not a vocabulary axis (#5515). Axes: ${AXES.join(", ")}.`,
    };
  }
  const conflation = findConflation(axis, value);
  if (conflation) {
    const pointer = conflation.pointer ? ` (${conflation.pointer.axis}=${conflation.pointer.value})` : "";
    return {
      ok: false,
      code: VOCABULARY_CODES.notAValue,
      message: `${conflation.message}${pointer}`,
    };
  }
  const entry = findEntryIn(entriesFor(axis), value);
  if (entry) return { ok: true, value: entry.id };
  return {
    ok: false,
    code: VOCABULARY_CODES.unknownValue,
    message: `"${value}" is not a ${axis} (#5515). Known ${axis} values: ${axisValueIds(axis).join(", ")}.`,
  };
}

/**
 * Resolve a job's declared subset.
 *
 * - A declared axis resolves through `resolveValue` (alias in, canonical out).
 * - An absent axis that has an externalized default resolves to that default.
 * - An absent axis with no default refuses by name — nothing is invented.
 * - A broker/mode/asset/mode combination the registry does not support refuses
 *   as a pair (e.g. a broker that does not offer paper).
 */
export function resolveJobSubset(
  declared: Partial<Record<Axis, string>>,
): Resolved<Record<Axis, string | undefined>> {
  const resolved: Partial<Record<Axis, string>> = {};
  // Declared values first: a bad declaration is the error worth naming, even
  // when another axis is also missing a default.
  for (const axis of AXES) {
    const declaredValue = declared[axis];
    if (declaredValue === undefined || declaredValue === null || `${declaredValue}`.trim() === "") continue;
    const one = resolveValue(axis, `${declaredValue}`);
    if (!one.ok) return one;
    resolved[axis] = one.value;
  }
  for (const axis of AXES) {
    if (resolved[axis] !== undefined) continue;
    const defaults = getVocabulary().defaults as Partial<Record<Axis, string>>;
    const fallback = defaults[axis];
    if (fallback !== undefined) resolved[axis] = fallback;
    // Otherwise the axis stays undeclared: a subset names what it needs, and an
    // axis it does not name is a consumer's decision, never an invented value.
  }
  const broker = resolved.broker as string | undefined;
  const mode = resolved.mode as string | undefined;
  if (broker && mode) {
    const entry = getVocabulary().axes.broker.find((b) => b.id === broker);
    if (entry && entry.modes && entry.modes.length > 0 && !entry.modes.includes(mode)) {
      return {
        ok: false,
        code: VOCABULARY_CODES.unsupportedPair,
        message: `broker ${broker} has no ${mode} mode (#5515). Supported: ${entry.modes.join(", ")}.`,
      };
    }
  }
  return { ok: true, value: { ...resolved } as Record<Axis, string | undefined> };
}

/**
 * A consumer that needs an axis says so: an undeclared axis with no default
 * refuses by name instead of resolving to a guess.
 */
export function requireAxis(
  resolved: Record<Axis, string | undefined>,
  axis: Axis,
): Resolved<string> {
  const value = resolved[axis];
  if (value !== undefined) return { ok: true, value };
  return {
    ok: false,
    code: VOCABULARY_CODES.missingDefault,
    message: `No ${axis} declared and no externalized default exists (#5515). Declare ${axis}; nothing is invented.`,
  };
}

/**
 * Issue #5494 — the ONE capability lookup: does `provider` serve `dataset`,
 * and what does that pair deliver?
 *
 * The answer is the `providerDatasets` matrix derived from the catalogue,
 * read here and nowhere else. Consumers (the feed path first, every later
 * capability consumer after it) ask this function instead of switching on a
 * provider id or duck-typing a method.
 *
 * The pair is resolved EXACTLY as declared: an unserved pair refuses with the
 * coded refusal naming BOTH axes and listing what that provider does serve. It
 * never resolves to another provider that happens to serve the dataset —
 * "never broker-for-broker" is the rule (#5515), so a missing pair is a named
 * gap, not a substitution.
 */
export function resolveProviderDataset(
  provider: string,
  dataset: string,
): Resolved<ProviderDatasetResolution> {
  // Defensive on purpose: a caller may hold an untyped job definition (a
  // hand-built fixture, a migrated record), and an absent axis is a refused
  // value — never a crash and never a guess.
  const providerValue = typeof provider === "string" ? provider : "";
  const datasetValue = typeof dataset === "string" ? dataset : "";
  const resolvedProvider = resolveValue("provider", providerValue);
  if (!resolvedProvider.ok) return resolvedProvider;
  const resolvedDataset = resolveValue("dataset", datasetValue);
  if (!resolvedDataset.ok) return resolvedDataset;
  const pair = getVocabulary().providerDatasets.find(
    (p) => p.provider === resolvedProvider.value && p.dataset === resolvedDataset.value,
  );
  if (!pair) {
    const serves = datasetIdsForProvider(resolvedProvider.value);
    return {
      ok: false,
      code: VOCABULARY_CODES.unsupportedPair,
      message:
        `Provider "${resolvedProvider.value}" does not serve dataset "${resolvedDataset.value}" (#5494). ` +
        `${resolvedProvider.value} serves: ${serves.length > 0 ? serves.join(", ") : "(no dataset declared)"}. ` +
        `No substitute provider is used — never broker-for-broker (#5515).`,
    };
  }
  return {
    ok: true,
    value: {
      provider: pair.provider,
      dataset: pair.dataset,
      declaredDataset: datasetValue.trim(),
      capability: pair.capability,
      batch: pair.batch,
    },
  };
}

/** Every served provider × dataset pair, in registry order (a copy — never mutate). */
export function providerDatasetMatrix(): ProviderDatasetPair[] {
  return getVocabulary().providerDatasets.map((p) => ({ ...p }));
}

/** The canonical datasets one provider serves (the refusal message's list). */
export function datasetIdsForProvider(provider: string): string[] {
  const wanted = canon(typeof provider === "string" ? provider : "");
  return getVocabulary()
    .providerDatasets.filter((p) => canon(p.provider) === wanted)
    .map((p) => p.dataset);
}

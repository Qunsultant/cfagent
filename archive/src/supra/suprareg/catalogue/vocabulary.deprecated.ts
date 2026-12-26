// @deprecated superseded-by: src/supra/suprareg/catalogue/vocabulary.ts (archive census marker, #8290)
/**
 * @deprecated superseded by src/supra/supraflo/seeds/vocabulary.ts
 * (#7827/#8016 composition: axes generate from the owning seed
 * definitions in the one reader; this catalogue derivation was a
 * second derivation of the same axes). Archived path-mirrored,
 * zero callers.
 */
/**
 * Issue #8016 — the server vocabulary axes, derived from the one
 * SupraReg catalogue definition.
 *
 * Before this module the axes lived a second time in
 * config/vocabulary.json (provider/broker/universe/sector/dataset/
 * exchange/asset/mode lists plus the provider x dataset matrix), while
 * the catalogue carried its own picker lists — two definitions that
 * could drift. Now:
 *
 *   - sector axis      <- ./sectors.ts (stored `sector-<slug>` spelling derived)
 *   - universe axis    <- ./universes.ts (screener kind) + the stored
 *                         index-list universes declared below (index kind)
 *   - provider axis    <- providers named by the matrix below, labelled
 *                         and kinded from ./providers.ts + ./brokers.ts
 *   - broker axis      <- ./brokers.ts entries declaring at least one mode
 *   - dataset axis     <- ./capabilities.ts DATASETS
 *   - mode axis        <- ./modes.ts BROKER_MODES
 *   - exchange / asset <- declared below (no picker kind exists for them;
 *                         this file is their one catalogue home)
 *   - conflations      <- declared below (refusal data, moved from config)
 *
 * config/vocabulary.json keeps only the externalized `defaults` block
 * (operator configuration, not a vocabulary definition). The reader in
 * src/config/vocabulary.ts validates and serves what is derived here;
 * client pickers read through that reader, so one definition reaches
 * server and client alike.
 */
import { BROKERS, BROKER_MODES_BY_ID } from "./brokers";
import { DATASETS } from "./capabilities";
import { BROKER_MODES } from "./modes";
import { PROVIDERS } from "./providers";
import { SECTORS } from "./sectors";
import { UNIVERSES } from "./universes";

export interface CatalogueVocabularyEntry {
  id: string;
  label: string;
  kind?: string;
  aliases?: string[];
  modes?: string[];
  capability?: string;
  indexList?: boolean;
  source?: string;
}

export interface CatalogueProviderDataset {
  provider: string;
  dataset: string;
  batch?: boolean;
}

export interface CatalogueConflation {
  axis: string;
  value: string;
  pointer?: { axis: string; value: string };
  message: string;
}

/**
 * The provider x dataset matrix (#5494): which provider serves which
 * dataset. Capability and batch derive from the dataset definition
 * (./capabilities.ts); a pair not listed here is not served and
 * refuses by name in the reader — never substituted.
 */
const MATRIX_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ["yahoo", "quotes"],
  ["yahoo", "fundamentals"],
  ["yahoo", "historicalBars"],
  ["yahoo", "news"],
  ["etrade", "quotes"],
  ["etrade", "optionsChains"],
  ["alpaca", "quotes"],
  ["alpaca", "optionsChains"],
  ["public", "quotes"],
  ["public", "optionsChains"],
  ["nasdaq", "screenUniverse"],
];

export const PROVIDER_DATASETS: CatalogueProviderDataset[] = MATRIX_PAIRS.map(
  ([provider, dataset]) => ({
    provider,
    dataset,
    batch: DATASETS.find((d) => d.id === dataset)?.batch === true,
  }),
);

/** Dataset-serving providers, in catalogue precedence order. */
const datasetProviderIds = PROVIDERS.filter((provider) =>
  MATRIX_PAIRS.some(([id]) => id === provider.id),
).map((provider) => provider.id);

const brokerIds = new Set<string>(BROKERS.map((broker) => broker.id));

const providerAxis: CatalogueVocabularyEntry[] = datasetProviderIds.map((id) => {
  const entry = PROVIDERS.find((provider) => provider.id === id);
  return {
    id,
    label: entry?.shortName ?? id,
    kind: brokerIds.has(id) ? "broker" : "pure",
  };
});

const datasetAxis: CatalogueVocabularyEntry[] = DATASETS.map((dataset) => ({
  id: dataset.id,
  label: dataset.label,
  capability: dataset.id,
  aliases: [...dataset.aliases],
}));

/** Refresh source per screener universe (stored index lists). */
const UNIVERSE_SOURCE: Record<string, string> = {
  nasdaq100: "wikipedia",
  sp100: "wikipedia",
  sp500: "wikipedia",
  russell2000: "holdings",
  etf: "listings",
  lev_etf: "listings",
};

const screenerUniverses: CatalogueVocabularyEntry[] = UNIVERSES.map((universe) => ({
  id: universe.id,
  label: universe.shortName,
  kind: "screener",
  aliases: [universe.id.toUpperCase()],
  ...(UNIVERSE_SOURCE[universe.id]
    ? { indexList: true, source: UNIVERSE_SOURCE[universe.id] }
    : {}),
}));

/**
 * Stored index-list universes that are not screener universes: a feed
 * run may name them, a screen run may not. Declared here, in the
 * catalogue, with their refresh source; membership itself is
 * SupraTap's. (`dow` is the stored-list spelling; the index picker in
 * ./indexes.ts calls the same index `dow30` — spelling collapse is a
 * named partial, stored keys carry `dow` today.)
 */
const indexUniverses: CatalogueVocabularyEntry[] = [
  {
    id: "russell1000",
    label: "Russell 1000",
    kind: "index",
    aliases: ["RUSSELL1000"],
    indexList: true,
    source: "holdings",
  },
  {
    id: "russell3000",
    label: "Russell 3000",
    kind: "index",
    aliases: ["RUSSELL3000"],
    indexList: true,
    source: "holdings",
  },
  {
    id: "dow",
    label: "Dow Jones",
    kind: "index",
    aliases: ["DOW"],
    indexList: true,
    source: "wikipedia",
  },
  {
    id: "sp400",
    label: "S&P 400",
    kind: "index",
    aliases: ["SP400"],
    indexList: true,
    source: "wikipedia",
  },
  {
    id: "tech",
    label: "Technology (listings)",
    kind: "index",
    aliases: ["TECH_LIST"],
    indexList: true,
    source: "listings",
  },
];

/** Universe axis in registry order (screener sets + stored index lists). */
const UNIVERSE_AXIS_ORDER = [
  "nasdaq100",
  "sp100",
  "sp500",
  "russell2000",
  "russell1000",
  "russell3000",
  "etf",
  "lev_etf",
  "all",
  "dow",
  "sp400",
  "tech",
] as const;

const universeAxis: CatalogueVocabularyEntry[] = UNIVERSE_AXIS_ORDER.flatMap((id) => {
  const entry = [...screenerUniverses, ...indexUniverses].find((u) => u.id === id);
  return entry ? [entry] : [];
});

const sectorAxis: CatalogueVocabularyEntry[] = SECTORS.map((sector) => ({
  id: `sector-${sector.id}`,
  label: sector.shortName,
}));

const exchangeAxis: CatalogueVocabularyEntry[] = [
  { id: "all", label: "All exchanges", aliases: ["ALL"] },
  { id: "nasdaq", label: "NASDAQ", aliases: ["NASDAQ"] },
  { id: "nyse", label: "NYSE", aliases: ["NYSE"] },
  { id: "amex", label: "AMEX", aliases: ["AMEX"] },
];

const brokerAxis: CatalogueVocabularyEntry[] = BROKERS.filter(
  (broker) => BROKER_MODES_BY_ID[broker.id].length > 0,
).map((broker) => ({
  id: broker.id,
  label: broker.shortName,
  modes: [...BROKER_MODES_BY_ID[broker.id]],
}));

/**
 * Asset axis for job selection. Spelling note: the catalogue assetType
 * picker (./assetTypes.ts) names the equity class `stock`; the job
 * vocabulary has always submitted `equity`. The axis is declared here
 * once; collapsing stock/equity/stocks spellings platform-wide is a
 * named partial (preset shapes carry their own spelling, stream C).
 */
const assetAxis: CatalogueVocabularyEntry[] = [
  { id: "equity", label: "Equity" },
  { id: "options", label: "Options" },
];

const modeAxis: CatalogueVocabularyEntry[] = BROKER_MODES.map((mode) => ({
  id: mode.id,
  label: mode.label,
}));

/** Every vocabulary axis, derived from the catalogue. */
export const CATALOGUE_AXES = {
  provider: providerAxis,
  dataset: datasetAxis,
  universe: universeAxis,
  sector: sectorAxis,
  exchange: exchangeAxis,
  broker: brokerAxis,
  asset: assetAxis,
  mode: modeAxis,
} as const;

/**
 * Conflations are declared data: a value accepted on the wrong axis in
 * the past is refused by name with a pointer to the axis it belongs
 * to — never silently resolved.
 */
export const CATALOGUE_CONFLATIONS: CatalogueConflation[] = [
  {
    axis: "universe",
    value: "TECH",
    pointer: { axis: "sector", value: "sector-information-technology" },
    message:
      "TECH is a sector, not a universe (#5515). Use universe nasdaq100, or sector sector-information-technology.",
  },
  {
    axis: "universe",
    value: "nasdaq",
    pointer: { axis: "provider", value: "nasdaq" },
    message:
      "nasdaq is a data provider (it serves the listings dataset), not a universe (#5515). Use universe nasdaq100, or provider nasdaq.",
  },
];

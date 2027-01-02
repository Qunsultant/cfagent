/**
 * Issue #8016 — the server vocabulary axes, derived from the one
 * SupraReg catalogue definition.
 *
 * Before this module the axes lived a second time in
 * src/supra/supraflo/seeds/vocabulary.json (provider/broker/universe/sector/dataset/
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
 *   - exchange / asset <- SupraFlo seed vocabulary.json (no picker kind)
 *   - conflations      <- SupraFlo seed vocabulary.json (refusal data)
 *   - matrix           <- SupraFlo seed vocabulary.json providerDatasets
 *
 * The seed file also carries the externalized `defaults` block
 * (operator configuration, not a vocabulary definition). The reader in
 * src/supra/supraflo/seeds/vocabulary.ts validates and serves what is derived here;
 * client pickers read through that reader, so one definition reaches
 * server and client alike.
 */
import { BROKERS, BROKER_MODES_BY_ID } from "./brokers";
import { DATASETS } from "./capabilities";
import { BROKER_MODES } from "./modes";
import { PROVIDERS } from "./providers";
import { SECTORS } from "./sectors";
import { UNIVERSE_DEFINITIONS } from "@supra/tap/seed-definitions";
import vocabularySeed from "@supra/flo/vocabulary-seed";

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
const MATRIX_PAIRS: ReadonlyArray<readonly [string, string]> = vocabularySeed.providerDatasets.map(
  (pair) => [pair.provider, pair.dataset] as const,
);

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

/**
 * Universe axis (#7827): the non-sector slice of the one universe
 * definition list (SupraTap seeds) in definition order, with the
 * ALL shard plan after the screener family. Sector lists join
 * through universeValues() from the sector axis — one definition,
 * served on both axes, never duplicated here.
 */
const universeAxis: CatalogueVocabularyEntry[] = (() => {
  const entries: CatalogueVocabularyEntry[] = UNIVERSE_DEFINITIONS.filter(
    (d) => d.kind !== "sector",
  ).map((d) => ({
    id: d.id,
    label: d.pickerLabel,
    kind: d.screener ? "screener" : "index",
    aliases: d.alias ? [d.alias] : [],
    indexList: true,
    source: d.source,
  }));
  // ALL after the whole screener family (etf/lev_etf follow the
  // non-screener russell1000/3000 in definition order, so inserting
  // before the first non-screener would split the family).
  const lastScreener = entries.map((e) => e.kind).lastIndexOf("screener");
  entries.splice(lastScreener + 1, 0, {
    id: "all",
    label: "All universes",
    kind: "screener",
    aliases: ["ALL"],
  });
  return entries;
})();

const sectorAxis: CatalogueVocabularyEntry[] = SECTORS.map((sector) => ({
  id: `sector-${sector.id}`,
  label: sector.shortName,
}));

const exchangeAxis: CatalogueVocabularyEntry[] = vocabularySeed.axes.exchange;

const brokerAxis: CatalogueVocabularyEntry[] = BROKERS.filter(
  (broker) => BROKER_MODES_BY_ID[broker.id as keyof typeof BROKER_MODES_BY_ID].length > 0,
).map((broker) => ({
  id: broker.id,
  label: broker.shortName,
  modes: [...BROKER_MODES_BY_ID[broker.id as keyof typeof BROKER_MODES_BY_ID]],
}));

/**
 * Asset axis for job selection. Spelling note: the catalogue assetType
 * picker (./assetTypes.ts) names the equity class `stock`; the job
 * vocabulary has always submitted `equity`. The axis is declared here
 * once; collapsing stock/equity/stocks spellings platform-wide is a
 * named partial (preset shapes carry their own spelling, stream C).
 */
const assetAxis: CatalogueVocabularyEntry[] = vocabularySeed.axes.asset;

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
export const CATALOGUE_CONFLATIONS: CatalogueConflation[] = vocabularySeed.conflations;

/**
 * Narrow provider-catalogue surface (@supra/reg/catalogue, #7665
 * slice A): pure picker data + capability-route bindings for
 * consumers that must not pull the @supra/reg server barrel
 * (seeding/D1/route modules) into their graph — the SupraTap
 * provider contract is client-reachable, and the server barrel
 * dragged the server graph into the client bundle.
 */
export { BROKERS } from "./brokers";
export { DATASETS, type DatasetId } from "./capabilities";
export { PROVIDERS } from "./providers";
export { SECTOR_IDS } from "./sectors";
export { DEFAULT_CAPABILITY_ROUTES } from "../core/capabilityRoutes";

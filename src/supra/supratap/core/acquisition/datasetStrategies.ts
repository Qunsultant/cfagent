/**
 * Dataset strategies for the one acquisition job (plan Slice 3).
 *
 * Strategy pattern: the Template Method skeleton is identical for
 * every dataset; a strategy declares only what completeness means
 * for its dataset — the required canonical fields — and how a
 * primary row and a gap-fill row merge field by field. Adding a
 * dataset is a strategy row here plus its provider-matrix rows in
 * the definition; no runner code changes.
 */
import type { AcquisitionSourceRow } from "../../ports/acquisitionPorts";

export interface DatasetStrategy {
  dataset: string;
  /** Canonical fields a complete row must carry (non-null). */
  requiredFields: readonly string[];
  /** Required fields absent or null on a row (absent row = all). */
  missingFields(row: AcquisitionSourceRow | undefined): string[];
  isComplete(row: AcquisitionSourceRow | undefined): boolean;
}

function strategy(
  dataset: string,
  requiredFields: readonly string[],
): DatasetStrategy {
  const missingFields = (row: AcquisitionSourceRow | undefined): string[] =>
    requiredFields.filter(
      (field) =>
        !row || row.fields[field] === null || row.fields[field] === undefined,
    );
  return {
    dataset,
    requiredFields,
    missingFields,
    isComplete: (row) => missingFields(row).length === 0,
  };
}

/**
 * The declared dataset strategies, keyed by canonical dataset id.
 * Field sets are the completeness contract consumers read; the
 * provider x dataset matrix (vocabulary) governs which sources may
 * serve each dataset, validated before any call.
 */
export const DATASET_STRATEGIES: Readonly<Record<string, DatasetStrategy>> =
  Object.freeze({
    quotes: strategy("quotes", ["price", "asOf"]),
    fundamentals: strategy("fundamentals", ["marketCap", "sector"]),
    historicalBars: strategy("historicalBars", ["bars"]),
    news: strategy("news", ["score", "headlineCount"]),
    optionsChains: strategy("optionsChains", ["expirations", "contracts"]),
  });

/** Declared dataset spellings consumers submit, resolved to canonical. */
const DATASET_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  technicals: "historicalBars",
  sentiment: "news",
  "options-chains": "optionsChains",
});

export function datasetStrategyFor(
  dataset: string,
): DatasetStrategy | undefined {
  return DATASET_STRATEGIES[DATASET_ALIASES[dataset] ?? dataset];
}

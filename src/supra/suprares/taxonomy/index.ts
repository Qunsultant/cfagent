/**
 * Shared options-catalog barrel (#7543; barrel-only imports).
 *
 * The OODA/research vocabulary is derived from the canonical
 * catalog entries themselves (details.researchNames /
 * researchOutlooks in src/supra/suprares/assets/options/strategies/*.json) — there
 * is no second hand-written vocabulary list. The former
 * src/shared/optionsStrategyVocabulary.ts is deprecated in place.
 */
import { listFileDefinitions } from "@supra/reg/seeding";

export type StrategyThesis = "bullish" | "bearish" | "range_bound" | "large_move";

export interface OptionsStrategyVocabularyEntry {
  id: string;
  label: string;
  theses: StrategyThesis[];
  category: string;
  aliases: string[];
  researchNames: string[];
  researchOutlooks: string[];
  researchOrder: number;
  researchGate: string | null;
  /** Canonical leg specs (details.legs) for the generic builder. */
  specs: Array<Record<string, unknown>>;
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

export const OPTIONS_STRATEGY_VOCABULARY: readonly OptionsStrategyVocabularyEntry[] =
  listFileDefinitions("strategy", "options")
    .map((file) => {
      const details = record(file.definition.details);
      return {
        id: file.id,
        label: file.name,
        theses: strings(details.theses) as StrategyThesis[],
        category: typeof details.category === "string" ? details.category : "",
        aliases: strings(details.aliases).filter(
          (alias) => alias !== "Long Call" && alias !== "Short Put",
        ),
        researchNames: strings(details.researchNames),
        researchOutlooks: strings(details.researchOutlooks),
        researchOrder:
          typeof details.researchOrder === "number" ? details.researchOrder : 0,
        researchGate:
          typeof details.researchGate === "string" ? details.researchGate : null,
        specs: Array.isArray(details.legs) ? details.legs.map(record) : [],
      };
    })
    .filter((entry) => entry.researchNames.length > 0);

const BY_ID = new Map(OPTIONS_STRATEGY_VOCABULARY.map((entry) => [entry.id, entry]));
const BY_RESEARCH_NAME = new Map(
  OPTIONS_STRATEGY_VOCABULARY.flatMap((entry) =>
    entry.researchNames.map((name) => [name, entry] as const),
  ),
);

export function strategyVocabularyById(
  id: string,
): OptionsStrategyVocabularyEntry | undefined {
  return BY_ID.get(id);
}

export function strategyVocabularyByResearchName(
  name: string,
): OptionsStrategyVocabularyEntry | undefined {
  return BY_RESEARCH_NAME.get(name);
}

export function catalogIdsForResearchStructure(name: string): string[] {
  const entry = BY_RESEARCH_NAME.get(name);
  return entry ? [entry.id] : [];
}

export function researchStructureForCatalogId(id: string): string | null {
  return BY_ID.get(id)?.researchNames[0] ?? null;
}

export function allResearchStructureNames(): string[] {
  return OPTIONS_STRATEGY_VOCABULARY.flatMap((entry) => entry.researchNames);
}

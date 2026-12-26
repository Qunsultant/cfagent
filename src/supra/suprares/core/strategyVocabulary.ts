/**
 * SupraRes core — the options strategy vocabulary (#7543; converged
 * into core/ by #8007 — the logic formerly lived in taxonomy/).
 *
 * The OODA/research vocabulary is derived from the canonical
 * catalog entries themselves (details.researchNames /
 * researchOutlooks in src/supra/suprares/assets/options/strategies/*.json) — there
 * is no second hand-written vocabulary list. The former
 * src/shared/optionsStrategyVocabulary.ts is deprecated in place.
 *
 * The builders and lookups below are pure over their inputs; the
 * module-level vocabulary is the one derivation from the seeded
 * definition files. Consumers keep importing through
 * @supra/res/taxonomy (a re-export of this module) or this core
 * entry — one implementation, two doors.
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

/** The definition-file shape the vocabulary derivation reads. */
export interface StrategyDefinitionFileLike {
  id: string;
  name: string;
  definition: { details?: unknown };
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

/**
 * Derive the vocabulary from strategy definition files: one entry
 * per file carrying research names, aliases minus the retired
 * "Long Call" / "Short Put" spellings.
 */
export function buildOptionsStrategyVocabulary(
  files: ReadonlyArray<StrategyDefinitionFileLike>,
): OptionsStrategyVocabularyEntry[] {
  return files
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
}

export function indexVocabularyById(
  entries: ReadonlyArray<OptionsStrategyVocabularyEntry>,
): Map<string, OptionsStrategyVocabularyEntry> {
  return new Map(entries.map((entry) => [entry.id, entry]));
}

export function indexVocabularyByResearchName(
  entries: ReadonlyArray<OptionsStrategyVocabularyEntry>,
): Map<string, OptionsStrategyVocabularyEntry> {
  return new Map(
    entries.flatMap((entry) =>
      entry.researchNames.map((name) => [name, entry] as const),
    ),
  );
}

export function vocabularyEntryById(
  byId: ReadonlyMap<string, OptionsStrategyVocabularyEntry>,
  id: string,
): OptionsStrategyVocabularyEntry | undefined {
  return byId.get(id);
}

export function vocabularyEntryByResearchName(
  byResearchName: ReadonlyMap<string, OptionsStrategyVocabularyEntry>,
  name: string,
): OptionsStrategyVocabularyEntry | undefined {
  return byResearchName.get(name);
}

export function catalogIdsForResearchStructureIn(
  byResearchName: ReadonlyMap<string, OptionsStrategyVocabularyEntry>,
  name: string,
): string[] {
  const entry = byResearchName.get(name);
  return entry ? [entry.id] : [];
}

export function researchStructureForCatalogIdIn(
  byId: ReadonlyMap<string, OptionsStrategyVocabularyEntry>,
  id: string,
): string | null {
  return byId.get(id)?.researchNames[0] ?? null;
}

export function allResearchStructureNamesOf(
  entries: ReadonlyArray<OptionsStrategyVocabularyEntry>,
): string[] {
  return entries.flatMap((entry) => entry.researchNames);
}

export const OPTIONS_STRATEGY_VOCABULARY: readonly OptionsStrategyVocabularyEntry[] =
  buildOptionsStrategyVocabulary(listFileDefinitions("strategy", "options"));

const BY_ID = indexVocabularyById(OPTIONS_STRATEGY_VOCABULARY);
const BY_RESEARCH_NAME = indexVocabularyByResearchName(OPTIONS_STRATEGY_VOCABULARY);

export function strategyVocabularyById(
  id: string,
): OptionsStrategyVocabularyEntry | undefined {
  return vocabularyEntryById(BY_ID, id);
}

export function strategyVocabularyByResearchName(
  name: string,
): OptionsStrategyVocabularyEntry | undefined {
  return vocabularyEntryByResearchName(BY_RESEARCH_NAME, name);
}

export function catalogIdsForResearchStructure(name: string): string[] {
  return catalogIdsForResearchStructureIn(BY_RESEARCH_NAME, name);
}

export function researchStructureForCatalogId(id: string): string | null {
  return researchStructureForCatalogIdIn(BY_ID, id);
}

export function allResearchStructureNames(): string[] {
  return allResearchStructureNamesOf(OPTIONS_STRATEGY_VOCABULARY);
}

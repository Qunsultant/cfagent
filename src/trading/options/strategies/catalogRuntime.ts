/**
 * Options catalog runtime (#7543, slice 2).
 *
 * The canonical definitions live once, as JSON files under
 * src/supra/suprares/assets/options/strategies/, loaded into D1 through CatalogService
 * and served by the Worker catalog API. Synchronous in-process
 * consumers (the strategy engine and its callers) build their
 * registry from those same file definitions here — there is no
 * second hand-written definition list. The former
 * strategies/catalog.ts is deprecated in place and unimported.
 *
 * Losing merge names ("Long Call", "Short Put") survive only as
 * preserved content inside the canonical entries; they are not
 * resolvable aliases here (owner decision, 2026-12-10: no alias
 * maps in the build stage).
 */
import { listFileDefinitions } from "@supra/reg/seeding";
import { StrategyRegistry, normalizeStrategyName } from "./registry";
import { createTemplateStrategy, type TemplateSpec } from "./template";
import type {
  NameLedgerEntry,
  StrategyCategory,
  StrategyEvaluation,
} from "./types";
import type { OptionThesis } from "../strategyEngine";

const NON_RESOLVABLE_NAMES = new Set(["longcall", "shortput"]);

interface NameNote {
  name: string;
  note: string;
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

function resolvable(names: string[]): string[] {
  return names.filter(
    (name) => !NON_RESOLVABLE_NAMES.has(normalizeStrategyName(name)),
  );
}

/** Convert a serialized strikeFilter (data) back into a predicate. */
function strikeFilterPredicate(
  raw: unknown,
): TemplateSpec["strikeFilter"] | undefined {
  const filter = record(raw);
  const conditions = Array.isArray(filter.conditions) ? filter.conditions : [];
  if (conditions.length === 0) return undefined;
  const parsed = conditions.map(record).filter(
    (condition) =>
      typeof condition.strikeIndex === "number" &&
      typeof condition.operator === "string",
  );
  if (parsed.length === 0) return undefined;
  return (strikes, underlying) =>
    parsed.every((condition) => {
      const strike = strikes[condition.strikeIndex as number];
      switch (condition.operator) {
        case "<":
          return strike < underlying;
        case "<=":
          return strike <= underlying;
        case ">":
          return strike > underlying;
        case ">=":
          return strike >= underlying;
        default:
          return false;
      }
    });
}

function templateSpecs(raw: unknown): TemplateSpec[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const spec = record(item);
    const { strikeFilter, ...rest } = spec;
    const predicate = strikeFilterPredicate(strikeFilter);
    return {
      ...(rest as unknown as TemplateSpec),
      ...(predicate ? { strikeFilter: predicate } : {}),
    };
  });
}

const definitions = listFileDefinitions("strategy", "options");

if (definitions.length !== 73) {
  throw new Error(
    `options catalog runtime: expected 73 canonical definitions, found ${definitions.length}`,
  );
}

const nameNotes = new Map<string, string>();
const requestedNames = new Map<string, string>();

export const defaultRegistry = new StrategyRegistry();

for (const file of definitions) {
  const details = record(file.definition.details);
  const aliases = resolvable(strings(details.aliases));
  const researchNames = resolvable(strings(details.researchNames));
  const clientForms = Array.isArray(details.clientForms)
    ? details.clientForms.map(record)
    : [];
  const clientNames = resolvable(
    clientForms
      .map((form) => form.name)
      .filter((name): name is string => typeof name === "string"),
  );
  const notes: NameNote[] = Array.isArray(details.nameNotes)
    ? details.nameNotes
        .map(record)
        .filter(
          (note) =>
            typeof note.name === "string" && typeof note.note === "string",
        )
        .map((note) => ({
          name: note.name as string,
          note: note.note as string,
        }))
    : [];

  defaultRegistry.register(
    createTemplateStrategy({
      id: file.id,
      label: file.name,
      category: details.category as StrategyCategory,
      description: file.definition.outputContract.thesis,
      aliases,
      theses: strings(details.theses) as OptionThesis[],
      specs: templateSpecs(details.legs),
    }),
  );
  for (const name of [...researchNames, ...clientNames]) {
    defaultRegistry.alias(name, file.id);
  }
  for (const note of notes) {
    const key = normalizeStrategyName(note.name);
    if (!nameNotes.has(key)) nameNotes.set(key, note.note);
    if (!NON_RESOLVABLE_NAMES.has(key)) {
      defaultRegistry.alias(note.name, file.id);
    }
  }
  for (const name of [file.name, ...aliases, ...researchNames, ...clientNames, ...notes.map((note) => note.name)]) {
    const key = normalizeStrategyName(name);
    if (!NON_RESOLVABLE_NAMES.has(key) && !requestedNames.has(key)) requestedNames.set(key, name);
  }
}

/** Every resolvable market name for the canonical catalog, derived from the entries. */
export const REQUESTED_STRATEGY_NAMES: string[] = Array.from(
  requestedNames.values(),
).sort((a, b) => a.localeCompare(b));

export function buildNameLedger(
  evaluations: StrategyEvaluation[],
): NameLedgerEntry[] {
  const byId = new Map(evaluations.map((evaluation) => [evaluation.id, evaluation]));
  const rank: Record<string, number> = { accepted: 3, rejected: 2, skipped: 1 };
  return REQUESTED_STRATEGY_NAMES.map((name) => {
    const ids = defaultRegistry.resolve(name);
    if (ids.length === 0) {
      return {
        name,
        resolvesTo: [],
        status: "unresolved",
        note: "No matching strategy is registered.",
      };
    }
    const evals = ids
      .map((id) => byId.get(id))
      .filter((item): item is StrategyEvaluation => Boolean(item));
    const best = evals.sort((a, b) => rank[b.status] - rank[a.status])[0];
    const labels = ids.map((id) => defaultRegistry.get(id)!.label);
    const explicit = nameNotes.get(normalizeStrategyName(name));
    const canonical =
      ids.length === 1 &&
      normalizeStrategyName(defaultRegistry.get(ids[0])!.label) ===
        normalizeStrategyName(name);
    const aliasNote = explicit ?? (canonical ? "" : `Alias of ${labels.join(" / ")}.`);
    const outcome = best ? best.summary : "Not evaluated.";
    return {
      name,
      resolvesTo: labels,
      status: best?.status ?? "skipped",
      note: [aliasNote, outcome].filter(Boolean).join(" "),
    };
  });
}

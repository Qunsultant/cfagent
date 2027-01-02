/**
 * Default screener preset set — externalized configuration, never
 * hardcoded in code. The definitions live in
 * `config/screener-presets.json` (edit there; no code change to
 * add/retune a default) and are seeded into the ONE D1 preset
 * ledger (mas_screener_presets) as scope='system' rows; users run
 * them as-is or clone them into scope='user' rows
 * (cloned_from = the system id) and customize the clone. Criteria
 * use the same filter definition as user presets and runs (the
 * strict parsers in src/trading/screeningSchemas.ts) — no parallel
 * vocabulary.
 *
 * Ids are stable (`system:<slug>`): reseeding upserts by id, so
 * editing the config updates the system row in place and never
 * touches user clones. A malformed config fails closed with a
 * coded error at load — never a silent empty preset list.
 */
import raw from "../../../../config/screener-presets.json";
import { BusinessError } from "../../../outcomes/outcomeAspects";

export interface DefaultScreenerPreset {
  id: string;
  name: string;
  assetClass: "stocks" | "options";
  criteria: Record<string, unknown>;
}

function loadDefaultScreenerPresets(config: unknown): readonly DefaultScreenerPreset[] {
  const presets = (config as { presets?: unknown } | null)?.presets;
  if (!Array.isArray(presets) || presets.length === 0) {
    throw new BusinessError(
      "[FAILURE_SCREENER_PRESETS_CONFIG] config/screener-presets.json must declare a non-empty presets array.",
    );
  }
  const ids = new Set<string>();
  return presets.map((entry, index) => {
    const preset = entry as Partial<DefaultScreenerPreset> | null;
    if (
      !preset ||
      typeof preset.id !== "string" ||
      preset.id.trim() === "" ||
      typeof preset.name !== "string" ||
      preset.name.trim() === "" ||
      (preset.assetClass !== "stocks" && preset.assetClass !== "options") ||
      !preset.criteria ||
      typeof preset.criteria !== "object" ||
      Array.isArray(preset.criteria) ||
      Object.keys(preset.criteria).length === 0
    ) {
      throw new BusinessError(
        `[FAILURE_SCREENER_PRESETS_CONFIG] config/screener-presets.json presets[${index}] must declare id, name, assetClass (stocks|options) and non-empty criteria.`,
      );
    }
    if (ids.has(preset.id)) {
      throw new BusinessError(
        `[FAILURE_SCREENER_PRESETS_CONFIG] config/screener-presets.json duplicate preset id ${preset.id}.`,
      );
    }
    ids.add(preset.id);
    return preset as DefaultScreenerPreset;
  });
}

export const DEFAULT_SCREENER_PRESETS: readonly DefaultScreenerPreset[] =
  loadDefaultScreenerPresets(raw);

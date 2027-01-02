/**
 * Issue #1499 (#940-E): resolve a stored screener preset at RUN time.
 * Issue #8015: resolution reads the ONE D1 preset ledger
 * (mas_screener_presets via d1ScreenerPresetsAdapter) — the same
 * store preset CRUD writes (#7838). Before #8015 resolution read
 * the DO-SQLite adapter while CRUD wrote D1, so a preset saved
 * through the API was not the row a scheduled run resolved; the
 * DO/in-memory preset adapters are retired to archive/ with it.
 *
 * A schedule's payload carries a presetId, not a frozen filter — so
 * preset edits apply to future runs without re-arming the schedule.
 * Resolution happens inside the scheduled run itself (the service's
 * failure path turns a bad preset into a loud failed run, never a
 * silent default run):
 * - The lookup is user-scoped (id AND user_login): another user's id
 *   returns "Preset not found.", the same as missing — no existence
 *   oracle, matching the preset API.
 * - Stored criteria are re-validated with the run path's own strict
 *   parsers (the one filter definition), so a row written before
 *   validation (or hand-edited) can never inject criteria a run
 *   would reject.
 * - The resolver is asset-agnostic: it returns the row's asset class
 *   and criteria, and the CALLER enforces the match (a stock screen
 *   rejects an options preset, loudly).
 *
 * #7893: the lookup is D1-only (mas_screener_presets in AGENT_DB,
 * the same table the #1495 CRUD routes read); unbound AGENT_DB
 * fails closed — no DO handle is accepted (#8015 retired the
 * DO/in-memory preset adapters).
 */
import { getD1ScreenerPresetResolutionRow   } from "@supra/res/data/adapters/d1ScreenerPresetsAdapter";
import {
  parseOptionScreenerFilter,
  parseStockScreenerFilter,
} from "../trading";
import type { OptionScreenerFilter, StockScreenerFilter } from "../types";

export type ResolvedPresetFilter =
  | {
      ok: true;
      assetClass: "stocks" | "options";
      criteria: StockScreenerFilter | OptionScreenerFilter;
    }
  | { ok: false; error: string };

export async function resolvePresetFilter(
  env: { AGENT_DB?: unknown },
  userLogin: string,
  presetId: string
): Promise<ResolvedPresetFilter> {
  // #7893: D1 only. Unbound AGENT_DB fails closed — never DO.
  let row: { asset_class: unknown; criteria_json: unknown } | null;
  try {
    const d1 = env?.AGENT_DB as D1Database | undefined;
    if (!d1) return { ok: false, error: "Preset store unavailable: D1 AGENT_DB is not bound (no DO fallback)." };
    row = await getD1ScreenerPresetResolutionRow(d1, presetId, userLogin);
  } catch {
    return { ok: false, error: "Failed to load preset." };
  }
  if (!row) return { ok: false, error: "Preset not found." };
  if (row.asset_class !== "stocks" && row.asset_class !== "options") {
    return { ok: false, error: "Preset has an unknown asset class." };
  }
  let criteria: unknown;
  try {
    criteria = JSON.parse(String(row.criteria_json));
  } catch {
    return { ok: false, error: "Preset criteria are unreadable." };
  }
  const parsed =
    row.asset_class === "stocks"
      ? parseStockScreenerFilter(criteria)
      : parseOptionScreenerFilter(criteria);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  return { ok: true, assetClass: row.asset_class, criteria: parsed.value };
}

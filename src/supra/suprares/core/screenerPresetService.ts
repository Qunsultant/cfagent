/**
 * Issue #7838 — screener presets, moved WHOLE from
 * src/server/routes/handlers/screenerPresets.ts (#1495) into the
 * SupraRes service home. D1 only: the DO/SQLite branch is
 * deleted, and an unbound AGENT_DB is a named 503 on every
 * operation — never a silent empty list, a pretend-saved create,
 * or a 404 delete.
 *
 * Criteria are validated by the SAME strict parsers the run path
 * uses (parseStockScreenerFilter / parseOptionScreenerFilter), so
 * a stored preset can never hold criteria a run would reject, and
 * unknown fields are rejected, never silently dropped. The
 * parser-normalized value is what gets stored.
 *
 * Scoping: presets are keyed by the resolved userLogin parameter
 * (identity never comes from a header). A user lists only their
 * own rows; deleting another user's id is 404, the same as
 * missing — no existence oracle.
 */
import {
  parseOptionScreenerFilter,
  parseStockScreenerFilter,
} from "../../../trading";
import {
  deleteD1ScreenerPreset,
  insertD1ScreenerPreset,
  listD1ScreenerPresets,
  seedSystemScreenerPresets,
} from "../../../data/d1ScreenerPresetsAdapter";
import { DEFAULT_SCREENER_PRESETS } from "../../suprareg/catalogue/screenerPresets";
import type { ScreenerPresetRow } from "../../../data/orchestratorTablePorts";
import { ScreenerServiceError } from "./screenerServiceError";

export const SCREENER_PRESETS_DB_NOT_CONFIGURED =
  "SCREENER_PRESETS_DB_NOT_CONFIGURED";

const MAX_NAME_LENGTH = 100;

export interface ScreenerPreset {
  id: string;
  name: string;
  assetClass: "stocks" | "options";
  criteria: unknown;
  createdAt: string;
  updatedAt: string;
  /** Issue #8015: 'system' catalogue default vs 'user' own/clone. */
  scope: "system" | "user";
  clonedFrom: string | null;
}

export interface PresetCreateInput {
  name?: unknown;
  assetClass?: unknown;
  criteria?: unknown;
  /** Source preset id when saving a customized clone (#8015). */
  clonedFrom?: unknown;
}

/** Test seam: the D1 preset store, faked in unit tests. */
export interface ScreenerPresetStore {
  list(userLogin: string): Promise<ScreenerPresetRow[]>;
  insert(row: ScreenerPresetRow): Promise<void>;
  delete(id: string, userLogin: string): Promise<boolean>;
  seedDefaults?(now: string): Promise<void>;
}

function rowToPreset(row: ScreenerPresetRow): ScreenerPreset {
  return {
    id: row.id,
    name: row.name,
    assetClass: row.asset_class === "options" ? "options" : "stocks",
    criteria: JSON.parse(row.criteria_json) as unknown,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    scope: row.scope === "system" ? "system" : "user",
    clonedFrom: row.cloned_from ?? null,
  };
}

function validatePresetInput(body: PresetCreateInput | null | undefined):
  | { ok: true; name: string; assetClass: "stocks" | "options"; criteria: unknown }
  | { ok: false; error: string } {
  if (body === null || body === undefined || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Preset name, asset class, and criteria are required." };
  }
  const { name, assetClass, criteria } = body;
  if (typeof name !== "string" || name.trim() === "") {
    return { ok: false, error: "Preset name is required." };
  }
  if (name.trim().length > MAX_NAME_LENGTH) {
    return { ok: false, error: `Preset name must be ${MAX_NAME_LENGTH} characters or fewer.` };
  }
  if (assetClass !== "stocks" && assetClass !== "options") {
    return { ok: false, error: "Asset class must be 'stocks' or 'options'." };
  }
  const parsed =
    assetClass === "stocks"
      ? parseStockScreenerFilter(criteria)
      : parseOptionScreenerFilter(criteria);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }
  // Issue #2886 (S2): an empty preset stores nothing to load — refuse
  // it here (the client refuses it too, but the API must not trust
  // that). {} parses clean because every filter field is optional,
  // and the strict schema rejects unknown keys, so zero parsed keys
  // means an empty filter — never a dropped key.
  if (Object.keys(parsed.value).length === 0) {
    return {
      ok: false,
      error: "Preset criteria must include at least one criterion — turn on at least one criterion before saving.",
    };
  }
  return { ok: true, name: name.trim(), assetClass, criteria: parsed.value };
}

export function createScreenerPresetService(
  env: { AGENT_DB?: unknown },
  store?: ScreenerPresetStore,
) {
  const requireStore = (operation: string): ScreenerPresetStore => {
    if (store) return store;
    const db = env?.AGENT_DB as D1Database | undefined;
    if (!db) {
      throw new ScreenerServiceError(
        503,
        `Screener presets ${operation} unavailable: the AGENT_DB binding is not bound — refusing to answer from no preset home.`,
        { code: SCREENER_PRESETS_DB_NOT_CONFIGURED },
      );
    }
    return {
      list: (userLogin) => listD1ScreenerPresets(db, userLogin),
      insert: (row) => insertD1ScreenerPreset(db, row),
      delete: (id, userLogin) => deleteD1ScreenerPreset(db, id, userLogin),
      seedDefaults: (now) => seedSystemScreenerPresets(db, DEFAULT_SCREENER_PRESETS, now),
    };
  };

  return {
    async presetsList(
      _input: Record<string, never>,
      userLogin: string,
    ): Promise<{ presets: ScreenerPreset[] }> {
      const presets = requireStore("list");
      try {
        // #8015: catalogue defaults live in the same D1 ledger as
        // system rows; seeding is an idempotent upsert by stable id.
        await presets.seedDefaults?.(new Date().toISOString());
        const rows = await presets.list(userLogin);
        return { presets: rows.map(rowToPreset) };
      } catch (err) {
        if (err instanceof ScreenerServiceError) throw err;
        throw new ScreenerServiceError(500, "Failed to list presets.");
      }
    },

    async presetsCreate(
      input: PresetCreateInput,
      userLogin: string,
    ): Promise<{ preset: ScreenerPreset }> {
      const presets = requireStore("create");
      const validated = validatePresetInput(input);
      if (!validated.ok) {
        throw new ScreenerServiceError(400, validated.error);
      }
      try {
        const now = new Date().toISOString();
        const id = crypto.randomUUID();
        const clonedFrom =
          typeof input.clonedFrom === "string" && input.clonedFrom.trim() !== ""
            ? input.clonedFrom.trim()
            : null;
        await presets.insert({
          id,
          user_login: userLogin,
          name: validated.name,
          asset_class: validated.assetClass,
          criteria_json: JSON.stringify(validated.criteria),
          created_at: now,
          updated_at: now,
          scope: "user",
          cloned_from: clonedFrom,
        });
        return {
          preset: {
            id,
            name: validated.name,
            assetClass: validated.assetClass,
            criteria: validated.criteria,
            createdAt: now,
            updatedAt: now,
            scope: "user",
            clonedFrom,
          },
        };
      } catch (err) {
        if (err instanceof ScreenerServiceError) throw err;
        throw new ScreenerServiceError(500, "Failed to save preset.");
      }
    },

    async presetsDelete(
      input: { id: string },
      userLogin: string,
    ): Promise<{ deleted: true }> {
      const presets = requireStore("delete");
      try {
        const deleted = await presets.delete(input.id, userLogin);
        if (!deleted) {
          throw new ScreenerServiceError(404, "Preset not found.");
        }
        return { deleted: true };
      } catch (err) {
        if (err instanceof ScreenerServiceError) throw err;
        throw new ScreenerServiceError(500, "Failed to delete preset.");
      }
    },

    /**
     * Resolve one of the caller's own presets for a screen run
     * (#4434): user-scoped lookup, stored criteria re-validated
     * with the run path's strict parser. Missing/foreign is the
     * same "Preset not found." — no existence oracle.
     */
    async resolvePresetForRun(
      presetId: string,
      userLogin: string,
    ): Promise<{ assetClass: "stocks" | "options"; criteria: Record<string, unknown> }> {
      const presets = requireStore("resolve");
      const rows = await presets.list(userLogin);
      const row = rows.find((r) => r.id === presetId);
      if (!row) {
        throw new ScreenerServiceError(404, "Preset not found.", {
          code: "preset_not_found",
        });
      }
      if (row.asset_class !== "stocks" && row.asset_class !== "options") {
        throw new ScreenerServiceError(400, "Preset has an unknown asset class.");
      }
      let criteria: unknown;
      try {
        criteria = JSON.parse(row.criteria_json) as unknown;
      } catch {
        throw new ScreenerServiceError(400, "Preset criteria are unreadable.");
      }
      const parsed =
        row.asset_class === "stocks"
          ? parseStockScreenerFilter(criteria)
          : parseOptionScreenerFilter(criteria);
      if (!parsed.ok) {
        throw new ScreenerServiceError(400, parsed.error);
      }
      return {
        assetClass: row.asset_class === "options" ? "options" : "stocks",
        criteria: parsed.value as Record<string, unknown>,
      };
    },
  };
}

export type ScreenerPresetService = ReturnType<typeof createScreenerPresetService>;

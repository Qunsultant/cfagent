/**
 * @deprecated Superseded by the SupraRes screener service (src/supra/suprares/core/screenerPresetService.ts) behind the generated gateway in screenerRoutes.ts (#7949 merge reconciliation,
 * 2026-12-18). Archived path-mirrored per gitops §22; zero callers
 * in src at archive time; never imported, never built.
 */
/**
 * Issue #7949 — screener preset gateway (SupraRes capability home).
 *
 * User-scoped preset storage + CRUD, moved from the legacy
 * screenerPresets handler module (archived losslessly at
 * archive/src/server/routes/handlers/screenerPresets.deprecated.ts).
 * The generated gateway binds directly to these functions; the D1
 * handle arrives only through the SupraRes store port — no direct
 * binding read, no Durable Object storage in the path.
 *
 * Presets persist per user in D1. Criteria are validated by the
 * SAME strict parsers the run path uses (parseStockScreenerFilter
 * / parseOptionScreenerFilter), so a stored preset can never hold
 * criteria a run would reject, and unknown fields are rejected,
 * never silently dropped. The parser-normalized value is stored.
 * A user lists only their own rows; deleting another user's id
 * returns 404, the same as missing — no existence oracle.
 */
import { parseOptionScreenerFilter, parseStockScreenerFilter } from "../../../trading";
import {
  deleteD1ScreenerPreset,
  insertD1ScreenerPreset,
  listD1ScreenerPresets,
} from "../../../data/d1ScreenerPresetsAdapter";
import type { ScreenerPresetRow } from "../../../data/orchestratorTablePorts";
import type { ScreenerStorePort } from "../ports/screenerStorePort";

const MAX_NAME_LENGTH = 100;

function rowToPreset(row: ScreenerPresetRow) {
  return {
    id: row.id,
    name: row.name,
    assetClass: row.asset_class,
    criteria: JSON.parse(row.criteria_json) as unknown,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function validatePresetInput(
  body: unknown,
):
  | { ok: true; name: string; assetClass: "stocks" | "options"; criteria: unknown }
  | { ok: false; error: string } {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Preset name, asset class, and criteria are required." };
  }
  const { name, assetClass, criteria } = body as Record<string, unknown>;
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
  // Issue #2886 (S2): an empty preset stores nothing to load —
  // refuse it here. {} parses clean because every filter field is
  // optional, and the strict schema rejects unknown keys, so zero
  // parsed keys means an empty filter — never a dropped key.
  if (Object.keys(parsed.value).length === 0) {
    return {
      ok: false,
      error:
        "Preset criteria must include at least one criterion — turn on at least one criterion before saving.",
    };
  }
  return { ok: true, name: name.trim(), assetClass, criteria: parsed.value };
}

function dbOf(store: ScreenerStorePort): D1Database | undefined {
  return store.db as D1Database | undefined;
}

/** GET /api/v2/screener/presets — list the caller's presets. */
export async function listScreenerPresets(
  store: ScreenerStorePort,
  userLogin: string,
): Promise<Response> {
  try {
    const db = dbOf(store);
    if (!db) return Response.json({ presets: [] });
    const rows = await listD1ScreenerPresets(db, userLogin);
    return Response.json({ presets: rows.map(rowToPreset) });
  } catch {
    return Response.json({ error: "Failed to list presets." }, { status: 500 });
  }
}

/** POST /api/v2/screener/presets — create (201). */
export async function createScreenerPreset(
  store: ScreenerStorePort,
  userLogin: string,
  request: Request,
): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const validated = validatePresetInput(body);
  if (!validated.ok) {
    return Response.json({ error: validated.error }, { status: 400 });
  }
  try {
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const db = dbOf(store);
    if (db) {
      await insertD1ScreenerPreset(db, {
        id,
        user_login: userLogin,
        name: validated.name,
        asset_class: validated.assetClass,
        criteria_json: JSON.stringify(validated.criteria),
        created_at: now,
        updated_at: now,
      });
    }
    return Response.json(
      {
        preset: {
          id,
          name: validated.name,
          assetClass: validated.assetClass,
          criteria: validated.criteria,
          createdAt: now,
          updatedAt: now,
        },
      },
      { status: 201 },
    );
  } catch {
    return Response.json({ error: "Failed to save preset." }, { status: 500 });
  }
}

/** DELETE /api/v2/screener/presets/{id} — delete an own preset. */
export async function deleteScreenerPreset(
  store: ScreenerStorePort,
  userLogin: string,
  id: string,
): Promise<Response> {
  try {
    const db = dbOf(store);
    if (db) {
      const deleted = await deleteD1ScreenerPreset(db, id, userLogin);
      if (!deleted) {
        return Response.json({ error: "Preset not found." }, { status: 404 });
      }
      return Response.json({ deleted: true });
    }
    return Response.json({ error: "Preset not found." }, { status: 404 });
  } catch {
    return Response.json({ error: "Failed to delete preset." }, { status: 500 });
  }
}

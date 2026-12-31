/**
 * DEPRECATED (#7838, 2026-12-17) — superseded by the SupraRes
 * screener service (src/supra/suprares/core/screenerPresetService.ts,
 * D1 only). Zero callers both ways at archive time: no src import
 * or route references handleScreenerPresetRoutes, and this file
 * serves no gateway. Archived path-mirrored per
 * docs/agents/deprecation-process.md; never imported, never built.
 */
/**
 * Issue #1495 (#940-A): user-scoped screener preset storage + CRUD API.
 *
 * Presets persist per user in DO/SQLite (mas_screener_presets — NOT KV,
 * per #415). Criteria are validated by the SAME strict parsers the run
 * path uses (parseStockScreenerFilter / parseOptionScreenerFilter), so a
 * stored preset can never hold criteria a run would reject, and unknown
 * fields are rejected, never silently dropped. The parser-normalized
 * value is what gets stored.
 *
 * Scoping: presets are keyed by the caller's login (x-user-login header,
 * else the session id — the same identity runs use). A user lists only
 * their own rows; deleting another user's id returns 404, the same as
 * missing — no existence oracle.
 *
 * Routes (client calls /api/screener/presets; server.ts strips /api
 * before the DO, so conditions match the stripped path):
 *  - GET /screener/presets — list the caller's presets
 *  - POST /screener/presets — create (201); validates name, asset class,
 *    and criteria with business errors
 *  - DELETE /screener/presets/:id — delete an own preset (404 otherwise)
 *
 * Invoked from routeRequest right after the reports routes. Returns a
 * Response on match, null when no preset path matches.
 */

import type { SqlStorage } from "../../../orm";
import { createOrchestratorTablePorts } from "../../../data/createOrchestratorTablePorts";
import type { ScreenerPresetPort, ScreenerPresetRow } from "../../../data/orchestratorTablePorts";
import {
  parseOptionScreenerFilter,
  parseStockScreenerFilter,
} from "../../../trading";

import {
  deleteD1ScreenerPreset,
  insertD1ScreenerPreset,
  listD1ScreenerPresets,
} from "../../../data/d1ScreenerPresetsAdapter";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec/gateway/executionContext";
export interface ScreenerPresetsRouteDeps {
  ensureTables?: () => SqlStorage;
  db?: D1Database;
}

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

function validatePresetInput(body: unknown):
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

export async function handleScreenerPresetRoutes(
  // #6983: the composed pair leads every handler signature.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScreenerPresetsRouteDeps,
  request: Request,
  _url: URL,
  path: string,
  sessionId: string,
): Promise<Response | null> {
  void execution;
  void universal;
  const userLogin = request.headers.get("x-user-login") || sessionId;
  // Issue #2359 (#1976 step 4d): all three handlers serve
  // through the screener-preset port (the table's port home);
  // the validation + response shaping stays in this module.
  // Composed lazily per branch, as the legacy handlers only
  // touched storage on a matched path.
  const presets = (): ScreenerPresetPort =>
    createOrchestratorTablePorts(deps.ensureTables!() as never).presets;

  if (path.endsWith("/screener/presets") && request.method === "GET") {
    try {
      if (deps.ensureTables) {
        const rows = presets().listByUser(userLogin);
        return Response.json({ presets: rows.map(rowToPreset) });
      }
      if (deps.db) {
        const rows = await listD1ScreenerPresets(deps.db, userLogin);
        return Response.json({ presets: rows.map(rowToPreset) });
      }
      return Response.json({ presets: [] });
    } catch {
      return Response.json({ error: "Failed to list presets." }, { status: 500 });
    }
  }

  if (path.endsWith("/screener/presets") && request.method === "POST") {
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
      if (deps.ensureTables) {
        presets().insertPreset({
          id,
          user_login: userLogin,
          name: validated.name,
          asset_class: validated.assetClass,
          criteria_json: JSON.stringify(validated.criteria),
          created_at: now,
          updated_at: now,
        });
      } else if (deps.db) {
        await insertD1ScreenerPreset(deps.db, {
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
        { status: 201 }
      );
    } catch {
      return Response.json({ error: "Failed to save preset." }, { status: 500 });
    }
  }

  if (path.startsWith("/screener/presets/") && request.method === "DELETE") {
    const id = path.slice("/screener/presets/".length);
    try {
      if (deps.ensureTables) {
        if (!presets().existsForUser(id, userLogin)) {
          return Response.json({ error: "Preset not found." }, { status: 404 });
        }
        presets().deleteForUser(id, userLogin);
        return Response.json({ deleted: true });
      }
      if (deps.db) {
        const deleted = await deleteD1ScreenerPreset(deps.db, id, userLogin);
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

  return null;
}

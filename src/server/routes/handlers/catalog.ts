/**
 * Issue #6604 (P0, #6593) — catalog routes: the seeding surface's
 * backing API. The Stock Hub Patterns view's create-entry form
 * writes through these routes into CatalogService; nothing here
 * writes D1 directly, and there is no seed script anywhere.
 *
 *   GET  /api/catalog/entries[?kind=stock|options]  — list entries
 *   GET  /api/catalog/entries/<id>                  — one entry
 *   POST /api/catalog/entries                      — create (draft)
 *   POST /api/catalog/entries/<id>/status           — lifecycle flip
 *        body { status: "active" | "disabled" | ... }
 *   GET  /api/catalog/definitions                  — the bundled file
 *        definitions with per-id sync state (in D1? definition
 *        matches?) for the panel's one-click load
 *   PUT  /api/catalog/entries/<id>                 — new version
 *        (draft, for review) body { definition, gates, changeReason? }
 *
 * List / one / create / status / update responses mark each entry
 * fileBacked: true when its id is a file-backed definition
 * (config/catalog), false when it is a UI-only test entry with no
 * file yet — the panel shows the distinction and exports the JSON
 * to promote a tested entry to a file.
 *
 * Identity: the caller's login comes from the instance's screener
 * execution context, the stockCopilot-routes shape — without a
 * verified login there is no "own instance" to read or write, so
 * the route answers 401 fail-closed. The catalog lever
 * (`CATALOG_D1_ENABLED=false`) answers 503: the store is off, the
 * route refuses rather than reading code definitions. An unbound
 * AGENT_DB answers 503 the same way (the factory throws
 * fail-closed; the route maps it, never a raw 500).
 *
 * Errors are named codes, never bare messages: unknown id 404,
 * invalid definition 400, duplicate id 409, version conflict 409,
 * corrupt row 500.
 */
import {
  CATALOG_CORRUPT_ROW,
  CATALOG_DUPLICATE_ID,
  CATALOG_INVALID_DEFINITION,
  CATALOG_UNKNOWN_ID,
  CATALOG_UNKNOWN_VERSION,
  CATALOG_VERSION_CONFLICT,
  CatalogError,
  type CatalogDefinition,
  type CatalogEntry,
  type CatalogEntryInput,
  type CatalogEntryStatus,
  type CatalogGates,
} from "../../../data/catalogPorts";
import {
  CATALOG_FILE_DEFINITIONS,
  FILE_DEFINITION_IDS,
  getLayer,
} from "../../../data/catalogDefinitions";
import { buildCatalogPorts } from "../../../data/createCatalogPorts";
import { CatalogService } from "../../../services/catalogService";
import type { Env } from "../../../types";
import type { ScreenerExecutionContext } from "../../../agents/orchestrator/scheduleMaintenance";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "../../../security/executionContext";

/** The subset of OrchestratorAgent surface these handlers need. */
export interface CatalogRouteDeps {
  env: Env;
  getScreenerExecutionContext: () => Promise<ScreenerExecutionContext | undefined>;
}

const CATALOG_STATUSES: CatalogEntryStatus[] = [
  "draft",
  "active",
  "disabled",
  "deprecated",
  "retired",
];

function catalogErrorResponse(err: unknown): Response {
  if (err instanceof CatalogError) {
    const statusByCode: Record<string, number> = {
      [CATALOG_UNKNOWN_ID]: 404,
      [CATALOG_UNKNOWN_VERSION]: 404,
      [CATALOG_INVALID_DEFINITION]: 400,
      [CATALOG_DUPLICATE_ID]: 409,
      [CATALOG_VERSION_CONFLICT]: 409,
      [CATALOG_CORRUPT_ROW]: 500,
    };
    return Response.json(
      { error: err.code, message: err.message },
      { status: statusByCode[err.code] ?? 500 },
    );
  }
  return Response.json(
    { error: "catalog_error", message: err instanceof Error ? err.message : "Catalog request failed" },
    { status: 500 },
  );
}

function isCatalogEntryInput(value: unknown): value is CatalogEntryInput {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    typeof v.kind === "string" &&
    typeof v.name === "string" &&
    typeof v.status === "string" &&
    typeof v.definition === "object" &&
    v.definition !== null &&
    typeof v.gates === "object" &&
    v.gates !== null &&
    typeof v.owner === "string"
  );
}

/** Canonical JSON: object keys sorted recursively, so a definition
 * round-tripped through D1 compares equal to the file it came from
 * regardless of key order at write time. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJson(v)).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a.localeCompare(b),
    );
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** Mark an entry file-backed when its id is a file definition. */
function markFileBacked(entry: CatalogEntry): CatalogEntry {
  return { ...entry, fileBacked: FILE_DEFINITION_IDS.has(entry.id) };
}

function isGatesObject(value: unknown): value is CatalogGates {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value as Record<string, unknown>).every(
    (v) => typeof v === "number",
  );
}

/**
 * Handles the catalog routes. Returns a Response on match, null
 * when no path matches (the orchestrator then continues its
 * sequential matching).
 */
export async function handleCatalogRoutes(
  // #6983: the composed pair leads every handler signature.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: CatalogRouteDeps,
  request: Request,
  url: URL,
  path: string,
  _sessionId: string,
): Promise<Response | null> {
  void execution;
  void universal;
  // Live shape (issue #6604 follow-up): the Worker strips the
  // "/api" prefix before forwarding to this agent
  // (src/server/routes/core.ts: subPath = path.replace(/^\/api/, "")),
  // so the DO-facing path is "/catalog/entries", never
  // "/api/catalog/entries". Match the stripped path — endsWith
  // also matches the full path, so direct callers passing
  // "/api/catalog/entries" keep working.
  const listMatch = path.endsWith("/catalog/entries") && request.method === "GET";
  const createMatch = path.endsWith("/catalog/entries") && request.method === "POST";
  const entryMatch = /\/catalog\/entries\/([^/]+)$/.exec(path);
  const getOneMatch = entryMatch !== null && request.method === "GET";
  const statusMatch = /\/catalog\/entries\/([^/]+)\/status$/.exec(path);
  const setStatusMatch = statusMatch !== null && request.method === "POST";
  const updateMatch = entryMatch !== null && request.method === "PUT";
  const definitionsMatch = path.endsWith("/catalog/definitions") && request.method === "GET";
  if (!listMatch && !createMatch && !getOneMatch && !setStatusMatch && !updateMatch && !definitionsMatch) {
    return null;
  }

  // Fail closed: without the instance's verified login context
  // there is no "own instance" to read or write.
  const executionContext = await deps
    .getScreenerExecutionContext()
    .catch(() => undefined);
  const userLogin = executionContext?.userLogin;
  if (!userLogin) {
    return Response.json({ error: "Authentication required" }, { status: 401 });
  }

  let service: CatalogService;
  try {
    const ports = await buildCatalogPorts(
      deps.env as { AGENT_DB?: unknown; CATALOG_D1_ENABLED?: string },
    );
    if (!ports) {
      return Response.json(
        {
          error: "catalog_unavailable",
          message: "The strategy catalog is switched off (CATALOG_D1_ENABLED=false).",
        },
        { status: 503 },
      );
    }
    service = new CatalogService(ports.catalog);
  } catch (err) {
    // The factory throws fail-closed when AGENT_DB is unbound — the
    // route maps it to a 503, never a raw 500.
    return Response.json(
      {
        error: "catalog_unavailable",
        message: err instanceof Error ? err.message : "Catalog store unavailable.",
      },
      { status: 503 },
    );
  }

  try {
    if (definitionsMatch) {
      // The bundled file definitions with per-id sync state against
      // D1 — the panel's one-click load follows this: missing →
      // create as draft, different → new version as draft, identical
      // → skip. No write happens here.
      const entries = await service.list();
      const byId = new Map(entries.map((e) => [e.id, e]));
      return Response.json({
        definitions: CATALOG_FILE_DEFINITIONS.map((file) => {
          const current = byId.get(file.id);
          return {
            id: file.id,
            layer: getLayer(file),
            kind: file.kind,
            name: file.name,
            status: file.status,
            // The full file content — the panel POSTs/PUTs it through
            // the catalog routes to load it into D1.
            definition: file.definition,
            gates: file.gates,
            inDb: current !== undefined,
            definitionMatches:
              current === undefined
                ? null
                : canonicalJson(current.definition) === canonicalJson(file.definition) &&
                  canonicalJson(current.gates) === canonicalJson(file.gates),
            currentVersion: current?.version ?? null,
            currentStatus: current?.status ?? null,
          };
        }),
      });
    }

    if (listMatch) {
      const kind = url.searchParams.get("kind");
      const entries = await service.list(
        kind === "stock" || kind === "options" ? kind : undefined,
      );
      return Response.json({ entries: entries.map(markFileBacked) });
    }

    if (createMatch) {
      const body: unknown = await request.json().catch(() => null);
      if (!isCatalogEntryInput(body)) {
        return Response.json(
          { error: CATALOG_INVALID_DEFINITION, message: "Request body is not a catalog entry." },
          { status: 400 },
        );
      }
      const now = new Date().toISOString();
      const entry = await service.createEntry({
        ...body,
        createdAt: typeof body.createdAt === "string" ? body.createdAt : now,
        updatedAt: typeof body.updatedAt === "string" ? body.updatedAt : now,
        createdBy: typeof body.createdBy === "string" ? body.createdBy : userLogin,
      });
      return Response.json({ entry: markFileBacked(entry) }, { status: 201 });
    }

    if (updateMatch && entryMatch) {
      // A new version, landing as a draft for review — same as a
      // create. Activation is the separate status flip. The file
      // load and the UI's new-version flow both write through here.
      const body: unknown = await request.json().catch(() => null);
      const parsed = body as { definition?: unknown; gates?: unknown; changeReason?: unknown } | null;
      if (
        !parsed ||
        typeof parsed !== "object" ||
        !parsed.definition ||
        typeof parsed.definition !== "object" ||
        !isGatesObject(parsed.gates)
      ) {
        return Response.json(
          {
            error: CATALOG_INVALID_DEFINITION,
            message: "Request body needs a definition object and a gates object of numbers.",
          },
          { status: 400 },
        );
      }
      const entry = await service.updateDefinition(
        decodeURIComponent(entryMatch[1]),
        parsed.definition as CatalogDefinition,
        parsed.gates,
        {
          changeReason:
            typeof parsed.changeReason === "string" ? parsed.changeReason : undefined,
          createdBy: userLogin,
          updatedAt: new Date().toISOString(),
          status: "draft",
        },
      );
      return Response.json({ entry: markFileBacked(entry) });
    }

    if (getOneMatch && entryMatch) {
      const entry = await service.get(decodeURIComponent(entryMatch[1]));
      return Response.json({ entry: markFileBacked(entry) });
    }

    if (setStatusMatch && statusMatch) {
      const body: unknown = await request.json().catch(() => null);
      const status = (body as { status?: unknown } | null)?.status;
      if (typeof status !== "string" || !CATALOG_STATUSES.includes(status as CatalogEntryStatus)) {
        return Response.json(
          {
            error: CATALOG_INVALID_DEFINITION,
            message: `status must be one of: ${CATALOG_STATUSES.join(", ")}`,
          },
          { status: 400 },
        );
      }
      const entry = await service.setStatus(
        decodeURIComponent(statusMatch[1]),
        status as CatalogEntryStatus,
      );
      return Response.json({ entry: markFileBacked(entry) });
    }
  } catch (err) {
    return catalogErrorResponse(err);
  }
  return null;
}

/**
 * SupraReg catalog API (#7558; originally #6604) — v2 routes: the seeding surface's
 * backing API. The Equity Hub Patterns view's create-entry form
 * writes through these routes into CatalogService; nothing here
 * writes D1 directly, and there is no seed script anywhere.
 *
 *   GET  /api/catalog/entries[?kind=equity|options]  — list entries
 *   GET  /api/catalog/entries/<id>                  — one entry
 *   POST /api/catalog/entries                      — create (draft)
 *   POST /api/catalog/entries/<id>/status           — lifecycle flip
 *        body { status: "active" | "disabled" | ... }
 *   GET  /api/catalog/definitions                  — the bundled file
 *        definitions with per-id sync state (in D1? definition
 *        matches?) for the panel's one-click load
 *   POST /api/catalog/definitions/load             — sync file
 *        definitions into D1 (draft first; explicit activation)
 *   GET  /api/trading/options/catalog              — D1 options view
 *   PUT  /api/catalog/entries/<id>                 — new version
 *        (draft, for review) body { definition, gates, changeReason? }
 *
 * List / one / create / status / update responses mark each entry
 * fileBacked: true when its id is a file-backed definition
 * (src/supra/suprares/assets), false when it is a UI-only test entry with no
 * file yet — the panel shows the distinction and exports the JSON
 * to promote a tested entry to a file.
 *
 * Identity: the caller's verified login comes from the Worker auth
 * context. Without it there is no authorized catalog caller, so the
 * route answers 401 fail-closed. No Durable Object is in this path. The catalog lever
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
} from "../core/catalogPorts";
import {
  CATALOG_FILE_DEFINITIONS,
  FILE_DEFINITION_IDS,
  getLayer,
} from "../seeding/fileDefinitions";
import { buildCatalogPorts } from "../store/createCatalogPorts";
import {
  CatalogService,
  canonicalCatalogJson,
  catalogVersionStamp,
} from "../core/catalogService";
import { isDemoCalibratedChainsEnabled } from "../../../config/demoMode";
import type { Env } from "../../../types";
import { OpenAPIHono, z } from "@hono/zod-openapi";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "../../../api/v2/routes/domainBridge";
import { OptionsCatalogResponseSchema } from "../../../api/v2/domainSchemas";
import { resolveApiCaller } from "@supra/sec/doors/resolveApiCaller";

/** Worker-native catalog route dependencies: env + verified identity only. */
export interface CatalogRouteDeps {
  env: Env;
  userLogin: string | null | undefined;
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

function detailsRecord(entry: CatalogEntry): Record<string, unknown> {
  const details = entry.definition.details;
  return details && typeof details === "object" ? details : {};
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** D1 entry projected to the established options-catalog contract, with legs/specs. */
function optionsCatalogView(entry: CatalogEntry) {
  const details = detailsRecord(entry);
  const specs = Array.isArray(details.legs) ? details.legs : [];
  return {
    id: entry.id,
    name: entry.name,
    label: entry.name,
    category: typeof details.category === "string" ? details.category : "multi",
    description: entry.definition.outputContract.thesis,
    aliases: stringArray(details.aliases),
    theses: stringArray(details.theses),
    usesStock: details.usesStock === true,
    multiExpiry: details.multiExpiry === true,
    legs: specs,
    specs,
    version: entry.version,
    status: entry.status,
  };
}

/**
 * Handles the Worker-native catalog routes. Returns a Response on
 * match, null when no path matches.
 */
export async function handleCatalogRoutes(
  deps: CatalogRouteDeps,
  request: Request,
  url: URL,
  path: string,
): Promise<Response | null> {
  const listMatch = path.endsWith("/catalog/entries") && request.method === "GET";
  const createMatch = path.endsWith("/catalog/entries") && request.method === "POST";
  const entryMatch = /\/catalog\/entries\/([^/]+)$/.exec(path);
  const getOneMatch = entryMatch !== null && request.method === "GET";
  const statusMatch = /\/catalog\/entries\/([^/]+)\/status$/.exec(path);
  const setStatusMatch = statusMatch !== null && request.method === "POST";
  const updateMatch = entryMatch !== null && request.method === "PUT";
  const definitionsMatch = path.endsWith("/catalog/definitions") && request.method === "GET";
  const loadDefinitionsMatch = path.endsWith("/catalog/definitions/load") && request.method === "POST";
  const optionsCatalogMatch = path.endsWith("/trading/options/catalog") && request.method === "GET";
  if (!listMatch && !createMatch && !getOneMatch && !setStatusMatch && !updateMatch && !definitionsMatch && !loadDefinitionsMatch && !optionsCatalogMatch) {
    return null;
  }

  const userLogin = deps.userLogin;
  if (!userLogin) {
    return Response.json({ error: "catalog_unauthorized", message: "Authentication required" }, { status: 401 });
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
                : canonicalCatalogJson(current.definition) === canonicalCatalogJson(file.definition) &&
                  canonicalCatalogJson(current.gates) === canonicalCatalogJson(file.gates),
            currentVersion: current?.version ?? null,
            currentStatus: current?.status ?? null,
          };
        }),
      });
    }

    if (listMatch) {
      const kind = url.searchParams.get("kind");
      if (kind !== null && kind !== "equity" && kind !== "options") {
        return Response.json(
          { error: CATALOG_INVALID_DEFINITION, message: "kind must be equity or options" },
          { status: 400 },
        );
      }
      const entries = await service.list(
        kind === "equity" || kind === "options" ? kind : undefined,
      );
      return Response.json({
        entries: entries.map(markFileBacked),
        catalogVersion: catalogVersionStamp(entries),
      });
    }

    if (loadDefinitionsMatch) {
      const body: unknown = await request.json().catch(() => ({}));
      const parsed = (body && typeof body === "object" ? body : {}) as {
        kind?: unknown;
        activate?: unknown;
        activateKinds?: unknown;
      };
      const kind = parsed.kind === "equity" || parsed.kind === "options" ? parsed.kind : undefined;
      if (parsed.kind !== undefined && !kind) {
        return Response.json(
          { error: CATALOG_INVALID_DEFINITION, message: "kind must be equity or options" },
          { status: 400 },
        );
      }
      const activateKinds = new Set<"equity" | "options">();
      if (Array.isArray(parsed.activateKinds)) {
        for (const value of parsed.activateKinds) {
          if (value === "equity" || value === "options") activateKinds.add(value);
        }
      }
      if (parsed.activate === true && kind) activateKinds.add(kind);
      const files = CATALOG_FILE_DEFINITIONS.filter((file) => !kind || file.kind === kind);
      const result = await service.syncFileDefinitions(files, {
        actor: userLogin,
        activateKinds: [...activateKinds],
      });
      return Response.json({
        ...result,
        entries: result.entries.map(markFileBacked),
        catalogVersion: catalogVersionStamp(result.entries),
      });
    }

    if (optionsCatalogMatch) {
      const entries = (await service.list("options")).filter((entry) => entry.status === "active");
      if (entries.length === 0) {
        return Response.json(
          {
            error: "catalog_not_loaded",
            message: "No active options catalog entries in D1 — load the file definitions first.",
          },
          { status: 503 },
        );
      }
      const strategies = entries.map(optionsCatalogView);
      const aliases = Array.from(new Set(strategies.flatMap((s) => [s.label, ...s.aliases]))).sort();
      return Response.json({
        success: true,
        count: strategies.length,
        total: strategies.length,
        strategies,
        aliases,
        catalogVersion: catalogVersionStamp(entries),
        demoCalibratedChainsEnabled: isDemoCalibratedChainsEnabled(),
      });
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

// ---------------------------------------------------------------------------
// v2 registration (#7558): catalog routes exist ONLY as v2
// Hono/Zod/OpenAPI routes. The legacy Worker handler
// (archive/src/server/routes/handlers/catalog.deprecated.ts) has zero
// importers and no bridge/delegation route points at it. Auth is
// resolved here (session / api-key / service-token via
// resolveApiCaller, the same resolver the ops dispatch used);
// without a verified caller the route answers 401 fail-closed.
// ---------------------------------------------------------------------------

const CatalogEntrySchema = z
  .object({
    id: z.string(),
    kind: z.enum(["equity", "options"]),
    name: z.string(),
    status: z.string(),
    version: z.number(),
    definition: z.object({}).catchall(z.unknown()),
    gates: z.record(z.string(), z.number()),
    owner: z.string(),
    fileBacked: z.boolean().optional(),
  })
  .catchall(z.unknown());

const CatalogEntriesResponseSchema = z
  .object({
    entries: z.array(CatalogEntrySchema),
    catalogVersion: z.string(),
  })
  .catchall(z.unknown());

const CatalogEntryResponseSchema = z
  .object({ entry: CatalogEntrySchema })
  .catchall(z.unknown());

const CatalogDefinitionsResponseSchema = z
  .object({
    definitions: z.array(
      z
        .object({
          id: z.string(),
          layer: z.string(),
          kind: z.enum(["equity", "options"]),
          name: z.string(),
          status: z.string(),
          inDb: z.boolean(),
          definitionMatches: z.boolean().nullable(),
          currentVersion: z.number().nullable(),
          currentStatus: z.string().nullable(),
        })
        .catchall(z.unknown()),
    ),
  })
  .catchall(z.unknown());

const CatalogKindQuerySchema = z.object({
  kind: z.enum(["equity", "options"]).optional(),
});

const CatalogIdParamsSchema = z.object({ id: z.string() });

const CatalogEntryBodySchema = z
  .object({
    id: z.string(),
    kind: z.enum(["equity", "options"]),
    name: z.string(),
    status: z.string(),
    definition: z.object({}).catchall(z.unknown()),
    gates: z.record(z.string(), z.number()),
    owner: z.string(),
  })
  .catchall(z.unknown());

const CatalogStatusBodySchema = z
  .object({ status: z.string() })
  .catchall(z.unknown());

const CatalogUpdateBodySchema = z
  .object({
    definition: z.object({}).catchall(z.unknown()),
    gates: z.record(z.string(), z.number()),
    changeReason: z.string().optional(),
  })
  .catchall(z.unknown());

const CatalogLoadBodySchema = z
  .object({
    kind: z.enum(["equity", "options"]).optional(),
    activate: z.boolean().optional(),
    activateKinds: z.array(z.enum(["equity", "options"])).optional(),
  })
  .catchall(z.unknown());

/** Authenticated catalog dispatch: resolve caller, then serve. */
const catalogDomainHandler: DomainHandlerFn = async (request, env, url, path) => {
  const caller = await resolveApiCaller(request, env);
  if (!caller) {
    return Response.json(
      { error: "catalog_unauthorized", message: "Authentication required" },
      { status: 401 },
    );
  }
  return handleCatalogRoutes({ env, userLogin: caller.userLogin }, request, url, path);
};

const CATALOG_TAG = "Catalog (SupraReg)";

/** Register the catalog v2 routes on a domain OpenAPIHono app. */
export function registerCatalogRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  const routes = [
    { method: "get", path: "/api/catalog/entries", summary: "List catalog entries", requestQuery: CatalogKindQuerySchema, responseSchema: CatalogEntriesResponseSchema },
    { method: "post", path: "/api/catalog/entries", summary: "Create catalog entry (draft)", requestBody: CatalogEntryBodySchema.partial(), responseSchema: CatalogEntryResponseSchema },
    { method: "get", path: "/api/catalog/entries/{id}", summary: "Get one catalog entry", requestParams: CatalogIdParamsSchema, responseSchema: CatalogEntryResponseSchema },
    { method: "put", path: "/api/catalog/entries/{id}", summary: "New catalog entry version (draft)", requestParams: CatalogIdParamsSchema, requestBody: CatalogUpdateBodySchema.partial(), responseSchema: CatalogEntryResponseSchema },
    { method: "post", path: "/api/catalog/entries/{id}/status", summary: "Flip catalog entry lifecycle status", requestParams: CatalogIdParamsSchema, requestBody: CatalogStatusBodySchema.partial(), responseSchema: CatalogEntryResponseSchema },
    { method: "get", path: "/api/catalog/definitions", summary: "Bundled file definitions with D1 sync state", responseSchema: CatalogDefinitionsResponseSchema },
    { method: "post", path: "/api/catalog/definitions/load", summary: "Load file definitions into D1", requestBody: CatalogLoadBodySchema.partial(), responseSchema: CatalogEntriesResponseSchema },
    { method: "get", path: "/api/trading/options/catalog", summary: "List options strategy catalog", responseSchema: OptionsCatalogResponseSchema },
    { method: "get", path: "/trading/options/catalog", summary: "List options strategy catalog (bare alias)", responseSchema: OptionsCatalogResponseSchema },
  ] as const;
  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: CATALOG_TAG, handler: catalogDomainHandler });
  }
}

const catalogApp = createDomainOpenApiApp();
registerCatalogRoutes(catalogApp);

/** Dispatch a Worker request into the catalog v2 routes; null when unmatched. */
export async function handleUnifiedCatalogRoutes(
  request: Request,
  env: Env,
  _url: URL,
  _path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  return dispatchOpenApiDomainApp(catalogApp, request, env, ctx);
}

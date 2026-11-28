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
  type CatalogEntryInput,
  type CatalogEntryStatus,
} from "../../data/catalogPorts";
import { buildCatalogPorts } from "../../data/createCatalogPorts";
import { CatalogService } from "../../services/catalogService";
import type { Env } from "../../types";

/** Structural mirror of OrchestratorAgent's ScreenerExecutionContext
 *  (the schedules.ts / stockCopilot.ts idiom — routes do not import
 *  the orchestrator). */
type ScreenerExecutionContext = {
  userLogin: string;
  environment?: "TEST" | "PROD";
};

/** The subset of OrchestratorAgent surface these handlers need. */
export interface CatalogRouteContext {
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

/**
 * Handles the catalog routes. Returns a Response on match, null
 * when no path matches (the orchestrator then continues its
 * sequential matching).
 */
export async function handleCatalogRoutes(
  request: Request,
  url: URL,
  path: string,
  _sessionId: string,
  ctx: CatalogRouteContext,
): Promise<Response | null> {
  const listMatch = path.endsWith("/api/catalog/entries") && request.method === "GET";
  const createMatch = path.endsWith("/api/catalog/entries") && request.method === "POST";
  const entryMatch = /\/api\/catalog\/entries\/([^/]+)$/.exec(path);
  const getOneMatch = entryMatch !== null && request.method === "GET";
  const statusMatch = /\/api\/catalog\/entries\/([^/]+)\/status$/.exec(path);
  const setStatusMatch = statusMatch !== null && request.method === "POST";
  if (!listMatch && !createMatch && !getOneMatch && !setStatusMatch) {
    return null;
  }

  // Fail closed: without the instance's verified login context
  // there is no "own instance" to read or write.
  const executionContext = await ctx
    .getScreenerExecutionContext()
    .catch(() => undefined);
  const userLogin = executionContext?.userLogin;
  if (!userLogin) {
    return Response.json({ error: "Authentication required" }, { status: 401 });
  }

  let service: CatalogService;
  try {
    const ports = await buildCatalogPorts(
      ctx.env as { AGENT_DB?: unknown; CATALOG_D1_ENABLED?: string },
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
    if (listMatch) {
      const kind = url.searchParams.get("kind");
      const entries = await service.list(
        kind === "stock" || kind === "options" ? kind : undefined,
      );
      return Response.json({ entries });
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
      return Response.json({ entry }, { status: 201 });
    }

    if (getOneMatch && entryMatch) {
      const entry = await service.get(decodeURIComponent(entryMatch[1]));
      return Response.json({ entry });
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
      return Response.json({ entry });
    }
  } catch (err) {
    return catalogErrorResponse(err);
  }
  return null;
}

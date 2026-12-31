/**
 * superseded-by: src/supra/supraexp/restCatalogGenerator.ts
 *
 * DEPRECATED — archived under #9170 (residency shrink).
 * Successor consumed in the same PR; zero callers.
 * Frozen archive copy — never imported, never built.
 *
 * @deprecated Superseded by src/supra/supraexp/restCatalogGenerator.ts.
 */
/**
 * Issue #7056 (G2) — the REST explorer catalogue generator.
 *
 * Joins the platform OpenAPI document (getPlatformOpenApiDocument, #7706) with the
 * presentation overlay (src/client/restEndpointOverlay.ts) into the
 * explorer catalogue. The overlay is the ONLY hand-written input:
 * which routes the explorer shows, in which order, with what
 * presentation. Method, path and authRequired come from the spec +
 * the API endpoint catalog — never from the overlay.
 *
 * - The spec operation must exist (method + base path): an overlay
 *   entry for a route the spec does not carry throws here, so a
 *   removed route fails the build instead of shipping a dead
 *   explorer entry.
 * - authRequired follows the catalog auth kind: every kind except
 *   "public" and "session-optional" requires auth. "session-optional"
 *   serves unauthenticated callers with a valid response (200 with
 *   authenticated:false), so it is not "required"; the webhook
 *   signature kind IS required (a signature is a credential).
 * - The entry path is the spec path plus the overlay's sample query
 *   string (the runner fetches `path` directly, so the query routes
 *   need their sample query to call anything meaningful).
 *
 * This module is NOT shipped to the client: it imports the server
 * spec builder. Only its OUTPUT (src/client/restEndpointsData.ts,
 * written by scripts/generate/generate-rest-catalog.mjs) is imported by the
 * explorer. The pin test (tests/rest_catalog_generated_7056.test.ts)
 * asserts the checked-in output equals this generator's output.
 */
import { getPlatformOpenApiDocument } from "../api/v2/platformApp";
import {
  API_ENDPOINT_CATALOG,
  type ApiEndpointEntry,
} from "./iaaaEndpointCatalog";
import {
  REST_ENDPOINT_OVERLAY,
  type RestEndpointOverlayEntry,
} from "./restEndpointOverlay";

export interface RestEndpointMeta {
  id: string;
  category: RestEndpointOverlayEntry["category"];
  method: "GET" | "POST" | "DELETE";
  path: string;
  title: string;
  description: string;
  authRequired: boolean;
  sampleBody?: Record<string, any>;
  sampleCurl: string;
  /** Documented response shape (what a 200 response carries). Issue #325. */
  sampleResponse?: Record<string, any>;
}

type SpecPaths = Record<string, Record<string, unknown>>;

function methodsForCatalogEntry(entry: ApiEndpointEntry): string[] {
  switch (entry.method) {
    case "GET":
      return ["GET"];
    case "POST":
      return ["POST"];
    case "DELETE":
      return ["DELETE"];
    case "GET|POST":
      return ["GET", "POST"];
    default:
      return [];
  }
}

function catalogEntryFor(method: string, path: string): ApiEndpointEntry {
  for (const entry of API_ENDPOINT_CATALOG) {
    const urls = [entry.path, ...entry.aliases];
    if (!urls.includes(path)) continue;
    if (methodsForCatalogEntry(entry).includes(method)) return entry;
  }
  throw new Error(`rest catalog: no API_ENDPOINT_CATALOG entry for ${method} ${path}`);
}

function authRequiredFor(auth: ApiEndpointEntry["auth"]): boolean {
  return auth !== "public" && auth !== "session-optional";
}

/** The generated explorer catalogue, in overlay order. */
export function generateRestCatalog(): RestEndpointMeta[] {
  const spec = getPlatformOpenApiDocument() as unknown as { paths: SpecPaths };
  return REST_ENDPOINT_OVERLAY.map((overlay) => {
    const [method, path] = overlay.route.split(" ");
    if (!method || !path) {
      throw new Error(`rest catalog: malformed overlay route ${overlay.route}`);
    }
    const operation = spec.paths[path]?.[method.toLowerCase()];
    if (!operation) {
      throw new Error(`rest catalog: no spec operation for overlay route ${overlay.route}`);
    }
    const catalogEntry = catalogEntryFor(method, path);
    const entry: RestEndpointMeta = {
      id: overlay.id,
      category: overlay.category,
      method: method as RestEndpointMeta["method"],
      path: path + (overlay.query ?? ""),
      title: overlay.title,
      description: overlay.description,
      authRequired: authRequiredFor(catalogEntry.auth),
      sampleCurl: overlay.sampleCurl,
    };
    if (overlay.sampleBody !== undefined) entry.sampleBody = overlay.sampleBody;
    if (overlay.sampleResponse !== undefined) entry.sampleResponse = overlay.sampleResponse;
    return entry;
  });
}

const GENERATED_HEADER = `/**
 * REST endpoint catalogue for the API explorer and the Tools tab.
 *
 * GENERATED — do not edit by hand. Generated from the served OpenAPI
 * platform document joined with the presentation overlay
 * (src/client/restEndpointOverlay.ts) by
 * src/client/restCatalogGenerator.ts (issue #7056, G2).
 * Regenerate with: npm run rest-catalog:gen
 * (scripts/generate/generate-rest-catalog.mjs). The pin test
 * tests/rest_catalog_generated_7056.test.ts fails the build if this
 * file drifts from the generator output.
 *
 * The explorer shows one catalogue: the routes below are the live
 * spec operations the overlay curates, with their runner samples.
 * Four entries from the retired hand-written catalogue are gone —
 * they named routes the Worker does not serve (GET /api/jobs,
 * GET /api/jobs/{jobId}, POST /api/options/strategy,
 * POST /api/environment).
 */
import type { RestEndpointCategory } from "./restEndpointOverlay";

export interface RestEndpointMeta {
  id: string;
  category: RestEndpointCategory;
  method: "GET" | "POST" | "DELETE";
  path: string;
  title: string;
  description: string;
  authRequired: boolean;
  sampleBody?: Record<string, any>;
  sampleCurl: string;
  /** Documented response shape (what a 200 response carries). Issue #325. */
  sampleResponse?: Record<string, any>;
}

export const REST_APIS_CATALOG: RestEndpointMeta[] = `;

/** The full generated file content for src/client/restEndpointsData.ts. */
export function generateRestCatalogSource(): string {
  return GENERATED_HEADER + JSON.stringify(generateRestCatalog(), null, 2) + ";\n";
}

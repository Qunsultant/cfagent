/**
 * Issue #6801 — Scalar docs at /api/docs (Swagger retired).
 *
 * GET /api/docs serves the Scalar API Reference listing ALL platform APIs
 * (the platform document from getPlatformOpenApiDocument(), grouped by
 * API family tag), rendered by the installed @scalar/hono-api-reference
 * library — no custom docs UI, no Swagger. The pattern is the hunt's
 * Scalar mount (issue #6732, src/api/huntHonoApp.ts): one mount, the
 * document inline, a page title.
 *
 * Gating stays in the Worker branch (src/server/routes/core.ts), which
 * already requires an authenticated session (401) and GET only (405)
 * before delegating here — so this app carries no gate of its own, and
 * the 401/405 error bodies are unchanged. A gate on the app would
 * duplicate it and change the error shape.
 *
 * Tags: families are tagged here, in this Scalar copy only, by path
 * prefix from the 12 domains in
 * docs/architecture/application/api-domains.md — the canonical
 * /api/v2/openapi.json is untouched, and operations that already
 * carry a tag keep it. #7706: the bridge generator is archived;
 * this surface regenerates from the platform document.
 */
import type { Env } from "../types";
import { platformRouteById } from "../data/platformUrlCatalog";
import { createUnifiedOpenApiHono, mountUnifiedScalarDocs } from "./v2/openApiFactory";

/** The platform docs page path (issue #6801). */
export const PLATFORM_DOCS_PATH = "/api/docs";

/** The Scalar page title for the platform-wide docs (issue #6801). */
export const PLATFORM_SCALAR_TITLE = "ai-search-agent API";

/**
 * Family prefix for a catalog route (issue #6801): the route's bare path
 * with its last segment stripped, on the `/api` root — the catalog stays
 * the single source of truth for platform paths (the #5610 pin forbids
 * hardcoded platform path literals outside the catalog). A single-segment
 * bare path is the family root itself and is used whole.
 */
function catalogFamilyPrefix(routeId: string): string {
  const bare = platformRouteById(routeId).bare;
  const cut = bare.lastIndexOf("/");
  return `/api${cut > 0 ? bare.slice(0, cut) : bare}`;
}

/**
 * Path-prefix → API family tag, in first-match order (issue #6801).
 * Specific prefixes come before generic ones (e.g. /api/admin/platform-users
 * before /api/admin; /api/meter before /api/me, which it starts with).
 * Unmatched paths fall back to "Meta & docs".
 */
const PATH_TAG_PREFIXES: ReadonlyArray<readonly [string, string]> = [
  ["/api/market-data", "Market data & screens"],
  ["/api/market/", "Market data & screens"],
  ["/api/reports", "Market data & screens"],
  ["/api/opportunity-hunt/", "Market data & screens"],
  ["/api/retrieval", "Market data & screens"],
  ["/api/schedule", "Schedules, jobs & runs"],
  ["/api/jobs", "Schedules, jobs & runs"],
  ["/api/chains", "Schedules, jobs & runs"],
  ["/api/traces", "Schedules, jobs & runs"],
  ["/api/retention", "Schedules, jobs & runs"],
  ["/api/iaaa", "Access & identity"],
  ["/api/governance", "Access & identity"],
  ["/auth", "Auth & public"],
  ["/login", "Auth & public"],
  ["/api/public", "Auth & public"],
  ["/.well-known", "Auth & public"],
  ["/api/payments", "Commercial, billing & payments"],
  ["/api/premium", "Commercial, billing & payments"],
  ["/api/revenue", "Commercial, billing & payments"],
  ["/api/referrals", "Commercial, billing & payments"],
  ["/api/ads", "Commercial, billing & payments"],
  ["/api/external-ads", "Commercial, billing & payments"],
  ["/api/categories", "Commercial, billing & payments"],
  [catalogFamilyPrefix("tenants"), "Commercial, billing & payments"],
  [catalogFamilyPrefix("channelRead"), "Commercial, billing & payments"],
  [catalogFamilyPrefix("accountSelf"), "Commercial, billing & payments"],
  [catalogFamilyPrefix("onboardingState"), "Commercial, billing & payments"],
  [catalogFamilyPrefix("userMe"), "Commercial, billing & payments"],
  ["/api/etrade", "Trading & brokerage"],
  ["/api/trading", "Trading & brokerage"],
  ["/api/options", "Trading & brokerage"],
  ["/trade", "Trading & brokerage"],
  ["/voice/trade", "Trading & brokerage"],
  ["/mcp", "MCP, agents & chat"],
  ["/api/mcp", "MCP, agents & chat"],
  ["/a2a", "MCP, agents & chat"],
  ["/agents", "MCP, agents & chat"],
  ["/api/agents", "MCP, agents & chat"],
  ["/api/nlq", "MCP, agents & chat"],
  ["/api/chat", "MCP, agents & chat"],
  ["/nlq", "MCP, agents & chat"],
  ["/api/saga", "Saga"],
  ["/api/meter", "Saga"],
  ["/api/social", "Messaging & social"],
  ["/slack", "Messaging & social"],
  ["/api/privacy", "Privacy, user & personal"],
  ["/api/user", "Privacy, user & personal"],
  ["/api/me", "Privacy, user & personal"],
  ["/api/features", "Privacy, user & personal"],
  ["/api/memory", "Privacy, user & personal"],
  ["/api/qa", "Privacy, user & personal"],
  ["/api/telemetry", "Observability & ops"],
  ["/api/audit", "Observability & ops"],
  ["/api/admin", "Observability & ops"],
  ["/api/products", "Observability & ops"],
  ["/api/schema", "Observability & ops"],
  ["/api/browser", "Observability & ops"],
  ["/api/api-keys", "Observability & ops"],
  ["/health", "Meta & docs"],
  ["/openapi.json", "Meta & docs"],
  ["/api/docs", "Meta & docs"],
  ["/clear", "Meta & docs"],
  ["/checkout/sandbox", "Meta & docs"],
];

/** The API family tag for a spec path (issue #6801). */
export function tagForApiPath(path: string): string {
  for (const [prefix, tag] of PATH_TAG_PREFIXES) {
    if (path.startsWith(prefix)) return tag;
  }
  return "Meta & docs";
}

const HTTP_METHODS = ["get", "post", "put", "patch", "delete"] as const;

/**
 * The Scalar document for the platform-wide docs (#6801; #7706): the
 * platform document (getPlatformOpenApiDocument(), the designated
 * canonical spec) with a family tag added to every operation that
 * does not already carry one. Same paths, same schemas as
 * /api/v2/openapi.json — tags are the only addition. Dynamic import:
 * platformApp composes every domain module, and a static import here
 * would cycle through the Worker dispatch graph (app.ts precedent).
 */
export async function platformScalarDocument(): Promise<Record<string, unknown>> {
  const { getPlatformOpenApiDocument } = await import("./v2/platformApp");
  const spec = structuredClone(getPlatformOpenApiDocument()) as Record<string, unknown>;
  const paths = spec.paths as Record<string, Record<string, unknown>>;
  for (const [path, item] of Object.entries(paths)) {
    for (const m of HTTP_METHODS) {
      const op = item[m];
      if (op && typeof op === "object") {
        const record = op as Record<string, unknown>;
        if (!Array.isArray(record.tags)) {
          record.tags = [tagForApiPath(path)];
        }
      }
    }
  }
  return spec;
}

/**
 * The Scalar docs app (#6801; #7706): one mount rendering the
 * platform document inline. Built lazily on first request — the
 * document comes from platformApp via dynamic import (cycle-safe).
 */
let docsAppPromise: Promise<ReturnType<typeof createUnifiedOpenApiHono>> | null = null;
function getDocsApp() {
  docsAppPromise ??= platformScalarDocument().then((specContent) => {
    const app = createUnifiedOpenApiHono();
    mountUnifiedScalarDocs(app, {
      path: PLATFORM_DOCS_PATH,
      specContent,
      title: PLATFORM_SCALAR_TITLE,
    });
    return app;
  });
  return docsAppPromise;
}

/**
 * The Worker mount: claims GET /api/docs (wired in
 * src/server/routes/core.ts, after its session + method gate).
 * Returns null for any other path so the dispatch falls through.
 */
export async function handlePlatformDocsRoutes(
  request: Request,
  env: Env,
  path: string,
): Promise<Response | null> {
  if (path !== PLATFORM_DOCS_PATH) return null;
  return (await getDocsApp()).fetch(request, env);
}

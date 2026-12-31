/**
 * superseded-by: tests/supra/supraexp/component/rest-catalog-generated.generated.contract.small.i2.test.ts
 *
 * DEPRECATED — archived under #9170 (generator extraction,
 * solution 16.12 step 3). Successor consumed in the same PR;
 * zero callers both ways verified by grep. Frozen archive
 * copy — never imported, never built.
 * Evidence record (#9170): approver CTO-mbshr (code owner,
 * automatic proof default, AB gate off); observation: successor
 * suite titles and assertions preserved verbatim and green in
 * the same PR battery; zero callers both ways verified by grep
 * over src, tests, scripts and config before archiving; manual
 * census decreases in the same PR; rollback is revert of the
 * PR, restoring the flat manual file and removing the mirrored
 * generated suite; successor consumed by CI test selection from
 * the mirrored path; no runtime surface changes; live proof
 * owed because deploys are paused and merged is not live.
 *
 * @deprecated Superseded by tests/supra/supraexp/component/rest-catalog-generated.generated.contract.small.i2.test.ts.
 */
// @vitest-environment node
/**
 * Issue #7056 (G2) — the REST explorer catalogue is a generated view.
 *
 * REST_APIS_CATALOG (src/client/restEndpointsData.ts) is generated
 * from the platform OpenAPI document (#7706) joined with the
 * small presentation overlay (src/client/restEndpointOverlay.ts) by
 * src/client/restCatalogGenerator.ts — it is not a hand-written
 * source. This pin enforces the generation:
 * - the checked-in file equals the generator output (no drift);
 * - every entry resolves to a live spec operation (method + path);
 * - authRequired follows the catalog auth kind (single source);
 * - the entry set is exactly the 31 live explorer routes.
 *
 * Four explorer entries from the hand-written catalogue are NOT
 * carried forward — they name routes the Worker does not serve
 * (verified from the route tables, #7056 §15):
 * - GET /api/jobs (list) and GET /api/jobs/{jobId} (status): no
 *   Worker handler; unmatched /api/* 404s in the Worker.
 * - POST /api/options/strategy: no handler anywhere in src/.
 * - POST /api/environment: no handler matches the bare path (only
 *   /environment/switch and /broker/etrade/environment exist).
 *
 * One correction lands with the generation:
 * - /api/mcp requires auth (session cookie or cfk_ API key), not public.
 */
import { describe, it, expect, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class {} }));
vi.mock("agents/x402", () => ({ withX402: (c: any) => c }));
import { readFileSync } from "node:fs";
import { REST_APIS_CATALOG } from "../src/client/restEndpointsData";
import {
  generateRestCatalog,
  generateRestCatalogSource,
} from "../src/client/restCatalogGenerator";
import { REST_ENDPOINT_OVERLAY } from "../src/client/restEndpointOverlay";
import { getPlatformOpenApiDocument } from "../src/api/v2/platformApp";
import { API_ENDPOINT_CATALOG } from "../src/client/iaaaEndpointCatalog";

const EXPECTED_IDS = [
  "api_chat",
  "api_nlq",
  "api_schema_tables",
  "api_schema_query",
  "api_categories_get",
  "api_categories_post",
  "api_referrals_get",
  "api_referrals_post",
  "api_revenue_get",
  "api_external_ads_get",
  "api_external_ads_post",
  "api_payments_status",
  "api_payments_tx",
  "api_payments_create",
  "api_payments_confirm",
  "api_mcp_jsonrpc",
  "api_etrade_status",
  "api_etrade_screen",
  "api_etrade_quote",
  "api_etrade_preview_order",
  "api_etrade_execute_order",
  "api_etrade_positions",
  "api_etrade_orders",
  "api_market_data_quote",
  "api_market_data_fundamentals",
  "api_market_data_bars",
  "api_market_data_research",
  "api_market_data_snapshot",
  "api_market_data_compare",
  "api_market_data_providers",
  "api_nlq_webhook",
];

// Explorer entries retired with the hand-written catalogue: routes
// the Worker does not serve (see the header comment).
const STALE_IDS = ["api_async_jobs", "api_async_job_status", "api_environment", "api_options_strategy"];

function basePath(path: string): string {
  return path.split("?")[0];
}

function specOperations(): Map<string, Record<string, unknown>> {
  const spec = getPlatformOpenApiDocument() as unknown as {
    paths: Record<string, Record<string, unknown>>;
  };
  const out = new Map<string, Record<string, unknown>>();
  for (const [path, item] of Object.entries(spec.paths)) {
    for (const [method, op] of Object.entries(item)) {
      if (["get", "post", "delete", "put", "patch"].includes(method)) {
        out.set(`${method.toUpperCase()} ${path}`, op as Record<string, unknown>);
      }
    }
  }
  return out;
}

function catalogAuthFor(method: string, path: string): string | undefined {
  for (const entry of API_ENDPOINT_CATALOG) {
    const urls = [entry.path, ...entry.aliases];
    if (!urls.includes(path)) continue;
    const methods =
      entry.method === "GET"
        ? ["GET"]
        : entry.method === "POST"
          ? ["POST"]
          : entry.method === "DELETE"
            ? ["DELETE"]
            : entry.method === "GET|POST"
              ? ["GET", "POST"]
              : [];
    if (methods.includes(method)) return entry.auth;
  }
  return undefined;
}

describe("REST explorer catalogue generated from the spec (#7056)", () => {
  it("the checked-in catalogue equals the generator output (no drift)", () => {
    expect(REST_APIS_CATALOG).toEqual(generateRestCatalog());
    expect(readFileSync("src/client/restEndpointsData.ts", "utf8")).toBe(
      generateRestCatalogSource(),
    );
  });

  it("the catalogue holds exactly the 31 live explorer routes", () => {
    expect(REST_APIS_CATALOG.map((e) => e.id)).toEqual(EXPECTED_IDS);
    expect(REST_APIS_CATALOG.length).toBe(31);
    expect(REST_APIS_CATALOG[0].id).toBe("api_chat");
    for (const stale of STALE_IDS) {
      expect(
        REST_APIS_CATALOG.some((e) => e.id === stale),
        `stale entry ${stale} carried forward`,
      ).toBe(false);
    }
  });

  it("every overlay entry resolves to a live spec operation", () => {
    const ops = specOperations();
    expect(REST_ENDPOINT_OVERLAY.length).toBe(31);
    for (const overlay of REST_ENDPOINT_OVERLAY) {
      const [method, path] = overlay.route.split(" ");
      expect(ops.has(`${method} ${path}`), `overlay ${overlay.route} has no spec operation`).toBe(true);
    }
  });

  it("every derived entry resolves to a live spec operation", () => {
    const ops = specOperations();
    for (const entry of REST_APIS_CATALOG) {
      const key = `${entry.method} ${basePath(entry.path)}`;
      expect(ops.has(key), `derived entry ${key} has no spec operation`).toBe(true);
    }
  });

  it("authRequired follows the catalog auth kind", () => {
    for (const entry of REST_APIS_CATALOG) {
      const auth = catalogAuthFor(entry.method, basePath(entry.path));
      expect(auth, `no catalog entry for ${entry.method} ${entry.path}`).toBeDefined();
      const expected = auth !== "public" && auth !== "session-optional";
      expect(entry.authRequired, `${entry.id}: auth ${auth} should give authRequired=${expected}`).toBe(expected);
    }
  });

  it("the generation correction lands", () => {
    const mcp = REST_APIS_CATALOG.find((e) => e.id === "api_mcp_jsonrpc");
    expect(mcp?.authRequired).toBe(true);
    const webhook = REST_APIS_CATALOG.find((e) => e.id === "api_nlq_webhook");
    expect(webhook?.authRequired).toBe(true);
  });
});

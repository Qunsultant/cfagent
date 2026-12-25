// @vitest-environment node
/**
 * Issue #7706 — one OpenAPI spec / Scalar surface (SupraVia #7677).
 *
 * Designation (recorded on #7677): platform surfaces canonical
 * (/api/v2/openapi.json + /api/v2/docs from getPlatformOpenApiDocument());
 * legacy /openapi.json + /api/docs regenerated from the platform
 * document; /api/opportunity-hunt/docs redirects to the platform docs.
 * The bridge generator is archived out of src/ (archive/, lossless).
 *
 * Pin: the document served at the legacy surface is the platform
 * document (same path+method set), every legacy-only operation from
 * the 2026-12-13 census is registered or retired by name, and no
 * bridge generator remains in src/.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import { getPlatformOpenApiDocument } from "../src/api/v2/platformApp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HTTP_METHODS = ["get", "post", "put", "patch", "delete"] as const;

function operationSet(doc: Record<string, unknown>): Set<string> {
  const out = new Set<string>();
  const paths = (doc.paths ?? {}) as Record<string, Record<string, unknown>>;
  for (const [p, item] of Object.entries(paths)) {
    for (const m of HTTP_METHODS) {
      if (item[m] && typeof item[m] === "object") out.add(`${m.toUpperCase()} ${p}`);
    }
  }
  return out;
}

/** Legacy-only operations from the 2026-12-13 census, dispositioned. */
const REGISTERED = [
  // #7780: legacy api-keys renamed to canonical sec surface
  // (registered in doors/iaaaRoutes.ts); disposition holds there.
  "DELETE /api/v2/sec/api-keys/{id}",
  "DELETE /api/user/email-destination",
  "GET /api/ads/banner-config",
  "GET /api/etrade/accounts",
  "GET /api/etrade/orders",
  "GET /api/etrade/positions",
  "GET /api/etrade/quote",
  "GET /api/etrade/screen",
  "GET /api/etrade/status",
  "GET /api/market-data/bars",
  "GET /api/market-data/compare",
  "GET /api/market-data/fundamentals",
  "GET /api/market-data/providers",
  "GET /api/market-data/quote",
  "GET /api/market-data/research",
  "GET /api/market-data/snapshot",
  "GET /api/payments/status",
  "GET /api/payments/transactions",
  "GET /api/v2/screener/reports.csv",
  "GET /api/v2/screener/reports.pdf",
  "GET /api/v2/screener/reports.xlsx",
  "POST /api/ads/click",
  "POST /api/etrade/order/execute",
  "POST /api/etrade/order/preview",
  "POST /api/etrade/screen",
  "POST /api/external-ads/click",
  "POST /api/external-ads/impression",
  "POST /api/market-data/compare",
  "POST /api/meter/event",
  "POST /api/payments/confirm",
  "POST /api/payments/create",
  "POST /api/referrals/click",
  "POST /api/saga/journey-decision",
  "POST /api/telemetry/decisions/{id}/apply",
  "POST /api/telemetry/decisions/{id}/supersede",
  "POST /api/telemetry/decisions/{id}/expire",
  "POST /api/webhooks/{endpointId}",
] as const;

describe("one spec surface (#7706)", () => {
  it("registers every live legacy-only operation in the platform document", () => {
    const ops = operationSet(getPlatformOpenApiDocument());
    const missing = REGISTERED.filter((op) => !ops.has(op));
    expect(missing).toEqual([]);
  });

  it("declares the real auth schemes + same-origin server so Scalar Try-It can authenticate", () => {
    const doc = getPlatformOpenApiDocument() as Record<string, any>;
    expect(doc.servers).toEqual([
      { url: "/", description: "Same origin (local Docker / production Worker)" },
    ]);
    expect(doc.components.securitySchemes.cookieAuth).toMatchObject({
      type: "apiKey",
      in: "cookie",
      name: "session_id",
    });
    expect(doc.components.securitySchemes.bearerAuth).toMatchObject({
      type: "http",
      scheme: "bearer",
    });
    // No global security claim: public ops must not require auth.
    expect(doc.security).toBeUndefined();
  });

  it("legacy spec/docs surfaces retired outright (no bridge, no redirect)", () => {
    const core = readFileSync(path.join(ROOT, "src/server/routes/core.ts"), "utf8");
    expect(core).not.toContain('path === "/openapi.json"');
    expect(core).not.toContain('path === "/api/docs"');
    expect(existsSync(path.join(ROOT, "src/api/platformDocsApp.ts"))).toBe(false);
    expect(existsSync(path.join(ROOT, "archive/src/api/platformDocsApp.deprecated.ts"))).toBe(true);
    const hunt = readFileSync(path.join(ROOT, "src/api/huntHonoApp.ts"), "utf8");
    expect(hunt).not.toContain("opportunity-hunt/docs");
  });

  it("has no bridge spec generator in src/ (archived, lossless)", () => {
    expect(existsSync(path.join(ROOT, "src/security/openapiSpec.ts"))).toBe(false);
    expect(existsSync(path.join(ROOT, "src/supra/suprasec/doors/openapiSpec.ts"))).toBe(false);
    expect(
      existsSync(path.join(ROOT, "archive/src/supra/suprasec/doors/openapiSpec.deprecated.ts")),
    ).toBe(true);
  });

  it("no src module imports the bridge generator", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of require("node:fs").readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) {
          if (
            readFileSync(full, "utf8").includes("security/openapiSpec") ||
            readFileSync(full, "utf8").includes("doors/openapiSpec")
          )
            offenders.push(full);
        }
      }
    };
    walk(path.join(ROOT, "src"));
    expect(offenders).toEqual([]);
  });
});

// @vitest-environment node
/**
 * SupraVia Phase B batch 1, non-soc split (#7388, programme #7677):
 * 120 of the commercial family's 144 operations live in their
 * existing capability doors (SupraSku/Sub/Pay/Mkt/Rev/Sec),
 * categorized by owning capability, projection enforced at the door.
 * The SupraSoc slice (24) stays in the remainder route module until
 * CLO #8008 direct soc doors land — a second soc door definition
 * would duplicate that lane. Archive of the remainder rides the soc
 * slice with zero-importer proof. No bridges/fallbacks/aliases.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { z } from "@hono/zod-openapi";

vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import { getPlatformOpenApiDocument } from "../src/api/v2/platformApp";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  projectJsonResponse,
  registerBridgedDomainRoute,
} from "../src/api/v2/routes/domainBridge";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

/** Batch-1 capability doors: capability -> door file + catalogue tag. */
const DOORS = [
  ["SupraSku", "src/supra/suprasku/doors/commercialRoutes.ts"],
  ["SupraSub", "src/supra/suprasub/doors/commercialRoutes.ts"],
  ["SupraPay", "src/supra/suprapay/doors/commercialRoutes.ts"],
  ["SupraMkt", "src/supra/supramkt/doors/commercialRoutes.ts"],
  ["SupraRev", "src/supra/suprarev/doors/commercialRoutes.ts"],
  ["SupraSec", "src/supra/suprasec/doors/commercialRoutes.ts"],
] as const;

describe("SupraVia Phase B batch 1 (#7388)", () => {
  it("remainder route module registers ONLY the SupraSoc slice pending #8008", () => {
    const remainder = read("src/api/v2/routes/commercialRoutes.ts");
    expect(remainder).toContain("SOC_ROUTE_IDS");
    expect(remainder).toContain("#8008");
    // No moved slice's extra routes remain in the remainder.
    for (const gone of ["/api/categories", "/api/ads", "/api/revenue", "/api/payments/webhook", "/api/products/catalog"]) {
      expect(remainder, gone).not.toContain(`path: "${gone}"`);
    }
    expect(existsSync(path.join(ROOT, "src/supra/suprasoc/doors/commercialRoutes.ts"))).toBe(false);
  });

  it("each owning capability has its door file behind its barrel", () => {
    for (const [cap, file] of DOORS) {
      expect(existsSync(path.join(ROOT, file)), file).toBe(true);
      const barrel = read(file.replace(/doors\/commercialRoutes\.ts$/, "index.ts"));
      expect(barrel, cap).toContain("doors/commercialRoutes"); // SupraSec: named there, not re-exported (client-reachable barrel)
    }
  });

  it("catalogue categorizes the 120 moved batch-1 operations by owning capability; soc 24 remain", () => {
    const doc: any = getPlatformOpenApiDocument();
    const byTag = new Map<string, number>();
    let total = 0;
    for (const item of Object.values<any>(doc.paths ?? {})) {
      for (const m of ["get", "post", "put", "patch", "delete"]) {
        if (!item[m]) continue;
        total++;
        const tag = (item[m].tags ?? ["(none)"])[0];
        byTag.set(tag, (byTag.get(tag) ?? 0) + 1);
      }
    }
    expect(byTag.get("Commercial, billing & payments") ?? 0).toBe(24); // SupraSoc remainder pending #8008
    // Exact catalogue counts per owning capability. SupraSec also
    // carries its 5 pre-existing security-settings operations
    // (batch 4), so its tag total is 37 batch-1 + 5 = 42.
    const expected: Record<string, number> = {
      SupraSku: 27, SupraSub: 21, SupraPay: 24,
      SupraMkt: 10, SupraRev: 1, SupraSec: 42,
    };
    let batch1 = 0;
    for (const [cap] of DOORS) {
      expect(byTag.get(cap) ?? 0, cap).toBe(expected[cap]);
      batch1 += expected[cap];
    }
    expect(batch1 - 5).toBe(120);
  });

  it("projection strips undeclared fields, keeps declared ones", () => {
    const schema = z.object({ ok: z.boolean(), count: z.number() });
    expect(projectJsonResponse(schema, { ok: true, count: 2, secret: "x", extra: [1] })).toEqual({
      ok: true,
      count: 2,
    });
    // Declared field with a mismatched type is kept as-is (projection,
    // not validation): the handler's own semantics stay authoritative.
    expect(projectJsonResponse(schema, { ok: "yes", count: 2, secret: 1 })).toEqual({
      ok: "yes",
      count: 2,
    });
    // Non-object payloads pass through untouched.
    expect(projectJsonResponse(schema, "plain")).toBe("plain");
    expect(projectJsonResponse(schema, null)).toBeNull();
  });

  it("bridged door with projectResponse strips undeclared response fields", async () => {
    const app = createDomainOpenApiApp();
    registerBridgedDomainRoute(app, {
      method: "get",
      path: "/api/test-projection",
      tag: "SupraPay",
      summary: "projection probe",
      responseSchema: z.object({ ok: z.boolean(), amount: z.number() }),
      projectResponse: true,
      handler: async () =>
        new Response(JSON.stringify({ ok: true, amount: 5, internalNote: "strip me" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    });
    const res = await dispatchOpenApiDomainApp(
      app,
      new Request("https://example.test/api/test-projection"),
      {} as never,
    );
    expect(res?.status).toBe(200);
    expect(await res?.json()).toEqual({ ok: true, amount: 5 });
  });

  it("batch-1 extra-route response schemas carry no catchall", () => {
    const schemas = read("src/api/v2/domainSchemas.ts");
    const names = [
      "AdSaveResponseSchema", "AdsListResponseSchema", "CategoriesListResponseSchema",
      "CategorySaveResponseSchema", "ExternalAdSaveResponseSchema", "ExternalAdsListResponseSchema",
      "PaymentWebhookResponseSchema", "PaymentWorkflowStatusResponseSchema",
      "ProductCatalogResponseSchema", "ReferralCreateResponseSchema", "ReferralsListResponseSchema",
      "RevenueSummaryResponseSchema", "AdsBannerConfigResponseSchema", "ClickBeaconResponseSchema",
      "PaymentConfirmResponseSchema", "PaymentCreateResponseSchema", "PaymentsStatusResponseSchema",
      "PaymentsTransactionsResponseSchema",
    ];
    for (const name of names) {
      const block = schemas.match(new RegExp(`export const ${name} = ([\\s\\S]*?);\\n`))?.[1] ?? "";
      expect(block, name).not.toContain("catchall");
    }
  });
});

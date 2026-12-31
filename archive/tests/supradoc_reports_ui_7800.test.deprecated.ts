// @deprecated superseded-by: tests/supradoc_reports_ui_7800.test.ts (superseded delta from #8072 preserved path-mirrored zero-live, #7793)
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { existingRunPayload, generateFromExistingRun, generateSupraDocAsset, listExistingRuns, listSupraDocAssets, operationSchemas, rowSchemaOf, serveSupraDocAsset } from "@supra/exp";

const surface = readFileSync("src/supra/supraexp/hubs/exphub/supradoc/SupraDocReportsSurface.tsx", "utf8");

describe("SupraDoc reports UI (#7800) — SupraExp composed model", () => {
  it("schema-generated: derives form/table from published operation schema, no hardcoded lists", () => {
    expect(surface).toContain("GeneratedFormSection");
    expect(surface).toContain("GeneratedTableSection");
    expect(surface).toContain("/api/v2/openapi.json");
    expect(surface).not.toMatch(/SUPRADOC_UI_(TYPES|FORMATS)/);
    expect(surface).not.toContain("@fluentui");
    expect(surface).not.toContain("@rjsf");
  });
  it("operationSchemas + rowSchemaOf derive from a coded-result union response", () => {
    const json = (schema: unknown) => ({ content: { "application/json": { schema } } });
    const doc = { paths: {
      "/api/v2/supradoc/generate": { post: { requestBody: json({ type: "object", properties: { type: { type: "string" } } }), responses: {} } },
      "/api/v2/supradoc/assets": { get: { responses: { "200": json({ anyOf: [
        { type: "object", properties: { assets: { type: "array", items: { type: "object", properties: { fileName: { type: "string" } } } } } },
        { type: "object", properties: { ok: { const: false } } },
      ] }) } } },
    } };
    expect(operationSchemas(doc, "/api/v2/supradoc/generate", "post").request?.properties).toHaveProperty("type");
    const list = operationSchemas(doc, "/api/v2/supradoc/assets", "get").response;
    expect(rowSchemaOf(list, "assets")?.properties).toHaveProperty("fileName");
  });
  it("registered in nav-config deepLinkSurfaces (reports-panel supradoc sub-tab)", () => {
    const nav = JSON.parse(readFileSync("src/supra/supraexp/config/nav-config.json", "utf8"));
    const entry = nav.deepLinkSurfaces.find((s: { surface: string }) => s.surface === "reports-panel");
    expect(entry.values).toContain("supradoc");
    expect(entry.audience).toBe("consumer");
  });
  it("existing-data picker: runs from the one Runs read, payload passes recorded data through", async () => {
    expect(surface).toContain("bindCatalogueEnum");
    expect(surface).toContain("/api/runs");
    const calls: string[] = [];
    const fetchFn = vi.fn(async (url: string, init?: { body?: string }) => {
      calls.push(url);
      return { ok: true, status: 200, json: async () =>
        url === "/api/runs" ? { runs: [{ id: "1", runId: "r1", title: "Scan", kind: "options_scanner", summary: "s" }] }
        : url.startsWith("/api/runs/details") ? { contracts: [{ symbol: "AAPL" }] }
        : { ok: true, key: "k", echo: JSON.parse(init?.body ?? "{}") } };
    }) as never;
    const runs = await listExistingRuns(fetchFn);
    expect(runs).toHaveLength(1);
    expect(existingRunPayload(runs[0], { contracts: [] }).type).toBe("options");
    await generateFromExistingRun(runs[0], fetchFn);
    expect(calls).toEqual(["/api/runs", "/api/runs/details?id=1", "/api/v2/supradoc/generate"]);
  });
  it("list/generate/serve call the one V2 gateway; coded failure surfaces", async () => {
    const fetchFn = vi.fn(async (url: string) => ({
      ok: true, status: 200,
      json: async () => url.endsWith("/assets") ? { ok: true, assets: [{ key: "k1", fileName: "a.pdf", storedAt: "t" }] }
        : url.includes("/assets/") ? { ok: true, fileName: "a.pdf", base64: "AA==" } : { ok: true, key: "k1" },
    })) as never;
    expect(await listSupraDocAssets(fetchFn)).toHaveLength(1);
    await generateSupraDocAsset({ type: "screener", data: { opportunities: [] } }, fetchFn);
    expect((await serveSupraDocAsset("k 1", fetchFn)).fileName).toBe("a.pdf");
    const fail = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: false, code: "SUPRADOC_ASSET_NOT_FOUND" }) })) as never;
    await expect(serveSupraDocAsset("x", fail)).rejects.toThrow("SUPRADOC_ASSET_NOT_FOUND");
  });
});

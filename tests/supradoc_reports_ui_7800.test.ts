import { describe, expect, it, vi } from "vitest";
import { SUPRADOC_FORMAT_LIST, SUPRADOC_TYPES } from "../src/supra/supradoc/doors/schema";
import { SUPRADOC_UI_FORMATS, SUPRADOC_UI_TYPES, generateSupraDocAsset, listSupraDocAssets, serveSupraDocAsset } from "../src/supra/supraexp/hubs/exphub/supradoc/SupraDocReportsSurface";

describe("SupraDoc reports UI (#7800)", () => {
  it("options derive from the door schema (SW-23 invariant)", () => {
    expect([...SUPRADOC_UI_TYPES]).toEqual([...SUPRADOC_TYPES]);
    expect([...SUPRADOC_UI_FORMATS]).toEqual([...SUPRADOC_FORMAT_LIST]);
  });
  it("list/generate/serve call the one V2 door", async () => {
    const fetchFn = vi.fn(async (url: string) => ({
      ok: true, status: 200,
      json: async () => url.endsWith("/assets") ? { ok: true, assets: [{ key: "k1", fileName: "a.pdf", storedAt: "t" }] }
        : url.includes("/assets/") ? { ok: true, fileName: "a.pdf", base64: "AA==" } : { ok: true, key: "k1" },
    })) as never;
    expect(await listSupraDocAssets(fetchFn)).toHaveLength(1);
    await generateSupraDocAsset({ type: "screener", data: { opportunities: [] }, formats: ["pdf"] }, fetchFn);
    expect((await serveSupraDocAsset("k 1", fetchFn)).fileName).toBe("a.pdf");
    const urls = (fetchFn as never as { mock: { calls: unknown[][] } }).mock.calls.map((c) => c[0]);
    expect(urls).toEqual(["/api/v2/supradoc/assets", "/api/v2/supradoc/generate", "/api/v2/supradoc/assets/k%201"]);
  });
  it("coded door failure surfaces, never fake success", async () => {
    const fetchFn = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: false, error: "SUPRADOC_ASSET_NOT_FOUND" }) })) as never;
    await expect(serveSupraDocAsset("x", fetchFn)).rejects.toThrow("SUPRADOC_ASSET_NOT_FOUND");
  });
});

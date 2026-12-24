import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  supraDocHttpStatus,
  SUPRADOC_ERROR_HTTP,
  SupraDocFailure,
  SupraDocGenerateResponse,
  SupraDocListResponse,
  SupraDocGetResponse,
} from "../src/supra/supradoc/doors/schema";

describe("SupraDoc V2 door conformance (one core, one schema, coded errors)", () => {
  it("coded failures never map to HTTP 200; unknown codes fail closed 500", () => {
    for (const [code, status] of Object.entries(SUPRADOC_ERROR_HTTP)) {
      expect(supraDocHttpStatus({ ok: false, code })).toBe(status);
      expect(status).not.toBe(200);
    }
    expect(supraDocHttpStatus({ ok: false, code: "SUPRADOC_ASSET_NOT_FOUND" })).toBe(404);
    expect(supraDocHttpStatus({ ok: false, code: "SUPRADOC_GENERATION_FAILED" })).toBe(500);
    expect(supraDocHttpStatus({ ok: false, code: "SUPRADOC_SCHEDULE_NOT_LANDED" })).toBe(501);
    expect(supraDocHttpStatus({ ok: false, code: "SOMETHING_NEW" })).toBe(500);
    expect(supraDocHttpStatus({ ok: true })).toBe(200);
  });

  it("response contracts live in the one schema home and parse door outcomes", () => {
    expect(SupraDocFailure.parse({ ok: false, code: "SUPRADOC_ASSET_NOT_FOUND", error: "x" }).code)
      .toBe("SUPRADOC_ASSET_NOT_FOUND");
    expect(SupraDocGenerateResponse.parse({ ok: true, key: "k", fileName: "f.pdf" }).ok).toBe(true);
    expect(SupraDocListResponse.parse({ ok: true, assets: [] }).ok).toBe(true);
    expect(SupraDocGetResponse.parse({ ok: true, fileName: "f", byteLength: 1, base64: "AA==" }).ok).toBe(true);
  });

  it("V2 route is transport-only: no local response schemas, status via shared map", () => {
    const route = readFileSync("src/supra/supradoc/doors/v2Routes.ts", "utf8");
    expect(route).not.toMatch(/const SupraDoc\w+ = z\.object/);
    expect(route).toContain("supraDocHttpStatus");
    expect(route).not.toMatch(/,\s*200\)/);
    expect(route).not.toContain('"unauthenticated"');
    expect(route).not.toContain('"invalid_json"');
  });
});

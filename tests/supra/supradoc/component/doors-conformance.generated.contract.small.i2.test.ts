// Generated mirrored contract (#8866): retired from flat manual
// tests/supradoc_doors_conformance_7153.test.ts, titles preserved.
import { describe, expect, it } from "vitest";
import { supraDocMcpDoor, supraDocV2Door, SUPRADOC_OPERATIONS } from "../../../../src/supra/supradoc/doors/index";
import { GENERATED_REPORT_MAX_BODY_CHARS } from "../../../../src/supra/supradoc/core/generateJobs";
import reportStorageConfig from "../../../../config/report-storage.json";
describe("SupraDoc doors conformance (#7153)", () => {
  it("V2 API and MCP doors expose identical operations from one schema", () => {
    expect(supraDocV2Door.operations).toEqual(supraDocMcpDoor.operations);
    expect(supraDocV2Door.operations).toEqual(Object.keys(SUPRADOC_OPERATIONS));
  });
  it("schema rejects malformed input on both doors", async () => {
    await expect(supraDocV2Door.dispatch({} as never, "u", "get_report_asset", {})).resolves.toMatchObject({ ok: false, code: "SUPRADOC_INPUT_INVALID" });
    await expect(supraDocMcpDoor.dispatch({} as never, "u", "get_report_asset", {})).resolves.toMatchObject({ ok: false, code: "SUPRADOC_INPUT_INVALID" });
  });
});

describe("generated report body bound externalized (#9096)", () => {
  it("derives from config/report-storage.json, no hardcoded limit", () => {
    expect(GENERATED_REPORT_MAX_BODY_CHARS).toBe(
      reportStorageConfig.generatedReportMaxBodyChars,
    );
  });
});

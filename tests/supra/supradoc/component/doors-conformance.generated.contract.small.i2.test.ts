// Generated mirrored contract (#8866): retired from flat manual
// tests/supradoc_doors_conformance_7153.test.ts, titles preserved.
import { describe, expect, it } from "vitest";
import {
  supraDocMcpDoor,
  supraDocV2Door,
  SUPRADOC_OPERATIONS,
} from "../../../../src/supra/supradoc/doors/index";
describe("SupraDoc doors conformance (#7153)", () => {
  it("V2 API and MCP doors expose identical operations from one schema", () => {
    expect(supraDocV2Door.operations).toEqual(supraDocMcpDoor.operations);
    expect(supraDocV2Door.operations).toEqual(Object.keys(SUPRADOC_OPERATIONS));
  });
  it("schema rejects malformed input on both doors", async () => {
    await expect(
      supraDocV2Door.dispatch({} as never, "u", "get_report_asset", {}),
    ).resolves.toMatchObject({ ok: false, code: "SUPRADOC_INPUT_INVALID" });
    await expect(
      supraDocMcpDoor.dispatch({} as never, "u", "get_report_asset", {}),
    ).resolves.toMatchObject({ ok: false, code: "SUPRADOC_INPUT_INVALID" });
  });
});

// Capability residency (#7665): supradoc consumers resolve privacy,
// observability and breaker code from the new SupraPri/SupraObs/
// SupraBrk homes, never the archived pre-home locations.
import { readFileSync as readResidencyFile7665 } from "node:fs";
import {
  describe as describeResidency7665,
  expect as expectResidency7665,
  it as itResidency7665,
} from "vitest";

describeResidency7665("supradoc capability residency (#7665)", () => {
  itResidency7665("consumers import from the new capability homes", () => {
    const consumers = [
      "src/supra/supradoc/adapters/d1CanonicalReportStoreAdapter.ts",
      "src/supra/supradoc/adapters/discoveryReportPublish.ts",
      "src/supra/supradoc/adapters/parentScreenReportStore.ts",
      "src/supra/supradoc/adapters/reportAiSearchIndex.ts",
      "src/supra/supradoc/adapters/reportBlobStore.ts",
      "src/supra/supradoc/adapters/reportBodyStore.ts",
      "src/supra/supradoc/adapters/reportSemanticIndex.ts",
      "src/supra/supradoc/core/generateJobs.ts",
      "src/supra/supradoc/core/renderers/goalScreenReports.ts",
      "src/supra/supradoc/core/reportPipeline.ts",
      "src/supra/supradoc/core/stockArtifacts.ts",
      "src/supra/supradoc/doors/mcpTools.ts",
    ];
    expectResidency7665(consumers.length).toBeGreaterThan(0);
    for (const file of consumers) {
      const text = readResidencyFile7665(file, "utf8");
      expectResidency7665(
        /supra(obs|pri|brk)\//.test(text) || /@supra\/(obs|pri|brk)/.test(text),
        file,
      ).toBe(true);
      expectResidency7665(text.includes("src/observability/"), file).toBe(false);
      expectResidency7665(text.includes("src/telemetry/"), file).toBe(false);
      expectResidency7665(text.includes("src/privacy/"), file).toBe(false);
      expectResidency7665(text.includes("src/breakers/"), file).toBe(false);
    }
  });
});

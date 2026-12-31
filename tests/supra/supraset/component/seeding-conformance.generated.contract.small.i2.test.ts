/**
 * Generated mirrored suite (#7827 seeding conformance, check (r)):
 * seeding assertion derived from the generated seed index, plus
 * flat manual test tests/supraflo_config_directory_6899.test.ts retired into this home
 * title-preserved on generated equivalence.
 */
import { describe, expect, it } from "vitest";
import { existsSync as existsSync7827, existsSync, readFileSync, readdirSync } from "node:fs";
import { SEED_INDEX as SEED_INDEX_7827 } from "../../../../src/supra/suprareg/seeding/seedIndex.generated";
import { join } from "node:path";

// #7412 moved the feed config files out of SupraFlo's config directory
// into the feed capability home (src/supra/supratap/feed/config/); they are
// no longer SupraFlo config and are pinned by tests/feed_registry_move_7412.test.ts.
// #7627 moved pipelinePolicy.ts + quotaPolicy.ts into the SupraSet home
// (src/supra/supraset/core/); pinned by tests/supraset_foundation_7627.test.ts.
const SUPRAFLO_CONFIG_FILES = ["jobPipelineConfig.ts", "screenerExecutionMode.ts"];

describe("SupraFlo config directory singularity (#6899, evacuated #8208)", () => {
  it("capability config files live only in src/supra/supraflo/core; config/ gone (#8208)", () => {
    expect(existsSync("src/supra/supraflo/config")).toBe(false);
    for (const file of SUPRAFLO_CONFIG_FILES) {
      expect(existsSync(join("src/supra/supraflo/core", file)), file).toBe(true);
      expect(existsSync(join("src/services", file)), file).toBe(false);
      expect(existsSync(join("src/config", file)), file).toBe(false);
      expect(existsSync(join("src/config/supraflo", file)), file).toBe(false);
    }
  });

  it("no source file imports the retired config locations", () => {
    const retired = [
      "services/pipelinePolicy",
      "services/jobPipelineConfig",
      "services/feedJobTimeouts",
      "services/feedJobResidency",
      '../config/screenerExecutionMode"',
      '../../config/screenerExecutionMode"',
      "config/supraflo/",
      "supraflo/config/jobPipeline",
      "supraflo/config/screenerExecutionMode",
      "supraflo/config/stepExecutionPolicy",
      "supraflo/config/paymentStepPolicy",
      "src/supraflo/config/",
    ];
    const scan = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory()
          ? scan(join(dir, e.name))
          : e.name.endsWith(".ts")
            ? [join(dir, e.name)]
            : [],
      );
    for (const file of [...scan("src"), ...scan("tests")]) {
      if (file.endsWith("supraflo_config_directory_6899.test.ts")) continue;
      if (file.endsWith("seeding-conformance.generated.contract.small.i2.test.ts")) continue; // this suite names the retired needles
      if (file.endsWith("supraflo_home_rest_7948.test.ts")) continue; // census names old paths to assert absence
      const text = readFileSync(file, "utf8");
      for (const needle of retired) expect(text.includes(needle), `${file}: ${needle}`).toBe(false);
    }
  });
});

describe("supraset seeding conformance (#7827)", () => {
  it("exactly one generated seed-index entry, path exists", () => {
    const entries = SEED_INDEX_7827.filter((e) => e.owner === "supraset");
    expect(entries).toHaveLength(1);
    expect(existsSync7827(entries[0].path)).toBe(true);
  });
});

describe("supraset catalogue projection naming (#8769)", () => {
  it("canonical target names derive api_set_/mcp_set_ from slug+operation", async () => {
    const { projectOperation } =
      await import("../../../../src/supra/suprareg/catalogue/operations");
    const op = projectOperation({
      capability: "supraset",
      slug: "set",
      operation: "probe_read",
      scope: "mcp:read",
      method: "get",
      path: "/api/v2/set/probe",
      description: "probe",
      source: "supraset/doorCatalogue.ts:probe",
    });
    expect(op.canonicalApiName).toBe("api_set_probe_read");
    expect(op.canonicalMcpName).toBe("mcp_set_probe_read");
    expect(op.apiName).toBe(op.canonicalApiName);
    expect(op.mcpName).toBe(op.canonicalMcpName);
  });
});

describe("SupraSet operation declarations cover all door operations (#9080)", () => {
  it("declarations derive from SUPRASET_ALL_DOOR_OPERATIONS, not the subset", () => {
    const src = readFileSync("src/supra/supraset/doorCatalogue.ts", "utf8");
    expect(src).toContain("SUPRASET_ALL_DOOR_OPERATIONS.map");
  });
});

// Capability residency (#7665): supraset consumers resolve privacy,
// observability and breaker code from the new SupraPri/SupraObs/
// SupraBrk homes, never the archived pre-home locations.
import { readFileSync as readResidencyFile7665 } from "node:fs";
import {
  describe as describeResidency7665,
  expect as expectResidency7665,
  it as itResidency7665,
} from "vitest";

describeResidency7665("supraset capability residency (#7665)", () => {
  itResidency7665("consumers import from the new capability homes", () => {
    const consumers = [
      "src/supra/supraset/core/pipelinePolicy.ts",
      "src/supra/supraset/core/quotaPolicy.ts",
      "src/supra/supraset/core/researchConfig/researchConfigDoor.ts",
      "src/supra/supraset/core/settings/settingsPort.ts",
      "src/supra/supraset/core/webhook/settingsWebhook.ts",
      "src/supra/supraset/service/settingsService.ts",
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

/**
 * #7504 — SupraFlo async jobs: estate home, barrel/alias, API + MCP
 * surfaces share one zod schema. Source-shape pins (CI-verified;
 * connector route, no local execution).
 */
import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import {
  SUPRAFLO_ASYNC_JOB_OPERATIONS,
  SUPRAFLO_REGISTRY_ENTRY,
  SUPRAQUE_REGISTRY_ENTRY,
  SUPRAREC_REGISTRY_ENTRY,
  SupraFloAsyncJobsCatalogueSchema,
  supraFloAsyncJobsCatalogue,
} from "../src/supra/supraflo/asyncJobCatalogue";

describe("supraflo async jobs (#7504)", () => {
  it("catalogue parses against the one schema, both surfaces", () => {
    const cat = supraFloAsyncJobsCatalogue();
    expect(SupraFloAsyncJobsCatalogueSchema.parse(cat)).toEqual(cat);
    expect(cat.surfaces).toEqual(["api", "mcp"]);
    expect(cat.operationCount).toBe(SUPRAFLO_ASYNC_JOB_OPERATIONS.length);
    expect(cat.operationCount).toBeGreaterThan(5);
  });
  it("registry entries name alias + barrel module", () => {
    expect(SUPRAFLO_REGISTRY_ENTRY.alias).toBe("@supra/flo");
    expect(SUPRAFLO_REGISTRY_ENTRY.module).toBe("src/supra/supraflo/index.ts");
    expect(SUPRAQUE_REGISTRY_ENTRY.name).toBe("supraque");
    expect(SUPRAREC_REGISTRY_ENTRY.name).toBe("suprarec");
  });
  it("old agent-folder estate file is gone, orchestrator uses barrel", () => {
    expect(existsSync("src/agents/orchestrator/asyncJobs.ts")).toBe(false);
    const orch = readFileSync("src/agents/orchestrator.ts", "utf8");
    expect(orch).toContain('from "../supra/supraflo/index"');
    expect(orch).not.toContain("orchestrator/asyncJobs");
  });
  it("both surfaces registered", () => {
    expect(readFileSync("src/api/v2/app.ts", "utf8")).toContain("registerV2SupraFloRoutes(app)");
    expect(readFileSync("src/mcps/v2/server.ts", "utf8")).toContain('"flo_async_jobs_catalogue"');
  });
});

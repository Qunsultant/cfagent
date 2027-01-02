/**
 * Generated mirrored suite (#7665 residency, check (r)): flat manual test
 * tests/supravia_door_7469.test.ts retired into this mirrored generated home title-preserved.
 */
/**
 * #7469 — SupraVia door: dispatch home, barrel/alias, API + MCP
 * surfaces share one zod schema. Source-shape pins (CI-verified;
 * connector route, no local execution).
 */
import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import {
  SUPRAVIA_DISPATCH_GROUPS,
  SUPRAVIA_REGISTRY_ENTRY,
  SupraViaGatewayCatalogueSchema,
  supraViaGatewayCatalogue,
} from "@supra/via";

describe("supravia door (#7469)", () => {
  it("catalogue parses against the one schema, both surfaces", () => {
    const cat = supraViaGatewayCatalogue();
    expect(SupraViaGatewayCatalogueSchema.parse(cat)).toEqual(cat);
    expect(cat.surfaces).toEqual(["api", "mcp"]);
    expect(cat.dispatchGroupCount).toBe(SUPRAVIA_DISPATCH_GROUPS.length);
    expect(cat.dispatchGroupCount).toBeGreaterThan(40);
  });
  it("registry entry names alias + barrel module", () => {
    expect(SUPRAVIA_REGISTRY_ENTRY.alias).toBe("@supra/via");
    expect(SUPRAVIA_REGISTRY_ENTRY.module).toBe("src/supra/supravia/index.ts");
  });
  it("old agent-folder dispatch files are gone, orchestrator uses alias", () => {
    expect(existsSync("src/agents/orchestrator/routeRequest.ts")).toBe(false);
    expect(existsSync("src/agents/orchestrator/httpEntry.ts")).toBe(false);
    const orch = readFileSync("src/supra/supravia/adapters/orchestratorWorkerHost.ts", "utf8");
    // Host lives in the SupraVia home now: dispatch is the sibling
    // routeDispatch module, never the archived doorCatalogue.
    expect(orch).toContain('from "../routeDispatch"');
    expect(orch).not.toContain("doorCatalogue");
    expect(orch).not.toContain("orchestrator/routeRequest");
  });
  it("dispatch groups derive from handler refs in call order; doorCatalogue archived (#7829)", () => {
    const dispatch = readFileSync("src/supra/supravia/routeDispatch.ts", "utf8");
    const calls = [...dispatch.matchAll(/await (handle\w+)\(/g)].map((m) => m[1]);
    expect([...SUPRAVIA_DISPATCH_GROUPS]).toEqual(calls);
    expect(existsSync("src/supra/supravia/doorCatalogue.ts")).toBe(false);
    expect(existsSync("archive/src/supra/supravia/doorCatalogue.deprecated.ts")).toBe(true);
  });
  it("both surfaces registered", () => {
    expect(readFileSync("src/api/v2/app.ts", "utf8")).toContain("registerV2SupraViaRoutes(app)");
    expect(readFileSync("src/mcps/v2/server.ts", "utf8")).toContain('"via_door_catalogue"');
  });
});

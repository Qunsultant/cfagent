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
  SupraViaDoorCatalogueSchema,
  supraViaDoorCatalogue,
} from "../src/supra/supravia/doorCatalogue";

describe("supravia door (#7469)", () => {
  it("catalogue parses against the one schema, both surfaces", () => {
    const cat = supraViaDoorCatalogue();
    expect(SupraViaDoorCatalogueSchema.parse(cat)).toEqual(cat);
    expect(cat.surfaces).toEqual(["api", "mcp"]);
    expect(cat.dispatchGroupCount).toBe(SUPRAVIA_DISPATCH_GROUPS.length);
    expect(cat.dispatchGroupCount).toBeGreaterThan(40);
  });
  it("registry entry names alias + barrel module", () => {
    expect(SUPRAVIA_REGISTRY_ENTRY.alias).toBe("../src/supra/supravia/doorCatalogue");
    expect(SUPRAVIA_REGISTRY_ENTRY.module).toBe("src/supra/supravia/index.ts");
  });
  it("old agent-folder dispatch files are gone, orchestrator uses alias", () => {
    expect(existsSync("src/agents/orchestrator/routeRequest.ts")).toBe(false);
    expect(existsSync("src/agents/orchestrator/httpEntry.ts")).toBe(false);
    const orch = readFileSync("src/agents/orchestrator.ts", "utf8");
    expect(orch).toContain('from "../src/supra/supravia/doorCatalogue"');
    expect(orch).not.toContain("orchestrator/routeRequest");
  });
  it("both surfaces registered", () => {
    expect(readFileSync("src/api/v2/app.ts", "utf8")).toContain("registerV2SupraViaRoutes(app)");
    expect(readFileSync("src/mcps/v2/server.ts", "utf8")).toContain('"via_door_catalogue"');
  });
});

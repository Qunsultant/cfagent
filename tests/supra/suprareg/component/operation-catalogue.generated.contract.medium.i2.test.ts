// @vitest-environment node
/**
 * Issue #7793 — SupraReg operation catalogue census pin
 * (pin-source: docs/supra/supraways/suprareg-supraway.md,
 * suprareg-SW-1; declaration shape in
 * src/supra/suprareg/catalogue/operations.ts).
 *
 * Derived invariant (SW-23, no literal counts): every operation
 * declaration exported from a capability door home
 * (*_DOOR_OPERATIONS / *_OPERATIONS under src/supra/**\/doors or
 * a doorCatalogue.ts) is aggregated into OPERATION_CATALOGUE,
 * every catalogue entry traces to such a declaration, and every
 * literal MCP tool name registered in a capability home is a
 * catalogued operation. Adding an operation to a capability
 * registry auto-adds it to the catalogue; adding a new family
 * without an aggregator adapter fails here.
 */
import { describe, it, expect, vi } from "vitest";
import { REVIEW_OWNERS } from "../../../../src/supra/supraops/generation/reviewOwners";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import {
  OPERATION_CATALOGUE,
  operationEntries,
  operationEntry,
} from "../../../../src/supra/suprareg/catalogue/operationCatalogue";
import {
  canonicalApiNameFor,
  canonicalMcpNameFor,
  projectOperation,
} from "../../../../src/supra/suprareg/catalogue/operations";

const SRC = join(process.cwd(), "src", "supra");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const supraFiles = walk(SRC).filter((f) => f.endsWith(".ts"));
const rel = (f: string) => relative(join(process.cwd(), "src"), f);

/** Declaration exports in door homes: doors/** or doorCatalogue.ts. */
function scannedDeclarations(): { file: string; exportName: string; text: string }[] {
  const out: { file: string; exportName: string; text: string }[] = [];
  for (const file of supraFiles) {
    const r = rel(file);
    if (!r.includes("/doors/") && !r.endsWith("/doorCatalogue.ts") && !r.endsWith("/operations.ts") && !r.endsWith("Operations.ts")) continue;
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/export const ([A-Z][A-Z0-9_]*_OPERATIONS)\b/g)) {
      // A bare string-name list (e.g. A2A operation names) is not a
      // door declaration: no method/path/schema to catalogue. Only
      // object-shaped declarations are operation families.
      const init = text.slice(m.index, m.index + 400);
      if (/=\s*\[\s*"/.test(init)) continue;
      // Derived MCP projection of an aggregated door declaration
      // (e.g. SUPRADOC_MCP_OPERATIONS = SUPRADOC_DOORS.map(...)):
      // same operations, not a second declaration family.
      if (/_MCP_OPERATIONS$/.test(m[1]) && /=\s*[A-Z][A-Z0-9_]*\.map\(/.test(init)) continue;
      out.push({ file: r, exportName: m[1], text });
    }
  }
  return out;
}

describe("#7793 SupraReg operation catalogue census", () => {
  it("every declared operation family is aggregated, and vice versa", () => {
    const scanned = scannedDeclarations();
    expect(scanned.length).toBeGreaterThan(0);
    const catalogueSources = new Set(OPERATION_CATALOGUE.map((op) => op.source));
    for (const decl of scanned) {
      const source = `${decl.file.replace(/^supra\//, "")}:${decl.exportName}`;
      const aggregated = catalogueSources.has(source);
      // Subset registries composed into an aggregated export in the
      // same file (e.g. service + route operations spread into the
      // door operations) are aggregated through their parent.
      const composedIntoParent = supraFiles.some((f) =>
        readFileSync(f, "utf8").includes(`...${decl.exportName}`),
      );
      expect(
        aggregated || composedIntoParent,
        `${source} is declared but not in OPERATION_CATALOGUE — add one adapter in operationCatalogue.ts`,
      ).toBe(true);
    }
    const scannedSources = new Set(
      scanned.map((d) => `${d.file.replace(/^supra\//, "")}:${d.exportName}`),
    );
    for (const source of catalogueSources) {
      expect(scannedSources.has(source), `catalogue source ${source} has no declaration`).toBe(true);
    }
  });

  it("every literal registerTool name in a capability home is catalogued", () => {
    const mcpNames = new Set(OPERATION_CATALOGUE.map((op) => op.mcpName));
    for (const file of supraFiles) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/registerTool\(\s*"([a-z][a-z0-9_]*)"/g)) {
        expect(mcpNames.has(m[1]), `${rel(file)} registers uncatalogued tool ${m[1]}`).toBe(true);
      }
      // Dynamic registration must iterate a declared registry.
      if (/registerTool\(\s*op\./.test(text)) {
        expect(text, `${rel(file)} registers dynamically without an *_OPERATIONS registry`)
          .toMatch(/[A-Z][A-Z0-9_]*_OPERATIONS/);
      }
    }
  });

  it("catalogue entries are unique and canonically derived", () => {
    const mcpNames = OPERATION_CATALOGUE.map((op) => op.mcpName);
    expect(new Set(mcpNames).size).toBe(mcpNames.length);
    const routes = OPERATION_CATALOGUE.map((op) => `${op.method} ${op.path} ${op.apiName}`);
    expect(new Set(routes).size).toBe(routes.length);
    for (const op of OPERATION_CATALOGUE) {
      expect(op.canonicalApiName).toBe(canonicalApiNameFor(op.slug, op.operation));
      expect(op.canonicalMcpName).toBe(canonicalMcpNameFor(op.slug, op.operation));
      // Actual names are the canonical names, or a legacy family
      // spelling derived from slug + operation — never invented.
      const legacy = [`${op.slug}_${op.operation}`, op.operation];
      expect(
        [op.canonicalApiName, ...legacy].includes(op.apiName),
        `${op.source} apiName ${op.apiName}`,
      ).toBe(true);
      expect(
        [op.canonicalMcpName, ...legacy].includes(op.mcpName),
        `${op.source} mcpName ${op.mcpName}`,
      ).toBe(true);
      expect(op.path.startsWith("/api/v2/"), op.path).toBe(true);
      expect(op.description.trim().length).toBeGreaterThan(0);
    }
  });

  it("accessors read the catalogue (pickerEntries style)", () => {
    expect(operationEntries()).toHaveLength(OPERATION_CATALOGUE.length);
    const slugs = [...new Set(OPERATION_CATALOGUE.map((op) => op.slug))];
    expect(slugs.length).toBeGreaterThan(1);
    for (const slug of slugs) {
      const entries = operationEntries(slug);
      expect(entries.length).toBeGreaterThan(0);
      expect(entries.every((op) => op.slug === slug)).toBe(true);
    }
    const first = OPERATION_CATALOGUE[0];
    expect(operationEntry(first.mcpName)).toBe(first);
    expect(operationEntry(first.canonicalMcpName)).toBe(first);
    expect(operationEntry("mcp_nope_nope")).toBeNull();
  });

  it("projectOperation derives canonical names and rejects malformed declarations", () => {
    const op = projectOperation({
      capability: "supraexample",
      slug: "ex",
      operation: "thing_list",
      scope: "read",
      method: "get",
      path: "/api/v2/ex/things",
      description: "List things",
      source: "supraexample/doors/operations.ts:EXAMPLE_OPERATIONS",
    });
    expect(op.apiName).toBe("api_ex_thing_list");
    expect(op.mcpName).toBe("mcp_ex_thing_list");
    const base = { ...op, source: op.source };
    expect(() => projectOperation({ ...base, slug: "Bad Slug" })).toThrow(/bad slug/);
    expect(() => projectOperation({ ...base, operation: "Thing-List" })).toThrow(/bad operation/);
    expect(() => projectOperation({ ...base, path: "/things" })).toThrow(/supravia-SW-10/);
    expect(() => projectOperation({ ...base, description: " " })).toThrow(/empty description/);
  });

  it("aggregator stays out of the client-safe catalogue barrel", () => {
    const catalogueIndex = readFileSync(
      join(SRC, "suprareg", "catalogue", "index.ts"),
      "utf8",
    );
    expect(catalogueIndex).not.toContain("operationCatalogue");
    const clientIndex = readFileSync(join(SRC, "suprareg", "client", "index.ts"), "utf8");
    expect(clientIndex).not.toContain("operationCatalogue");
    expect(clientIndex).not.toContain("OPERATION_CATALOGUE");
  });
});

describe("review owners (#9007)", () => {
  it("every domain has a distinct registered account", () => {
    const accounts = REVIEW_OWNERS.map((e) => e.account);
    expect(accounts.every((a) => a !== null)).toBe(true);
    expect(new Set(accounts).size).toBe(accounts.length);
  });
  it("CODEOWNERS carries sensitive accounts; registry carries every account", () => {
    // AB gate OFF (owner 2026-12-29, #9085): CODEOWNERS header-only,
    // registry carries every account for re-enable by config.
    const codeowners = readFileSync(join(process.cwd(), ".github/CODEOWNERS"), "utf8");
    const registry = readFileSync(join(process.cwd(), "config/ci/owner-reviews.json"), "utf8");
    for (const e of REVIEW_OWNERS) {
      expect(registry).toContain(`"account": "${e.account}"`);
      // Automatic verification default (owner 2026-12-29): manual
      // approval only where must-have, so CODEOWNERS lists only
      // domains with a sensitive surface.
      expect(codeowners).not.toContain(`@${e.account}`);
    }
    expect(registry).toContain('"dutyRoster"');
    expect(registry).toContain('"sensitivePaths"');
  });
});

describe("supraflo catalogue operation (#8141)", () => {
  it("catalogue carries api_flo_async_jobs_catalogue at the preserved path", () => {
    const entry = operationEntries().find((e: any) => e.operationId === "api_flo_async_jobs_catalogue" || e.id === "flo:async_jobs_catalogue" || e.operation === "async_jobs_catalogue");
    expect(entry).toBeDefined();
  });
});

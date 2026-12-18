// @vitest-environment node
/**
 * Issue #7925 — resource-path grammar census pin (SupraVia).
 * Grammar: docs/architecture/design/supravia-design.md
 * "Resource-path grammar"; rule: supravia-SW-10.
 * Existing violations are grandfathered by name (ratchet: the
 * set may only shrink); the screener reference family must be
 * violation-free.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import {
  checkPathGrammar,
  GRANDFATHERED_PATH_VIOLATIONS,
  CUSTOM_METHOD_ALLOWLIST,
  GRAMMAR_CENSUS_MOUNTS,
} from "../src/supra/supravia/doors/pathGrammar";
import { SCREENER_OPERATIONS } from "../src/supra/suprares/doors/screenerRoutes";
import { getPlatformOpenApiDocument } from "../src/api/v2/platformApp";

describe("resource-path grammar (#7925)", () => {
  it("screener reference paths conform, generated from typed resources", () => {
    for (const op of SCREENER_OPERATIONS) {
      expect(op.resource, `${op.id} has no typed resource`).toBeDefined();
      expect(checkPathGrammar(op.path, op.resource), `${op.method} ${op.path}`).toEqual([]);
    }
    expect(SCREENER_OPERATIONS.map((o) => `${o.method.toUpperCase()} ${o.path}`)).toEqual([
      "POST /api/screener/screens",
      "GET /api/screener/screens",
      "GET /api/screener/presets",
      "POST /api/screener/presets",
      "DELETE /api/screener/presets/{id}",
      "POST /api/screener/report:regenerate",
      "GET /api/screener/report.pdf",
      "GET /api/screener/report.xlsx",
      "GET /api/screener/report.csv",
      "GET /api/screener/runs/latest",
      "GET /api/screener/runs",
      "GET /api/screener/tasks",
    ]);
  });

  it("checker rejects verb tails, singular collections, deep paths, unallowlisted custom methods", () => {
    expect(checkPathGrammar("/api/v2/sec/admin/service-user/tokens/rotate")).not.toEqual([]);
    expect(checkPathGrammar("/api/screener/screen")).not.toEqual([]);
    expect(checkPathGrammar("/api/v2/sec/a/b/c/d")).not.toEqual([]);
    expect(checkPathGrammar("/api/screener/report:explode")).not.toEqual([]);
    expect(CUSTOM_METHOD_ALLOWLIST).toContain("regenerate");
  });

  it("census ratchet: platform violations are a subset of the grandfathered set", () => {
    const doc = getPlatformOpenApiDocument() as {
      paths: Record<string, Record<string, { operationId?: string }>>;
    };
    const violations: string[] = [];
    for (const [path, methods] of Object.entries(doc.paths)) {
      if (!GRAMMAR_CENSUS_MOUNTS.some((m) => path.startsWith(m))) continue;
      for (const [method, op] of Object.entries(methods)) {
        if (checkPathGrammar(path).length > 0) {
          violations.push(`${method.toUpperCase()} ${path}`);
        }
      }
    }
    const grandfathered = new Set(GRANDFATHERED_PATH_VIOLATIONS);
    const fresh = violations.filter((v) => !grandfathered.has(v));
    expect(fresh, `new grammar violations:\n${fresh.join("\n")}`).toEqual([]);
    expect(violations.length).toBeLessThanOrEqual(GRANDFATHERED_PATH_VIOLATIONS.length);
  });
});

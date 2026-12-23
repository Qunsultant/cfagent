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
      "POST /api/v2/screener/screens",
      "GET /api/v2/screener/screens",
      "GET /api/v2/screener/presets",
      "POST /api/v2/screener/presets",
      "DELETE /api/v2/screener/presets/{id}",
      "POST /api/v2/screener/reports:regenerate",
      "GET /api/v2/screener/reports.pdf",
      "GET /api/v2/screener/reports.xlsx",
      "GET /api/v2/screener/reports.csv",
      "GET /api/v2/screener/runs",
      "GET /api/v2/screener/runs/{runId}",
      "GET /api/v2/screener/runs",
      "GET /api/v2/screener/tasks",
    ]);
    // Zero-violation pin (#7949): no screener operation is
    // grandfathered; CI fails otherwise.
    for (const op of SCREENER_OPERATIONS) {
      expect(
        GRANDFATHERED_PATH_VIOLATIONS,
        `${op.method} ${op.path} must not be grandfathered`,
      ).not.toContain(`${op.method.toUpperCase()} ${op.path}`);
      expect(op.path.startsWith("/api/v2/screener/")).toBe(true);
    }
  });

  it("checker rejects verb tails, singular collections, deep paths, unallowlisted custom methods", () => {
    expect(checkPathGrammar("/api/v2/sec/admin/service-user/tokens/rotate")).not.toEqual([]);
    expect(checkPathGrammar("/api/screener/screens")).not.toEqual([]);
    expect(checkPathGrammar("/api/v2/screener/report.pdf")).not.toEqual([]);
    expect(checkPathGrammar("/api/v2/screener/runs/latest")).not.toEqual([]);
    expect(checkPathGrammar("/api/v2/sec/a/b/c/d")).not.toEqual([]);
    expect(checkPathGrammar("/api/v2/screener/report:explode")).not.toEqual([]);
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
        const declared = SCREENER_OPERATIONS.find(
          (o) => o.method === method && o.path === path,
        );
        if (checkPathGrammar(path, declared?.resource).length > 0) {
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

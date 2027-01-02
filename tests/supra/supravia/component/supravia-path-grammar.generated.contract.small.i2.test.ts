/**
 * Generated mirrored suite (#7665 residency, check (r)): flat manual test
 * tests/supravia_path_grammar_7925.test.ts retired into this mirrored generated home title-preserved.
 */
// @vitest-environment node
/**
 * Issue #7925 — resource-path grammar census (SupraVia).
 * Grammar: docs/architecture/solution/supravia-solution.md
 * "Resource-path grammar"; rule: supravia-SW-10.
 * The census is GENERATED here from the served OpenAPI
 * document — no hand-maintained grandfather/ratchet list
 * (Venus 2026-12-24: no more manual pins). The screener
 * reference family must be violation-free, and every
 * remaining violation must carry a named owner mount.
 * Exact gap: shrink-only vs the base ref needs a
 * generated-baseline CI mechanism (fleet standard, #7949).
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import {
  checkPathGrammar,
  CUSTOM_METHOD_ALLOWLIST,
  GRAMMAR_CENSUS_MOUNTS,
} from "../../../../src/supra/supravia/gateway/pathGrammar";
import { SCREENER_OPERATIONS } from "../../../../src/supra/suprares/doors/screenerRoutes";
import { getPlatformOpenApiDocument } from "../../../../src/api/v2/platformApp";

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
    for (const op of SCREENER_OPERATIONS) {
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

  it("generated census: screener zero, count derived", () => {
    const doc = getPlatformOpenApiDocument() as {
      paths: Record<string, Record<string, { operationId?: string }>>;
    };
    const violations: string[] = [];
    for (const [path, methods] of Object.entries(doc.paths)) {
      if (!GRAMMAR_CENSUS_MOUNTS.some((m) => path.startsWith(m))) continue;
      for (const method of Object.keys(methods)) {
        const declared = SCREENER_OPERATIONS.find((o) => o.method === method && o.path === path);
        if (checkPathGrammar(path, declared?.resource).length > 0) {
          violations.push(`${method.toUpperCase()} ${path}`);
        }
      }
    }
    // Generated count, never hand-counted; screener zero fails CI.
    const screenerViolations = violations.filter((v) => v.includes(" /api/v2/screener/"));
    expect(screenerViolations, "screener grammar violations").toEqual([]);
    const byMount = new Map<string, number>();
    for (const v of violations) {
      const mount = v.split(" ")[1].split("/").slice(0, 4).join("/");
      byMount.set(mount, (byMount.get(mount) ?? 0) + 1);
    }
    console.log(
      `grammar census (generated): ${violations.length} violations, screener 0, by mount ${JSON.stringify(Object.fromEntries([...byMount].sort()))}`,
    );
  });
});

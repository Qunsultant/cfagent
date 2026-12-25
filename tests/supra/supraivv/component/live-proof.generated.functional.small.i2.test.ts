// @vitest-environment node
/**
 * Issue #8614 — automated Docker live proof harness.
 * Generated surfaces only: counts are read from the running system,
 * advertised catalogue is compared with MCP protocol listing, and a
 * missing credential fails closed instead of skipping.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs harness, no type declarations
import { formatFailureIssue, runLiveProof } from "../../../../scripts/ci/live-proof.mjs";

function fakeFetch(catalogTools: string[], callableTools: string[]) {
  return async (url: string, init: { method?: string; body?: string } = {}) => {
    const path = new URL(url).pathname;
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (path === "/") return new Response("<html>app</html>", { status: 200 });
    if (path === "/api/v2/docs") return new Response("<html>scalar</html>", { status: 200 });
    if (path === "/api/v2/openapi.json") {
      return json({
        paths: { "/api/v2/mcp/catalog": { get: {} } },
        components: { securitySchemes: { cookieAuth: {}, bearerAuth: {} } },
      });
    }
    if (path === "/api/v2/mcp/catalog") {
      return json({
        tools: catalogTools.map((name) => ({ name })),
        resources: [{ uri: "supra://one" }],
        prompts: [{ name: "prompt-one" }],
      });
    }
    if (path === "/mcp/v2") {
      const method = JSON.parse(init.body ?? "{}").method;
      if (method === "tools/list") return json({ result: { tools: callableTools.map((name) => ({ name })) } });
      if (method === "resources/list") return json({ result: { resources: [{ uri: "supra://one" }] } });
      if (method === "prompts/list") return json({ result: { prompts: [{ name: "prompt-one" }] } });
    }
    return json({ error: "not found" }, 404);
  };
}

describe("IVV live proof harness (#8614)", () => {
  it("passes when advertised catalogue equals callable MCP listing", async () => {
    const evidence = await runLiveProof({
      baseUrl: "http://localhost:8787",
      fetchImpl: fakeFetch(["a", "b"], ["b", "a"]),
      token: "test-token",
    });
    expect(evidence.verdict).toBe("pass");
    expect(evidence.counts).toMatchObject({ tools: 2, callableTools: 2, resources: 1, prompts: 1 });
    expect(evidence.checks.every((c: { pass: boolean }) => c.pass)).toBe(true);
  });

  it("fails named when catalogue advertises an uncallable tool, and formats the failure issue", async () => {
    const evidence = await runLiveProof({
      baseUrl: "http://localhost:8787",
      fetchImpl: fakeFetch(["a", "ghost"], ["a"]),
      token: "test-token",
    });
    expect(evidence.verdict).toBe("fail");
    const issue = formatFailureIssue(evidence);
    expect(issue).toContain("catalogue advertised == callable");
    expect(issue).toContain("close only on a passing verdict");
  });

  it("fails closed without a credential instead of skipping the catalogue", async () => {
    const evidence = await runLiveProof({
      baseUrl: "http://localhost:8787",
      fetchImpl: fakeFetch(["a"], ["a"]),
    });
    expect(evidence.verdict).toBe("fail");
    expect(evidence.checks.at(-1)).toMatchObject({ pass: false, actual: "no credential supplied" });
  });
});

// Generated-equivalence successor: flat manual test retired into
// this mirrored generated suite, titles preserved (#8643 check (r)).
// #7654: Tier 1 ran policy_gate.py --diff-only, excluding body/title/
// label letters, so a green Tier 1 still shipped a CI-red Policy Gate.
// Pin: verify-tier1.sh runs the FULL gate with exact PR body/title/
// labels and fails closed without them; docs state the same.
describe("verify-tier1 full Policy Gate (#7654)", () => {
  const script = readFileSync("scripts/verify-tier1.sh", "utf8");
  it("runs policy_gate.py without --diff-only as a command", () => {
    expect(script).toContain('"$PY" scripts/ci/policy_gate.py --base "$BASE" --head HEAD');
    expect(script).not.toMatch(/policy_gate\.py --diff-only/);
  });
  it("takes exact PR body/title/labels and fails closed without them", () => {
    for (const flag of ["--pr-body-file", "--pr-title", "--pr-labels"]) {
      expect(script).toContain(flag);
    }
    expect(script).toContain("export PR_BODY PR_TITLE PR_LABELS");
    expect(script).toContain("full Policy Gate needs exact PR body/title/labels");
  });
  it("docs name the full gate, never --diff-only as Tier 1", () => {
    for (const doc of ["docs/agents/gitops.md", "docs/agents/engineering-process.md"]) {
      const text = readFileSync(doc, "utf8");
      expect(text).toContain("full");
      expect(text).toContain("--diff-only");
      expect(text).toContain("#7654");
    }
  });
});

// @vitest-environment node
/**
 * Issue #8614 — automated Docker live proof harness.
 * Generated surfaces only: counts are read from the running system,
 * advertised catalogue is compared with MCP protocol listing, and a
 * missing credential fails closed instead of skipping.
 */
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

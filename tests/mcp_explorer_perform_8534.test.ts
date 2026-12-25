// @vitest-environment node
/**
 * Issue #8534 — MCP Explorer perform proof.
 *
 * The catalogue the Explorer renders must be exactly the callable
 * surface, and every advertised endpoint must perform: a domain
 * refusal (isError result / business error) is a performed answer;
 * unknown-tool / method-not-found / transport failure is not.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import worker from "../src/server";
import { signV2Jwt } from "@supra/sec/crypto/tokenService";
import { parseMcpCatalog, sampleArgsFromSchema } from "../src/client/mcpCatalog";

const SECRET = "explorer-perform-test-secret";

async function harness() {
  const env = {
    SESSION_SECRET: SECRET,
    AI: { run: async () => ({ response: "ok" }) },
  } as unknown as never;
  const { token } = await signV2Jwt({
    secret: SECRET,
    subject: "alice",
    claims: { scopes: ["mcp:read", "mcp:write", "mcp:trade", "api:read", "api:write"] },
  });
  const rpc = async (method: string, params: Record<string, unknown>) => {
    const res = await worker.fetch(
      new Request("https://example.test/mcp/v2", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      }),
      env,
    );
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* non-JSON transport answer is a failure the caller records */
    }
    return { status: res.status, json, text };
  };
  return { env, token, rpc };
}

describe("MCP Explorer perform proof (#8534)", () => {
  it("catalogue parses in the Explorer shape and equals the callable surface", async () => {
    const { env, token, rpc } = await harness();
    const catRes = await worker.fetch(
      new Request("https://example.test/api/v2/mcp/catalog", {
        headers: { Authorization: `Bearer ${token}` },
      }),
      env,
    );
    expect(catRes.status).toBe(200);
    const catalog = parseMcpCatalog(await catRes.json());
    expect(catalog.tools.length).toBeGreaterThan(150);
    expect(catalog.resources.length).toBeGreaterThan(0);
    expect(catalog.prompts.length).toBeGreaterThan(0);

    const listed = await rpc("tools/list", {});
    expect(listed.status).toBe(200);
    const listedNames = (listed.json.result.tools as Array<{ name: string }>).map((t) => t.name).sort();
    expect(catalog.tools.map((t) => t.name).sort()).toEqual(listedNames);

    const resources = await rpc("resources/list", {});
    expect(resources.json.result.resources.map((r: any) => r.uri).sort()).toEqual(
      catalog.resources.map((r) => r.uri).sort(),
    );
    const prompts = await rpc("prompts/list", {});
    expect(prompts.json.result.prompts.map((p: any) => p.name).sort()).toEqual(
      catalog.prompts.map((p) => p.name).sort(),
    );
  }, 120_000);

  it("every advertised tool, resource, and prompt performs", async () => {
    const { env, token, rpc } = await harness();
    const catRes = await worker.fetch(
      new Request("https://example.test/api/v2/mcp/catalog", {
        headers: { Authorization: `Bearer ${token}` },
      }),
      env,
    );
    const catalog = parseMcpCatalog(await catRes.json());

    const failures: string[] = [];
    const check = (label: string, status: number, json: any) => {
      if (status !== 200) failures.push(`${label}: HTTP ${status}`);
      else if (!json) failures.push(`${label}: non-JSON response`);
      else if (json.error?.code === -32601) failures.push(`${label}: method/tool not found`);
      else if (!("result" in json) && !json.error) failures.push(`${label}: no result`);
    };

    // Bounded parallelism: handlers share one test env.
    const queue = [...catalog.tools];
    await Promise.all(
      Array.from({ length: 8 }, async () => {
        for (let tool = queue.shift(); tool; tool = queue.shift()) {
          const { status, json } = await rpc("tools/call", {
            name: tool.name,
            arguments: sampleArgsFromSchema(tool.inputSchema),
          });
          check(`tool ${tool.name}`, status, json);
        }
      }),
    );
    for (const resource of catalog.resources) {
      const { status, json } = await rpc("resources/read", { uri: resource.uri });
      check(`resource ${resource.uri}`, status, json);
    }
    for (const prompt of catalog.prompts) {
      const args: Record<string, string> = {};
      for (const arg of prompt.arguments ?? []) if (arg.required) args[arg.name] = "test";
      const { status, json } = await rpc("prompts/get", { name: prompt.name, arguments: args });
      check(`prompt ${prompt.name}`, status, json);
    }
    console.log(`mcp-explorer-perform tools=${catalog.tools.length} resources=${catalog.resources.length} prompts=${catalog.prompts.length} failures=${failures.length}`);
    expect(failures).toEqual([]);
  }, 300_000);
});

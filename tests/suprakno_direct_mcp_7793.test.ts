/**
 * #7793 SupraKno slice — call-proving + parity pin.
 * The seven KNOWLEDGE/WEB operations register directly from the
 * SupraKno home (@supra/kno): api_kno_* and mcp_kno_* share the
 * identical remainder from the one doors/operations registry, the
 * handlers call the real core (platform corpus, provider chain,
 * AI-search degraded contract), and coded refusals are preserved
 * in-band — never fabricated results.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  SUPRAKNO_DOOR_CATALOGUE,
  SUPRAKNO_DOOR_OPERATIONS,
  SUPRAKNO_MCP_TOOL_METADATA,
  knoApiNameFor,
  knoMcpNameFor,
  registerSupraKnoMcpTools,
} from "../src/supra/suprakno/doors/operations";
import { knoExecuteNlq, KnoNlqUnavailableError } from "../src/supra/suprakno/core/nlq";
import { noopKnoAudit } from "../src/supra/suprakno/ports/context";

const EXPECTED = [
  "knowledge_search",
  "query_platform_knowledge",
  "execute_nlq",
  "web_search",
  "web_fetch",
  "ai_search_financial_docs",
  "ai_search_agent_search",
];

describe("SupraKno direct registration (#7793)", () => {
  it("has exactly the seven KNOWLEDGE/WEB operations with api/mcp parity", () => {
    expect(SUPRAKNO_DOOR_OPERATIONS.map((o) => o.operation)).toEqual(EXPECTED);
    for (const op of SUPRAKNO_DOOR_OPERATIONS) {
      expect(op.apiName).toBe(knoApiNameFor(op.operation));
      expect(op.mcpName).toBe(knoMcpNameFor(op.operation));
      expect(op.apiName.replace("api_kno_", "")).toBe(op.mcpName.replace("mcp_kno_", ""));
      expect(op.path).toBe("/api/v2/kno/" + op.apiName);
    }
    expect(SUPRAKNO_DOOR_CATALOGUE).toHaveLength(7);
    expect(SUPRAKNO_MCP_TOOL_METADATA.map((m) => m.name)).toEqual(
      EXPECTED.map((o) => "mcp_kno_" + o),
    );
    expect(SUPRAKNO_MCP_TOOL_METADATA.find((m) => m.name === "mcp_kno_execute_nlq")?.scope).toBe("mcp:execute");
  });

  it("registers mcp_kno_* tools directly on the MCP server (no registry)", () => {
    const registered: string[] = [];
    const server = {
      registerTool: (name: string) => { registered.push(name); },
    };
    registerSupraKnoMcpTools(server as never, {} as never, { userLogin: "tester" });
    expect(registered).toEqual(EXPECTED.map((o) => "mcp_kno_" + o));
  });

  it("legacy command registrations are gone from the command layer", () => {
    const commands = readFileSync("src/mcps/openaimp/commands.ts", "utf8");
    for (const name of [
      "KnowledgeSearchCommand", "QueryPlatformKnowledgeCommand", "ExecuteNlqCommand",
      "WebSearchCommand", "WebFetchCommand",
      "AISearchFinancialDocsCommand", "AISearchAgentSearchCommand",
    ]) {
      expect(commands).not.toContain(name);
    }
    const cf = readFileSync("src/mcps/openaimp/cloudflareAgentCommands.ts", "utf8");
    expect(cf).not.toContain("AISearchFinancialDocsCommand");
    expect(cf).not.toContain("AISearchAgentSearchCommand");
  });

  it("query_platform_knowledge handler calls the real platform corpus", async () => {
    const op = SUPRAKNO_DOOR_OPERATIONS.find((o) => o.operation === "query_platform_knowledge")!;
    const out = await op.handler({} as never, { query: "platform capabilities workflows" }, "tester");
    expect(out.apiName).toBe("api_kno_query_platform_knowledge");
    expect(out.mcpName).toBe("mcp_kno_query_platform_knowledge");
    const data = out.data as { count: number; results: unknown[] };
    expect(data.count).toBeGreaterThan(0);
    expect(data.results.length).toBe(data.count);
  });

  it("knowledge_search handler answers from platform fallback when AI search unconfigured", async () => {
    const op = SUPRAKNO_DOOR_OPERATIONS.find((o) => o.operation === "knowledge_search")!;
    const out = await op.handler({} as never, { query: "how to use the platform screener workflow" }, "tester");
    const data = out.data as { count: number; chunks: unknown[] };
    expect(data.count).toBeGreaterThan(0);
    expect(data.chunks.length).toBeGreaterThan(0);
  });

  it("web_search preserves the provider-not-configured coded refusal", async () => {
    const op = SUPRAKNO_DOOR_OPERATIONS.find((o) => o.operation === "web_search")!;
    const out = await op.handler(
      { WEB_SEARCH_PROVIDERS: "" } as never,
      { query: "anything" },
      "tester",
    );
    const data = out.data as { ok: boolean; code: string; error: string };
    expect(data.ok).toBe(false);
    expect(data.code).toBe("web_search_provider_not_configured");
    expect(data.error).toContain("not configured");
  });

  it("web_fetch preserves named web_fetch_* coded refusals", async () => {
    const op = SUPRAKNO_DOOR_OPERATIONS.find((o) => o.operation === "web_fetch")!;
    const out = await op.handler({} as never, { url: "not-a-url" }, "tester");
    const data = out.data as { ok: boolean; code: string };
    expect(data.ok).toBe(false);
    expect(data.code).toMatch(/^web_fetch_/);
  });

  it("ai_search operations answer degraded with zero documents when unconfigured", async () => {
    for (const name of ["ai_search_financial_docs", "ai_search_agent_search"]) {
      const op = SUPRAKNO_DOOR_OPERATIONS.find((o) => o.operation === name)!;
      const out = await op.handler({} as never, { query: "NVDA revenue" }, "tester");
      const data = out.data as Record<string, unknown>;
      const text = JSON.stringify(data);
      expect(text).toMatch(/degraded|not_configured|endpoint_not_configured|did not serve/);
    }
  });

  it("execute_nlq refuses coded when no execution port is bound (named gap)", async () => {
    const op = SUPRAKNO_DOOR_OPERATIONS.find((o) => o.operation === "execute_nlq")!;
    const out = await op.handler({} as never, { query: "show trades" }, "tester");
    const data = out.data as { ok: boolean; code: string };
    expect(data.ok).toBe(false);
    expect(data.code).toBe("nlq_execution_unavailable");
  });

  it("execute_nlq core calls the injected executor with resolved context", async () => {
    const executor = vi.fn(async () => ({
      plan: { operation: "list" },
      result: { domain: "trades", count: 2 },
    }));
    const audit = vi.fn();
    const result = await knoExecuteNlq(
      { query: "show trades" },
      { env: {} as never, callerLogin: "tester", audit, orm: {} as never },
      executor as never,
    );
    expect(executor).toHaveBeenCalledTimes(1);
    expect(executor.mock.calls[0][1]).toBe("tester");
    expect(executor.mock.calls[0][2]).toBe("show trades");
    expect((result as { count: number }).count).toBe(2);
    expect(audit).toHaveBeenCalledWith("nlq.executed", "nlq", expect.objectContaining({ count: 2 }));
    await expect(
      knoExecuteNlq({ query: "x" }, { env: {} as never, audit: noopKnoAudit }),
    ).rejects.toBeInstanceOf(KnoNlqUnavailableError);
    // Mode "mcp" with no facade bound falls to the direct executor
    // (legacy direct verbatim), never a fabricated facade result.
    const direct = vi.fn(async () => ({ plan: { operation: "list" }, result: { domain: "trades", count: 1 } }));
    await knoExecuteNlq(
      { query: "show trades", mode: "mcp" },
      { env: {} as never, callerLogin: "tester", audit: noopKnoAudit, orm: {} as never },
      direct as never,
    );
    expect(direct).toHaveBeenCalledTimes(1);
  });
});

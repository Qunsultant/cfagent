import { describe, it, expect, vi, afterEach } from "vitest";
import { zodSchemaToJsonSchema } from "../src/api/commercialSchemas";
import { knoAiSearchAgentSearch } from "../src/supra/suprakno/core/aiSearch";
import { SUPRAKNO_DOOR_OPERATIONS } from "../src/supra/suprakno/doors/operations";
import { MCP_TOOLS } from "../src/mcps/openaimp/index";

// #7793: the command moved to the SupraKno core behind the
// mcp_kno_ai_search_agent_search generated door; this shim keeps
// the #2250 assertions driving the same moved logic.
const knoOp = SUPRAKNO_DOOR_OPERATIONS.find((o) => o.operation === "ai_search_agent_search")!;
class AISearchAgentSearchCommand {
  readonly name = knoOp.mcpName;
  readonly description = knoOp.description;
  readonly zodSchema = knoOp.inputSchema as never;
  async execute(input: { query: string; limit?: number }, ctx: any) {
    return knoAiSearchAgentSearch(input, {
      env: ctx.env,
      callerLogin: ctx.sessionId?.trim() ? ctx.sessionId : undefined,
      audit: ctx.audit,
    });
  }
}
import * as aiSearchPaths from "../src/agents/aiSearchPaths";
import type { AiSearchAgentSearchResult } from "../src/agents/aiSearchPaths";

const SESSION_LOGIN = "alice";

function stubContext(env: unknown, sessionId: string, auditLog: unknown[]) {
  return {
    env,
    orm: undefined,
    sessionId,
    audit: (type: string, agent: unknown, payload: Record<string, unknown>) =>
      auditLog.push({ type, agent, payload }),
  } as any;
}

const okResult = (
  over: Partial<AiSearchAgentSearchResult> = {},
): AiSearchAgentSearchResult => ({
  ok: true,
  path: "namespace",
  correlationId: "corr-1",
  results: [],
  ...over,
});

describe("mcp_kno_ai_search_agent_search — Worker-direct runAiSearchPaths (#2250, #6932 zero-DO)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls runAiSearchPaths directly with the query and SESSION login without calling AI_SEARCH_AGENT DO", async () => {
    const spy = vi.spyOn(aiSearchPaths, "runAiSearchPaths").mockResolvedValue(okResult());
    const doSpy = vi.fn();
    const auditLog: unknown[] = [];
    const cmd = new AISearchAgentSearchCommand();
    const answer = await cmd.execute(
      { query: "NVDA data center revenue", callerLogin: "mallory" } as any,
      stubContext({ AI_SEARCH_AGENT: { idFromName: doSpy, get: doSpy } }, SESSION_LOGIN, auditLog),
    );
    expect(doSpy).not.toHaveBeenCalled();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][1]).toBe("NVDA data center revenue");
    expect(spy.mock.calls[0][2]).toEqual({ callerLogin: SESSION_LOGIN, limit: 5 });
    expect(answer.data.ok).toBe(true);
  });

  it("declares no login field in the schema — identity cannot arrive via arguments", () => {
    const cmd = new AISearchAgentSearchCommand();
    expect(Object.keys((zodSchemaToJsonSchema(cmd.zodSchema) as any).properties)).not.toContain("callerLogin");
    expect(Object.keys((zodSchemaToJsonSchema(cmd.zodSchema) as any).properties)).not.toContain("login");
    expect(Object.keys((zodSchemaToJsonSchema(cmd.zodSchema) as any).properties)).not.toContain("userLogin");
    expect(cmd.zodSchema.shape).not.toHaveProperty("callerLogin");
    const parsed = cmd.zodSchema.parse({
      query: "margin rules",
      callerLogin: "mallory",
    } as any) as Record<string, unknown>;
    expect(parsed).not.toHaveProperty("callerLogin");
  });

  it("passes an explicit limit through to runAiSearchPaths", async () => {
    const spy = vi.spyOn(aiSearchPaths, "runAiSearchPaths").mockResolvedValue(okResult());
    const cmd = new AISearchAgentSearchCommand();
    await cmd.execute(
      { query: "options disclosures", limit: 3 },
      stubContext({}, SESSION_LOGIN, []),
    );
    expect(spy.mock.calls[0][2]?.limit).toBe(3);
  });

  it("a turn without a verified login passes NO callerLogin — report discipline stays at its safe default", async () => {
    const spy = vi.spyOn(aiSearchPaths, "runAiSearchPaths").mockResolvedValue(okResult());
    const cmd = new AISearchAgentSearchCommand();
    await cmd.execute(
      { query: "quarterly report" },
      stubContext({}, "", []),
    );
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][2]?.callerLogin).toBeUndefined();
  });

  it("report-type results are only ever the caller's (#2246 contract)", async () => {
    const corpus = [
      { title: "OCC risk disclosure", snippet: "…", source: "occ.pdf", score: 0.9 },
      { title: "Report: alice weekly screen", snippet: "…", source: "report:rep-alice", score: 0.8, ownerLogin: "alice" },
      { title: "Report: bob weekly screen", snippet: "…", source: "report:rep-bob", score: 0.85, ownerLogin: "bob" },
    ];
    vi.spyOn(aiSearchPaths, "runAiSearchPaths").mockImplementation(async (_env, _q, opts) =>
      okResult({
        results: corpus
          .filter(
            (row) =>
              !row.source.startsWith("report:") ||
              row.ownerLogin === opts?.callerLogin,
          )
          .map(({ ownerLogin: _owner, ...row }) => row),
      }),
    );
    const cmd = new AISearchAgentSearchCommand();
    const answer = await cmd.execute(
      { query: "weekly screen" },
      stubContext({}, SESSION_LOGIN, []),
    );
    const sources = (answer.data.results ?? []).map((r) => r.source);
    expect(sources).toContain("report:rep-alice");
    expect(sources).not.toContain("report:rep-bob");
  });

  it("rows pass through with S2 fields and provenance intact", async () => {
    const rows = [
      {
        title: "NVDA 10-K excerpt",
        snippet: "Data center revenue grew…",
        source: "knowledge/nvda-10k.pdf",
        score: 0.93,
        category: "sec_filing" as const,
        bucketKey: "knowledge/nvda-10k.pdf",
        servedFileLink: "/knowledge/file?key=knowledge%2Fnvda-10k.pdf",
        indexingState: "indexed" as const,
      },
    ];
    vi.spyOn(aiSearchPaths, "runAiSearchPaths").mockResolvedValue(okResult({ results: rows }));
    const cmd = new AISearchAgentSearchCommand();
    const answer = await cmd.execute(
      { query: "NVDA revenue" },
      stubContext({}, SESSION_LOGIN, []),
    );
    expect(answer.data.results).toEqual(rows);
    expect(answer.text).toContain("namespace");
    expect(answer.text).toContain("1 result(s)");
  });

  it("a degraded failure stays degraded in the tool answer — stated, with zero fabricated rows", async () => {
    const degradedNote =
      "All configured AI Search paths failed: mcp: the instance did not serve the query; the degraded answer was withheld rather than presented as results.";
    vi.spyOn(aiSearchPaths, "runAiSearchPaths").mockResolvedValue({
      ok: false,
      path: "mcp" as const,
      code: "all_paths_failed" as const,
      correlationId: "corr-2",
      degraded: degradedNote,
      error: degradedNote,
    });
    const cmd = new AISearchAgentSearchCommand();
    const answer = await cmd.execute(
      { query: "PDT margin rules" },
      stubContext({}, SESSION_LOGIN, []),
    );
    expect(answer.data.ok).toBe(false);
    expect(answer.data.code).toBe("all_paths_failed");
    expect(answer.data.results ?? []).toHaveLength(0);
    expect(answer.text).toMatch(/degraded/i);
    expect(answer.text).toContain("withheld");
  });

  it("a not-configured answer is stated as such, never dressed up as results", async () => {
    const note =
      "No AI Search access path is configured: the namespace path needs the ai_search_namespaces binding (env.AI_SEARCH) plus AI_SEARCH_INSTANCE.";
    vi.spyOn(aiSearchPaths, "runAiSearchPaths").mockResolvedValue({
      ok: false,
      code: "not_configured" as const,
      correlationId: "corr-3",
      degraded: note,
      error: note,
    });
    const cmd = new AISearchAgentSearchCommand();
    const answer = await cmd.execute(
      { query: "anything" },
      stubContext({}, SESSION_LOGIN, []),
    );
    expect(answer.data.ok).toBe(false);
    expect(answer.data.results ?? []).toHaveLength(0);
    expect(answer.text).toContain("No AI Search access path is configured");
  });

  it("an ok-but-degraded answer (report rows withheld) surfaces the degraded note in the text", async () => {
    const note =
      "1 report-type result(s) withheld under the report login discipline: report results are served only to the report owner's login (#2246).";
    const rows = [{ title: "Corpus doc", snippet: "…", source: "k/doc.pdf", score: 0.7 }];
    vi.spyOn(aiSearchPaths, "runAiSearchPaths").mockResolvedValue(
      okResult({ results: rows, degraded: note }),
    );
    const cmd = new AISearchAgentSearchCommand();
    const answer = await cmd.execute(
      { query: "screen results" },
      stubContext({}, SESSION_LOGIN, []),
    );
    expect(answer.data.ok).toBe(true);
    expect(answer.data.results).toEqual(rows);
    expect(answer.data.degraded).toBe(note);
    expect(answer.text).toContain("withheld");
  });

  it("a missing AI Search binding answers honestly (not configured) without calling any DO", async () => {
    const cmd = new AISearchAgentSearchCommand();
    const answer = await cmd.execute(
      { query: "anything" },
      stubContext({}, SESSION_LOGIN, []),
    );
    expect(answer.data.ok).toBe(false);
    expect(answer.data.code).toBe("not_configured");
    expect(answer.data.results ?? []).toHaveLength(0);
    expect(answer.text).toMatch(/not[_ ]configured/i);
  });

  it("the description does not overclaim: reports are conditional on indexing, degradation is named", () => {
    const cmd = new AISearchAgentSearchCommand();
    expect(cmd.description).toContain("AiSearchAgent");
    expect(cmd.description).toMatch(/indexed into the instance/);
    expect(cmd.description).toMatch(/degraded/i);
    expect(cmd.description).not.toMatch(/all (of )?(your|the) generated reports are/i);
  });

  it("is registered in the chat catalog exactly once, with the mcp:read scope declared", () => {
    const names = MCP_TOOLS.map((t) => t.name);
    expect(names.filter((n) => n === "mcp_kno_ai_search_agent_search")).toHaveLength(1);
    expect(names).not.toContain("ai_search_agent_search");
    expect(knoOp.scope).toBe("mcp:read");
  });
});

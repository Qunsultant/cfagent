/**
 * Issue #3323, updated #8143 — POST /search/ai-agent: the Search
 * hub's door onto the AI Search runner. The AiSearchAgent DO is
 * retired (#8143 v21); the route calls runAiSearchPaths directly
 * in the Worker (the same runner the DO delegated to), threading
 * the ROUTE session login as callerLogin. No AI_SEARCH_AGENT
 * binding exists; absence of the namespace binding answers the
 * honest not_configured result in-band.
 */
import { describe, it, expect } from "vitest";
import { handleSearchHubRoutes } from "../src/server/routes/handlers/searchHub";

const SESSION_LOGIN = "alice";

function fakeAiSearch(chunks: unknown[] | Error) {
  const calls = { get: [] as string[], search: [] as unknown[] };
  const namespace = {
    get: (name: string) => {
      calls.get.push(name);
      return {
        search: async (params: unknown) => {
          calls.search.push(params);
          if (chunks instanceof Error) throw chunks;
          return { chunks };
        },
      };
    },
  };
  return { namespace, calls };
}

function postAiAgent(body: unknown, opts: { env?: unknown; login?: string | null } = {}) {
  const login = opts.login === undefined ? SESSION_LOGIN : opts.login;
  return handleSearchHubRoutes(undefined, undefined, { env: (opts.env ?? {}) as any, userLogin: login ?? "" }, new Request("https://agent.internal/api/search/ai-agent", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(login ? { "x-user-login": login } : {}) },
      body: JSON.stringify(body),
    }), new URL("https://agent.internal/api/search/ai-agent"), "/api/search/ai-agent", "sess");
}

describe("POST /search/ai-agent — Worker runner door (#3323, #8143)", () => {
  it("requires a session (shared 401)", async () => {
    const res = await postAiAgent({ query: "options risk" }, { env: {}, login: null });
    expect(res!.status).toBe(401);
  });

  it("rejects an empty query", async () => {
    const res = await postAiAgent({ query: "  " }, { env: {} });
    expect(res!.status).toBe(400);
  });

  it("serves namespace chunks through the runner, no DO stub resolved", async () => {
    const { namespace, calls } = fakeAiSearch([
      { text: "NVDA data center revenue grew", item: { key: "knowledge/nvda.md" }, score: 0.9 },
    ]);
    const res = await postAiAgent(
      { query: "NVDA data center revenue", callerLogin: "mallory" },
      { env: { AI_SEARCH: namespace } },
    );
    expect(res!.status).toBe(200);
    const body = await res!.json();
    expect(body.ok).toBe(true);
    expect(body.path).toBe("namespace");
    expect(body.results).toHaveLength(1);
    expect(calls.search).toHaveLength(1);
  });

  it("namespace failure -> all_paths_failed in-band, zero rows", async () => {
    const { namespace } = fakeAiSearch(new Error("namespace down"));
    const res = await postAiAgent({ query: "margin rules" }, { env: { AI_SEARCH: namespace } });
    expect(res!.status).toBe(200);
    const body = await res!.json();
    expect(body.ok).toBe(false);
    expect(body.code).toBe("all_paths_failed");
    expect(body.results).toEqual([]);
  });

  it("no namespace binding -> honest not_configured, in-band 200", async () => {
    const res = await postAiAgent({ query: "options risk" }, { env: {} });
    expect(res!.status).toBe(200);
    const body = await res!.json();
    expect(body.ok).toBe(false);
    expect(body.code).toBe("not_configured");
    expect(body.results).toEqual([]);
    expect(body.error).toContain("AI_SEARCH");
  });

  it("wrong method falls through (null)", async () => {
    const res = await handleSearchHubRoutes(undefined, undefined, { env: {}, userLogin: SESSION_LOGIN }, new Request("https://agent.internal/api/search/ai-agent", { method: "GET" }), new URL("https://agent.internal/api/search/ai-agent"), "/api/search/ai-agent", "sess");
    expect(res).toBeNull();
  });
});

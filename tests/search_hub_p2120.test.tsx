/** @vitest-environment jsdom */
/**
 * #2120 slice 1: Search hub pins.
 * Additive only: the hub adds a left-nav Search page reusing existing
 * backends. Nothing below asserts behavior of the pre-existing surfaces
 * beyond "still present and rendering" — their internals are untouched.
 *
 * Red honesty: on the pristine tree, the nav/source pins fail at
 * ASSERTION (no `search` entry/key exists yet) and the component pins
 * fail at COLLECTION (SearchHub + tabs + route module do not exist).
 * A collection-failed file is an unrun file, not a passing one.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { SearchHub, SEARCH_HUB_TABS, isValidSearchHubTab } from "../src/client/search/SearchHub";
import { NlqSearchTab } from "../src/client/search/tabs/NlqSearchTab";
import { SearchAgentTab } from "../src/client/search/tabs/SearchAgentTab";
import { AiSearchAgentTab } from "../src/client/search/tabs/AiSearchAgentTab";
import { SemanticSearchTab } from "../src/client/search/tabs/SemanticSearchTab";
import { MemorySearchTab } from "../src/client/search/tabs/MemorySearchTab";
import { KnowledgeTab } from "../src/client/search/tabs/KnowledgeTab";
import { ToolSearchTab } from "../src/client/search/tabs/ToolSearchTab";
import { ReportsPanel } from "../src/client/ReportsPanel";
import { MemoryBrowser } from "../src/client/MemoryBrowser";
import { McpApiExplorer } from "../src/client/McpApiExplorer";
import { navNeighbours } from "./navRegistryDerived";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const src = (rel: string) => readFileSync(`src/${rel}`, "utf8");

let container: HTMLDivElement;
let root: Root | null = null;

async function flush(ms = 30) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

async function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(node);
  });
  await flush();
}

function text() {
  return container.textContent || "";
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

async function submitForm() {
  const form = container.querySelector("form")!;
  await act(async () => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await flush();
}

function stubFetch(handler: (url: string, init?: any) => any) {
  const calls: Array<{ url: string; init?: any }> = [];
  (globalThis as any).fetch = vi.fn(async (url: string, init?: any) => {
    calls.push({ url, init });
    return handler(url, init);
  });
  return calls;
}

const okJson = (body: any) => ({
  ok: true,
  status: 200,
  json: async () => body,
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
    root = null;
  }
  container?.remove();
  vi.unstubAllGlobals();
  window.history.pushState(null, "", "/");
});

describe("#2120 slice 1 nav registration (source pins)", () => {
  it("ROUTES has the search entry with the designed shape", () => {
    // Route table data now lives in nav-config.json (issue #2977).
    const data = JSON.parse(src("supra/supraexp/config/nav-config.json")) as {
      routes: {
        id: string;
        category: string;
        icon: string;
        navEntry?: { navOrder: number; defaultVisible: boolean };
      }[];
    };
    const search = data.routes.find((r) => r.id === "search");
    expect(search).toBeDefined();
    expect(search?.category).toBe("Intelligence");
    expect(search?.icon).toBe("Search");
    // Ordering derived from the registry, not an absolute slot (#7838).
    expect(search?.navEntry).toBeDefined();
    expect(navNeighbours("search")).toEqual({
      prev: "chat",
      next: "workflow-runs",
    });
    expect(search?.navEntry?.defaultVisible).toBe(true);
  });

  it("TAB_CONTENT has the search key", () => {
    const chat = src("client/Chat.tsx");
    // Line-anchored: a substring check would false-positive on
    // "research: (" (which contains "search: (").
    expect(chat).toContain("<SearchHub />");
    expect(chat.split("\n").some((l) => l.trim() === "search: (")).toBe(true);
  });

  it("pre-hub ROUTES ids are all still present (superset)", () => {
    const data = JSON.parse(src("supra/supraexp/config/nav-config.json")) as {
      routes: { id: string }[];
    };
    const ids = new Set(data.routes.map((r) => r.id));
    // Issue #4575 merged audit + NLQ into the one audit-vault route; the
    // superset check keeps every other pre-hub id.
    for (const id of [
      "audit-vault",
      "screeners",
      "social",
      "docs",
      "chat",
      "endpoints",
      "payments",
      "referrals",
      "research",
      "revenue",
      "workflows",
    ]) {
      expect(ids.has(id)).toBe(true);
    }
    expect(ids.has("audit")).toBe(false);
    expect(ids.has("nlq")).toBe(false);
  });

  it("pre-hub TAB_CONTENT keys are all still present (superset)", () => {
    const chat = src("client/Chat.tsx");
    // #2149: payments/social left TAB_CONTENT for SHELL_CONTENT, and
    // #2161: ads/referrals/revenue followed — the superset holds for
    // the remaining keys; the shell keys pin below.
    // Issue #4575: the two inline entries became the one audit-vault entry
    // (quoted key — the only hyphenated TAB_CONTENT key).
    // Issue #4626: the research entry retired onto the stock-screener-v2 view.
    expect(chat).toContain('    "audit-vault": (');
    for (const key of ["chat:", "docs:", "endpoints:", "workflows:"]) {
      expect(chat).toContain(`    ${key} (`);
    }
  });

  it("pre-hub shell pages are still present (SHELL_CONTENT, #2149, #2161)", () => {
    const chat = src("client/Chat.tsx");
    expect(chat).toContain("    payments: <PaymentsPage");
    expect(chat).toContain("    revenue: (");
  });

  it("marketing sections moved into the Marketing Hub (issue 4682)", () => {
    // #4682 retires the standalone social/ads/referrals shell entries:
    // they render as Marketing Hub sections now, not as SHELL_CONTENT
    // pages. The hub entry is the one marketing surface in Chat.
    const chat = src("client/Chat.tsx");
    expect(chat).toContain('    "marketing-hub": (');
    expect(chat).not.toContain("    social: <SocialPostingPanel");
    expect(chat).not.toContain("    ads: (");
    expect(chat).not.toContain("    referrals: (");
    const hub = src("client/MarketingHubHome.tsx");
    expect(hub).toContain("<ReferralsTab");
    expect(hub).toContain("<AdsTab");
    expect(hub).toContain("<SocialPostingPanel");
  });

  it("NLQ view is unchanged (still pending-prompt submit), now on the Audit & Vault page", () => {
    // Issue #4575 moved the NLQ section out of Chat.tsx into AuditVaultPage;
    // the shell still mounts it, and the ask path is unchanged.
    const chat = src("client/Chat.tsx");
    expect(chat).toContain("<AuditVaultPage");
    const page = src("client/AuditVaultPage.tsx");
    // Issue #4825 retired the bespoke nlq-presets class (the presets row
    // is a Flex now); the row's label text is the pin that survives it.
    expect(page).toContain("Natural Language Queries:");
    expect(page).toContain('onAsk?.(trimmed, "Records Explorer")');
  });
});

describe("#2120 slice 1 hub chrome", () => {
  it("tab registry has exactly the nine designed tabs", () => {
    // #1169 S4-2 (disclosed §7 pin update): the MAS search tab joins
    // the registry; the six prior tabs are unchanged and in order.
    // #1169 knowledge UI (disclosed §7 pin update): the Corpus tab
    // joins the registry last; all prior tabs unchanged and in order.
    // #3323 (disclosed §7 pin update): the AI Search Agent tab joins
    // the registry after "search-agent"; all prior tabs unchanged
    // and in order.
    expect([...SEARCH_HUB_TABS]).toEqual([
      "nlq",
      "search-agent",
      "ai-search-agent",
      "semantic-search",
      "memory",
      "knowledge",
      "tools",
      "mas-search",
      "corpus",
    ]);
    expect(isValidSearchHubTab("memory")).toBe(true);
    expect(isValidSearchHubTab("corpus")).toBe(true);
    expect(isValidSearchHubTab("ai-search-agent")).toBe(true);
    expect(isValidSearchHubTab("bogus")).toBe(false);
  });

  it("renders all nine tab labels and defaults to nlq", async () => {
    window.history.pushState(null, "", "/?tab=search");
    await render(<SearchHub />);
    // #1169 S4-2 (disclosed §7 pin update): "MAS Search" joins the labels.
    // #1169 knowledge UI (disclosed §7 pin update): "Corpus" joins.
    // #3323 (disclosed §7 pin update): "AI Search Agent" joins.
    for (const label of [
      "NLQ",
      "Search Agent",
      "AI Search Agent",
      "Semantic Search",
      "Memory",
      "Knowledge",
      "Tools",
      "MAS Search",
      "Corpus",
    ]) {
      expect(text()).toContain(label);
    }
    expect(text()).toContain("NLQ records search");
  });

  it("?view=ai-search-agent lands on the AI Search Agent tab (#3323)", async () => {
    window.history.pushState(null, "", "/?tab=search&view=ai-search-agent");
    await render(<SearchHub />);
    expect(text()).toContain(
      "the real AiSearchAgent (a Durable Object) searches the AI Search instance",
    );
  });

  it("?view=memory lands on the memory tab", async () => {
    window.history.pushState(null, "", "/?tab=search&view=memory");
    await render(<SearchHub />);
    expect(text()).toContain("Agent memory search");
  });

  it("unknown ?view= renders only the UnknownView notice, never the default nlq tab", async () => {
    // #7320 S1 notice-instead: unknown view, no default content.
    window.history.pushState(null, "", "/?tab=search&view=bogus");
    await render(<SearchHub />);
    expect(text()).toContain("Unknown view");
    expect(text()).toContain("bogus");
    expect(text()).not.toContain("NLQ records search");
    expect(container.querySelectorAll('[role="tabpanel"]')).toHaveLength(0);
    // The tab strip stays: navigation, not default content.
    expect(container.querySelector('[role="tablist"]')).not.toBeNull();
  });
});

describe("#2120 slice 1 tab backends (native shapes)", () => {
  it("NLQ tab posts to /api/nlq and renders summary + count + rows", async () => {
    const calls = stubFetch((url) => {
      if (url === "/api/nlq") {
        return okJson({
          plan: { operation: "query" },
          count: 2,
          domain: "records",
          summary: "Two matching rows",
          rows: [{ symbol: "AAPL" }, { symbol: "MSFT" }],
          executedAt: "2026-10-28T00:00:00Z",
        });
      }
      return okJson({});
    });
    await render(<NlqSearchTab />);
    setInputValue(container.querySelector("input")!, "show my records");
    await submitForm();
    expect(calls.some((c) => c.url === "/api/nlq")).toBe(true);
    const body = JSON.parse(calls.find((c) => c.url === "/api/nlq")!.init.body);
    expect(body.query).toBe("show my records");
    expect(text()).toContain("Two matching rows");
    expect(text()).toContain("2 results");
    expect(text()).toContain("AAPL");
  });

  it("agent tab posts to /api/search/agent and shows provider honestly", async () => {
    stubFetch((url) => {
      if (url === "/api/search/agent") {
        return okJson({
          query: "options risk",
          results: [
            {
              title: "OCC disclosure",
              snippet: "Options involve risk",
              url: "https://example.invalid/occ",
              score: 0.9,
              category: "options_disclosure",
            },
          ],
          totalMatches: 1,
          provider: "cloudflare_ai_search",
          timestamp: "2026-10-28T00:00:00Z",
        });
      }
      return okJson({});
    });
    await render(<SearchAgentTab />);
    setInputValue(container.querySelector("input")!, "options risk");
    await submitForm();
    expect(text()).toContain("OCC disclosure");
    expect(text()).toContain("cloudflare_ai_search");
    expect(text()).not.toContain("Live index unavailable");
  });

  it("agent tab shows the degraded notice when the live index did not serve (#1169 S3)", async () => {
    stubFetch((url) => {
      if (url === "/api/search/agent") {
        return okJson({
          query: "options risk",
          results: [],
          totalMatches: 0,
          provider: "cloudflare_ai_search",
          timestamp: "2026-11-04T00:00:00Z",
          degraded: "upstream_unreachable",
        });
      }
      return okJson({});
    });
    await render(<SearchAgentTab />);
    setInputValue(container.querySelector("input")!, "options risk");
    await submitForm();
    // Visible degraded state — not silent emptiness, not stub rows.
    expect(text()).toContain("Live index unavailable");
    expect(text()).toContain("upstream_unreachable");
    expect(text()).toContain("0 results");
  });

  it("ai-agent tab posts to /api/search/ai-agent and renders the agent's path label + provenance (#3323)", async () => {
    const calls = stubFetch((url) => {
      if (url === "/api/search/ai-agent") {
        return okJson({
          ok: true,
          path: "namespace",
          results: [
            {
              title: "OCC disclosure",
              snippet: "Options involve risk",
              source: "knowledge/occ-odd.md",
              score: 0.9,
              category: "options_disclosure",
              bucketKey: "knowledge/occ-odd.md",
              servedFileLink: "/api/knowledge/file?key=knowledge%2Focc-odd.md",
              indexingState: "indexed",
            },
          ],
          correlationId: "corr-1",
        });
      }
      return okJson({});
    });
    await render(<AiSearchAgentTab />);
    setInputValue(container.querySelector("input")!, "options risk");
    await submitForm();
    expect(calls.some((c) => c.url === "/api/search/ai-agent")).toBe(true);
    const body = JSON.parse(calls.find((c) => c.url === "/api/search/ai-agent")!.init.body);
    expect(body.query).toBe("options risk");
    expect(text()).toContain("OCC disclosure");
    // The serving path is labelled — the agent's answer says which
    // of its three paths served it.
    expect(text()).toContain("path: namespace");
    expect(text()).toContain("indexing: indexed");
    expect(text()).not.toContain("did not serve live results");
  });

  it("ai-agent tab shows the agent's degraded note verbatim on a served-but-degraded answer (#3323)", async () => {
    stubFetch((url) => {
      if (url === "/api/search/ai-agent") {
        return okJson({
          ok: true,
          path: "rest",
          degraded: "namespace path failed (binding error); served by the REST path",
          results: [],
          correlationId: "corr-2",
        });
      }
      return okJson({});
    });
    await render(<AiSearchAgentTab />);
    setInputValue(container.querySelector("input")!, "options risk");
    await submitForm();
    expect(text()).toContain("Degraded answer");
    expect(text()).toContain("namespace path failed (binding error); served by the REST path");
    expect(text()).toContain("path: rest");
    expect(text()).toContain("0 results");
  });

  it("ai-agent tab renders an unserved answer as a visible failure, never as empty success (#3323)", async () => {
    stubFetch((url) => {
      if (url === "/api/search/ai-agent") {
        return okJson({
          ok: false,
          code: "not_configured",
          errorToken: "ERR_UNKNOWN_AGENT_ERROR",
          error:
            "the AI_SEARCH_AGENT Durable Object binding is not configured in this environment, so the AiSearchAgent cannot be reached",
          results: [],
          correlationId: "corr-3",
        });
      }
      return okJson({});
    });
    await render(<AiSearchAgentTab />);
    setInputValue(container.querySelector("input")!, "options risk");
    await submitForm();
    // Visible failure state with the agent's code + error verbatim —
    // not silent emptiness, not stub rows.
    expect(text()).toContain("AiSearchAgent did not serve live results");
    expect(text()).toContain("not_configured");
    expect(text()).toContain("the AI_SEARCH_AGENT Durable Object binding is not configured");
    expect(text()).toContain("0 results");
  });

  it("semantic tab hydrates hits via /api/reports and shows semantic bool", async () => {
    stubFetch((url) => {
      if (url.startsWith("/api/reports/semantic-search")) {
        return okJson({
          hits: [{ reportId: "r1", rank: 0.9, via: "semantic" }],
          semantic: true,
        });
      }
      if (url.startsWith("/api/reports")) {
        return okJson({ reports: [{ id: "r1", title: "Weekly report" }] });
      }
      return okJson({});
    });
    await render(<SemanticSearchTab />);
    setInputValue(container.querySelector("input")!, "weekly");
    await submitForm();
    expect(text()).toContain("Weekly report");
    expect(text()).toContain("semantic: true");
  });

  it("memory tab searches via searchMemory and renders chunks natively", async () => {
    stubFetch((url) => {
      if (url === "/api/memory/search") {
        return okJson({
          chunks: [{ summary: "Plan recalled", operation: "plan", success: true, score: 0.8 }],
        });
      }
      return okJson({});
    });
    await render(<MemorySearchTab />);
    setInputValue(container.querySelector("input")!, "plan");
    await submitForm();
    expect(text()).toContain("Plan recalled");
    expect(text()).toContain("plan");
  });

  it("knowledge tab posts to /api/search/knowledge and discloses catalog scoring", async () => {
    stubFetch((url) => {
      if (url === "/api/search/knowledge") {
        return okJson({
          query: "screener",
          count: 1,
          results: [
            {
              id: "k1",
              title: "Stock screener",
              type: "capability",
              category: "Stocks",
              summary: "Screen stocks",
              details: "Details",
              howToUse: ["Open screeners"],
              targetTab: "screeners",
              relevanceScore: 42,
            },
          ],
          formattedAnswer: "",
        });
      }
      return okJson({});
    });
    await render(<KnowledgeTab />);
    setInputValue(container.querySelector("input")!, "screener");
    await submitForm();
    expect(text()).toContain("Stock screener");
    expect(text()).toContain("42");
    expect(text()).toContain("keyword-matched");
  });

  it("tools tab fetches the served catalog once and filters it", async () => {
    const calls = stubFetch(() =>
      okJson({
        tools: [
          {
            name: "knowledge_search",
            description: "Search the knowledge base",
            scope: "mcp:read",
            inputSchema: { type: "object", properties: {}, required: [] },
          },
          {
            name: "ai_search_financial_docs",
            description: "Search financial documents",
            scope: "mcp:read",
            inputSchema: { type: "object", properties: {}, required: [] },
          },
        ],
        resources: [],
        prompts: [],
        server: {
          name: "openaimp",
          title: "Multi-Agent Studio Enterprise MCP Server",
          version: "1.0.0",
          protocolVersion: "2024-11-05",
        },
      }),
    );
    await render(<ToolSearchTab />);
    // #6438: the tab reads the served catalogue (one fetch on mount).
    // Both tools come from it — ai_search_financial_docs was missing
    // from the old hand-maintained client catalog.
    expect(calls.length).toBe(1);
    expect(calls[0].url).toContain("/api/v2/mcp/catalogs");
    setInputValue(container.querySelector("input")!, "ai_search_financial_docs");
    await submitForm();
    expect(calls.length).toBe(1);
    expect(text()).toContain("ai_search_financial_docs");
  });
});

describe("#2120 slice 1 existing surfaces still render", () => {
  it("ReportsPanel, MemoryBrowser, McpApiExplorer render without throwing", async () => {
    stubFetch(() => okJson({ reports: [], runs: [], chunks: [] }));
    await render(<ReportsPanel />);
    expect(text().length).toBeGreaterThan(0);
  });

  it("MemoryBrowser renders", async () => {
    stubFetch(() => okJson({ chunks: [] }));
    await render(<MemoryBrowser />);
    expect(text().length).toBeGreaterThan(0);
  });

  it("McpApiExplorer renders", async () => {
    // #6438: the explorer fetches the served catalogue on mount — a
    // valid payload exercises the success path (the hero plus the
    // first tool), not the load-error path.
    stubFetch(() =>
      okJson({
        tools: [
          {
            name: "knowledge_search",
            description: "Search the knowledge base",
            scope: "mcp:read",
            inputSchema: { type: "object", properties: {}, required: [] },
          },
        ],
        resources: [],
        prompts: [],
        server: {
          name: "openaimp",
          title: "Multi-Agent Studio Enterprise MCP Server",
          version: "1.0.0",
          protocolVersion: "2024-11-05",
        },
      }),
    );
    await render(<McpApiExplorer />);
    expect(text()).toContain("MCP");
    expect(text()).toContain("knowledge_search");
  });
});

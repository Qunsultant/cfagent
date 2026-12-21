/**
 * SupraKno one-schema door registry (#7793), following the SupraTik
 * doors/operations.ts pattern. SSOT for both doors:
 * api_kno_<operation> (Hono/OpenAPI, /api/v2/kno/...) and
 * mcp_kno_<operation> (MCP tool) share the identical remainder,
 * generated from this one registry. The seven KNOWLEDGE/WEB
 * operations migrated off PlatformCommandRegistry / McpToolFactory:
 * knowledge_search, query_platform_knowledge, execute_nlq,
 * web_search, web_fetch, ai_search_financial_docs,
 * ai_search_agent_search. No legacy handler, alias, fallback, or
 * command layer: UX consumes the API directly, MCP clients consume
 * the tool directly, both call the same core in ../core.
 *
 * Coded refusals are preserved in-band: a core throw carrying a
 * stable `code` (web_search_provider_not_configured,
 * web_fetch_*, nlq_execution_unavailable, ...) becomes envelope
 * data { ok: false, code, error } — never a fabricated result.
 */
import { declareToolScope, type McpScope } from "@supra/sec/authz/mcpPermissionPorts";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Env } from "../../../types";
import { noopKnoAudit, type KnoDoorContext } from "../ports/context";
import { knoKnowledgeSearch, knoQueryPlatformKnowledge } from "../core/knowledge";
import { knoWebFetch, knoWebSearch } from "../core/web";
import { knoAiSearchAgentSearch, knoAiSearchFinancialDocs } from "../core/aiSearch";
import { knoExecuteNlq } from "../core/nlq";

export const SUPRAKNO_SLUG = "kno" as const;
export const knoApiNameFor = (operation: string) => "api_kno_" + operation;
export const knoMcpNameFor = (operation: string) => "mcp_kno_" + operation;

export const knoKnowledgeInputSchema = z.object({
  query: z.string().min(1).describe("Search query or natural language inquiry"),
  mode: z.string().optional().describe("KNOWLEDGE_MODE run override"),
  category: z.string().optional().describe("Category filter, honored only in platform mode"),
});
export const knoPlatformKnowledgeInputSchema = z.object({
  query: z.string().min(1).describe("Question or topic regarding platform capabilities, workflows, or usage"),
  category: z.string().optional().describe("Optional category filter"),
  mode: z.string().optional().describe("KNOWLEDGE_MODE run override"),
});
export const knoNlqInputSchema = z.object({
  query: z.string().min(1).describe("Natural language query to execute over SQLite database"),
  mode: z.string().optional().describe("NLQ port contract for this call: 'rest' or 'mcp'"),
});
export const knoWebSearchInputSchema = z.object({
  query: z.string().min(1).describe("Web search query"),
  count: z.number().optional().describe("Maximum results, clamped to 1–10 (default 5)"),
});
export const knoWebFetchInputSchema = z.object({
  url: z.string().describe("The page URL to fetch (http or https)"),
  timeoutMs: z.number().optional().describe("Per-fetch timeout in ms, clamped to 1–30000 (default 10000)"),
  maxTextChars: z.number().optional().describe("Cap on returned text length, clamped to 1–20000 (default 20000)"),
});
export const knoAiSearchInputSchema = z.object({
  query: z.string().describe("Natural language query e.g. NVDA data center revenue or PDT margin rules"),
  limit: z.number().optional().describe("Maximum documents to return (default: 5)"),
});
export const knoOutputSchema = z.object({
  operation: z.string(),
  apiName: z.string(),
  mcpName: z.string(),
  data: z.unknown(),
});
export type KnoOutput = z.infer<typeof knoOutputSchema>;

export interface KnoDoorOperation {
  operation: string;
  apiName: string;
  mcpName: string;
  description: string;
  scope: McpScope;
  method: "post";
  path: string;
  inputSchema: z.ZodTypeAny;
  outputSchema: typeof knoOutputSchema;
  handler: (env: Env, input: Record<string, unknown>, callerLogin?: string, extras?: Partial<KnoDoorContext>) => Promise<KnoOutput>;
}

const envelope = (operation: string, data: unknown): KnoOutput => ({
  operation,
  apiName: knoApiNameFor(operation),
  mcpName: knoMcpNameFor(operation),
  data,
});

type KnoCoreFn = (input: never, context: KnoDoorContext) => Promise<unknown>;

function define(
  operation: string,
  description: string,
  scope: McpScope,
  inputSchema: z.ZodTypeAny,
  core: KnoCoreFn,
): KnoDoorOperation {
  return {
    operation,
    apiName: knoApiNameFor(operation),
    mcpName: knoMcpNameFor(operation),
    description,
    scope,
    method: "post",
    path: "/api/v2/kno/" + knoApiNameFor(operation),
    inputSchema,
    outputSchema: knoOutputSchema,
    handler: async (env, input, callerLogin, extras) => {
      const context: KnoDoorContext = { env, callerLogin, audit: noopKnoAudit, ...extras };
      try {
        return envelope(operation, await core(input as never, context));
      } catch (err) {
        const code =
          err && typeof err === "object" && "code" in err && typeof (err as { code: unknown }).code === "string"
            ? (err as { code: string }).code
            : undefined;
        // Only stable snake_case refusal codes ride in-band; a
        // BusinessError carrying a plain validation message (code ===
        // message, policy-gate m1 conversion) keeps the legacy throw.
        if (code && /^[a-z][a-z0-9_]*$/.test(code)) {
          return envelope(operation, {
            ok: false,
            code,
            error: err instanceof Error ? err.message : String(err),
          });
        }
        throw err;
      }
    },
  };
}

export const SUPRAKNO_DOOR_OPERATIONS: KnoDoorOperation[] = [
  define(
    "knowledge_search",
    "Search the organization's enterprise knowledge base using Cloudflare AI Search RAG with Vectorize index retrieval, with automatic fallback to platform capabilities and workflows.",
    "mcp:read",
    knoKnowledgeInputSchema,
    knoKnowledgeSearch as KnoCoreFn,
  ),
  define(
    "query_platform_knowledge",
    "Retrieve authoritative information on platform capabilities, 8 core workflows, 8 quantitative FAQs/playbooks, 6 decisioning & logic engines (including PickBestTrades and screeners), and step-by-step instructions on how to use them through chat or UI tabs.",
    "mcp:read",
    knoPlatformKnowledgeInputSchema,
    knoQueryPlatformKnowledge as KnoCoreFn,
  ),
  define(
    "execute_nlq",
    "Submit a natural-language database, market-data, or options-strategy query as an asynchronous job.",
    "mcp:execute",
    knoNlqInputSchema,
    knoExecuteNlq as KnoCoreFn,
  ),
  define(
    "web_search",
    "Search the open web through the configured provider chain — free/keyless first: SearXNG (when SEARXNG_BASE_URL is set), DuckDuckGo (keyless), then Brave (when keyed) — and return result titles, URLs, and snippets with the provider that served named in the result. A provider failure falls through to the next; an empty chain fails with a named web_search_provider_not_configured error and an exhausted chain with web_search_all_providers_failed — it never fabricates results. For platform documentation use mcp_kno_query_platform_knowledge; for the internal corpus use mcp_kno_knowledge_search.",
    "mcp:read",
    knoWebSearchInputSchema,
    knoWebSearch as KnoCoreFn,
  ),
  define(
    "web_fetch",
    "Fetch one web page by URL with a plain Worker fetch and return its readable text: for HTML, the page title plus body text extracted with the same extractor BrowserAgent's fetch fallback uses; for plain-text or JSON responses, the body as-is. The result names the final URL after redirects, the HTTP status, the content type, and whether the content was truncated at the hard limits (30s max timeout, 2 MiB body cap, 20,000-char text cap — truncation is flagged, never silent). Non-2xx responses, unsupported content types, invalid or non-http(s) URLs, and timeouts fail with named web_fetch_* errors; content is never fabricated.",
    "mcp:read",
    knoWebFetchInputSchema,
    knoWebFetch as KnoCoreFn,
  ),
  define(
    "ai_search_financial_docs",
    "Perform semantic search across SEC 10-K/10-Q filings, broker rules, and options disclosures. Answers come from the live AI Search instance only, reached through the AiSearchAgent (the namespace binding) since #3342 retired the public-endpoint REST transport: when the instance does not serve, the result carries zero documents and a `degraded` reason — never substitute documents. Generated-report results, when indexed, are served only to the report owner's login.",
    "mcp:read",
    knoAiSearchInputSchema,
    knoAiSearchFinancialDocs as KnoCoreFn,
  ),
  define(
    "ai_search_agent_search",
    "Search the Cloudflare AI Search instance through the AiSearchAgent — the fleet's agent door onto the same instance the SearchHub knowledge surface serves. Searches the knowledge corpus, plus generated reports that have been indexed into the instance (report results are served only to the report's owner, and exist only when report indexing has run). Results are labelled with the serving path and keep their provenance; a degraded answer is returned as degraded — stated in the answer text — never dressed up as live results.",
    "mcp:read",
    knoAiSearchInputSchema,
    knoAiSearchAgentSearch as KnoCoreFn,
  ),
];

export const SUPRAKNO_DOOR_CATALOGUE = SUPRAKNO_DOOR_OPERATIONS.map((op) => ({
  operation: op.operation,
  apiName: op.apiName,
  mcpName: op.mcpName,
  method: op.method,
  path: op.path,
  scope: op.scope,
  description: op.description,
}));

export const SUPRAKNO_MCP_TOOL_METADATA = SUPRAKNO_DOOR_OPERATIONS.map((op) => ({
  name: op.mcpName,
  scope: op.scope,
  executionMode: "sync" as const,
  description: op.description,
}));

export function registerSupraKnoMcpTools(
  server: McpServer,
  env: Env,
  caller?: { userLogin: string },
): void {
  for (const op of SUPRAKNO_DOOR_OPERATIONS) {
    declareToolScope(op.mcpName, op.scope);
    server.registerTool(
      op.mcpName,
      { description: op.description, inputSchema: op.inputSchema },
      async (args: unknown) => {
        const input = op.inputSchema.parse(args ?? {}) as Record<string, unknown>;
        const output = op.outputSchema.parse(await op.handler(env, input, caller?.userLogin));
        return { content: [{ type: "text" as const, text: JSON.stringify(output) }] };
      },
    );
  }
}

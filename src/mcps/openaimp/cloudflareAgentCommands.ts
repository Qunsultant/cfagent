/**
 * MCP Tool Commands for Cloudflare Agents Advanced Capabilities
 *
 * Remaining registry commands after #7793 moved the SupraRSI
 * operations (browser, webhook, sandbox, backtest, think, TWAP) to
 * direct SupraRSI doors: only the AI Search commands stay here.
 * - ai_search_financial_docs (AI Search)
 * - ai_search_agent_search (AiSearchAgent door — the instance through the agent, #2250)
 */

import type { IMcpToolCommand, McpToolContext } from "../../patterns/interfaces";
import { z } from "zod";
import {
  aiSearchAgentResultToQueryResponse,
  runAiSearchPaths,
} from "../../agents/aiSearchPaths";
import type {
  AiSearchAgentErrorToken,
  AiSearchAgentResultItem,
  AiSearchAgentSearchResult,
  AiSearchPath,
} from "../../agents/aiSearchPaths";
import { AgentErrorCode } from "../../aspects/errorCodes";

/**
 * 7. AI Search Financial Docs Command
 */
export class AISearchFinancialDocsCommand implements IMcpToolCommand<{ query: string; limit?: number }> {
  readonly name = "ai_search_financial_docs";
  readonly description = "Perform semantic search across SEC 10-K/10-Q filings, broker rules, and options disclosures. Answers come from the live AI Search instance only, reached through the AiSearchAgent (the namespace binding) since #3342 retired the public-endpoint REST transport: when the instance does not serve, the result carries zero documents and a `degraded` reason (the built-in fallback corpus was removed by #1169 S3) — never substitute documents. Generated-report results, when indexed, are served only to the report owner's login: the caller's session login is threaded through and other logins' reports are withheld.";
  readonly zodSchema = z.object({
    query: z.string().describe("Natural language query e.g. NVDA data center revenue or PDT margin rules"),
    limit: z.number().optional().describe("Maximum documents to return (default: 5)"),
  });

  async execute(input: { query: string; limit?: number }, context: McpToolContext) {
    // Issue #3342: this command called AiSearchInstanceService
    // (the public-endpoint REST transport) directly. It now
    // dispatches through the AiSearchAgent's Durable Object door —
    // the same door the ai_search_agent_search command below uses
    // (fixed service instance; the caller's session login threaded
    // as callerLogin, which GIVES this command the #2246 per-login
    // report discipline the REST path never had) — and shapes the
    // typed result into the AISearchQueryResponse contract this
    // command has always returned, via the one mapping the Search
    // Hub /search/agent route shares. An absent binding answers
    // the degraded contract (endpoint_not_configured, zero
    // documents), exactly the answer the retired service gave when
    // its endpoint was unset — never a throw, never fabricated rows.
    const callerLogin =
      typeof context.sessionId === "string" && context.sessionId.trim()
        ? context.sessionId
        : undefined;
    const agentResult = await runAiSearchPaths(context.env as any, input.query, {
      callerLogin,
      limit: input.limit || 5,
    });
    const result = aiSearchAgentResultToQueryResponse(input.query, agentResult);
    context.audit("ai_search.query", "search", {
      query: input.query,
      matches: result.totalMatches,
      ...(result.degraded ? { degraded: result.degraded } : {}),
    });
    return result;
  }
}

/**
 * 9. AI Search Agent Search Command (issue #2250)
 *
 * The orchestrator's chat door onto AiSearchAgent (#2223): until
 * this command, the agent was reachable over A2A and by direct
 * method call, but NOT from a chat turn, so there was no way to ask
 * in chat for a search over the AI Search instance — or over the
 * generated reports #2246 indexes into it.
 *
 * The call is the agent's direct search() (the deterministic RPC
 * door — retrieval is exact work, not a judgment turn), resolved
 * through the AI_SEARCH_AGENT Durable Object binding on the fixed
 * service instance below. The instance is a SERVICE instance: the
 * agent is stateless search, the same instance the A2A door
 * addresses (the aisearch resolution carries no instance override,
 * so its URL name is the instance name). The caller's login is
 * NEVER the instance name and NEVER read from tool arguments (the
 * schemas declare no login field): it is the turn's verified
 * session login, context.sessionId — the carrier every sibling
 * command uses — threaded as the search's callerLogin argument so
 * the agent's #2246 discipline serves report-type results only to
 * their owner. An empty session id passes NO callerLogin, leaving
 * the agent's safe default in force (report results withheld).
 *
 * The binding is declared in wrangler.jsonc but is not on the Env
 * type (the #2223 posture; the A2A dispatcher reads it the same
 * way). Its absence answers honestly as not_configured — the tool
 * never throws for configuration and never fabricates rows.
 *
 * Shaping never launders: a degraded agent answer is a degraded
 * tool answer — the text says so and carries the agent's degraded
 * note verbatim — and rows pass through with their S2 fields and
 * provenance exactly as the agent returned them.
 */
export interface AiSearchAgentToolData {
  ok: boolean;
  path?: AiSearchPath;
  degraded?: string;
  results: AiSearchAgentResultItem[];
  code?: AiSearchAgentErrorToken;
  errorToken?: AgentErrorCode;
  error?: string;
  correlationId: string;
}

export interface AiSearchAgentToolAnswer {
  text: string;
  data: AiSearchAgentToolData;
}

/** Shape one agent search result into the tool's { text, data } answer. */
function shapeAiSearchAgentAnswer(
  result: AiSearchAgentSearchResult,
): AiSearchAgentToolAnswer {
  const results = result.results ?? [];
  const data: AiSearchAgentToolData = {
    ok: result.ok,
    ...(result.path ? { path: result.path } : {}),
    ...(result.degraded ? { degraded: result.degraded } : {}),
    results,
    ...(result.code ? { code: result.code } : {}),
    ...(result.errorToken ? { errorToken: result.errorToken } : {}),
    ...(result.error ? { error: result.error } : {}),
    correlationId: result.correlationId,
  };
  let text: string;
  if (result.ok) {
    text = `AiSearchAgent search completed via the ${result.path ?? "unknown"} path: ${results.length} result(s) from the Cloudflare AI Search instance.`;
  } else {
    text = `AiSearchAgent search did not serve live results${result.code ? ` (${result.code})` : ""}: ${result.error ?? "unknown error"}`;
  }
  if (result.degraded && !text.includes(result.degraded)) {
    text += ` Degraded: ${result.degraded}`;
  }
  return { text, data };
}

export class AISearchAgentSearchCommand implements IMcpToolCommand<{ query: string; limit?: number }> {
  readonly name = "ai_search_agent_search";
  readonly description = "Search the Cloudflare AI Search instance through the AiSearchAgent — the fleet's agent door onto the same instance the SearchHub knowledge surface serves. Searches the knowledge corpus, plus generated reports that have been indexed into the instance (report results are served only to the report's owner, and exist only when report indexing has run). Results are labelled with the serving path and keep their provenance; a degraded answer is returned as degraded — stated in the answer text — never dressed up as live results.";
  readonly zodSchema = z.object({
    query: z.string().describe("Natural language query e.g. NVDA data center revenue, PDT margin rules, or the topic of a generated report"),
    limit: z.number().optional().describe("Maximum results to return (default: 5)"),
  });

  async execute(input: { query: string; limit?: number }, context: McpToolContext): Promise<AiSearchAgentToolAnswer> {
    const callerLogin =
      typeof context.sessionId === "string" && context.sessionId.trim()
        ? context.sessionId
        : undefined;
    const result = await runAiSearchPaths(context.env as any, input.query, {
      callerLogin,
      limit: input.limit || 5,
    });
    const answer = shapeAiSearchAgentAnswer(result);
    context.audit("ai_search_agent.query", "search", {
      query: input.query,
      ok: result.ok,
      path: result.path,
      matches: answer.data.results.length,
      degraded: Boolean(result.degraded),
    });
    return answer;
  }
}

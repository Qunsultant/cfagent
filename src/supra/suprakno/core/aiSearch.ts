/**
 * SupraKno AI-search core (#7793) — moved, not copied, from
 * AISearchFinancialDocsCommand and AISearchAgentSearchCommand in
 * src/mcps/openaimp/cloudflareAgentCommands.ts (only those two; the
 * file's other commands stay). Both dispatch through
 * runAiSearchPaths (#3342 namespace binding); an absent/unserving
 * instance answers the degraded contract with zero documents —
 * never a throw for configuration, never fabricated rows. The
 * verified caller login is threaded so report results are served
 * only to their owner (#2246).
 */
import {
  aiSearchAgentResultToQueryResponse,
  runAiSearchPaths,
} from "../../../agents/aiSearchPaths";
import type {
  AiSearchAgentErrorToken,
  AiSearchAgentResultItem,
  AiSearchAgentSearchResult,
  AiSearchPath,
} from "../../../agents/aiSearchPaths";
import type { AgentErrorCode } from "../../../aspects/errorCodes";
import type { KnoDoorContext } from "../ports/context";

export interface KnoAiSearchInput { query: string; limit?: number }

export async function knoAiSearchFinancialDocs(input: KnoAiSearchInput, context: KnoDoorContext) {
  const callerLogin =
    typeof context.callerLogin === "string" && context.callerLogin.trim()
      ? context.callerLogin
      : undefined;
  const agentResult = await runAiSearchPaths(context.env, input.query, {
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
function shapeAiSearchAgentAnswer(result: AiSearchAgentSearchResult): AiSearchAgentToolAnswer {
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

export async function knoAiSearchAgentSearch(
  input: KnoAiSearchInput,
  context: KnoDoorContext,
): Promise<AiSearchAgentToolAnswer> {
  const callerLogin =
    typeof context.callerLogin === "string" && context.callerLogin.trim()
      ? context.callerLogin
      : undefined;
  const result = await runAiSearchPaths(context.env, input.query, {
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

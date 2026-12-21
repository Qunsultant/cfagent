/**
 * SupraKno web core (#7793) — moved, not copied, from
 * WebSearchCommand (src/mcps/openaimp/webSearchCommands.ts, #2731)
 * and WebFetchCommand (src/mcps/openaimp/webFetchCommands.ts, #2760).
 * Failure honesty is preserved: an empty provider chain throws
 * WebSearchError `web_search_provider_not_configured`, an exhausted
 * chain `web_search_all_providers_failed`, and WebFetchError codes
 * propagate — the door layer surfaces them as coded refusals, never
 * fabricated or silently-empty results.
 */
import { BusinessError } from "../../../outcomes/outcomeAspects";
import { WebSearchError, executeWebSearch } from "../../../services/webSearch";
import { fetchWebPage, WebFetchError, type WebFetchResult } from "../../../services/webFetch";
import type { KnoDoorContext } from "../ports/context";

export async function knoWebSearch(
  input: { query: string; count?: number },
  context: KnoDoorContext,
) {
  const query = String(input.query || "").trim();
  if (!query) throw new BusinessError("query is required");
  try {
    const outcome = await executeWebSearch(context.env, query, input.count);
    context.audit("mcp.tool_called", "orchestrator", {
      tool: "mcp_kno_web_search",
      query,
      provider: outcome.provider,
      count: outcome.count,
    });
    return { query: outcome.query, provider: outcome.provider, count: outcome.count, results: outcome.results };
  } catch (err) {
    if (err instanceof WebSearchError && err.code !== "web_search_provider_error") {
      context.audit("web_search.config_error", "orchestrator", {
        tool: "mcp_kno_web_search",
        code: err.code,
        provider: err.provider ?? "",
      });
    }
    throw err;
  }
}

export interface KnoWebFetchInput { url: string; timeoutMs?: number; maxTextChars?: number }

export async function knoWebFetch(
  input: KnoWebFetchInput,
  context: KnoDoorContext,
): Promise<WebFetchResult> {
  try {
    const result = await fetchWebPage(input.url, {
      timeoutMs: input.timeoutMs,
      maxTextChars: input.maxTextChars,
    });
    context.audit("mcp.tool_called", "orchestrator", {
      tool: "mcp_kno_web_fetch",
      url: result.url,
      finalUrl: result.finalUrl,
      status: result.status,
      truncated: result.truncated,
      actingLogin: context.callerLogin ?? null,
    });
    return result;
  } catch (err) {
    if (err instanceof WebFetchError) {
      context.audit("web_fetch.fetch_error", "orchestrator", {
        tool: "mcp_kno_web_fetch",
        code: err.code,
        status: err.status ?? null,
        url: String(input?.url ?? ""),
        actingLogin: context.callerLogin ?? null,
      });
    }
    throw err;
  }
}

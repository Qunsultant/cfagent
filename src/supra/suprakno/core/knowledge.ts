/**
 * SupraKno knowledge core (#7793) — moved, not copied, from
 * KnowledgeSearchCommand / QueryPlatformKnowledgeCommand in
 * src/mcps/openaimp/commands.ts. The two contracts are preserved
 * verbatim: "search" (AI-search attempt over the namespace binding,
 * platform fallback max 3, chunks ≤5, no-throw error shape) and
 * "platform" (always platform corpus, max 5, optional category,
 * `results` shape), dispatched by KNOWLEDGE_MODE (#1723) with each
 * operation's legacy contract as its builtin default.
 */
import { BusinessError } from "../../../outcomes/outcomeAspects";
import { searchPlatformKnowledge } from "../../../services/platformKnowledge";
import { searchAiSearchNamespaceChunks } from "../../../agents/aiSearchPaths";
import {
  KNOWLEDGE_MODE_SWITCH,
  knowledgeConfigErrorEvent,
  levelsForKnowledge,
  resolveKnowledgeMode,
  type KnowledgeMode,
} from "../../../config/knowledgeMemoryModes";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import type { KnoDoorContext } from "../ports/context";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/suprakno/core/knowledge",
});

/** #1723: resolves KNOWLEDGE_MODE run > session > user > env > builtin. */
function resolveKnowledgeForTool(
  context: KnoDoorContext,
  run: unknown,
  legacy: KnowledgeMode,
): KnowledgeMode {
  const resolved = resolveKnowledgeMode(
    levelsForKnowledge(
      context.scopedKnowledgeModes,
      run,
      (context.env as unknown as Record<string, unknown> | undefined)?.[KNOWLEDGE_MODE_SWITCH],
    ),
    legacy,
  );
  if (resolved.invalid) {
    structuredLog.error(knowledgeConfigErrorEvent(), {
      message: `[knowledge] invalid ${KNOWLEDGE_MODE_SWITCH} value ${JSON.stringify(resolved.raw)} — failing closed to "${legacy}"`,
      switch: KNOWLEDGE_MODE_SWITCH,
      raw: resolved.raw ?? null,
      resolved: legacy,
    });
    context.audit(knowledgeConfigErrorEvent(), "orchestrator", {
      setting: KNOWLEDGE_MODE_SWITCH,
      value: resolved.raw ?? "",
      resolved: legacy,
    });
  }
  return resolved.mode;
}

/** #1723: maps a platform-knowledge result into the search `chunks` shape. */
function platformResultToChunks(result: ReturnType<typeof searchPlatformKnowledge>) {
  return result.results.map((r) => ({
    id: r.id,
    title: r.title,
    text: `${r.summary}\n\nDetails: ${r.details}\n\nHow to Use:\n${r.howToUse.join("\n")}`,
    targetTab: r.targetTab,
    samplePrompt: r.samplePrompt,
    score: 1.0,
  }));
}

/** The "search" contract (knowledge_search legacy verbatim, #1723/#3342). */
async function runSearchContract(query: string, context: KnoDoorContext, toolName: string) {
  const isPlatformQuery = /\b(platform|capability|capabilities|workflow|workflows|screener|screening|options\s*flow|builder|payoff|hitl|guardrail|etrade|did|schedule|cron|nlq|how\s+to|pickbesttrades|faq)\b/i.test(query);
  try {
    const callerLogin =
      typeof context.callerLogin === "string" && context.callerLogin.trim()
        ? context.callerLogin
        : undefined;
    const outcome = await searchAiSearchNamespaceChunks(context.env, query, { callerLogin });
    if (!outcome.ok && outcome.code === "search_failed") {
      throw new BusinessError(outcome.error ?? "AI Search namespace search failed");
    }
    const chunks: unknown[] = outcome.ok ? (outcome.chunks ?? []) : [];
    if (chunks.length === 0 || isPlatformQuery) {
      const platformResult = searchPlatformKnowledge(query, { maxResults: 3 });
      if (platformResult.count > 0) {
        context.audit("mcp.tool_called", "orchestrator", { tool: toolName, query, count: platformResult.count, source: "platform_knowledge" });
        return {
          query,
          count: platformResult.count,
          chunks: platformResultToChunks(platformResult),
          answer: platformResult.formattedAnswer,
          message: `Retrieved ${platformResult.count} platform capability documentation guides from the internal Platform Knowledge Base.`,
        };
      }
    }
    context.audit("mcp.tool_called", "orchestrator", { tool: toolName, query, count: chunks.length });
    return {
      query,
      count: chunks.length,
      chunks: chunks.slice(0, 5),
      message: chunks.length > 0
        ? `Retrieved ${chunks.length} factual documents from Cloudflare AI Search.`
        : "No custom indexed documents found in the Cloudflare AI Search knowledge base. Synthesize a helpful, authoritative response from general knowledge, clearly informing the user that no specific internal documents were indexed.",
    };
  } catch (err) {
    const platformResult = searchPlatformKnowledge(query, { maxResults: 3 });
    if (platformResult.count > 0) {
      return {
        query,
        count: platformResult.count,
        chunks: platformResultToChunks(platformResult),
        answer: platformResult.formattedAnswer,
        message: `Retrieved ${platformResult.count} platform capability documentation guides from the internal Platform Knowledge Base.`,
      };
    }
    return { error: err instanceof Error ? err.message : "Search request failed", query, count: 0, chunks: [] };
  }
}

/** The "platform" contract (query_platform_knowledge legacy verbatim, #1723). */
function runPlatformContract(
  query: string,
  category: string | undefined,
  context: KnoDoorContext,
  toolName: string,
) {
  const result = searchPlatformKnowledge(query, { category, maxResults: 5 });
  context.audit("mcp.tool_called", "orchestrator", { tool: toolName, query, count: result.count });
  return { query, count: result.count, results: result.results, answer: result.formattedAnswer };
}

export interface KnoKnowledgeSearchInput { query: string; mode?: string; category?: string }

export async function knoKnowledgeSearch(input: KnoKnowledgeSearchInput, context: KnoDoorContext) {
  const query = String(input.query || "").trim();
  if (!query) throw new BusinessError("query is required");
  const mode = resolveKnowledgeForTool(context, input.mode, "search");
  if (mode === "platform") return runPlatformContract(query, input.category, context, "mcp_kno_knowledge_search");
  return runSearchContract(query, context, "mcp_kno_knowledge_search");
}

export async function knoQueryPlatformKnowledge(input: KnoKnowledgeSearchInput, context: KnoDoorContext) {
  const query = String(input.query || "").trim();
  if (!query) throw new BusinessError("query is required");
  const mode = resolveKnowledgeForTool(context, input.mode, "platform");
  if (mode === "search") return runSearchContract(query, context, "mcp_kno_query_platform_knowledge");
  return runPlatformContract(query, input.category, context, "mcp_kno_query_platform_knowledge");
}

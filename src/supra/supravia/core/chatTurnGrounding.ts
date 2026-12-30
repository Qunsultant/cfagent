/** Chat-turn grounding assembly: session facts, vector recall and graph context. */
import { resolveAgentDbBinding } from "../../../data/d1RetentionAdapters";
import { createOrmPorts } from "../../../data/createOrmPorts";
import { VectorMemory, vectorMemoryForEnv } from "../../../memory/vector-memory";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec";
import { structuredLog, type ChatTurnHelpersDeps } from "./chatTurnTools";

/** Grounding for the turn prompt: session facts + best-effort vector recall. */
export async function assembleGrounding(
  // #6983: the composed pair leads every handler signature (see createTurnTools).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ChatTurnHelpersDeps,
  userText: string,
): Promise<{ memoryContext: string; vectorContext: string }> {
  void execution;
  void universal;
  // #7530 DO-exit: memory port over D1 (AGENT_DB), async.
  const activeMemories = await createOrmPorts(resolveAgentDbBinding(deps.env)).memory.listRecent(8);
  const memoryContext =
    activeMemories.length > 0
      ? `\nActive Persistent Memory (SQLite Session Facts):\n` +
        activeMemories.map((m) => `- ${m.key}: "${m.value}"`).join("\n")
      : "";
  let vectorContext = "";
  let recalledSummaries: string[] = [];
  const vectorizeBinding = (deps.env as any).VECTOR_MEMORY;
  if (userText && userText.trim().length > 0 && (deps.env as any).AI && vectorizeBinding) {
    try {
      const vm = vectorMemoryForEnv(deps.env, vectorizeBinding);
      const chunks = await vm.recallForPlan(userText);
      recalledSummaries = chunks.map((c) => c.summary);
      if (chunks.length > 0) {
        vectorContext = `\nRelevant past outcomes (vector memory, most similar first):\n${VectorMemory.brief(chunks)}`;
      }
    } catch (err) {
      structuredLog.warn("chatTurnHelpers.vector_recall_failed", {
        message: "[VectorMemory] recall failed:",
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  // Issue #1740 (Hybrid RAG): append graph-adjacent market
  // context to the turn prompt ONLY when expansion yields rows.
  // Unbound graph, empty graph, or any graph error means
  // byte-identical prior behavior (formatGraphContext("") is "").
  // This plugs retrieval into the actor turn path; it does not
  // replace the turn path or the dense leg above.
  if (userText && userText.trim().length > 0 && (deps.env as any).AGENT_DB) {
    try {
      const { createMarketGraphAdapter, ensureMarketGraphTables } =
        await import("../../../retrieval/createRetrievalPorts");
      const { expandGraphContext, formatGraphContext } =
        await import("../../../retrieval/hybridRetrieval");
      const { resolveIaaaTenant } = await import("@supra/sec");
      const adapter = createMarketGraphAdapter(deps.env as any);
      if (adapter) {
        await ensureMarketGraphTables(adapter);
        const expanded = await expandGraphContext(
          adapter,
          resolveIaaaTenant(deps.env as any),
          userText,
          recalledSummaries,
          { graphTopK: 12 },
        );
        vectorContext += formatGraphContext(expanded.rows);
      }
    } catch (err) {
      structuredLog.warn("chatTurnHelpers.turn_graph_expansion_failed", {
        message: "[retrieval] turn graph expansion failed, dense-only:",
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return { memoryContext, vectorContext };
}

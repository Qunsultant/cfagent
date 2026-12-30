/**
 * Issue #164 / #7352 Wave 3C: typed `openapi-fetch` client for VectorMemory browser.
 */
import { platformApiClient } from "../../../client/v2/apiClient";

export interface MemoryChunk {
  summary: string;
  operation: string;
  success: boolean;
  score: number;
}

export async function searchMemory(
  query: string,
  opts: { topK?: number; operationFilter?: string } = {}
): Promise<{ chunks: MemoryChunk[] }> {
  const { data, error } = await platformApiClient.POST("/api/memory/search", {
    body: {
      query,
      topK: opts.topK ?? 10,
      operationFilter: opts.operationFilter,
    },
  });
  const rec = (data ?? {}) as { chunks?: MemoryChunk[]; error?: string };
  if (error || !data) {
    const errRec = (error ?? rec) as { error?: string } | undefined;
    throw new Error(errRec?.error || "Memory search failed.");
  }
  return { chunks: rec.chunks || [] };
}

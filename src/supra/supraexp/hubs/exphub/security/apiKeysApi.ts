/**
 * Client for the per-user API key endpoints (issue #180):
 * GET/POST /api/v2/sec/api-keys and DELETE /api/v2/sec/api-keys/:id.
 *
 * Keys authenticate EXTERNAL MCP clients to /mcp as the user who minted
 * them. The plaintext secret is returned exactly once, by the mint call;
 * every other response carries metadata only.
 */

import { apiFetch } from "../../../../../client/apiFetch";
import { platformApiClient } from "../../../../../client/v2/apiClient";

export interface ApiKeyInfo {
  id: string;
  label: string;
  /** Non-secret display prefix, e.g. "cfk_Ab3dEf7h". */
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

async function send<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await apiFetch(path, init);
  const data = (await resp.json().catch(() => ({}))) as T & { error?: string };
  if (!resp.ok) throw new Error(data.error || `Request failed (${resp.status})`);
  return data;
}

export async function fetchApiKeys(): Promise<ApiKeyInfo[]> {
  // #7390 slice 5: the typed client; `send` stays for the DELETE
  // (its path is not declared in the spec).
  const { data, error, response } = await platformApiClient.GET("/api/v2/sec/api-keys");
  if (!response.ok) {
    const message =
      typeof error === "object" &&
      error !== null &&
      typeof (error as { error?: unknown }).error === "string"
        ? (error as { error: string }).error
        : `Request failed (${response.status})`;
    throw new Error(message);
  }
  // Shape guard (issue #71): never hand the renderer a non-array.
  return Array.isArray(data?.keys) ? (data.keys as ApiKeyInfo[]) : [];
}

export async function mintApiKey(label: string): Promise<{ key: ApiKeyInfo; secret: string }> {
  const { data, error, response } = await platformApiClient.POST("/api/v2/sec/api-keys", {
    body: { label },
  });
  if (!response.ok) {
    const message =
      typeof error === "object" &&
      error !== null &&
      typeof (error as { error?: unknown }).error === "string"
        ? (error as { error: string }).error
        : `Request failed (${response.status})`;
    throw new Error(message);
  }
  return data as unknown as { key: ApiKeyInfo; secret: string };
}

export async function revokeApiKey(id: string): Promise<void> {
  await send<{ ok: boolean }>(`/api/v2/sec/api-keys/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

/** "2026-10-20 · 14:32" style timestamp for the key list; "Never" for unused keys. */
export function fmtApiKeyTime(iso: string | null): string {
  if (!iso) return "Never";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

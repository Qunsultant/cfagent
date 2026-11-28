/**
 * Client for the catalog surface endpoints (issue #6604, P0):
 * GET /api/catalog/entries, POST /api/catalog/entries, and
 * POST /api/catalog/entries/<id>/status.
 *
 * Shapes mirror src/agents/routes/catalog.ts. Throws on a non-OK
 * response carrying the server's named error code — callers render
 * the error, never a silent stale catalog. Mutations send the CSRF
 * header (apiFetch's csrfHeaders), the server gate's double-submit
 * token.
 */
import { apiFetch, csrfHeaders } from "./apiFetch";
import type {
  CatalogEntry,
  CatalogEntryInput,
  CatalogEntryStatus,
} from "../data/catalogPorts";

export type { CatalogEntry, CatalogEntryInput, CatalogEntryStatus };

async function readError(res: Response): Promise<string> {
  const data = (await res.json().catch(() => null)) as {
    error?: unknown;
    message?: unknown;
  } | null;
  if (typeof data?.error === "string") return data.error;
  return `HTTP ${res.status}`;
}

/** List entries, optionally filtered by kind. */
export async function listCatalogEntries(
  kind?: "stock" | "options",
): Promise<CatalogEntry[]> {
  const query = kind ? `?kind=${kind}` : "";
  const res = await apiFetch(`/api/catalog/entries${query}`, { method: "GET" });
  if (!res.ok) throw new Error(await readError(res));
  const data = (await res.json()) as { entries?: unknown };
  if (!Array.isArray(data.entries)) {
    throw new Error("catalog: malformed list response");
  }
  return data.entries as CatalogEntry[];
}

/** One entry by id. */
export async function getCatalogEntry(id: string): Promise<CatalogEntry> {
  const res = await apiFetch(`/api/catalog/entries/${encodeURIComponent(id)}`, {
    method: "GET",
  });
  if (!res.ok) throw new Error(await readError(res));
  const data = (await res.json()) as { entry?: unknown };
  if (!data.entry || typeof data.entry !== "object") {
    throw new Error("catalog: malformed entry response");
  }
  return data.entry as CatalogEntry;
}

/** Create an entry (draft). The server stamps createdAt/updatedAt when omitted. */
export async function createCatalogEntry(
  input: Omit<CatalogEntryInput, "createdAt" | "updatedAt"> & {
    createdAt?: string;
    updatedAt?: string;
  },
): Promise<CatalogEntry> {
  const res = await apiFetch("/api/catalog/entries", {
    method: "POST",
    headers: { ...csrfHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await readError(res));
  const data = (await res.json()) as { entry?: unknown };
  if (!data.entry || typeof data.entry !== "object") {
    throw new Error("catalog: malformed entry response");
  }
  return data.entry as CatalogEntry;
}

/** Lifecycle flip (draft → active, …) without writing a new version. */
export async function setCatalogEntryStatus(
  id: string,
  status: CatalogEntryStatus,
): Promise<CatalogEntry> {
  const res = await apiFetch(
    `/api/catalog/entries/${encodeURIComponent(id)}/status`,
    {
      method: "POST",
      headers: { ...csrfHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    },
  );
  if (!res.ok) throw new Error(await readError(res));
  const data = (await res.json()) as { entry?: unknown };
  if (!data.entry || typeof data.entry !== "object") {
    throw new Error("catalog: malformed entry response");
  }
  return data.entry as CatalogEntry;
}

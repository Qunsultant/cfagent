/**
 * Client for the catalog surface endpoints (issue #6604, P0):
 * GET /api/catalog/entries, POST /api/catalog/entries, and
 * POST /api/catalog/entries/<id>/status.
 *
 * Shapes mirror src/server/routes/handlers/catalog.ts. Throws on a non-OK
 * response carrying the server's named error code — callers render
 * the error, never a silent stale catalog. Mutations carry no CSRF
 * header (#7387): Hono's origin-based `csrf` middleware is the one
 * gate.
 */
import { apiFetch } from "./apiFetch";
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
    headers: { "Content-Type": "application/json" },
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
      headers: { "Content-Type": "application/json" },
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

/** One bundled file definition with its sync state against D1. */
export interface CatalogDefinitionSync {
  id: string;
  layer: "indicator" | "pattern" | "strategy" | "signal";
  kind: "stock" | "options";
  name: string;
  status: CatalogEntryStatus;
  definition: CatalogEntry["definition"];
  gates: Record<string, number>;
  inDb: boolean;
  definitionMatches: boolean | null;
  currentVersion: number | null;
  currentStatus: CatalogEntryStatus | null;
}

/** The bundled file definitions with per-id sync state (for the one-click load). */
export async function listCatalogDefinitions(): Promise<CatalogDefinitionSync[]> {
  const res = await apiFetch("/api/catalog/definitions", { method: "GET" });
  if (!res.ok) throw new Error(await readError(res));
  const data = (await res.json()) as { definitions?: unknown };
  if (!Array.isArray(data.definitions)) {
    throw new Error("catalog: malformed definitions response");
  }
  return data.definitions as CatalogDefinitionSync[];
}

/**
 * Write a new version of an entry (lands as a draft for review —
 * the route stamps status "draft"). Used by the file load and by
 * the UI's new-version flow.
 */
export async function updateCatalogEntry(
  id: string,
  input: {
    definition: CatalogEntry["definition"];
    gates: Record<string, number>;
    changeReason?: string;
  },
): Promise<CatalogEntry> {
  const res = await apiFetch(`/api/catalog/entries/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await readError(res));
  const data = (await res.json()) as { entry?: unknown };
  if (!data.entry || typeof data.entry !== "object") {
    throw new Error("catalog: malformed entry response");
  }
  return data.entry as CatalogEntry;
}

export interface CatalogLoadResult {
  created: number;
  updated: number;
  skipped: number;
  activated: number;
  entries: CatalogEntry[];
  catalogVersion: string;
}

/** Sync bundled file definitions into D1; activation is explicit by kind. */
export async function loadCatalogFileDefinitions(input: {
  kind?: "stock" | "options";
  activateKinds?: Array<"stock" | "options">;
} = {}): Promise<CatalogLoadResult> {
  const res = await apiFetch("/api/catalog/definitions/load", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await readError(res));
  const data = (await res.json()) as Partial<CatalogLoadResult>;
  if (!Array.isArray(data.entries) || typeof data.catalogVersion !== "string") {
    throw new Error("catalog: malformed load response");
  }
  return data as CatalogLoadResult;
}

export interface CatalogEntriesResult {
  entries: CatalogEntry[];
  catalogVersion: string;
}

/** Entries plus the server version stamp (cached-view refresh key). */
export async function fetchCatalogEntries(
  kind: "stock" | "options",
): Promise<CatalogEntriesResult> {
  const res = await apiFetch(`/api/catalog/entries?kind=${kind}`);
  if (!res.ok) throw new Error(await readError(res));
  const data = (await res.json()) as Partial<CatalogEntriesResult>;
  if (!Array.isArray(data.entries) || typeof data.catalogVersion !== "string") {
    throw new Error("catalog: malformed entries response");
  }
  return data as CatalogEntriesResult;
}

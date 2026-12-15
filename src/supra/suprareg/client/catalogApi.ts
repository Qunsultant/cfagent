/**
 * Typed client for the SupraReg catalog v2 routes (#7558).
 *
 * Consumes only the v2 OpenAPI contract through the generated
 * platform client — no hand-rolled fetch. Throws on a non-OK
 * response carrying the server's named error code — callers render
 * the error, never a silent stale catalog. Mutations carry no CSRF
 * header (#7387): Hono's origin-based `csrf` middleware is the one
 * gate.
 */
import { platformApiClient } from "../../../client/v2/apiClient";
import type {
  CatalogEntry,
  CatalogEntryInput,
  CatalogEntryStatus,
} from "../core/catalogPorts";

export type { CatalogEntry, CatalogEntryInput, CatalogEntryStatus };

function namedError(error: unknown, status: number): Error {
  const code = (error as { error?: unknown } | undefined)?.error;
  return new Error(typeof code === "string" ? code : `HTTP ${status}`);
}

/** List entries, optionally filtered by kind. */
export async function listCatalogEntries(
  kind?: "equity" | "options",
): Promise<CatalogEntry[]> {
  const { data, error, response } = await platformApiClient.GET(
    "/api/catalog/entries",
    { params: { query: kind ? { kind } : {} } },
  );
  if (!response.ok || !data) throw namedError(error, response.status);
  if (!Array.isArray(data.entries)) {
    throw new Error("catalog: malformed list response");
  }
  return data.entries as unknown as CatalogEntry[];
}

/** One entry by id. */
export async function getCatalogEntry(id: string): Promise<CatalogEntry> {
  const { data, error, response } = await platformApiClient.GET(
    "/api/catalog/entries/{id}",
    { params: { path: { id } } },
  );
  if (!response.ok || !data) throw namedError(error, response.status);
  if (!data.entry || typeof data.entry !== "object") {
    throw new Error("catalog: malformed entry response");
  }
  return data.entry as unknown as CatalogEntry;
}

/** Create an entry (draft). The server stamps createdAt/updatedAt when omitted. */
export async function createCatalogEntry(
  input: Omit<CatalogEntryInput, "createdAt" | "updatedAt"> & {
    createdAt?: string;
    updatedAt?: string;
  },
): Promise<CatalogEntry> {
  const { data, error, response } = await platformApiClient.POST(
    "/api/catalog/entries",
    { body: input as never },
  );
  if (!response.ok || !data) throw namedError(error, response.status);
  if (!data.entry || typeof data.entry !== "object") {
    throw new Error("catalog: malformed entry response");
  }
  return data.entry as unknown as CatalogEntry;
}

/** Lifecycle flip (draft → active, …) without writing a new version. */
export async function setCatalogEntryStatus(
  id: string,
  status: CatalogEntryStatus,
): Promise<CatalogEntry> {
  const { data, error, response } = await platformApiClient.POST(
    "/api/catalog/entries/{id}/status",
    { params: { path: { id } }, body: { status } },
  );
  if (!response.ok || !data) throw namedError(error, response.status);
  if (!data.entry || typeof data.entry !== "object") {
    throw new Error("catalog: malformed entry response");
  }
  return data.entry as unknown as CatalogEntry;
}

/** One bundled file definition with its sync state against D1. */
export interface CatalogDefinitionSync {
  id: string;
  layer: "indicator" | "pattern" | "strategy" | "signal";
  kind: "equity" | "options";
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
  const { data, error, response } = await platformApiClient.GET(
    "/api/catalog/definitions",
  );
  if (!response.ok || !data) throw namedError(error, response.status);
  if (!Array.isArray(data.definitions)) {
    throw new Error("catalog: malformed definitions response");
  }
  return data.definitions as unknown as CatalogDefinitionSync[];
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
  const { data, error, response } = await platformApiClient.PUT(
    "/api/catalog/entries/{id}",
    { params: { path: { id } }, body: input as never },
  );
  if (!response.ok || !data) throw namedError(error, response.status);
  if (!data.entry || typeof data.entry !== "object") {
    throw new Error("catalog: malformed entry response");
  }
  return data.entry as unknown as CatalogEntry;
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
  kind?: "equity" | "options";
  activateKinds?: Array<"equity" | "options">;
} = {}): Promise<CatalogLoadResult> {
  const { data, error, response } = await platformApiClient.POST(
    "/api/catalog/definitions/load",
    { body: input },
  );
  if (!response.ok || !data) throw namedError(error, response.status);
  const result = data as unknown as Partial<CatalogLoadResult>;
  if (!Array.isArray(result.entries) || typeof result.catalogVersion !== "string") {
    throw new Error("catalog: malformed load response");
  }
  return result as CatalogLoadResult;
}

export interface CatalogEntriesResult {
  entries: CatalogEntry[];
  catalogVersion: string;
}

/** Entries plus the server version stamp (cached-view refresh key). */
export async function fetchCatalogEntries(
  kind: "equity" | "options",
): Promise<CatalogEntriesResult> {
  const { data, error, response } = await platformApiClient.GET(
    "/api/catalog/entries",
    { params: { query: { kind } } },
  );
  if (!response.ok || !data) throw namedError(error, response.status);
  const result = data as unknown as Partial<CatalogEntriesResult>;
  if (!Array.isArray(result.entries) || typeof result.catalogVersion !== "string") {
    throw new Error("catalog: malformed entries response");
  }
  return result as CatalogEntriesResult;
}

/**
 * SupraDoc fetch (#7152) — the one fetch by key: R2 bytes + D1 row.
 *
 * Thin seam over the existing R2 fetch (`getReportPdf`,
 * src/services/reportBlobStore.ts) and a caller-supplied canonical-row
 * lookup (the caller owns the D1 port — the engine never reads D1
 * directly). Reuse, don't rewrite: the blob layout, the R2-first
 * read, and the legacy-DO lazy migration inside getReportPdf are
 * unchanged.
 *
 * SupraVia door: this module is the capability surface a door
 * dispatches into — it is NOT itself a door. Doors in this repo are
 * individual mesh-door modules under src/agents/orchestrator/
 * (e.g. meshScreenDoor.ts `runStockScreenViaDoor`); no door registry
 * mechanism exists in src to register into (verified 2026-12-03: no
 * registerDoor/DoorRegistry symbol). The fetch door itself — a
 * `runSupraDocFetchViaDoor`-style mesh door naming this fetch — is
 * out of this slice's file ownership and is an open item for the
 * coordinator, not invented here.
 *
 * SHA-256 lives here because fetch/serve is where a recorded hash is
 * verified: `computeSupraDocSha256` is the one digest the engine
 * (record at write), the writer (record on the row), and serve
 * (verify) all use — WebCrypto, Workers/workerd-safe.
 */
import { getReportPdf, r2OnlyBlobMetaStorage } from "../../services/reportBlobStore";

/**
 * The blob meta storage shape (reportBlobStore's local BlobStorage,
 * not exported — inferred from getReportPdf's parameter instead of
 * re-declaring it or touching that file).
 */
type ReportBlobStorage = Parameters<typeof getReportPdf>[1];

const TEXT_ENCODER = new TextEncoder();

export async function computeSupraDocSha256(
  body: Uint8Array | string,
): Promise<string> {
  const bytes = typeof body === "string" ? TEXT_ENCODER.encode(body) : body;
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export interface SupraDocFetchDeps {
  /**
   * R2 byte fetch by key. Defaults to reportBlobStore.getReportPdf
   * with the supplied env + storage. Tests inject a fake.
   */
  getReport?: (
    key: string,
  ) => Promise<{ bytes: Uint8Array; fileName: string } | null>;
  env?: { REPORTS_BUCKET?: unknown };
  /** Blob meta storage for getReportPdf (the caller's residency storage). */
  storage?: ReportBlobStorage;
  /** Canonical-row lookup by id (the caller's D1 port). */
  findCanonicalReport?: (id: string) => unknown | null | Promise<unknown | null>;
}

export interface SupraDocFetchedArtifact {
  bytes: Uint8Array;
  fileName: string;
  sha256: string;
}

/** Fetch one artifact's bytes by key; null when the key resolves to nothing. */
export async function fetchSupraDocArtifact(
  deps: SupraDocFetchDeps,
  key: string,
): Promise<SupraDocFetchedArtifact | null> {
  const getReport =
    deps.getReport ??
    ((k: string) =>
      getReportPdf(
        (deps.env ?? {}) as { REPORTS_BUCKET?: never },
        (deps.storage ?? r2OnlyBlobMetaStorage) as unknown as ReportBlobStorage,
        k,
      ));
  const found = await getReport(key);
  if (!found) return null;
  return {
    bytes: found.bytes,
    fileName: found.fileName,
    sha256: await computeSupraDocSha256(found.bytes),
  };
}

/** Fetch one canonical report row by id; null when the row does not exist. */
export async function fetchSupraDocReport(
  deps: SupraDocFetchDeps,
  canonicalReportId: string,
): Promise<unknown | null> {
  if (typeof deps.findCanonicalReport !== "function") return null;
  return (await deps.findCanonicalReport(canonicalReportId)) ?? null;
}

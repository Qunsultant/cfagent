/**
 * SupraDoc report-asset seam (issue #7214).
 *
 * The one access point for report assets after the ReportAssetAgent
 * deprecation: the mesh door (list/get) and the A2A door (list/get/
 * generate) read and generate through here. Superseded by this seam:
 * the deprecated agent surface. Nothing calls the deprecated agent
 * or dispatch files; they stay frozen per gitops §22 until the
 * deletion condition is met.
 *
 * Sources, in SupraDoc order:
 * - list: the D1 read projection (agentdb.reports.list) — rows whose
 *   body carries the writer's { formats: [...] } outcomes.
 * - get: the one SupraDoc fetch (R2-direct by key, D1 fallback).
 * - generate: the SupraDoc engine (generate.apply) + writer.
 *
 * Owner scoping (authorized in this slice, issue #7214):
 * - list filters by the acting login through the D1 adapter's native
 *   userLogin filter — a caller only ever sees their own rows.
 * - get finds the canonical row for the key's generation id and
 *   requires row.userLogin === actingLogin. A row with no owner, a
 *   row owned by someone else, and a missing row all read the same
 *   way: not found. Fail closed.
 *
 * Behavior changes vs the deprecated agent (documented):
 * - generate drops caller-supplied key/fileName overrides: the engine
 *   assigns keys from the generation id, and the file name comes from
 *   the generated artifact. The generate surface had zero production
 *   callers.
 * - generate returns null when the canonical row cannot be stored
 *   (the A2A dispatch reports generation_failed), when the pdf
 *   outcome carries no key (for example a family-run-result guard
 *   refused the input, or REPORTS_BUCKET is unbound), or when no
 *   owner login is threaded (an ownerless row could never be served).
 * - get serves only assets with a canonical D1 row. Legacy blobs
 *   with no row — the deprecated agent's DO-only base64 blobs, and
 *   unattributed R2 objects — stay unservable through the door.
 *   That is the fail-closed side of the owner check, not a gap.
 * - list skips rows whose body carries no formats array (reports
 *   written outside the SupraDoc writer are canonical reports, not
 *   generated assets, and have no format keys to list).
 */

import { generateReport } from "./engine";
import { fetchSupraDocArtifact } from "../adapters/fetch";
import { writeSupraDocReport } from "../adapters/writer";
import { createAuditReportAdapter } from "../../../data/createAuditReportPorts";
import { ensureAuditReportSchema } from "../../../data/d1AuditReportAdapter";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";
import { getServiceUserLogin } from "@supra/sec/identity/serviceIdentity";
import type { Env } from "../../../types";
import type { ScreenerPdfOptions } from "./renderers/screenerReportPdf";

/** Report families the report-asset door can generate. */
export type AssetType =
  "screener" | "options" | "research" | "opportunity-hunt" | "goal-screen" | "discovery";
export type AssetFormat = "pdf" | "xlsx" | "csv" | "json" | "markdown" | "ux" | "chat";

/** One report-asset generation request, owned by this seam. */
export interface AssetRequest {
  type: AssetType;
  /** Canonical data the renderer consumes (never a second copy). */
  data: unknown;
  /** Accepted for door compatibility; the engine assigns the key. */
  key?: string;
  /** Accepted for door compatibility; the artifact assigns the name. */
  fileName?: string;
  /** Owner scope for the canonical row and owner-scoped reads. */
  userLogin?: string;
  /** PDF options, threaded to the screener generator. */
  pdfOptions?: ScreenerPdfOptions;
  formats?: readonly AssetFormat[];
  config?: { title?: string; summary?: string };
}

/** A generated report asset's storage identity. */
export interface AssetResult {
  key: string;
  fileName: string;
  outcomes?: Array<{
    format: string;
    status: string;
    key?: string;
    fileName?: string;
    error?: string;
  }>;
}

/** Coded generation failure with per-format outcomes — never swallowed
 * into a bare null at the door (issue #7800 live fix). */
export interface AssetFailure {
  ok: false;
  code: string;
  error: string;
  outcomes?: AssetResult["outcomes"];
}
export function isAssetFailure(v: AssetResult | AssetFailure | null): v is AssetFailure {
  return !!v && (v as AssetFailure).ok === false;
}

/** Metadata for one generated report asset; bytes never ride a listing. */
export interface ReportAssetMeta {
  key: string;
  fileName: string;
  storedAt: string;
}

/** The executor surface the A2A report-asset dispatch delegates to. */
export interface ReportAssetA2AExecutor {
  generateAsset(request: AssetRequest): Promise<AssetResult | null>;
  getAsset(key: string): Promise<{ bytes: Uint8Array; fileName: string } | null>;
  listAssets(limit?: number): Promise<ReportAssetMeta[]>;
}

/** Thrown when AGENT_DB is not bound — the door maps it to door_unavailable. */
export class SupraDocReportAssetUnavailableError extends Error {
  constructor(message = "AGENT_DB is not bound on this deployment") {
    super(message);
    this.name = "SupraDocReportAssetUnavailableError";
  }
}

/** Hard cap on the assets one list call returns. */
const MAX_LIST_LIMIT = 200;

interface WriterFormatOutcome {
  format?: unknown;
  status?: unknown;
  key?: unknown;
  fileName?: unknown;
}

function generatedAssetMetas(body: string, storedAtMs: number): ReportAssetMeta[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return [];
  }
  const formats = (parsed as { formats?: unknown } | null)?.formats;
  if (!Array.isArray(formats)) return [];
  const storedAt = new Date(storedAtMs).toISOString();
  const metas: ReportAssetMeta[] = [];
  for (const outcome of formats as WriterFormatOutcome[]) {
    if (!outcome || typeof outcome !== "object") continue;
    if (outcome.status !== "generated") continue;
    if (typeof outcome.key !== "string") continue;
    if (typeof outcome.fileName !== "string") continue;
    metas.push({ key: outcome.key, fileName: outcome.fileName, storedAt });
  }
  return metas;
}

/**
 * List the acting login's generated report assets, newest first.
 * Owner-scoped through the D1 adapter's native userLogin filter.
 */
export async function listSupraDocReportAssets(
  env: Env,
  actingLogin: string,
  limit = 20,
): Promise<ReportAssetMeta[]> {
  const adapter = createAuditReportAdapter(env);
  if (!adapter) {
    throw new SupraDocReportAssetUnavailableError();
  }
  await ensureAuditReportSchema(adapter.db);
  const tenantId = resolveIaaaTenant(env);
  const cap = Math.max(1, Math.min(Math.trunc(limit) || 20, MAX_LIST_LIMIT));
  const rows = await adapter.listReports(tenantId, {
    userLogin: actingLogin,
    limit: cap,
  });
  const assets: ReportAssetMeta[] = [];
  for (const row of rows) {
    assets.push(...generatedAssetMetas(row.body, row.createdAtMs));
  }
  return assets.slice(0, cap);
}

/** The generation id carried by an engine-assigned asset key, or null. */
function generationIdFromAssetKey(key: string): string | null {
  // Engine keys are report:<format>:<type>:<generationId>; neither the
  // format nor the type carries a colon, so everything after the third
  // segment is the generation id.
  const parts = key.split(":");
  if (parts.length < 4 || parts[0] !== "report") return null;
  return parts.slice(3).join(":");
}

/**
 * Fetch one asset for the acting login. Returns null when the key is
 * unknown, unparseable, owned by someone else, or ownerless — the
 * door reports all of those as asset_not_found.
 */
export async function getSupraDocReportAsset(
  env: Env,
  actingLogin: string,
  key: string,
): Promise<{ bytes: Uint8Array; fileName: string } | null> {
  const generationId = generationIdFromAssetKey(key);
  if (!generationId) return null;
  const adapter = createAuditReportAdapter(env);
  if (!adapter) {
    throw new SupraDocReportAssetUnavailableError();
  }
  await ensureAuditReportSchema(adapter.db);
  const tenantId = resolveIaaaTenant(env);
  const row = await adapter.latestReportByGeneration(tenantId, generationId);
  // Owner check: a missing row, an ownerless row (userLogin null), and
  // a row owned by someone else all fail the same way — not found.
  if (!row || row.userLogin !== actingLogin) return null;
  const found = await fetchSupraDocArtifact({ env }, key);
  if (found) return { bytes: found.bytes, fileName: found.fileName };
  // Issue #7800 inline fallback (no blob store at write time).
  try {
    const body = JSON.parse(row.body) as {
      formats?: Array<{ key?: string; fileName?: string; inlineBase64?: string }>;
    };
    const hit = body.formats?.find((f) => f.key === key && f.inlineBase64);
    if (hit?.inlineBase64) {
      const bin = atob(hit.inlineBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return { bytes, fileName: hit.fileName ?? "report" };
    }
  } catch {
    /* fall through */
  }
  return null;
}

/**
 * Generate one report PDF through the SupraDoc engine + writer.
 * Returns null when the canonical row cannot be stored or the pdf
 * outcome carries no key; never throws, so the A2A dispatch can
 * report generation_failed instead of surfacing an engine error.
 * Caller-supplied key/fileName overrides are dropped: the engine
 * assigns keys from the generation id.
 */
export async function generateSupraDocReportAsset(
  env: Env,
  request: AssetRequest,
): Promise<AssetResult | AssetFailure | null> {
  if (!request.userLogin) {
    return {
      ok: false,
      code: "SUPRADOC_IDENTITY_REQUIRED",
      error: "acting user login is required to generate and store a SupraDoc asset",
    };
  }
  try {
    // Existing platform data by reference (issue #7800): a payload
    // carrying runId/reportId without the type's recorded arrays
    // resolves the canonical row (owner-scoped) and generates from
    // its recorded result — the UI run picker sends the reference,
    // never a fabricated copy. Payload fields win over recorded ones.
    let data: unknown = request.data;
    const dataRecord = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
    const reference = [dataRecord.reportId, dataRecord.runId].find(
      (v): v is string => typeof v === "string" && v.length > 0,
    );
    const hasRecordedArrays = [
      "opportunities",
      "contracts",
      "ideas",
      "setups",
      "hits",
      "outcomes",
    ].some((k) => Array.isArray(dataRecord[k]));
    if (reference && !hasRecordedArrays) {
      const adapter = createAuditReportAdapter(env);
      if (!adapter) throw new SupraDocReportAssetUnavailableError();
      await ensureAuditReportSchema(adapter.db);
      const tenantId = resolveIaaaTenant(env);
      const row =
        (await adapter.latestReport(tenantId, reference)) ??
        (await adapter.latestReportByRunId(tenantId, reference, request.userLogin));
      if (!row || row.userLogin !== request.userLogin) {
        return {
          ok: false,
          code: "SUPRADOC_RUN_DATA_UNAVAILABLE",
          error: `no canonical report data for reference ${reference} owned by the acting user`,
        };
      }
      let body: Record<string, unknown> = {};
      try {
        body = JSON.parse(row.body) as Record<string, unknown>;
      } catch {
        body = {};
      }
      const recorded =
        ((body.report as Record<string, unknown> | undefined)?.result as
          Record<string, unknown> | undefined) ??
        (body.result as Record<string, unknown> | undefined) ??
        body;
      data = { ...recorded, ...dataRecord };
    }
    // Canonical-payload normalization (issue #7800 live fix): the door
    // schema accepts {title, summary, opportunities} with no timestamp;
    // bespoke PDF renderers read result.timestamp unconditionally and
    // died "Invalid time value". Stamp generation time once, here.
    const nowIso = new Date().toISOString();
    const normalizedData =
      data && typeof data === "object" && !Array.isArray(data)
        ? { timestamp: nowIso, ...(data as Record<string, unknown>) }
        : data;
    const generationId = crypto.randomUUID();
    const generateRequest = {
      type: request.type,
      formats: (request.formats?.length ? [...request.formats] : ["pdf"]) as never,
      analyzedArtifact: normalizedData,
      result: normalizedData,
      config: {
        ...(request.config ?? {}),
        finishedAtIso: nowIso,
        ...(request.pdfOptions ? { pdfOptions: request.pdfOptions } : {}),
      },
      generationId,
      userLogin: request.userLogin,
    };
    const result = await generateReport(generateRequest);
    const { canonical, outcomes } = await writeSupraDocReport(
      { env },
      { request: generateRequest, result },
    );
    const outcomeList = outcomes.map((o) => ({
      format: o.format,
      status: o.status,
      ...(o.key ? { key: o.key } : {}),
      ...(o.fileName ? { fileName: o.fileName } : {}),
      ...(o.error ? { error: o.error } : {}),
    }));
    if (!canonical) {
      return {
        ok: false,
        code: "SUPRADOC_GENERATION_FAILED",
        error: "canonical report row could not be stored (AGENT_DB unbound or store refused)",
        outcomes: outcomeList,
      };
    }
    const generated = outcomes.filter(
      (o) => o.status === "generated" && typeof o.key === "string" && o.key.length > 0,
    );
    const primary = generated.find((o) => o.format === "pdf") ?? generated[0];
    if (!primary?.key) {
      const failed = outcomeList.filter((o) => o.status !== "generated");
      return {
        ok: false,
        code: "SUPRADOC_GENERATION_FAILED",
        error: failed.length
          ? failed.map((o) => `${o.format}: ${o.error ?? o.status}`).join("; ")
          : "no format generated a stored asset",
        outcomes: outcomeList,
      };
    }
    return {
      key: primary.key,
      fileName: primary.fileName ?? `${request.type}.${primary.format}`,
      outcomes: outcomeList,
    };
  } catch (err) {
    if (err instanceof SupraDocReportAssetUnavailableError) throw err;
    return {
      ok: false,
      code: "SUPRADOC_GENERATION_FAILED",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * The A2A dispatch's executor, backed by the SupraDoc seam. The
 * acting identity for the A2A door is the service identity: the
 * dispatch threads request.userLogin (the service login, resolved
 * at auth) into generate, and get/list read through that login, so
 * A2A callers only ever reach service-owned assets.
 */
export function createSupraDocReportAssetExecutor(env: Env): ReportAssetA2AExecutor {
  return {
    generateAsset: async (request) => {
      const r = await generateSupraDocReportAsset(env, request);
      return isAssetFailure(r) ? null : r;
    },
    getAsset: async (key) => {
      const serviceLogin = getServiceUserLogin(env);
      if (!serviceLogin) return null;
      return getSupraDocReportAsset(env, serviceLogin, key);
    },
    listAssets: async (limit) => {
      const serviceLogin = getServiceUserLogin(env);
      if (!serviceLogin) return [];
      return listSupraDocReportAssets(env, serviceLogin, limit);
    },
  };
}

/**
 * Superseded by the SupraDoc engine (src/supra/supradoc/engine.ts,
 * generate.apply) for generation, the one SupraDoc fetch
 * (src/supra/supradoc/fetch.ts, R2-direct by key) for reads, and the D1
 * read projection (agentdb.reports.list) for canonical-asset listing.
 *
 * DEPRECATED — renamed per gitops §22 (#7214, decides #7153): this file is
 * frozen — no new features, no new consumers; deletion needs zero
 * consumers plus an owner decision plus a gate amendment. The
 * REPORT_ASSET_AGENT DO binding stays (separate sequenced decision).
 *
 * @deprecated Superseded by the SupraDoc engine + the one SupraDoc fetch
 * and the D1 read projection.
 */

/**
 * ReportAssetAgent (issue #680).
 *
 * Single owner for the Generate step of the generate/store/serve/deliver
 * model. All PDF asset generation flows through here — no caller generates
 * inline anymore.
 *
 * - Accepts a generation request (asset type + canonical data).
 * - Renders via the trading PDF renderers (one call site per type).
 * - Stores via reportBlobStore (R2 when bound, DO-storage otherwise).
 * - Returns the storage key + filename.
 *
 * Best-effort: generation failure returns null, never throws — the run
 * that requested the asset must not fail because rendering did.
 *
 * SupraDoc (#7152): the generate/store/fetch service surface of this
 * agent (generateAssetOutcome, generateAsset, getAsset, and the
 * generatePdfAsset* module helpers) is DEPRECATED IN PLACE — the
 * SupraDoc engine (src/supra/supradoc/engine.ts, generate.apply)
 * supersedes generation, the one writer supersedes the store, and
 * the one fetch (src/supra/supradoc/fetch.ts, R2-direct) supersedes
 * the fetch. The agent class itself is NOT removed here — it keeps
 * reasoning only, and its retirement decision is #7153. The methods
 * keep working frozen until that decision lands. getPdfAsset (the
 * module helper) is consolidated in this slice: it reads R2 directly
 * and no longer delegates to this agent's DO.
 */

import { PortThink } from "../actors/thinkAdapter";
import {
  dispatchReportAssetA2A,
  reportAssetA2AOutcome,
  type ReportAssetA2AOutcome,
} from "./reportAssetA2aDispatch.deprecated";
import { scrubFailureMessage, type ScreenerPdfOptions } from "../trading";
import type { Env } from "../types";
import { getServiceUserLogin } from "@supra/sec/identity/serviceIdentity";
import { putReportPdf } from "../services/reportBlobStore";
import { fetchSupraDocArtifact } from "../supra/supradoc/fetch";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "agents/report-asset-agent",
});

export type AssetType = "research" | "screener" | "options" | "opportunity-hunt";

export interface AssetRequest {
  type: AssetType;
  /** Canonical data the renderer consumes (never a second copy). */
  data: unknown;
  /** Optional storage key; defaults to `report:pdf:<type>:<uuid>`. */
  key?: string;
  /** Optional filename override; defaults to the #297 convention. */
  fileName?: string;
  /** User scope for the storage namespace. */
  userLogin?: string;
  /** Issue #2088: PDF options, threaded to the screener generator. */
  pdfOptions?: ScreenerPdfOptions;
}

export interface AssetResult {
  key: string;
  fileName: string;
}

export type AssetGenerationOutcome =
  | { status: "generated"; asset: AssetResult }
  | { status: "failed"; error: string };

/**
 * One stored asset's metadata, as listed by listAssets (#2349):
 * the storage key plus the fileName/storedAt pair every asset
 * record carries (reportBlobStore's ReportPdfMeta). Metadata only —
 * asset bytes never ride a listing.
 */
export interface ReportAssetMeta {
  key: string;
  fileName: string;
  storedAt: string;
}

/**
 * Issue #1958 (think-fleet, tracker #1951, shape (a)): this class
 * extends PortThink instead of Agent. It has no chat turn and no port
 * hooks of its own — nothing here drives a turn, so there is no hook
 * to preserve or translate; the PortThink protocol (one-shot
 * override, hook-order recording, synchronous onChatError text) is
 * inherited untouched, and any future turn would go through the
 * Think adapter, which owns the lifecycle boot (await
 * think.lifecycle.start() before any turn). The RPC surface below
 * (generateAsset/getAsset) is unchanged: Think extends Agent, so
 * this.ctx.storage and this.env behave exactly as before.
 *
 * @deprecated SupraDoc (#7214, decides #7153) — the class is superseded by
 * the SupraDoc engine (src/supra/supradoc/engine.ts, generate.apply) for
 * generation and the one SupraDoc fetch (src/supra/supradoc/fetch.ts,
 * R2-direct by key) for reads. Frozen: no new features, no new consumers.
 * The DO binding stays: binding removal is a separate sequenced decision
 * after the data question is settled, never part of this slice.
 */
export class ReportAssetAgent extends PortThink {
  /**
   * Generate + store one PDF asset. Returns null on any failure.
   *
   * Consolidation C4 (issue #1329, epic #1151): the agent no longer
   * calls the trading generators directly — it dispatches through the
   * pipeline's generateReportPdf/getReportFileName (the ONE generator
   * dispatch, src/services/unifiedReportPipeline.ts), completing the
   * epic's "report-asset-agent's direct PDF call moves behind
   * runReportPipeline" item. The agent remains the single owner of
   * the generate step; the pipeline owns the dispatch.
   *
   * @deprecated SupraDoc (#7152) — superseded by the SupraDoc
   * engine (src/supra/supradoc/engine.ts, generate.apply). Frozen:
   * no new callers. The agent keeps reasoning only; its retirement
   * decision is #7153.
   */
  async generateAssetOutcome(request: AssetRequest): Promise<AssetGenerationOutcome> {
    try {
      const { type, data } = request;
      const { generateReportPdf, getReportFileName } = await import("../services/unifiedReportPipeline");
      const bytes = await generateReportPdf(type, data, request.pdfOptions);
      const fileName = request.fileName ?? (await getReportFileName(type, data));

      const key =
        request.key ?? `report:pdf:${type}:${crypto.randomUUID().slice(0, 8)}`;
      const storage = {
        put: async (k: string, v: unknown) => {
          await (this.ctx.storage as any).put(k, v);
        },
        get: async (k: string) => (await (this.ctx.storage as any).get(k)) ?? null,
      };
      await putReportPdf(this.env, storage as any, key, fileName, bytes);
      return { status: "generated", asset: { key, fileName } };
    } catch (err) {
      const message = scrubFailureMessage(err instanceof Error ? err.message : String(err));
      structuredLog.warn("reportAssetAgent.generate_asset_failed", {
        message: `[ReportAssetAgent] generateAsset(${request.type}) failed:`,
        type: request.type,
        error: message,
      });
      return { status: "failed", error: `REPORT_ASSET_GENERATION_FAILED: ${message}` };
    }
  }

  /**
   * Backward-compatible null-returning gateway for existing asset callers.
   *
   * @deprecated SupraDoc (#7152) — superseded by the SupraDoc engine
   * (src/supra/supradoc/engine.ts, generate.apply). See
   * generateAssetOutcome.
   */
  async generateAsset(request: AssetRequest): Promise<AssetResult | null> {
    const outcome = await this.generateAssetOutcome(request);
    return outcome.status === "generated" ? outcome.asset : null;
  }

  /**
   * List this instance's stored assets, newest first (#2349, mesh
   * G1 batch B: the chat gateway's list half). Every asset this
   * instance generated wrote a metadata record under its storage
   * key (reportBlobStore's ReportPdfMeta: fileName + storedAt,
   * with the bytes in R2 or as a legacy base64 field); a record is
   * an asset exactly when it carries that pair, so non-asset
   * records sharing the storage are skipped. Metadata only — the
   * listing never loads or returns asset bytes.
   *
   * @deprecated SupraDoc (#7214, decides #7153) — superseded for
   * canonical assets by the D1 read projection (`agentdb.reports.list`,
   * which reads the canonical mas_reports rows, not this class). Frozen:
   * no new callers. Kept working because it is the only lister of
   * pre-migration metadata in this DO instance's storage.
   */
  async listAssets(limit = 50): Promise<ReportAssetMeta[]> {
    const listed = await this.ctx.storage.list();
    const assets: ReportAssetMeta[] = [];
    for (const [key, value] of listed) {
      const meta = value as { fileName?: unknown; storedAt?: unknown } | null;
      if (meta && typeof meta.fileName === "string" && typeof meta.storedAt === "string") {
        assets.push({ key, fileName: meta.fileName, storedAt: meta.storedAt });
      }
    }
    assets.sort((a, b) => b.storedAt.localeCompare(a.storedAt));
    const cap = Math.max(1, Math.min(Math.trunc(limit) || 50, 200));
    return assets.slice(0, cap);
  }

  /**
   * Fetch a stored asset by key.
   *
   * @deprecated SupraDoc (#7152) — superseded by the one SupraDoc
   * fetch (src/supra/supradoc/fetch.ts, R2-direct by key). Frozen:
   * no new callers. Kept working because it is the only reader of
   * pre-migration base64-only blobs in this DO instance's storage
   * (reportBlobStore's stated edge: the R2-only shim cannot serve
   * those); the module helper getPdfAsset no longer routes through
   * it. The agent's retirement decision is #7153.
   */
  async getAsset(key: string): Promise<{ bytes: Uint8Array; fileName: string } | null> {
    try {
      const { getReportPdf } = await import("../services/reportBlobStore");
      const storage = {
        put: async (k: string, v: unknown) => {
          await (this.ctx.storage as any).put(k, v);
        },
        get: async (k: string) => (await (this.ctx.storage as any).get(k)) ?? null,
      };
      return await getReportPdf(this.env, storage as any, key);
    } catch (err) {
      structuredLog.warn("reportAssetAgent.get_asset_failed", {
        message: `[ReportAssetAgent] getAsset(${key}) failed:`,
        key,
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }

  /**
   * Issue #2223 (final slice): A2A gateway, cfpay signature — the edge
   * dispatcher (src/a2a) resolves the hyphenated "report-asset"
   * name to this class on the service instance "default" and calls
   * this with the parsed body + origin (a Request cannot cross the
   * DO RPC boundary). Thin delegation to the dispatch module
   * (./reportAssetA2aDispatch), which threads the service identity
   * as generated assets' user scope; the methods' null failure
   * signal surfaces as an honest failure there, never a success.
   * Returns the collected { text, data } outcome.
   *
   * @deprecated SupraDoc (#7214, decides #7153) — the A2A gateway is
   * frozen with the class: no new operations, no new callers. The
   * successor is the SupraDoc engine (generate) + the one SupraDoc
   * fetch (reads); the gateway itself is repointed only when a SupraDoc
   * A2A surface exists, never in this slice.
   */
  async handleA2A(body: unknown, origin: string): Promise<ReportAssetA2AOutcome> {
    void origin; // reserved for per-origin policy (cfpay parity); unused in v1
    const data = await dispatchReportAssetA2A(this.env, body, {
      executor: {
        generateAsset: (request) => this.generateAsset(request),
        getAsset: (key) => this.getAsset(key),
        listAssets: (limit) => this.listAssets(limit),
      },
    });
    return reportAssetA2AOutcome(data);
  }
}

/**
 * Helper for callers: get the ReportAssetAgent for a user and generate.
 * The agent name is stable per user so assets are namespaced.
 */
export function reportAssetAgentName(userLogin: string, serviceUserLogin?: string | null): string {
  // Issue #1185: the bare "default" instance name belongs to the
  // configured service identity — the only login that maps to it.
  return serviceUserLogin && userLogin === serviceUserLogin
    ? "default"
    : `assets:${userLogin}`;
}

/**
 * Generate one PDF asset via the ReportAssetAgent DO.
 * Returns the storage key + filename, or null on any failure.
 * This is the single entry point all callers use (issue #680).
 *
 * @deprecated SupraDoc (#7152) — superseded by the SupraDoc engine
 * (src/supra/supradoc/engine.ts, generate.apply). Frozen: no new
 * callers. Zero production callers at deprecation (verified
 * 2026-12-03: the only src mention outside this file is a comment
 * in src/agents/screener-agent.ts); tests only.
 */
export async function generatePdfAsset(
  env: { REPORT_ASSET_AGENT?: any },
  userLogin: string,
  type: AssetType,
  data: unknown,
  pdfOptions?: ScreenerPdfOptions
): Promise<AssetResult | null> {
  const outcome = await generatePdfAssetOutcome(env, userLogin, type, data, pdfOptions);
  return outcome.status === "generated" ? outcome.asset : null;
}

/**
 * Detailed variant for report pipelines that persist per-format failures.
 *
 * @deprecated SupraDoc (#7152) — superseded by the SupraDoc engine
 * (src/supra/supradoc/engine.ts, generate.apply). Frozen: no new
 * callers. Zero production callers at deprecation (verified
 * 2026-12-03); tests only.
 */
export async function generatePdfAssetOutcome(
  env: { REPORT_ASSET_AGENT?: any },
  userLogin: string,
  type: AssetType,
  data: unknown,
  pdfOptions?: ScreenerPdfOptions,
): Promise<AssetGenerationOutcome> {
  const ns = (env as any).REPORT_ASSET_AGENT;
  if (!ns) {
    structuredLog.error("reportAssetAgent.generate_pdf_asset_skipped_no_binding", {
      message: `[ReportAssetAgent] generatePdfAsset(${type}) skipped: REPORT_ASSET_AGENT binding is not configured.`,
      type,
    });
    return {
      status: "failed",
      error: "REPORT_ASSET_BINDING_MISSING: REPORT_ASSET_AGENT is not configured.",
    };
  }
  try {
    const agent = ns.get(ns.idFromName(reportAssetAgentName(userLogin, getServiceUserLogin(env as Env)))) as unknown as ReportAssetAgent;
    if (typeof (agent as any).generateAssetOutcome === "function") {
      return await agent.generateAssetOutcome({ type, data, userLogin, pdfOptions });
    }
    // Compatibility for a stale test double or older local actor stub.
    const asset = await agent.generateAsset({ type, data, userLogin, pdfOptions });
    return asset
      ? { status: "generated", asset }
      : { status: "failed", error: "REPORT_ASSET_GENERATION_FAILED: ReportAssetAgent returned no asset." };
  } catch (err) {
    const message = scrubFailureMessage(err instanceof Error ? err.message : String(err));
    structuredLog.warn("reportAssetAgent.generate_pdf_asset_failed", {
      message: `[ReportAssetAgent] generatePdfAsset(${type}) failed:`,
      type,
      error: message,
    });
    return { status: "failed", error: `REPORT_ASSET_DISPATCH_FAILED: ${message}` };
  }
}

/**
 * Generate + fetch the bytes back (for callers that need the bytes inline,
 * e.g. Slack delivery). Returns null on any failure.
 *
 * @deprecated SupraDoc (#7152) — composes two deprecated paths
 * (generatePdfAsset + the agent's getAsset); superseded by the
 * SupraDoc engine (src/supra/supradoc/engine.ts, generate.apply)
 * plus the one fetch (src/supra/supradoc/fetch.ts). Frozen: no new
 * callers. Zero production callers at deprecation (verified
 * 2026-12-03); tests only.
 */
export async function generatePdfAssetWithBytes(
  env: { REPORT_ASSET_AGENT?: any },
  userLogin: string,
  type: AssetType,
  data: unknown,
  pdfOptions?: ScreenerPdfOptions
): Promise<{ key: string; fileName: string; bytes: Uint8Array } | null> {
  const asset = await generatePdfAsset(env, userLogin, type, data, pdfOptions);
  if (!asset) return null;
  try {
    const ns = (env as any).REPORT_ASSET_AGENT;
    const agent = ns.get(ns.idFromName(reportAssetAgentName(userLogin, getServiceUserLogin(env as Env)))) as unknown as ReportAssetAgent;
    const stored = await agent.getAsset(asset.key);
    if (!stored) return null;
    return { key: asset.key, fileName: asset.fileName, bytes: stored.bytes };
  } catch {
    return null;
  }
}

/**
 * Fetch a stored asset by key — the ONE fetch (#7152).
 *
 * Consolidated in this slice: reads R2 directly through
 * getReportPdf with the R2-only meta shim (the design note's
 * one-fetch mechanism), instead of delegating to the
 * ReportAssetAgent DO (ns.get ... agent.getAsset(key)) — the
 * second fetch path retires here. The SupraDoc fetch seam
 * (src/supra/supradoc/fetch.ts, behind a SupraVia gateway) is the
 * successor: this helper delegates to it (fetchSupraDocArtifact);
 * the callers (five sites in src/agents/screener-agent.ts) keep
 * this signature either way.
 *
 * userLogin stays in the signature for those callers but is no
 * longer read: R2 keys are not per-user namespaced (the bytes
 * live under the stocks/ + options/ + goals/ layout and the
 * fileName rides R2 customMetadata), so the key alone resolves.
 *
 * Honest edge (reportBlobStore's own statement): pre-migration
 * blobs stored base64-only in a DO instance's storage cannot be
 * served through the R2-only shim — no per-instance DO storage
 * exists Worker-side. Only R2-backed blobs serve here; the
 * DO-owned getAsset above keeps serving the legacy blobs. A
 * missing REPORTS_BUCKET binding returns null, as before.
 */
export async function getPdfAsset(
  env: { REPORTS_BUCKET?: unknown },
  userLogin: string,
  key: string
): Promise<{ bytes: Uint8Array; fileName: string } | null> {
  void userLogin; // kept for the call sites; the R2 key resolves without it
  try {
    const found = await fetchSupraDocArtifact({ env }, key);
    return found ? { bytes: found.bytes, fileName: found.fileName } : null;
  } catch (err) {
    structuredLog.warn("reportAssetAgent.get_pdf_asset_failed", {
      message: `[ReportAssetAgent] getPdfAsset(${key}) failed:`,
      key,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

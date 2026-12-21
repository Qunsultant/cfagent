/**
 * Issue #7214 — the SupraDoc report-asset seam (src/supra/supradoc/
 * reportAssets.ts), the one access point for report assets after
 * the ReportAssetAgent retirement. The mesh door (list/get) and the
 * A2A door (list/get/generate) read and generate through here; the
 * deprecated agent class serves nothing.
 *
 * Pins, against a fake D1 + fake R2 (no DO namespace anywhere):
 * - generate stores a canonical row + R2 bytes through the engine
 *   and writer, and returns the engine-assigned key; the generated
 *   asset is then listable and gettable by its owner;
 * - generate drops caller-supplied key/fileName overrides (the
 *   engine assigns keys from the generation id);
 * - generate fails closed (null) for a non-run-result input and
 *   for an unbound store — never a throw, so the A2A dispatch can
 *   report generation_failed;
 * - list is owner-scoped through the adapter's native userLogin
 *   filter; get requires the canonical row's userLogin to match
 *   the caller — another owner's key and an ownerless row read as
 *   not found;
 * - an unbound AGENT_DB throws the seam's unavailable error on
 *   list/get (the door maps it to door_unavailable).
 */
import { describe, it, expect } from "vitest";
import { MockD1Database } from "./mock-d1";
import { makeFakeR2Bucket } from "./helpers/fakeR2";
import {
  generateSupraDocReportAsset,
  getSupraDocReportAsset,
  listSupraDocReportAssets,
  SupraDocReportAssetUnavailableError,
  createSupraDocReportAssetExecutor,
} from "../src/supra/supradoc/core/reportAssets";

function screenerResult() {
  const stock = (symbol: string, lastPrice: number, screenScore: number, signal: string) => ({
    symbol,
    companyName: symbol,
    sector: "Technology",
    lastPrice,
    changePercent: 1.5,
    rsi14: 62.4,
    source: "yahoo",
    indicators: { screenScore, sentiment: "positive" },
    factorGrades: { quantRating: "A", value: "B", momentum: "A" },
    technicals: { rsi14: 62.4, macdHistogram: 0.12, gapPercent: 0.5 },
    peRatio: 28.5,
    signal,
  });
  return {
    timestamp: "2026-10-30T09:30:00.000Z",
    trigger: "manual",
    provider: "yahoo",
    universe: "nasdaq100",
    sector: "Technology",
    success: true,
    totalScanned: 3,
    matchedCount: 1,
    opportunities: [stock("AAPL", 110, 40, "BULLISH_MOMENTUM")],
    allStocks: [
      stock("AAPL", 110, 40, "BULLISH_MOMENTUM"),
      stock("MSFT", 210, -20, "BEARISH_MOMENTUM"),
      stock("NVDA", 300, 5, "NEUTRAL"),
    ],
    filterSummary: "momentum + range",
  };
}

function makeSeamEnv() {
  const mock = new MockD1Database();
  const bucket = makeFakeR2Bucket();
  const env = {
    AGENT_DB: mock as unknown as never,
    REPORTS_BUCKET: bucket as unknown as never,
    SERVICE_USER_LOGIN: "svc-background",
  };
  return { env, bucket };
}

describe("SupraDoc report-asset seam (#7214)", () => {
  it("generates through the engine, then lists and gets the asset for its owner", async () => {
    const { env, bucket } = makeSeamEnv();
    const generated = await generateSupraDocReportAsset(env as any, {
      type: "screener",
      data: screenerResult(),
      userLogin: "svc-background",
    } as any);
    expect(generated).not.toBeNull();
    expect(generated!.key).toMatch(/^report:pdf:screener:/);
    expect(generated!.fileName.length).toBeGreaterThan(0);
    // The bytes landed in R2 under the engine-assigned key.
    expect(bucket.objects.has(generated!.key)).toBe(true);

    const { assets } = { assets: await listSupraDocReportAssets(env as any, "svc-background") };
    expect(assets.map((a) => a.key)).toEqual([generated!.key]);

    const stored = await getSupraDocReportAsset(env as any, "svc-background", generated!.key);
    expect(stored).not.toBeNull();
    expect(stored!.fileName).toBe(generated!.fileName);
    expect(stored!.bytes.length).toBeGreaterThan(0);
  });

  it("generate drops caller-supplied key/fileName overrides (the engine assigns keys)", async () => {
    const { env } = makeSeamEnv();
    const generated = await generateSupraDocReportAsset(env as any, {
      type: "screener",
      data: screenerResult(),
      userLogin: "svc-background",
      key: "report:pdf:screener:caller-chosen",
      fileName: "caller-chosen.pdf",
    } as any);
    expect(generated).not.toBeNull();
    expect(generated!.key).not.toBe("report:pdf:screener:caller-chosen");
    expect(generated!.fileName).not.toBe("caller-chosen.pdf");
  });

  it("generate fails closed (coded failure) for a non-run-result input — never a throw", async () => {
    const { env } = makeSeamEnv();
    const generated = await generateSupraDocReportAsset(env as any, {
      type: "screener",
      data: { rows: [] },
      userLogin: "svc-background",
    } as any);
    expect(generated).toMatchObject({ ok: false, code: "SUPRADOC_GENERATION_FAILED" });
  });

  it("generate fails closed (coded failure) when the store is unbound", async () => {
    const generated = await generateSupraDocReportAsset({} as any, {
      type: "screener",
      data: screenerResult(),
      userLogin: "svc-background",
    } as any);
    expect(generated).toMatchObject({ ok: false, code: "SUPRADOC_GENERATION_FAILED" });
  });

  it("list is owner-scoped and get requires the row owner to match the caller", async () => {
    const { env } = makeSeamEnv();
    const generated = await generateSupraDocReportAsset(env as any, {
      type: "screener",
      data: screenerResult(),
      userLogin: "svc-background",
    } as any);
    expect(generated).not.toBeNull();

    // Another login's list never sees the service-owned asset.
    expect(await listSupraDocReportAssets(env as any, "alice")).toEqual([]);
    // Another login's get reads as not found (no existence oracle).
    expect(await getSupraDocReportAsset(env as any, "alice", generated!.key)).toBeNull();
  });

  it("list/get throw the seam's unavailable error when AGENT_DB is unbound", async () => {
    await expect(listSupraDocReportAssets({} as any, "alice")).rejects.toBeInstanceOf(
      SupraDocReportAssetUnavailableError,
    );
    await expect(
      getSupraDocReportAsset({} as any, "alice", "report:pdf:screener:x"),
    ).rejects.toBeInstanceOf(SupraDocReportAssetUnavailableError);
  });

  it("the A2A executor reads through the service identity only", async () => {
    const { env } = makeSeamEnv();
    const generated = await generateSupraDocReportAsset(env as any, {
      type: "screener",
      data: screenerResult(),
      userLogin: "svc-background",
    } as any);
    expect(generated).not.toBeNull();
    const executor = createSupraDocReportAssetExecutor(env as any);
    const assets = await executor.listAssets();
    expect(assets.map((a) => a.key)).toEqual([generated!.key]);
    const stored = await executor.getAsset(generated!.key);
    expect(stored).not.toBeNull();
    expect(stored!.fileName).toBe(generated!.fileName);
    // No service identity configured (malformed login resolves to
    // null — the file default does not backfill a malformed value):
    // get/list read nothing.
    const noIdentity = createSupraDocReportAssetExecutor({
      ...env,
      SERVICE_USER_LOGIN: "not a login!",
    } as any);
    expect(await noIdentity.listAssets()).toEqual([]);
    expect(await noIdentity.getAsset(generated!.key)).toBeNull();
  });
});

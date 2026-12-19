/**
 * #7963 owner live failures:
 * 1. enrich.apply insert into job_enriched_datasets failed —
 *    artifact_json huge at 25 rows (gaps duplicated), error
 *    dumped full params to UI.
 * 2. NASDAQ100 screen limited to 25 — cap truncated the
 *    universe instead of sharding 25/shard across the full set.
 */
import { describe, it, expect } from "vitest";
import {
  encodeArtifactJson,
  decodeArtifactJson,
  datasetStoreError,
  D1_MAX_VALUE_BYTES,
} from "../src/data/d1ValueSize";
import { screenShards, SCREEN_SHARD_SYMBOLS } from "../src/server/routes/handlers/brokerScreen";

describe("large enriched artifact persistence (#7963)", () => {
  it("compresses a >2MB repetitive artifact under the D1 limit and round-trips", async () => {
    const gaps = Array.from({ length: 1200 }, (_, i) => ({
      element: `element_${i}`,
      reason: "requires_daily_bar_history",
      symbols: Array.from({ length: 25 }, (_, j) => `SYM${j}`),
    }));
    const artifact = {
      rows: Array.from({ length: 25 }, (_, i) => ({
        symbol: `SYM${i}`,
        features: Object.fromEntries(gaps.map((g) => [g.element, "x".repeat(40)])),
        unavailable: gaps.map((g) => g.element),
      })),
      gaps,
    };
    expect(JSON.stringify(artifact).length).toBeGreaterThan(D1_MAX_VALUE_BYTES);
    const encoded = await encodeArtifactJson("artifact_json", artifact);
    expect(encoded.length).toBeLessThan(D1_MAX_VALUE_BYTES);
    expect(await decodeArtifactJson(encoded)).toEqual(artifact);
  });

  it("plain small artifacts and pre-codec rows still parse", async () => {
    const small = { rows: [{ symbol: "AAPL" }] };
    const encoded = await encodeArtifactJson("artifact_json", small);
    expect(encoded.startsWith("{")).toBe(true);
    expect(await decodeArtifactJson(encoded)).toEqual(small);
    expect(await decodeArtifactJson(JSON.stringify(small))).toEqual(small);
  });

  it("store errors never dump bound params", () => {
    const err = datasetStoreError(
      "job_enriched_datasets",
      new Error('Failed query: insert ... params: [{"artifact_json":"HUGE_SECRET_PARAMS"}]'),
    );
    expect(err.message).not.toContain("HUGE_SECRET_PARAMS");
    expect(err.message).toContain("job_enriched_datasets");
  });
});

describe("full-universe sharding (#7963)", () => {
  it("25/shard covers the full NASDAQ100 across shards, merged set = universe", () => {
    const universe = Array.from({ length: 101 }, (_, i) => ({ symbol: `S${i}` }));
    const shards = screenShards(universe, "NASDAQ100");
    expect(shards.length).toBe(Math.ceil(101 / SCREEN_SHARD_SYMBOLS));
    expect(shards.every((s) => s.symbols.length <= 25)).toBe(true);
    const merged = shards.flatMap((s) => s.symbols.map((x) => x.symbol));
    expect(merged).toEqual(universe.map((x) => x.symbol));
    expect(new Set(merged).size).toBe(101);
  });
});

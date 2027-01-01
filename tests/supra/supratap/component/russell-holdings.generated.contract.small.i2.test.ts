/**
 * Generated mirrored contract (#8621): retired flat manual test
 * tests/russell_holdings_supratap_8032.test.ts moved into the
 * mirrored generated suite preserving its titles on generated
 * equivalence (#8643).
 */
/**
 * #8032 — Russell holdings fetcher lives in its SupraTap home
 * (src/supra/supratap/adapters/providers/ishares/), exported via
 * the @supra/tap barrel; no holdings logic remains in
 * src/services/indexListJob.ts. Behavior preserved: URL build,
 * named failures, empty file refused. Mocked fetch, no network.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildHoldingsCsvUrl,
  createHoldingsCsvFetcher,
  fetchHoldingsCsv,
  ISHARES_HOLDINGS_PRODUCTS,
} from "@supra/tap";

describe("#8032 Russell holdings fetcher SupraTap home", () => {
  it("builds iShares holdings URLs for Russell ETFs via the barrel", () => {
    expect(buildHoldingsCsvUrl("IWM")).toContain("239710");
    expect(buildHoldingsCsvUrl("iwb")).toContain("239707");
    expect(Object.keys(ISHARES_HOLDINGS_PRODUCTS).sort()).toEqual([
      "IWB",
      "IWM",
      "IWV",
    ]);
    expect(() => buildHoldingsCsvUrl("SPY")).toThrow(/No iShares holdings product/);
  });

  it("fails named on HTTP error and empty file, never silent partial", async () => {
    const notFound = async () => new Response("no", { status: 403 });
    await expect(
      fetchHoldingsCsv("IWM", { fetchImpl: notFound as never }),
    ).rejects.toThrow(/Holdings fetch failed for IWM: iShares returned HTTP 403/);
    const empty = async () => new Response("  ", { status: 200 });
    await expect(
      fetchHoldingsCsv("IWM", { fetchImpl: empty as never }),
    ).rejects.toThrow(/empty file/);
    const ok = async () => new Response("Ticker,Name\nAAA,Acme\n", { status: 200 });
    await expect(
      createHoldingsCsvFetcher({ fetchImpl: ok as never })("IWM"),
    ).resolves.toContain("AAA");
  });

  it("SupraTap standard structure is complete", () => {
    for (const dir of ["core", "ports", "adapters", "doors", "seeds"]) {
      expect(existsSync(`src/supra/supratap/${dir}`), dir).toBe(true);
    }
    expect(existsSync("src/supra/supratap/index.ts")).toBe(true);
    expect(
      existsSync(
        "src/supra/supratap/adapters/providers/ishares/holdingsCsvFetcher.ts",
      ),
    ).toBe(true);
  });

  it("no holdings fetcher logic remains in src/services/indexListJob.ts", () => {
    const src = readFileSync("src/services/indexListJob.ts", "utf8");
    expect(src).not.toContain("function fetchHoldingsCsv");
    expect(src).not.toContain("function buildHoldingsCsvUrl");
    expect(src).not.toContain("ISHARES_HOLDINGS_PRODUCTS:");
  });
});

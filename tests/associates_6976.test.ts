/**
 * Issue #6976 (S3) — Amazon Associates affiliate cards: tracking-ID
 * validation, Amazon-URL detection, tagged-link building, externalized
 * config, and the no-hardcoding pin.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  FTC_ASSOCIATES_DISCLOSURE,
  buildAssociatesUrl,
  isAmazonUrl,
  isValidAssociatesTrackingId,
} from "../src/client/associates";
import { resolveEnvironmentConfig } from "../src/config/environment";

const TEST_TRACKING_ID = "test-store-20";
const TEST_PRODUCT_URL =
  "https://www.amazon.com/dp/B0EXAMPLE?ref_=test&psc=1";

describe("isValidAssociatesTrackingId (#6976)", () => {
  it("accepts the <store>-<suffix> shape Amazon assigns on enrollment", () => {
    expect(isValidAssociatesTrackingId(TEST_TRACKING_ID)).toBe(true);
    expect(isValidAssociatesTrackingId("a-20")).toBe(true);
  });

  it("rejects empty, malformed, and missing IDs", () => {
    expect(isValidAssociatesTrackingId("")).toBe(false);
    expect(isValidAssociatesTrackingId("supralab")).toBe(false);
    expect(isValidAssociatesTrackingId("SUPRALAB-20")).toBe(false);
    expect(isValidAssociatesTrackingId("supralab-2")).toBe(false);
    expect(isValidAssociatesTrackingId("supralab-200")).toBe(false);
    expect(isValidAssociatesTrackingId("supralab_20")).toBe(false);
    expect(isValidAssociatesTrackingId(undefined)).toBe(false);
    expect(isValidAssociatesTrackingId(null)).toBe(false);
  });
});

describe("isAmazonUrl (#6976)", () => {
  it("accepts Amazon product hosts and short links", () => {
    expect(isAmazonUrl("https://www.amazon.com/dp/B0EXAMPLE")).toBe(true);
    expect(isAmazonUrl("https://amazon.com/dp/B0EXAMPLE")).toBe(true);
    expect(isAmazonUrl("https://www.amazon.co.uk/dp/B0EXAMPLE")).toBe(true);
    expect(isAmazonUrl("https://smile.amazon.com/dp/B0EXAMPLE")).toBe(true);
    expect(isAmazonUrl("https://amzn.to/abc123")).toBe(true);
    expect(isAmazonUrl("https://link.amazon/B0iK8EKyR")).toBe(true);
  });

  it("rejects non-Amazon URLs and malformed values", () => {
    expect(isAmazonUrl("https://example.com/product")).toBe(false);
    expect(isAmazonUrl("https://notamazon.com/dp/B0EXAMPLE")).toBe(false);
    expect(isAmazonUrl("https://amazon.com.evil.com/dp/B0EXAMPLE")).toBe(false);
    expect(isAmazonUrl("not a url")).toBe(false);
    expect(isAmazonUrl("")).toBe(false);
    expect(isAmazonUrl(undefined)).toBe(false);
    expect(isAmazonUrl(null)).toBe(false);
  });
});

describe("buildAssociatesUrl (#6976)", () => {
  it("tags an Amazon product URL with the configured tracking ID", () => {
    const tagged = buildAssociatesUrl(TEST_PRODUCT_URL, TEST_TRACKING_ID);
    const url = new URL(tagged);
    expect(url.searchParams.get("tag")).toBe(TEST_TRACKING_ID);
    // Nothing else in the URL changes.
    expect(url.searchParams.get("ref_")).toBe("test");
    expect(url.searchParams.get("psc")).toBe("1");
    expect(url.pathname).toBe("/dp/B0EXAMPLE");
  });

  it("replaces an existing tag so the card always attributes to this platform", () => {
    const tagged = buildAssociatesUrl(
      "https://www.amazon.com/dp/B0EXAMPLE?tag=other-20",
      TEST_TRACKING_ID,
    );
    expect(new URL(tagged).searchParams.get("tag")).toBe(TEST_TRACKING_ID);
  });

  it("never tags a non-Amazon URL", () => {
    expect(
      buildAssociatesUrl("https://example.com/product", TEST_TRACKING_ID),
    ).toBe("https://example.com/product");
  });

  it("returns the URL unchanged without a valid tracking ID", () => {
    expect(buildAssociatesUrl(TEST_PRODUCT_URL, "")).toBe(TEST_PRODUCT_URL);
    expect(buildAssociatesUrl(TEST_PRODUCT_URL, "supralab")).toBe(
      TEST_PRODUCT_URL,
    );
    expect(buildAssociatesUrl(TEST_PRODUCT_URL, undefined)).toBe(
      TEST_PRODUCT_URL,
    );
    expect(buildAssociatesUrl(TEST_PRODUCT_URL, null)).toBe(TEST_PRODUCT_URL);
  });
});

describe("FTC disclosure (#6976)", () => {
  it("is the canonical Associates disclosure sentence", () => {
    expect(FTC_ASSOCIATES_DISCLOSURE).toBe(
      "As an Amazon Associate, we earn from qualifying purchases.",
    );
  });
});

describe("associates config (#6976)", () => {
  it("resolves the Associates tracking ID from the file", () => {
    const ads = resolveEnvironmentConfig({}).workerSettings.ads;
    expect(ads.associatesTrackingId).toBe("supralab-20");
  });

  it("lets a dashboard-set env var override the file tracking ID", () => {
    const ads = resolveEnvironmentConfig({
      ASSOCIATES_TRACKING_ID: TEST_TRACKING_ID,
    }).workerSettings.ads;
    expect(ads.associatesTrackingId).toBe(TEST_TRACKING_ID);
  });
});

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...walkFiles(p));
    else if (st.isFile()) out.push(p);
  }
  return out;
}

describe("Associates tracking ID never hardcoded (#6976)", () => {
  it("the real tracking ID appears in src/ only in environment.config.json", () => {
    const hits = walkFiles("src").filter((f) =>
      readFileSync(f, "utf8").includes("supralab-20"),
    );
    expect(hits).toEqual(["src/config/environment.config.json"]);
  });

  it("the FTC disclosure copy lives in associates.ts only", () => {
    const hits = walkFiles("src").filter((f) =>
      readFileSync(f, "utf8").includes(FTC_ASSOCIATES_DISCLOSURE),
    );
    expect(hits).toEqual(["src/client/associates.ts"]);
  });
});

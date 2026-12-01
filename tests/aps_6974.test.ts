/**
 * Issue #6974 (S2) — Amazon Publisher Services (APS) UAM tag:
 * publisher-ID validation, tag snippet, slot sizes, externalized
 * config, and the no-hardcoding pin.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  APSTAG_SCRIPT_URL,
  APS_AD_SIZES,
  apsSlotSizes,
  apstagScriptTag,
  isValidApsPublisherId,
} from "../src/client/aps";
import { resolveEnvironmentConfig } from "../src/config/environment";

const TEST_PUBLISHER_ID = "1234";
const TEST_SNIPPET = `<script src="${APSTAG_SCRIPT_URL}"></script>`;

describe("isValidApsPublisherId (#6974)", () => {
  it("accepts digits only (the numeric ID Amazon assigns on enrollment)", () => {
    expect(isValidApsPublisherId(TEST_PUBLISHER_ID)).toBe(true);
    expect(isValidApsPublisherId("1")).toBe(true);
  });

  it("rejects empty, malformed, and missing IDs", () => {
    expect(isValidApsPublisherId("")).toBe(false);
    expect(isValidApsPublisherId("abc")).toBe(false);
    expect(isValidApsPublisherId("ca-pub-1234")).toBe(false);
    expect(isValidApsPublisherId("1234 ")).toBe(false);
    expect(isValidApsPublisherId("12.34")).toBe(false);
    expect(isValidApsPublisherId(undefined)).toBe(false);
    expect(isValidApsPublisherId(null)).toBe(false);
  });
});

describe("apstagScriptTag (#6974)", () => {
  it("builds the exact APS tag snippet for a valid publisher ID", () => {
    expect(APSTAG_SCRIPT_URL).toBe(
      "https://c.amazon-adsystem.com/aax2/apstag.js",
    );
    expect(apstagScriptTag(TEST_PUBLISHER_ID)).toBe(TEST_SNIPPET);
  });

  it("emits nothing without a valid publisher ID", () => {
    expect(apstagScriptTag("")).toBe("");
    expect(apstagScriptTag("abc")).toBe("");
    expect(apstagScriptTag(undefined)).toBe("");
    expect(apstagScriptTag(null)).toBe("");
  });
});

describe("apsSlotSizes (#6974)", () => {
  it("maps each format to its IAB slot sizes", () => {
    expect(APS_AD_SIZES.leaderboard).toEqual([[728, 90]]);
    expect(APS_AD_SIZES.rectangle).toEqual([[300, 250]]);
    expect(APS_AD_SIZES.responsive).toEqual([
      [300, 250],
      [728, 90],
    ]);
    expect(APS_AD_SIZES.mobile).toEqual([
      [300, 250],
      [320, 50],
    ]);
    expect(apsSlotSizes("leaderboard")).toEqual([[728, 90]]);
    expect(apsSlotSizes("responsive")).toEqual([
      [300, 250],
      [728, 90],
    ]);
  });

  it("defaults unknown formats to responsive sizes", () => {
    expect(apsSlotSizes("unknown")).toEqual(APS_AD_SIZES.responsive);
    expect(apsSlotSizes(undefined)).toEqual(APS_AD_SIZES.responsive);
  });
});

describe("ads config (#6974)", () => {
  it("resolves the APS publisher ID and slots from the file — empty until enrolled", () => {
    const ads = resolveEnvironmentConfig({}).workerSettings.ads;
    expect(ads.amazonPublisherId).toBe("");
    expect(ads.amazonAdSlots).toEqual({});
  });

  it("lets a dashboard-set env var override the file publisher ID", () => {
    const ads = resolveEnvironmentConfig({
      APS_PUBLISHER_ID: "1234",
    }).workerSettings.ads;
    expect(ads.amazonPublisherId).toBe("1234");
    expect(ads.amazonAdSlots).toEqual({});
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

describe("APS publisher ID never hardcoded (#6974)", () => {
  it("no src/ file inits apstag with a literal publisher ID", () => {
    // init always receives the configured publisherId prop — a
    // quoted literal here would be a hardcoded enrollment ID.
    const hits = walkFiles("src").filter((f) =>
      /pubID:\s*["']/.test(readFileSync(f, "utf8")),
    );
    expect(hits).toEqual([]);
  });

  it("the APS tag URL lives in src/ only in aps.ts", () => {
    // Match on the imported constant, not a URL literal: CodeQL's
    // incomplete-URL-substring rule flags any URL literal inside a
    // substring check, however complete it is. The constant itself
    // lives in aps.ts — which is exactly what this test pins.
    const hits = walkFiles("src").filter((f) =>
      readFileSync(f, "utf8").includes(APSTAG_SCRIPT_URL),
    );
    expect(hits).toEqual(["src/client/aps.ts"]);
  });
});

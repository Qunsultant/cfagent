/**
 * Issue #6975 (S1) — real Google AdSense embed: snippet helpers,
 * externalized config, landing injection, and the no-hardcoding pin.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import {
  ADSENSE_SCRIPT_URL,
  adsenseScriptTag,
  injectAdsenseScript,
  isValidAdsensePublisherId,
} from "../src/client/adsense";
import { resolveEnvironmentConfig } from "../src/config/environment";
import { renderLandingPage } from "../src/client/landing";

const REAL_PUBLISHER_ID = "ca-pub-5564352606596961";
const REAL_SNIPPET = `<script async src="${ADSENSE_SCRIPT_URL}?client=${REAL_PUBLISHER_ID}" crossorigin="anonymous"></script>`;
const PLACEHOLDER_PUBLISHER_ID = "ca-pub-9842109842109842";
const ADS_TXT_LINE = "google.com, pub-5564352606596961, DIRECT, f08c47fec0942fa0";

describe("isValidAdsensePublisherId (#6975)", () => {
  it("accepts ca-pub- followed by digits only", () => {
    expect(isValidAdsensePublisherId(REAL_PUBLISHER_ID)).toBe(true);
    expect(isValidAdsensePublisherId("ca-pub-1")).toBe(true);
  });

  it("rejects empty, malformed, and missing IDs", () => {
    expect(isValidAdsensePublisherId("")).toBe(false);
    expect(isValidAdsensePublisherId("ca-pub-abc")).toBe(false);
    expect(isValidAdsensePublisherId("pub-5564352606596961")).toBe(false);
    expect(isValidAdsensePublisherId("ca-pub-5564352606596961 ")).toBe(false);
    expect(isValidAdsensePublisherId(undefined)).toBe(false);
    expect(isValidAdsensePublisherId(null)).toBe(false);
  });
});

describe("adsenseScriptTag (#6975)", () => {
  it("builds the exact AdSense snippet for a valid publisher ID", () => {
    expect(adsenseScriptTag(REAL_PUBLISHER_ID)).toBe(REAL_SNIPPET);
  });

  it("emits nothing without a valid publisher ID", () => {
    expect(adsenseScriptTag("")).toBe("");
    expect(adsenseScriptTag("ca-pub-abc")).toBe("");
    expect(adsenseScriptTag(undefined)).toBe("");
    expect(adsenseScriptTag(null)).toBe("");
  });
});

describe("injectAdsenseScript (#6975)", () => {
  const PAGE = "<html><head><title>t</title></head><body>x</body></html>";

  it("injects the snippet before the first </head>", () => {
    expect(injectAdsenseScript(PAGE, REAL_PUBLISHER_ID)).toBe(
      `<html><head><title>t</title>${REAL_SNIPPET}</head><body>x</body></html>`,
    );
  });

  it("returns the page unchanged without a valid publisher ID", () => {
    expect(injectAdsenseScript(PAGE, "")).toBe(PAGE);
    expect(injectAdsenseScript(PAGE, undefined)).toBe(PAGE);
    expect(injectAdsenseScript(PAGE, "ca-pub-abc")).toBe(PAGE);
  });

  it("returns the page unchanged when there is no </head>", () => {
    expect(injectAdsenseScript("<html><body>x</body></html>", REAL_PUBLISHER_ID)).toBe(
      "<html><body>x</body></html>",
    );
  });
});

describe("ads config (#6975)", () => {
  it("resolves the publisher ID, slots, and ads.txt lines from the file", () => {
    const ads = resolveEnvironmentConfig({}).workerSettings.ads;
    expect(ads.googlePublisherId).toBe(REAL_PUBLISHER_ID);
    expect(ads.googleAdSlots).toEqual({});
    expect(ads.adsTxtLines).toEqual([ADS_TXT_LINE]);
  });

  it("lets a dashboard-set env var override the file publisher ID", () => {
    const ads = resolveEnvironmentConfig({
      ADS_GOOGLE_PUBLISHER_ID: "ca-pub-111",
    }).workerSettings.ads;
    expect(ads.googlePublisherId).toBe("ca-pub-111");
    expect(ads.adsTxtLines).toEqual([ADS_TXT_LINE]);
  });
});

describe("landing page AdSense injection (#6975)", () => {
  it("carries the snippet when a publisher ID is configured", () => {
    const html = renderLandingPage(undefined, undefined, undefined, REAL_PUBLISHER_ID);
    expect(html).toContain(REAL_SNIPPET);
  });

  it("loads no AdSense script without a publisher ID", () => {
    const html = renderLandingPage();
    expect(html).not.toContain("adsbygoogle");
  });

  it("is byte-identical to before when unconfigured", () => {
    expect(renderLandingPage(undefined, undefined, undefined, undefined)).toBe(
      renderLandingPage(),
    );
    expect(renderLandingPage(undefined, undefined, undefined, "")).toBe(renderLandingPage());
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

describe("publisher ID never hardcoded (#6975)", () => {
  it("the real publisher ID appears in src/ only in environment.config.json", () => {
    const hits = walkFiles("src")
      .filter((f) => readFileSync(f, "utf8").includes(REAL_PUBLISHER_ID))
      .map((f) => f.split(sep).join("/"));
    expect(hits).toEqual(["src/config/environment.config.json"]);
  });

  it("the placeholder publisher ID appears nowhere in src/", () => {
    const hits = walkFiles("src").filter((f) =>
      readFileSync(f, "utf8").includes(PLACEHOLDER_PUBLISHER_ID),
    );
    expect(hits).toEqual([]);
  });
});

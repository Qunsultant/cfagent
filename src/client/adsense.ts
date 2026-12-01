/**
 * Issue #6975 (S1) — real Google AdSense embed.
 *
 * The platform's AdSense publisher ID lives in externalized config
 * (environment.config.json `ads` section, overridable by the
 * ADS_GOOGLE_PUBLISHER_ID env var) — never hardcoded in component
 * source. These pure helpers are the single place that builds the
 * AdSense loader snippet and decides whether a publisher ID is
 * usable, so the shell injection, the landing page, and the unit all
 * agree on the exact tag.
 */

declare global {
  interface Window {
    /** AdSense loader queue — `(window.adsbygoogle || []).push({})`. */
    adsbygoogle?: unknown[];
  }
}

/** The AdSense loader script URL (no client parameter — it rides on the query). */
export const ADSENSE_SCRIPT_URL =
  "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js";

/** A usable AdSense publisher ID is `ca-pub-` followed by digits only. */
export function isValidAdsensePublisherId(
  value: string | null | undefined,
): value is string {
  return typeof value === "string" && /^ca-pub-\d+$/.test(value);
}

/**
 * The exact AdSense verification/loader snippet for the publisher ID,
 * or "" when the ID is missing or malformed — callers inject nothing
 * in the unconfigured state, so an unconfigured platform never loads
 * the AdSense script.
 */
export function adsenseScriptTag(publisherId: string | null | undefined): string {
  if (!isValidAdsensePublisherId(publisherId)) return "";
  return `<script async src="${ADSENSE_SCRIPT_URL}?client=${publisherId}" crossorigin="anonymous"></script>`;
}

/**
 * Inject the AdSense loader script before the first `</head>` of an
 * HTML page, or return the page unchanged when no valid publisher ID
 * is configured (byte-identical output in the unconfigured state).
 */
export function injectAdsenseScript(
  html: string,
  publisherId: string | null | undefined,
): string {
  const tag = adsenseScriptTag(publisherId);
  if (!tag) return html;
  return html.replace("</head>", `${tag}</head>`);
}

/** AdSense `data-ad-format` for each GoogleAdUnit format. */
export const ADSENSE_AD_FORMATS: Record<string, string> = {
  responsive: "auto",
  leaderboard: "horizontal",
  rectangle: "rectangle",
  mobile: "auto",
};

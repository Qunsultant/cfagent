/**
 * Issue #6974 (S2) — Amazon Publisher Services (APS) UAM tag.
 *
 * The platform's APS publisher ID lives in externalized config
 * (environment.config.json `ads` section, overridable by the
 * APS_PUBLISHER_ID env var) — never hardcoded in component source.
 * These pure helpers are the single place that validates the APS
 * publisher ID, names the tag script, and maps a unit format to the
 * APS slot sizes, so the unit and its tests agree on the exact tag.
 *
 * UAM only: the tag loads and inits with the configured publisher
 * ID; bid fetching hands off to the ad server, which is the Google
 * Ad Manager follow-on (not this slice) — S2 ships the tag, the
 * config, and the unit, with the house fallback while unconfigured.
 */

declare global {
  interface Window {
    /** Amazon Publisher Services tag — `window.apstag`. */
    apstag?: {
      init: (options: { pubID: string; adServer: string }) => void;
      fetchBids?: (
        options: {
          slots: Array<{
            slotID: string;
            slotName: string;
            sizes: Array<[number, number]>;
          }>;
        },
        callback: (bids: unknown[]) => void,
      ) => void;
    };
  }
}

/** The APS tag script URL (the `apstag.js` loader Amazon specifies). */
export const APSTAG_SCRIPT_URL =
  "https://c.amazon-adsystem.com/aax2/apstag.js";

/** A usable APS publisher ID is the numeric ID Amazon assigns on enrollment. */
export function isValidApsPublisherId(
  value: string | null | undefined,
): value is string {
  return typeof value === "string" && /^\d+$/.test(value);
}

/**
 * The exact APS tag snippet, or "" when no valid publisher ID is
 * configured — callers load nothing in the unconfigured state, so an
 * unconfigured platform never loads the APS tag. The publisher ID
 * does not ride on the script URL (unlike AdSense's `?client=`); it
 * is passed to `apstag.init` by the unit after the tag loads.
 */
export function apstagScriptTag(
  publisherId: string | null | undefined,
): string {
  if (!isValidApsPublisherId(publisherId)) return "";
  return `<script src="${APSTAG_SCRIPT_URL}"></script>`;
}

/** APS `sizes` for each AmazonAdUnit format (IAB standard sizes). */
export const APS_AD_SIZES: Record<string, Array<[number, number]>> = {
  responsive: [
    [300, 250],
    [728, 90],
  ],
  leaderboard: [[728, 90]],
  rectangle: [[300, 250]],
  mobile: [
    [300, 250],
    [320, 50],
  ],
};

/** The APS slot sizes for a format, defaulting to responsive. */
export function apsSlotSizes(
  format?: string,
): Array<[number, number]> {
  return APS_AD_SIZES[format ?? "responsive"] ?? APS_AD_SIZES.responsive;
}

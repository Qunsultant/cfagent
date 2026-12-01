/**
 * Issue #6976 (S3) — Amazon Associates affiliate cards.
 *
 * The platform's Associates tracking ID lives in externalized config
 * (environment.config.json `ads` section, overridable by the
 * ASSOCIATES_TRACKING_ID env var) — never hardcoded in component
 * source. These pure helpers are the single place that validates the
 * tracking ID, decides whether a URL is an Amazon product link, and
 * builds the tagged link, so the card and its tests agree on the
 * exact attribution.
 *
 * Associates pays commission on qualifying purchases, not CPM/CPC —
 * the ledger records clicks only, never fabricated earnings, so this
 * module touches no earnings path at all.
 */

/** The FTC affiliate disclosure, rendered on every Associates card. */
export const FTC_ASSOCIATES_DISCLOSURE =
  "As an Amazon Associate, we earn from qualifying purchases.";

/**
 * A usable Associates tracking ID is the `<store>-<suffix>` shape
 * Amazon assigns on enrollment: lowercase alphanumerics and hyphens,
 * ending in a two-character store suffix.
 */
export function isValidAssociatesTrackingId(
  value: string | null | undefined,
): value is string {
  return (
    typeof value === "string" &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z0-9]{2}$/.test(value)
  );
}

/** Whether a URL points at an Amazon product page (or short link). */
export function isAmazonUrl(value: string | null | undefined): boolean {
  if (typeof value !== "string" || !value) return false;
  try {
    const host = new URL(value).hostname.toLowerCase();
    return (
      host === "amzn.to" ||
      host === "link.amazon" ||
      /(^|\.)amazon\.[a-z]{2,}(?:\.[a-z]{2,})?$/.test(host)
    );
  } catch {
    return false;
  }
}

/**
 * The Associates-tagged link for an Amazon product URL, or the URL
 * unchanged when there is no valid tracking ID or the URL is not an
 * Amazon link. The tag is set (replacing any existing `tag` param,
 * so the card always attributes to this platform's Associates ID),
 * never appended twice, and no other part of the URL changes.
 */
export function buildAssociatesUrl(
  url: string,
  trackingId: string | null | undefined,
): string {
  if (!isValidAssociatesTrackingId(trackingId)) return url;
  if (!isAmazonUrl(url)) return url;
  try {
    const tagged = new URL(url);
    tagged.searchParams.set("tag", trackingId);
    return tagged.toString();
  } catch {
    return url;
  }
}

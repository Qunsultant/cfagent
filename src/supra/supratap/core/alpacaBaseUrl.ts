/** Alpaca base-URL normalization — leaf config helper. */
export type NormalizedTimeInForce = "day" | "gtc" | "ioc" | "fok" | "opg" | "cls";

export function normalizeAlpacaBaseUrl(
  raw: unknown,
  fallback = "https://paper-api.alpaca.markets",
): string {
  const value = String(raw ?? "").trim();
  if (!value) return fallback;
  let base = value.replace(/\/+$/, "");
  base = base.replace(/\/v2$/i, "");
  base = base.replace(/\/+$/, "");
  if (!/^https:\/\/[^/]+$/i.test(base)) return fallback;
  return base;
}

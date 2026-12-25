/**
 * Tastytrade broker binding (issue #8042): paper/live side and base-URL
 * selection for the broker-as-data-source home. Credential storage,
 * OAuth session, and account verification are SupraSec
 * (src/supra/suprasec/core/identity/tastytradeOAuth.ts); this file holds
 * no secret. Split method-by-method from the mixed
 * src/trading/tastytrade/credentials.ts; bodies unchanged.
 */
import type { Env } from "../../../../../types";
import type { TradingMode } from "../../../../../config/modeSwitch";
import { TASTYTRADE_CONFIG } from "../../../seeds/tastytradeConfig";

export type TastytradeSide = "paper" | "live";

export function normalizeTastytradeBaseUrl(raw: unknown, fallback: string): string {
  const value = String(raw ?? "")
    .trim()
    .replace(/\/+$/, "");
  if (!value || !/^https:\/\/[^/]+$/i.test(value)) return fallback;
  return value;
}

export function tastytradeTradingSide(env: Env, overrideEnv?: TradingMode): TastytradeSide {
  const rawPin = String(env.TASTYTRADE_TRADING_TYPE ?? "")
    .trim()
    .toLowerCase();
  const pin = rawPin === "test" ? "paper" : rawPin === "prod" ? "live" : rawPin;
  if (pin === "paper" || pin === "live") return pin;

  const rawSelection = String(overrideEnv ?? "")
    .trim()
    .toLowerCase();
  const selection =
    rawSelection === "test" ? "paper" : rawSelection === "prod" ? "live" : rawSelection;
  if (selection === "paper" || selection === "live") return selection;

  const base = String(env.TASTYTRADE_BASE_URL ?? "").trim();
  if (!base) return "paper";
  try {
    const host = new URL(base).hostname.toLowerCase();
    return host === "api.cert.tastyworks.com" ? "paper" : "live";
  } catch {
    return "paper";
  }
}

export function resolveTastytradeBaseUrl(env: Env, overrideEnv?: TradingMode): string {
  const side = tastytradeTradingSide(env, overrideEnv);
  const explicit = env.TASTYTRADE_BASE_URL;
  if (typeof explicit === "string" && explicit.trim()) {
    return normalizeTastytradeBaseUrl(
      explicit,
      side === "live" ? TASTYTRADE_CONFIG.liveBaseUrl : TASTYTRADE_CONFIG.paperBaseUrl,
    );
  }
  const sideUrl = side === "live" ? env.TASTYTRADE_LIVE_URL : env.TASTYTRADE_PAPER_URL;
  const fallback = side === "live" ? TASTYTRADE_CONFIG.liveBaseUrl : TASTYTRADE_CONFIG.paperBaseUrl;
  return normalizeTastytradeBaseUrl(sideUrl, fallback);
}

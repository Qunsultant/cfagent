/**
 * Issue #3292: bridge the Alpaca credential names the deploy writes into the
 * names this codebase reads.
 *
 * `.github/workflows/deploy.yml` sets `ALPACA_PAPER_API_KEY`,
 * `ALPACA_PAPER_SECRET_KEY`, `ALPACA_PAPER_URL`, the `ALPACA_LIVE_*` trio and
 * `ALPACA_MARKET_URL` on the Worker — and says, in its own comment, that no code
 * reads those names. The adapter, meanwhile, reads `ALPACA_API_KEY`,
 * `ALPACA_SECRET_KEY` and `ALPACA_BASE_URL`. So a deployed Worker looked
 * unconfigured and Alpaca appeared to be missing from the build.
 *
 * `withAlpacaCredentials` decides the side once (deployment pin → persisted
 * selection → legacy base-URL inference, the same precedence as #3280) and maps
 * only that side's pair onto the generic names. A generic value already present
 * always wins, and the input env is never mutated.
 */
import type { Env } from "../../../../../types";
import type { TradingMode } from "../../../../../config/modeSwitch";

export type AlpacaSide = "paper" | "live";

/**
 * Issue #3866 — one normalized base URL for every Alpaca client.
 *
 * The deploy supplies the base URL as configuration (`ALPACA_PAPER_URL` /
 * `ALPACA_LIVE_URL`). Values copied from docs routinely carry a trailing
 * slash or the API prefix (`https://paper-api.alpaca.markets/v2`). The
 * clients append `/v2/account`, so an unnormalized value produced
 * `…/v2/v2/account`, answered with a 4xx that Alpaca never explains — and
 * because status advertised a hardcoded URL, the panel still looked healthy.
 *
 * Normalization: trim, drop trailing slashes, drop a trailing `/v2`, and fall
 * back to the paper host when the value is not an https URL at all.
 */
export function normalizeAlpacaBaseUrl(raw: unknown, fallback = "https://paper-api.alpaca.markets"): string {
  const value = String(raw ?? "").trim();
  if (!value) return fallback;
  let base = value.replace(/\/+$/, "");
  base = base.replace(/\/v2$/i, "");
  base = base.replace(/\/+$/, "");
  if (!/^https:\/\/[^/]+$/i.test(base)) return fallback;
  return base;
}

/** Which trading side this env/selection is on. */
export function alpacaTradingSide(env: Env, overrideEnv?: TradingMode): AlpacaSide {
  const rawPin = String(env.ALPACA_TRADING_TYPE ?? "").trim().toLowerCase();
  const pin =
    rawPin === "test" ? "paper" :
    rawPin === "prod" ? "live" :
    rawPin;
  if (pin === "paper" || pin === "live") return pin;

  const rawSelection = String(overrideEnv ?? "").trim().toLowerCase();
  const selection =
    rawSelection === "test" ? "paper" :
    rawSelection === "prod" ? "live" :
    rawSelection;
  // Issue #3277 — a research run's explicit paper selection is a scoped
  // downshift and must be honored even when the Worker is pinned to live.
  if (selection === "paper") return "paper";


  if (selection === "live") return "live";

  const base = env.ALPACA_BASE_URL;
  return base && !base.includes("paper-api") ? "live" : "paper";
}

/** Map the deployed pair for this env's side onto the generic names. */
export function withAlpacaCredentials(env: Env, overrideEnv?: TradingMode): Env {
  const rawSelection = String(overrideEnv ?? "").trim().toLowerCase();
  const selection =
    rawSelection === "test" ? "paper" :
    rawSelection === "prod" ? "live" :
    rawSelection;
  if (selection === "paper") {
    const hasModeSpecificPair = Boolean(
      env.ALPACA_PAPER_API_KEY ||
      env.ALPACA_PAPER_SECRET_KEY ||
      env.ALPACA_PAPER_URL ||
      env.ALPACA_LIVE_API_KEY ||
      env.ALPACA_LIVE_SECRET_KEY ||
      env.ALPACA_LIVE_URL
    );
    const hasGenericPair = Boolean(
      env.ALPACA_API_KEY ||
      env.ALPACA_API_KEY_ID ||
      env.ALPACA_SECRET_KEY ||
      env.ALPACA_API_SECRET_KEY
    );
    if (!hasModeSpecificPair && hasGenericPair) return env;
    const paperKey = env.ALPACA_PAPER_API_KEY;
    const paperSecret = env.ALPACA_PAPER_SECRET_KEY;
    const rawPin = String(env.ALPACA_TRADING_TYPE ?? "").trim().toLowerCase();
    const pin =
      rawPin === "test" ? "paper" :
      rawPin === "prod" ? "live" :
      rawPin;
    const pinnedLive = pin === "live";
    const baseLooksLive = Boolean(
      env.ALPACA_BASE_URL && !env.ALPACA_BASE_URL.toLowerCase().includes("paper-api"),
    );
    // The generic pair is a legacy single-mode fallback only when no explicit
    // mode pair or live deployment pin could make it a live credential.
    const useLegacyPair = !hasModeSpecificPair && !pinnedLive && !baseLooksLive;
    const selectedKey = paperKey && paperSecret
      ? paperKey
      : useLegacyPair
        ? env.ALPACA_API_KEY || env.ALPACA_API_KEY_ID
        : undefined;
    const selectedSecret = paperKey && paperSecret
      ? paperSecret
      : useLegacyPair
        ? env.ALPACA_SECRET_KEY || env.ALPACA_API_SECRET_KEY
        : undefined;
    const paperBase = env.ALPACA_PAPER_URL || (
      env.ALPACA_BASE_URL?.toLowerCase().includes("paper-api")
        ? env.ALPACA_BASE_URL
        : undefined
    );

    return {
      ...env,
      ALPACA_TRADING_TYPE: "paper",
      ALPACA_API_KEY: selectedKey,
      ALPACA_SECRET_KEY: selectedSecret,
      ALPACA_API_KEY_ID: undefined,
      ALPACA_API_SECRET_KEY: undefined,
      ALPACA_BASE_URL: normalizeAlpacaBaseUrl(paperBase),
      // Remove the opposite-mode pair from this adapter instance so the
      // market-data client cannot fall back to live credentials.
      ALPACA_LIVE_API_KEY: undefined,
      ALPACA_LIVE_SECRET_KEY: undefined,
      ALPACA_LIVE_URL: undefined,
    } as Env;
  }

  const side = alpacaTradingSide(env, overrideEnv);
  const isLive = side === "live";

  const key = isLive ? env.ALPACA_LIVE_API_KEY : env.ALPACA_PAPER_API_KEY;
  const secret = isLive ? env.ALPACA_LIVE_SECRET_KEY : env.ALPACA_PAPER_SECRET_KEY;
  const url = isLive ? env.ALPACA_LIVE_URL : env.ALPACA_PAPER_URL;

  if (!key && !secret && !url) return env;

  return {
    ...env,
    ALPACA_API_KEY: env.ALPACA_API_KEY || key,
    ALPACA_SECRET_KEY: env.ALPACA_SECRET_KEY || secret,
    // Issue #3866: the mapped value is normalized here, so every consumer of
    // ALPACA_BASE_URL inherits the same clean host.
    ALPACA_BASE_URL: normalizeAlpacaBaseUrl(env.ALPACA_BASE_URL || url),
  } as Env;
}

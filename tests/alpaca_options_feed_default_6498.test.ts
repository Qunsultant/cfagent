// @vitest-environment node
/**
 * Issue 6498 (#6237 RCA) — the Alpaca options feed has a documented
 * `indicative` default; the shared config builder now implements it, and the
 * snapshots request carries the required `feed` parameter.
 *
 * Pins:
 * - 6498-P01 no `ALPACA_OPTIONS_FEED` → `indicative`;
 * - 6498-P02 an explicit env value wins (e.g. `opra`);
 * - 6498-P03 an empty env value is treated as unset → `indicative`;
 * - 6498-P04 `fetchAlpacaOptionSnapshots` sends `feed=indicative` when the
 *   config was built without the env var (the request the failed job never
 *   made).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import {
  ALPACA_OPTIONS_CREDENTIALS_UNCONFIGURED,
  buildAlpacaOptionsConfig,
  fetchAlpacaOptionContracts,
  fetchAlpacaOptionSnapshots,
} from "../src/trading/alpaca/optionsData";
import { FEED_JOB_TIMEOUTS } from "../src/supra/supraflo/config/feedJobTimeouts";
import type { Env } from "../src/types";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Alpaca options feed default (issue 6498)", () => {
  it("P01: defaults to indicative when the env var is absent", () => {
    expect(buildAlpacaOptionsConfig(undefined).feed).toBe("indicative");
    expect(buildAlpacaOptionsConfig({} as Env).feed).toBe("indicative");
  });

  it("P02: an explicit feed wins", () => {
    expect(
      buildAlpacaOptionsConfig({ ALPACA_OPTIONS_FEED: "opra" } as Env).feed,
    ).toBe("opra");
  });

  it("P03: an empty env value is treated as unset", () => {
    expect(
      buildAlpacaOptionsConfig({ ALPACA_OPTIONS_FEED: "" } as Env).feed,
    ).toBe("indicative");
  });

  it("P04: the snapshots request carries feed=indicative", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        urls.push(url);
        return {
          ok: true,
          status: 200,
          json: async () => ({ snapshots: {} }),
          text: async () => "",
        } as unknown as Response;
      }),
    );

    await fetchAlpacaOptionSnapshots(
      // Issue #7245: an unconfigured config now fails fast before any
      // request, so the feed pin needs test credentials to reach fetch.
      buildAlpacaOptionsConfig({
        ALPACA_API_KEY: "test-key-id",
        ALPACA_SECRET_KEY: "test-secret",
      } as Env),
      "AAPL",
      ["AAPL260116C00150000"],
    );

    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("/v1beta1/options/snapshots/AAPL");
    expect(urls[0]).toContain("feed=indicative");
  });
});

/**
 * Issue #7245 D3+D4 — the options config resolves credentials through the
 * ONE path (`withAlpacaCredentials`): the deployed side-specific pair
 * lands on the generic names, so a deployed fetch no longer sends empty
 * headers and 401s. Every fetch carries a per-call
 * `AbortSignal.timeout(fetchTimeoutMs)` bound, and an unconfigured
 * config fails fast with a named error before any request is sent.
 *
 * Pins:
 * - 7245-P01 paper trio only → paper keys + paper base;
 * - 7245-P02 live trio + live signal (pin, or PROD selection) → live
 *   keys + live base (a bare live trio resolves to paper by the
 *   resolver's pinned pin → selection → inference precedence, paper
 *   default — #3330 — so the live case always names its signal);
 * - 7245-P03 plain generic env still works;
 * - 7245-P04 generic present + side-specific present → generic wins;
 * - 7245-P05 no keys anywhere → the named error, fetch never called;
 * - 7245-P06 fetchTimeoutMs defaults to FEED_JOB_TIMEOUTS.fetchMs,
 *   the FEED_JOB_FETCH_MS knob overrides it, an explicit argument
 *   wins over the knob;
 * - 7245-P07 a hung fetch aborts at the timeout, well under the 240s
 *   leg bound, with a timeout cause — and the fetch received an
 *   AbortSignal.
 */
describe("Alpaca options credentials + per-call timeout (issue #7245)", () => {
  const PAPER_TRIO = {
    ALPACA_PAPER_API_KEY: "paper-key",
    ALPACA_PAPER_SECRET_KEY: "paper-secret",
    ALPACA_PAPER_URL: "https://paper-api.alpaca.markets",
  } as Env;
  const LIVE_TRIO = {
    ALPACA_LIVE_API_KEY: "live-key",
    ALPACA_LIVE_SECRET_KEY: "live-secret",
    ALPACA_LIVE_URL: "https://api.alpaca.markets",
  } as Env;
  const GENERIC = {
    ALPACA_API_KEY: "generic-key",
    ALPACA_SECRET_KEY: "generic-secret",
  } as Env;

  it("P01: paper trio only → paper keys + paper base", () => {
    const cfg = buildAlpacaOptionsConfig(PAPER_TRIO);
    expect(cfg.headers["APCA-API-KEY-ID"]).toBe("paper-key");
    expect(cfg.headers["APCA-API-SECRET-KEY"]).toBe("paper-secret");
    expect(cfg.tradingUrl).toBe("https://paper-api.alpaca.markets");
  });

  it("P02: live trio + live signal → live keys + live base", () => {
    const pinned = buildAlpacaOptionsConfig({ ...LIVE_TRIO, ALPACA_TRADING_TYPE: "live" } as Env);
    expect(pinned.headers["APCA-API-KEY-ID"]).toBe("live-key");
    expect(pinned.headers["APCA-API-SECRET-KEY"]).toBe("live-secret");
    expect(pinned.tradingUrl).toBe("https://api.alpaca.markets");

    const selected = buildAlpacaOptionsConfig(LIVE_TRIO, undefined, "PROD");
    expect(selected.headers["APCA-API-KEY-ID"]).toBe("live-key");
    expect(selected.tradingUrl).toBe("https://api.alpaca.markets");
  });

  it("P03: plain generic env still works", () => {
    const cfg = buildAlpacaOptionsConfig(GENERIC);
    expect(cfg.headers["APCA-API-KEY-ID"]).toBe("generic-key");
    expect(cfg.headers["APCA-API-SECRET-KEY"]).toBe("generic-secret");
    expect(cfg.tradingUrl).toBe("https://paper-api.alpaca.markets");
  });

  it("P04: generic present + side-specific present → generic wins", () => {
    const paper = buildAlpacaOptionsConfig({ ...GENERIC, ...PAPER_TRIO } as Env);
    expect(paper.headers["APCA-API-KEY-ID"]).toBe("generic-key");
    expect(paper.headers["APCA-API-SECRET-KEY"]).toBe("generic-secret");

    const live = buildAlpacaOptionsConfig(
      { ...GENERIC, ...LIVE_TRIO, ALPACA_TRADING_TYPE: "live" } as Env,
    );
    expect(live.headers["APCA-API-KEY-ID"]).toBe("generic-key");
    expect(live.tradingUrl).toBe("https://api.alpaca.markets");
  });

  it("P05: no keys anywhere → named error, fetch never called", async () => {
    const fetchSpy = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as unknown as Response);
    vi.stubGlobal("fetch", fetchSpy);

    const unconfigured = buildAlpacaOptionsConfig(undefined);
    expect(unconfigured.headers["APCA-API-KEY-ID"]).toBe("");
    expect(unconfigured.headers["APCA-API-SECRET-KEY"]).toBe("");

    await expect(fetchAlpacaOptionContracts(unconfigured, { symbol: "AAPL" })).rejects.toThrow(
      ALPACA_OPTIONS_CREDENTIALS_UNCONFIGURED,
    );
    await expect(
      fetchAlpacaOptionSnapshots(unconfigured, "AAPL", ["AAPL260116C00150000"]),
    ).rejects.toThrow(ALPACA_OPTIONS_CREDENTIALS_UNCONFIGURED);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("P06: fetch timeout defaults, knob, and explicit argument precedence", () => {
    expect(buildAlpacaOptionsConfig(GENERIC).fetchTimeoutMs).toBe(FEED_JOB_TIMEOUTS.fetchMs);
    expect(
      buildAlpacaOptionsConfig({ ...GENERIC, FEED_JOB_FETCH_MS: "5000" } as Env).fetchTimeoutMs,
    ).toBe(5000);
    expect(
      buildAlpacaOptionsConfig(
        { ...GENERIC, FEED_JOB_FETCH_MS: "5000" } as Env,
        undefined,
        undefined,
        2500,
      ).fetchTimeoutMs,
    ).toBe(2500);
  });

  it("P07: a hung fetch aborts at the timeout, well under the leg bound", async () => {
    const signals: Array<AbortSignal | undefined> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: { signal?: AbortSignal }) => {
        signals.push(init?.signal);
        // A hung upstream: never resolves on its own, rejects only when
        // the passed signal aborts — exactly what AbortSignal.timeout does.
        await new Promise<never>((_resolve, reject) => {
          const signal = init?.signal;
          if (!signal) {
            reject(new Error("no signal passed to fetch"));
            return;
          }
          if (signal.aborted) {
            reject(signal.reason);
            return;
          }
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        });
      }),
    );

    const cfg = buildAlpacaOptionsConfig(GENERIC, undefined, undefined, 50);
    const started = Date.now();
    let caught: unknown;
    try {
      await fetchAlpacaOptionContracts(cfg, { symbol: "AAPL" });
    } catch (err) {
      caught = err;
    }
    const elapsedMs = Date.now() - started;
    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).name).toBe("TimeoutError");
    // Aborted at the 50ms per-call bound — orders of magnitude under the
    // 240s feed-leg bound, not at it.
    expect(elapsedMs).toBeLessThan(5000);
    expect(signals).toHaveLength(1);
    expect(signals[0]).toBeInstanceOf(AbortSignal);
    expect(signals[0]?.aborted).toBe(true);
  });
});

// @vitest-environment node
/**
 * Issue #7416 (#7523) — the Alpaca options-chains fetch caps
 * externalized, and the per-job shards key validator arm:
 *
 * - The three caps (contract pages per underlying, contracts per
 *   page, symbols per snapshot chunk) were code literals in
 *   src/trading/alpaca/optionsData.ts (5 / 10000 / 100). They now
 *   resolve env > D1 > file default through the feed-job config
 *   resolver, and the runtime fetch reads them off the config
 *   built by buildAlpacaOptionsConfig (env knob > file default).
 * - The per-job `feedJob:<jobId>:optionsChainsShards` key had a
 *   read path (#7245) but no validator arm, so the route write
 *   path refused it as an unknown key. The arm lands here.
 */
import { describe, expect, it } from "vitest";
import {
  assertFeedJobConfigKey,
  assertFeedJobConfigValue,
  FEED_JOB_CONFIG_KEYS,
  FEED_JOB_DEFAULTS,
  FEED_JOB_OPTIONS_CHAINS_KNOBS,
  resolveFeedJobConfig,
} from "@supra/tap";
import { buildAlpacaOptionsConfig } from "../src/trading/alpaca/optionsData";

describe("options-chains caps are config, not literals (#7416)", () => {
  it("file defaults are 5 / 10000 / 100", () => {
    expect(FEED_JOB_DEFAULTS.optionsChainsContractPageCap).toBe(5);
    expect(FEED_JOB_DEFAULTS.optionsChainsContractLimit).toBe(10000);
    expect(FEED_JOB_DEFAULTS.optionsChainsSnapshotSymbolLimit).toBe(100);
  });

  it("the resolver returns the file defaults with no env and no D1 row", () => {
    const snapshot = resolveFeedJobConfig({}, []);
    expect(snapshot.optionsChainsContractPageCap()).toBe(5);
    expect(snapshot.optionsChainsContractLimit()).toBe(10000);
    expect(snapshot.optionsChainsSnapshotSymbolLimit()).toBe(100);
    expect(snapshot.optionsChainsContractPageCapSource()).toBe("file");
    expect(snapshot.optionsChainsContractLimitSource()).toBe("file");
    expect(snapshot.optionsChainsSnapshotSymbolLimitSource()).toBe("file");
    expect(snapshot.view()[FEED_JOB_CONFIG_KEYS.optionsChainsContractPageCap]).toEqual({
      value: 5,
      source: "file",
    });
  });

  it("a D1 row sets a cap, and the source names D1", () => {
    const snapshot = resolveFeedJobConfig({}, [
      {
        key: FEED_JOB_CONFIG_KEYS.optionsChainsContractLimit,
        valueJson: "250",
        updatedAtMs: 1,
      },
    ]);
    expect(snapshot.optionsChainsContractLimit()).toBe(250);
    expect(snapshot.optionsChainsContractLimitSource()).toBe("d1");
    expect(snapshot.optionsChainsContractPageCap()).toBe(5);
  });

  it("an env knob wins over a D1 row, and the source names env", () => {
    const snapshot = resolveFeedJobConfig(
      { [FEED_JOB_OPTIONS_CHAINS_KNOBS.snapshotSymbolLimit]: "40" },
      [
        {
          key: FEED_JOB_CONFIG_KEYS.optionsChainsSnapshotSymbolLimit,
          valueJson: "60",
          updatedAtMs: 1,
        },
      ],
    );
    expect(snapshot.optionsChainsSnapshotSymbolLimit()).toBe(40);
    expect(snapshot.optionsChainsSnapshotSymbolLimitSource()).toBe("env");
  });

  it("buildAlpacaOptionsConfig resolves the caps from env knobs", () => {
    const cfg = buildAlpacaOptionsConfig({
      [FEED_JOB_OPTIONS_CHAINS_KNOBS.contractPageCap]: "2",
      [FEED_JOB_OPTIONS_CHAINS_KNOBS.contractLimit]: "500",
    } as never);
    expect(cfg.contractPageCap).toBe(2);
    expect(cfg.contractLimit).toBe(500);
    expect(cfg.snapshotSymbolLimit).toBe(100);
  });

  it("an explicit caps argument wins over the env knob", () => {
    const cfg = buildAlpacaOptionsConfig(
      { [FEED_JOB_OPTIONS_CHAINS_KNOBS.contractPageCap]: "2" } as never,
      undefined,
      undefined,
      undefined,
      { contractPageCap: 3 },
    );
    expect(cfg.contractPageCap).toBe(3);
  });
});

describe("optionsChainsShards validator arm (#7416)", () => {
  it("the per-job shards key validates, and the value must be a positive integer", () => {
    const key = "feedJob:alpaca-options-chains:optionsChainsShards";
    expect(() => assertFeedJobConfigKey(key)).not.toThrow();
    expect(assertFeedJobConfigValue(key, 50)).toBe(50);
    expect(() => assertFeedJobConfigValue(key, 0)).toThrow(/optionsChainsShards/);
    expect(() => assertFeedJobConfigValue(key, -1)).toThrow(/optionsChainsShards/);
    expect(() => assertFeedJobConfigValue(key, 1.5)).toThrow(/optionsChainsShards/);
    expect(() => assertFeedJobConfigValue(key, "50")).toThrow(/optionsChainsShards/);
  });

  it("the three global caps keys validate as positive integers", () => {
    for (const [key, value] of [
      [FEED_JOB_CONFIG_KEYS.optionsChainsContractPageCap, 5],
      [FEED_JOB_CONFIG_KEYS.optionsChainsContractLimit, 10000],
      [FEED_JOB_CONFIG_KEYS.optionsChainsSnapshotSymbolLimit, 100],
    ] as const) {
      expect(() => assertFeedJobConfigKey(key)).not.toThrow();
      expect(assertFeedJobConfigValue(key, value)).toBe(value);
      expect(() => assertFeedJobConfigValue(key, 0)).toThrow(new RegExp(key));
    }
  });

  it("a shards D1 row now resolves through the shared parser (no special case)", () => {
    const snapshot = resolveFeedJobConfig({}, [
      {
        key: "feedJob:alpaca-options-chains:optionsChainsShards",
        valueJson: "42",
        updatedAtMs: 1,
      },
    ]);
    expect(snapshot.optionsChainsShards("alpaca-options-chains")).toBe(42);
    expect(snapshot.optionsChainsShardsSource("alpaca-options-chains")).toBe("d1");
  });

  it("an invalid shards D1 row fails closed by name", () => {
    expect(() =>
      resolveFeedJobConfig({}, [
        {
          key: "feedJob:alpaca-options-chains:optionsChainsShards",
          valueJson: "0",
          updatedAtMs: 1,
        },
      ]),
    ).toThrow(/optionsChainsShards/);
  });
});

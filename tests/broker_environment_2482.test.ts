/**
 * Issue #2482 — one E*TRADE environment source of truth, system-wide.
 *
 * Pins the posted design: the persisted per-login selection (DO
 * settings key `etrade:environment`) is the only authority, defaulting
 * to TEST (paper, #3857 — live is an explicit stored selection); the
 * switch persists and the GET reads it back; headers are
 * never an input to resolution, so a stale client key cannot split
 * surfaces again. Token presence is never consulted here by design
 * (#2442 owns the token seam) — single-token and dual-token cases
 * both reduce to selection ?? TEST.
 */

import { describe, expect, it } from "vitest";
import {
  BROKER_ENVIRONMENT_SETTING_KEY,
  isBrokerEnvironment,
  resolveBrokerEnvironment,
  resolveBrokerEnvironmentFromSettings,
} from "../src/server/routes/handlers/brokerEnvironment";
import {
  handleBrokerEnvironmentGet,
  handleEnvironmentSwitch,
} from "../src/server/routes/handlers/brokerEnvironment";

function stubCtx(initial?: Record<string, string>) {
  const store = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    store,
    ctx: {
      readSettingRaw: (key: string) => store.get(key) ?? null,
      writeSetting: (key: string, value: string) => {
        store.set(key, value);
      },
      env: {},
    },
  };
}

function apiPost(path: string, body: unknown): Request {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("broker environment resolver (#2482)", () => {
  it("defaults to paper when unset, null, or invalid", () => {
    expect(resolveBrokerEnvironment(undefined)).toBe("paper");
    expect(resolveBrokerEnvironment(null)).toBe("paper");
    expect(resolveBrokerEnvironment("")).toBe("paper");
    expect(resolveBrokerEnvironment("BOGUS")).toBe("paper");
    expect(resolveBrokerEnvironment("TEST")).toBe("paper");
  });

  it("returns canonical stored values and normalizes historical adapter values", () => {
    expect(resolveBrokerEnvironment("paper")).toBe("paper");
    expect(resolveBrokerEnvironment("live")).toBe("live");
    expect(resolveBrokerEnvironment("TEST")).toBe("paper");
    expect(resolveBrokerEnvironment("PROD")).toBe("live");
  });

  it("reads the selection from the settings store, never from a header", () => {
    // The resolver signature takes only a settings reader plus the
    // worker env: there is no parameter a stale x-environment header
    // could arrive through.
    const read = (key: string) => (key === BROKER_ENVIRONMENT_SETTING_KEY ? "paper" : null);
    expect(resolveBrokerEnvironmentFromSettings(read, {})).toBe("paper");
    expect(resolveBrokerEnvironmentFromSettings(() => null, {})).toBe("paper");
    expect(isBrokerEnvironment("paper")).toBe(true);
    expect(isBrokerEnvironment("live")).toBe(true);
    expect(isBrokerEnvironment("TEST")).toBe(false);
    expect(isBrokerEnvironment("SANDBOX")).toBe(false);
  });

  it("unset selection falls back to the paper default (#3857), not the deployment environment", () => {
    // The default mode is paper (TEST) on every deployment; live is
    // an explicit stored selection. A TEST deployment resolves TEST
    // as before; a PROD deployment no longer defaults to PROD.
    expect(resolveBrokerEnvironmentFromSettings(() => null, {})).toBe("paper");
    expect(resolveBrokerEnvironmentFromSettings(() => null, { APP_ENV: "TEST" })).toBe("paper");
    expect(resolveBrokerEnvironmentFromSettings(() => null, { ETRADE_ENVIRONMENT: "sandbox" })).toBe("paper");
    // A stored selection beats the deployment default either way.
    expect(
      resolveBrokerEnvironmentFromSettings(
        (key) => (key === BROKER_ENVIRONMENT_SETTING_KEY ? "paper" : null),
        {},
      ),
    ).toBe("paper");
    expect(
      resolveBrokerEnvironmentFromSettings(
        (key) => (key === BROKER_ENVIRONMENT_SETTING_KEY ? "live" : null),
        { APP_ENV: "TEST" },
      ),
    ).toBe("live");
  });

  it("single-token and dual-token cases reduce to selection ?? TEST", () => {
    // No token input exists on the resolver, so the number of stored
    // tokens cannot change the outcome: stored TEST wins over any
    // token set, and unset means TEST regardless of tokens held.
    expect(resolveBrokerEnvironment("paper")).toBe("paper");
    expect(resolveBrokerEnvironment(undefined)).toBe("paper");
  });
});

describe("environment switch persistence (#2482)", () => {
  it("POST persists the selection and echoes it; GET reads it back", async () => {
    const { store, ctx } = stubCtx();
    const res = await handleEnvironmentSwitch(undefined, undefined, ctx, apiPost("/api/environment/switch", { environment: "paper" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, environment: "paper" });
    expect(store.get(BROKER_ENVIRONMENT_SETTING_KEY)).toBe("paper");

    const get = await handleBrokerEnvironmentGet(ctx);
    expect(await get.json()).toEqual({ environment: "paper" });

    // A second switch overwrites, it does not append a second source.
    await handleEnvironmentSwitch(undefined, undefined, ctx, apiPost("/api/broker/etrade/environment", { environment: "live" }));
    expect(store.get(BROKER_ENVIRONMENT_SETTING_KEY)).toBe("live");
    expect(store.size).toBe(1);
  });

  it("GET with no selection returns the paper default", async () => {
    const { ctx } = stubCtx();
    const get = await handleBrokerEnvironmentGet(ctx);
    expect(await get.json()).toEqual({ environment: "paper" });
  });

  it("GET applies the deployment default in a TEST deployment", async () => {
    const ctx = {
      readSettingRaw: () => null,
      writeSetting: () => {},
      env: { APP_ENV: "TEST" },
    };
    const get = await handleBrokerEnvironmentGet(ctx);
    const body: any = await get.json();
    expect(body).toEqual({ environment: "paper" });
  });

  it("POST writes through the D1 writer when the host supplies one (#7577 (f))", async () => {
    // The DO writer is present but must NOT be used: the D1 writer wins
    // whenever the host supplies it, so the env key has exactly one home.
    const d1Store = new Map<string, string>();
    const { store, ctx } = stubCtx();
    const d1Ctx = {
      ...ctx,
      writeSettingD1: async (key: string, value: string) => {
        d1Store.set(key, value);
      },
    };
    const res = await handleEnvironmentSwitch(undefined, undefined, d1Ctx, apiPost("/api/environment/switch", { environment: "live" }));
    expect(res.status).toBe(200);
    expect(d1Store.get(BROKER_ENVIRONMENT_SETTING_KEY)).toBe("live");
    expect(store.has(BROKER_ENVIRONMENT_SETTING_KEY)).toBe(false);
  });

  it("GET reads through the D1 reader when the host supplies one (#7577 (f))", async () => {
    const d1Store = new Map<string, string>([[BROKER_ENVIRONMENT_SETTING_KEY, "live"]]);
    const { store, ctx } = stubCtx({ [BROKER_ENVIRONMENT_SETTING_KEY]: "paper" });
    const d1Ctx = {
      ...ctx,
      readSettingRawD1: async (key: string) => d1Store.get(key) ?? null,
    };
    const get = await handleBrokerEnvironmentGet(d1Ctx);
    expect(await get.json()).toEqual({ environment: "live" });
    expect(store.get(BROKER_ENVIRONMENT_SETTING_KEY)).toBe("paper");
  });

  it("invalid POST 400s and leaves the stored selection untouched", async () => {
    const { store, ctx } = stubCtx({ [BROKER_ENVIRONMENT_SETTING_KEY]: "paper" });
    const res = await handleEnvironmentSwitch(undefined, undefined, ctx, apiPost("/api/broker/etrade/environment", { environment: "BOGUS" }));
    expect(res.status).toBe(400);
    expect(store.get(BROKER_ENVIRONMENT_SETTING_KEY)).toBe("paper");
  });

  it("POST without a settings writer fails closed instead of silent success", async () => {
    const res = await handleEnvironmentSwitch(undefined, undefined, { readSettingRaw: () => null, env: {} }, apiPost("/api/environment/switch", { environment: "paper" }));
    expect(res.status).toBe(500);
  });

  it("lowercase input normalizes to the canonical value before persisting", async () => {
    const { store, ctx } = stubCtx();
    const res = await handleEnvironmentSwitch(undefined, undefined, ctx, apiPost("/api/environment/switch", { environment: "PAPER" }));
    expect(await res.json()).toEqual({ success: true, environment: "paper" });
    expect(store.get(BROKER_ENVIRONMENT_SETTING_KEY)).toBe("paper");
  });

  it("normalizes historical TEST/PROD values at the E*TRADE adapter boundary", async () => {
    const { store, ctx } = stubCtx();
    const res = await handleEnvironmentSwitch(undefined, undefined, ctx, apiPost("/api/environment/switch", { environment: "TEST" }));
    expect(await res.json()).toEqual({ success: true, environment: "paper" });
    expect(store.get(BROKER_ENVIRONMENT_SETTING_KEY)).toBe("paper");
  });
});

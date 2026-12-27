// superseded-by: tests/supra/supraflo/component/startup-gate.generated.contract.small.i2.test.ts
/**
 * #8077 — boot trigger pin. Regression: Docker up, liveness ok,
 * readiness pending forever, catalogue 0 until manual
 * /__scheduled (owner evidence 2026-12-20, definitionsTotal 53
 * after manual tick). Entrypoint must fire startup jobs once at
 * boot; health/readiness stay read-only; run count exactly 1.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs entrypoint, no types
import {
  loadContainerDevConfig,
  parseDevVarsStartupToken,
  bootTriggerTokenFor,
  triggerStartupJobsAtBoot,
} from "../scripts/docker/docker-entrypoint.mjs";
import { resolveStartupGateConfig } from "../src/config/startupGateConfig";

const ROOT = path.resolve(__dirname, "..");
const cfg = () =>
  loadContainerDevConfig(
    path.join(ROOT, "src/config/environment.config.json"),
    {
      STARTUP_GATE_POLL_INITIAL_DELAY_MS: "1",
      STARTUP_GATE_POLL_MAX_DELAY_MS: "1",
    },
  );

describe("boot trigger (#8077)", () => {
  it("config externalized, both resolvers agree, env overrides", () => {
    expect(cfg().startupGate.bootTriggerEnabled).toBe(true);
    expect(cfg().startupGate.bootTriggerMaxAttempts).toBe(30);
    expect(resolveStartupGateConfig({}).bootTriggerEnabled).toBe(true);
    expect(resolveStartupGateConfig({}).bootTriggerMaxAttempts).toBe(30);
    expect(
      resolveStartupGateConfig({ STARTUP_GATE_BOOT_TRIGGER_ENABLED: "0" })
        .bootTriggerEnabled,
    ).toBe(false);
  });

  it("liveness poll then exactly one token POST; ready counts reported", async () => {
    const calls: Array<{ url: string; method: string; token?: string }> = [];
    let liveTries = 0;
    const fetchImpl = async (url: string, init: any = {}) => {
      calls.push({
        url,
        method: init.method ?? "GET",
        token: init.headers?.["x-startup-jobs-token"],
      });
      if (url.endsWith("/api/v2/health")) {
        liveTries += 1;
        return {
          ok: liveTries >= 3,
          status: liveTries >= 3 ? 200 : 503,
          json: async () => ({}),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, state: "ready", definitionsTotal: 53 }),
      };
    };
    const result = await triggerStartupJobsAtBoot(cfg(), "tok", {
      fetchImpl,
      sleep: async () => {},
      log: () => {},
      warn: () => {},
    });
    expect(result).toMatchObject({
      ok: true,
      posts: 1,
      state: "ready",
      definitionsTotal: 53,
    });
    const posts = calls.filter((c) => c.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toContain("/api/v2/health/startup-jobs");
    expect(posts[0].token).toBe("tok");
    // Health polls are GET read-only; no readiness/catalogue trigger.
    expect(
      calls
        .filter((c) => c.method === "GET")
        .every((c) => c.url.endsWith("/api/v2/health")),
    ).toBe(true);
  });

  it("liveness timeout is named, zero POSTs, never throws", async () => {
    const c = cfg();
    c.startupGate.bootTriggerMaxAttempts = 2;
    const result = await triggerStartupJobsAtBoot(c, "tok", {
      fetchImpl: async () => {
        throw new Error("conn refused");
      },
      sleep: async () => {},
      log: () => {},
      warn: () => {},
    });
    expect(result).toMatchObject({
      ok: false,
      code: "STARTUP_BOOT_TRIGGER_LIVENESS_TIMEOUT",
      posts: 0,
    });
  });

  it("POST failure is named with status, still exactly one POST", async () => {
    const result = await triggerStartupJobsAtBoot(cfg(), "tok", {
      fetchImpl: async (url: string) =>
        url.endsWith("/api/v2/health")
          ? { ok: true, status: 200, json: async () => ({}) }
          : {
              ok: false,
              status: 503,
              json: async () => ({
                ok: false,
                code: "STARTUP_GATE_FAILED",
                error: "seed boom",
              }),
            },
      sleep: async () => {},
      log: () => {},
      warn: () => {},
    });
    expect(result).toMatchObject({
      ok: false,
      code: "STARTUP_GATE_FAILED",
      posts: 1,
      status: 503,
    });
  });

  it("disabled boot trigger posts nothing", async () => {
    const c = cfg();
    c.startupGate.bootTriggerEnabled = false;
    const result = await triggerStartupJobsAtBoot(c, "tok", {
      fetchImpl: async () => {
        throw new Error("must not fetch");
      },
    });
    expect(result).toMatchObject({
      ok: false,
      code: "STARTUP_BOOT_TRIGGER_DISABLED",
      posts: 0,
    });
  });

  it("token: configured wins, .dev.vars parsed, else ephemeral generated", () => {
    expect(
      bootTriggerTokenFor({ STARTUP_JOBS_TOKEN: "env-tok" }, "", () => "gen"),
    ).toEqual({ token: "env-tok", ephemeral: false });
    expect(
      parseDevVarsStartupToken('A=1\nSTARTUP_JOBS_TOKEN="file-tok"\n'),
    ).toBe("file-tok");
    expect(
      bootTriggerTokenFor({}, "STARTUP_JOBS_TOKEN=file-tok", () => "gen"),
    ).toEqual({ token: "file-tok", ephemeral: false });
    expect(bootTriggerTokenFor({}, "", () => "gen")).toEqual({
      token: "gen",
      ephemeral: true,
    });
  });

  it("entrypoint wires boot trigger once at spawn (source pin)", () => {
    const src = readFileSync(
      path.join(ROOT, "scripts/docker/docker-entrypoint.mjs"),
      "utf8",
    );
    expect(
      src.match(/triggerStartupJobsAtBoot\(cfg, bootToken\.token\)/g),
    ).toHaveLength(1);
    expect(src).not.toContain('child.kill("SIGTERM")');
  });
});

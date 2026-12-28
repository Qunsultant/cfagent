// @generated Generation: generated startup-gate contract retired equivalent manual test tests/startup_gate_7857.test.ts moved same PR (#8399); boot-trigger titles/assertions preserved from tests/startup_boot_trigger_8077.test.ts retired same PR (#8399 harvest #8966)
/**
 * #7857 — startup gate liveness/readiness split.
 * Regression: gate on /api/v2/health with no timeout wedged the
 * workerd instance (container up unhealthy, restarts=0, health +
 * __scheduled Network connection lost); entrypoint poll fetch had
 * no timeout and SIGTERM/exit on gate failure masked the root.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  isStartupGateLivenessPath,
  isStartupGatePath,
  resolveStartupGateConfig,
  startupGatePollDelayMs,
  startupGateResponse,
  ensureStartupGate,
  resetStartupGateForTests,
  runStartupJobsOnce,
  startupJobsTriggerResponse,
  withStageTimeout,
  codedStartupError,
} from "../../../../src/supra/supraflo/core/startupGate";
// @ts-expect-error plain .mjs entrypoint, no types
import {
  loadContainerDevConfig,
  parseDevVarsStartupToken,
  bootTriggerTokenFor,
  triggerStartupJobsAtBoot,
} from "../../../../scripts/docker/docker-entrypoint.mjs";

const ROOT = path.resolve(__dirname, "../../../..");
const ready = async () => ({ state: "ready" as const });

describe("startup gate liveness/readiness (#7857)", () => {
  beforeEach(() => resetStartupGateForTests());
  it("liveness is never gated, readiness + catalogue are", async () => {
    expect(isStartupGateLivenessPath("/api/v2/health")).toBe(true);
    expect(isStartupGatePath("/api/v2/health")).toBe(false);
    expect(isStartupGatePath("/api/v2/health/ready")).toBe(true);
    expect(isStartupGatePath("/api/workflow-runs/catalogue")).toBe(true);
    // Even a hanging gate cannot block liveness: no gate response.
    await expect(startupGateResponse("/api/v2/health", {})).resolves.toBeNull();
  });

  it("readiness answers 200 when the gate passes, catalogue falls through", async () => {
    await runStartupJobsOnce({}, ready);
    const res = await startupGateResponse("/api/v2/health/ready", {});
    expect(res?.status).toBe(200);
    await expect(res?.json()).resolves.toMatchObject({
      ok: true,
      state: "ready",
    });
    await expect(
      startupGateResponse("/api/workflow-runs/catalogue", {}),
    ).resolves.toBeNull();
  });

  it("readiness is a named 503 on gate failure, and retries next request", async () => {
    const env = {};
    let calls = 0;
    const flaky = async () => {
      calls += 1;
      if (calls === 1) throw new Error("seed boom");
      return { state: "ready" as const };
    };
    await expect(runStartupJobsOnce(env, flaky)).rejects.toThrow("seed boom");
    const failed = await startupGateResponse("/api/v2/health/ready", env);
    expect(failed?.status).toBe(503);
    await expect(failed?.json()).resolves.toMatchObject({
      ok: false,
      code: "STARTUP_GATE_FAILED",
    });
    await runStartupJobsOnce(env, flaky);
    const retried = await startupGateResponse("/api/v2/health/ready", env);
    expect(retried?.status).toBe(200);
  });

  it("readiness never triggers a job: pending state is a named 503", async () => {
    const res = await startupGateResponse("/api/v2/health/ready", {});
    expect(res?.status).toBe(503);
    await expect(res?.json()).resolves.toMatchObject({
      ok: false,
      code: "STARTUP_GATE_NOT_READY",
      state: "pending",
    });
  });

  it("config is externalized with env overrides; backoff grows and caps", () => {
    const cfg = resolveStartupGateConfig({});
    expect(cfg.livenessPath).toBe("/api/v2/health");
    expect(cfg.readinessPath).toBe("/api/v2/health/ready");
    expect(cfg.timeoutMs).toBeGreaterThan(0);
    expect(
      resolveStartupGateConfig({ STARTUP_GATE_TIMEOUT_MS: "5000" }).timeoutMs,
    ).toBe(5000);
    expect(
      resolveStartupGateConfig({ STARTUP_GATE_TIMEOUT_MS: "junk" }).timeoutMs,
    ).toBe(cfg.timeoutMs);
    expect(startupGatePollDelayMs(1, cfg)).toBe(cfg.pollInitialDelayMs);
    expect(startupGatePollDelayMs(2, cfg)).toBe(
      cfg.pollInitialDelayMs * cfg.pollBackoffMultiplier,
    );
    expect(startupGatePollDelayMs(99, cfg)).toBe(cfg.pollMaxDelayMs);
  });

  it("entrypoint has no poll loop: migrate/env/start only (#7882)", () => {
    const src = readFileSync(
      path.join(ROOT, "scripts/docker/docker-entrypoint.mjs"),
      "utf8",
    );
    expect(src).not.toContain("pollStartupGateReadiness");
    expect(src).not.toContain("for (let attempt");
    const cfg = loadContainerDevConfig(
      path.join(ROOT, "src/config/environment.config.json"),
      {},
    );
    expect(cfg.startupGate.pollFetchTimeoutMs).toBeGreaterThan(
      cfg.startupGate.timeoutMs,
    );
  });

  it("entrypoint never kills/exits on gate failure (source pin)", () => {
    const src = readFileSync(
      path.join(ROOT, "scripts/docker/docker-entrypoint.mjs"),
      "utf8",
    );
    expect(src).not.toContain('child.kill("SIGTERM")');
    expect(src).not.toContain("AbortSignal.timeout(gate.pollFetchTimeoutMs)");
    expect(src).toContain(
      "AbortSignal.timeout(cfg.startupGate.cronFetchTimeoutMs)",
    );
  });
});

describe("startup gate poll + single-flight (#7882)", () => {
  beforeEach(() => resetStartupGateForTests());

  it("poll fetch timeout outlives the gate timeout (both resolvers)", () => {
    const cfg = resolveStartupGateConfig({});
    expect(cfg.pollFetchTimeoutMs).toBeGreaterThan(cfg.timeoutMs);
    // Even a too-small env override is clamped above the gate.
    const clamped = resolveStartupGateConfig({
      STARTUP_GATE_POLL_FETCH_TIMEOUT_MS: "5000",
    });
    expect(clamped.pollFetchTimeoutMs).toBe(
      clamped.timeoutMs + clamped.pollFetchTimeoutMarginMs,
    );
    const entry = loadContainerDevConfig(
      path.join(ROOT, "src/config/environment.config.json"),
      { STARTUP_GATE_POLL_FETCH_TIMEOUT_MS: "5000" },
    );
    expect(entry.startupGate.pollFetchTimeoutMs).toBeGreaterThan(
      entry.startupGate.timeoutMs,
    );
  });

  it("gate is single-flight across fresh env objects", async () => {
    let calls = 0;
    const runner = async () => {
      calls += 1;
      return { state: "ready" as const };
    };
    // Miniflare hands a fresh env per request; seeding must run once.
    await ensureStartupGate({}, runner);
    await ensureStartupGate({}, runner);
    await ensureStartupGate({ AGENT_DB: {} }, runner);
    expect(calls).toBe(1);
  });
});

describe("zero coupling (#7882)", () => {
  beforeEach(() => resetStartupGateForTests());
  it("health/readiness never run jobs; trigger runs once, token-guarded", async () => {
    let calls = 0;
    const runner = async () => {
      calls += 1;
      return { state: "ready" as const, definitionsTotal: 7 };
    };
    await startupGateResponse("/api/v2/health/ready", {});
    await startupGateResponse("/api/workflow-runs/catalogue", {});
    expect(calls).toBe(0);
    const env = { STARTUP_JOBS_TOKEN: "t" };
    const bad = await startupJobsTriggerResponse(
      new Request("http://x/api/v2/health/startup-jobs", { method: "POST" }),
      env,
      runner,
    );
    expect(bad?.status).toBe(403);
    expect(calls).toBe(0);
    const req = () =>
      new Request("http://x/api/v2/health/startup-jobs", {
        method: "POST",
        headers: { "x-startup-jobs-token": "t" },
      });
    expect((await startupJobsTriggerResponse(req(), env, runner))?.status).toBe(
      200,
    );
    expect((await startupJobsTriggerResponse(req(), env, runner))?.status).toBe(
      200,
    );
    expect(calls).toBe(1);
    const readyRes = await startupGateResponse("/api/v2/health/ready", env);
    expect(readyRes?.status).toBe(200);
    await expect(readyRes?.json()).resolves.toMatchObject({
      state: "ready",
      definitionsTotal: 7,
    });
  });
});

describe("stage logging + bounded timeout (#7882)", () => {
  it("never-settling stage settles by named timeout, with stage logs", async () => {
    await expect(
      withStageTimeout("seeding", 20, () => new Promise<never>(() => {})),
    ).rejects.toThrow("STARTUP_GATE_TIMEOUT stage=seeding");
    await expect(
      withStageTimeout("migration", 1000, async () => 42),
    ).resolves.toBe(42);
    const src = readFileSync(
      path.join(ROOT, "src/supra/supraflo/core/startupGate.ts"),
      "utf8",
    );
    expect(src).toContain('structuredLog.info("startup-jobs.stage"');
  });
});

describe("startup jobs operator switch (#7882)", () => {
  beforeEach(() => resetStartupGateForTests());
  it("env STARTUP_GATE_ENABLED=0 disables jobs; readiness reports disabled, runner never called", async () => {
    let calls = 0;
    const runner = async () => {
      calls += 1;
      return { state: "ready" as const };
    };
    const result = await runStartupJobsOnce(
      { STARTUP_GATE_ENABLED: "0" },
      runner,
    );
    expect(result.state).toBe("disabled");
    expect(calls).toBe(0);
    const res = await startupGateResponse("/api/v2/health/ready", {});
    expect(res?.status).toBe(200);
    await expect(res?.json()).resolves.toMatchObject({
      ok: true,
      state: "disabled",
    });
    expect(
      resolveStartupGateConfig({ STARTUP_GATE_ENABLED: "false" }).enabled,
    ).toBe(false);
    expect(resolveStartupGateConfig({}).enabled).toBe(true);
  });
  it("switch is a global SupraSet family managed in Platform Admin", () => {
    const contract = readFileSync(
      path.join(ROOT, "src/supra/supraset/core/settingsContract.ts"),
      "utf8",
    );
    expect(contract).toContain('id: "startupGate"');
    expect(contract).toContain('scope: "global"');
    const panel = readFileSync(
      path.join(ROOT, "src/client/StartupGateSettingsPanel.tsx"),
      "utf8",
    );
    expect(panel).toContain("/api/v2/set/settings/startupGate");
    const page = readFileSync(
      path.join(ROOT, "src/client/PlatformAdminPage.tsx"),
      "utf8",
    );
    expect(page).toContain("StartupGateSettingsPanel");
  });
});

describe("crons temporarily commented out (#7882 owner direct)", () => {
  it("wrangler crons commented, entrypoint tick commented, config empty/disabled", () => {
    const wrangler = readFileSync(path.join(ROOT, "wrangler.jsonc"), "utf8");
    expect(wrangler).toContain('// "0 * * * *"');
    expect(wrangler).toContain('// "*/30 * * * *"');
    expect(wrangler).not.toMatch(/^\s+"0 \* \* \* \*",$/m);
    const entry = readFileSync(
      path.join(ROOT, "scripts/docker/docker-entrypoint.mjs"),
      "utf8",
    );
    expect(entry).toContain("TEMPORARY owner-directed");
    expect(entry).not.toMatch(/^\s+startupTimer = setTimeout/m);
    const cfg = JSON.parse(
      readFileSync(
        path.join(ROOT, "src/config/environment.config.json"),
        "utf8",
      ),
    );
    expect(cfg.defaults.containerDev.cronEnabled).toBe(false);
    expect(cfg.defaults.containerDev.cronExpressions).toEqual([]);
  });
});

describe("coded error only, no SQL leak (#8399); boot-trigger titles/assertions preserved from tests/startup_boot_trigger_8077.test.ts retired same PR (#8399 harvest #8966)", () => {
  it("raw Failed query baseline SQL collapses to STARTUP_GATE_FAILED", () => {
    const raw =
      "Failed query: -- Baseline squash (#8399); boot-trigger titles/assertions preserved from tests/startup_boot_trigger_8077.test.ts retired same PR (#8399 harvest #8966): CREATE TABLE `account_binding_registries` ( `user_login` text ); params:";
    expect(codedStartupError(new Error(raw))).toBe("STARTUP_GATE_FAILED");
    expect(
      codedStartupError(new Error("DB_EVOLUTION_SCHEMA_DIVERGED table=x")),
    ).toBe("DB_EVOLUTION_SCHEMA_DIVERGED");
  });
  it("comment-headed plain CREATE TABLE rewrites idempotent", async () => {
    const { makeIdempotentDdlStatement } =
      await import("../../../../src/data/externalDdl");
    expect(
      makeIdempotentDdlStatement(
        "-- Baseline squash\nCREATE TABLE `t` (a text)",
      ),
    ).toContain("CREATE TABLE IF NOT EXISTS `t`");
  });
});

// Boot trigger (#8077) — titles/assertions preserved verbatim from retired
// manual tests/startup_boot_trigger_8077.test.ts (generated equivalence).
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

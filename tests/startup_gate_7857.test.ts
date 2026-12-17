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
} from "../src/supra/supraflo/core/startupGate";
// @ts-expect-error plain .mjs entrypoint, no types
import { loadContainerDevConfig, pollStartupGateReadiness } from "../scripts/docker-entrypoint.mjs";

const ROOT = path.resolve(__dirname, "..");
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
    await expect(res?.json()).resolves.toMatchObject({ ok: true, state: "ready" });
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

  it("entrypoint polls readiness with a fetch timeout, stays up on failure", async () => {
    const cfg = loadContainerDevConfig(
      path.join(ROOT, "src/config/environment.config.json"),
      {},
    );
    expect(cfg.startupGate.readinessPath).toBe("/api/v2/health/ready");
    expect(cfg.passthroughEnvKeys).toContain("TEKHUB_URL");
    const seen: Array<{ url: string; hasSignal: boolean }> = [];
    const logs: string[] = [];
    let calls = 0;
    const fetchFn = async (url: string, init?: { signal?: AbortSignal }) => {
      calls += 1;
      seen.push({ url, hasSignal: Boolean(init?.signal) });
      if (calls === 1) throw new Error("Network connection lost");
      if (calls === 2)
        return { ok: false, status: 503, text: async () => "STARTUP_GATE_FAILED: x" };
      return { ok: true, status: 200, text: async () => "" };
    };
    const attempts = await pollStartupGateReadiness(
      cfg,
      fetchFn,
      async () => {},
      { log: (m: string) => logs.push(m), error: (m: string) => logs.push(m) },
    );
    expect(attempts).toBe(3);
    expect(seen.every((s) => s.url.endsWith("/api/v2/health/startup-jobs"))).toBe(true);
    expect(seen.every((s) => s.hasSignal)).toBe(true);
    expect(logs.join("\n")).toContain("staying up");
  });

  it("entrypoint never kills/exits on gate failure (source pin)", () => {
    const src = readFileSync(path.join(ROOT, "scripts/docker-entrypoint.mjs"), "utf8");
    expect(src).not.toContain('child.kill("SIGTERM")');
    expect(src).toContain("AbortSignal.timeout(gate.pollFetchTimeoutMs)");
    expect(src).toContain("AbortSignal.timeout(cfg.startupGate.cronFetchTimeoutMs)");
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
    const runner = async () => { calls += 1; return { state: "ready" as const, definitionsTotal: 7 }; };
    await startupGateResponse("/api/v2/health/ready", {});
    await startupGateResponse("/api/workflow-runs/catalogue", {});
    expect(calls).toBe(0);
    const env = { STARTUP_JOBS_TOKEN: "t" };
    const bad = await startupJobsTriggerResponse(
      new Request("http://x/api/v2/health/startup-jobs", { method: "POST" }), env, runner);
    expect(bad?.status).toBe(403);
    expect(calls).toBe(0);
    const req = () => new Request("http://x/api/v2/health/startup-jobs",
      { method: "POST", headers: { "x-startup-jobs-token": "t" } });
    expect((await startupJobsTriggerResponse(req(), env, runner))?.status).toBe(200);
    expect((await startupJobsTriggerResponse(req(), env, runner))?.status).toBe(200);
    expect(calls).toBe(1);
    const readyRes = await startupGateResponse("/api/v2/health/ready", env);
    expect(readyRes?.status).toBe(200);
    await expect(readyRes?.json()).resolves.toMatchObject({ state: "ready", definitionsTotal: 7 });
  });
});

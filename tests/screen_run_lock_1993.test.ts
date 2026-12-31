/**
 * Issue #1993: atomic run lock + sharded submission gate.
 * Lock semantics are pinned against the real module with the same
 * faithful fake executor as tests/screener_run_lock.test.ts; wiring
 * is pinned by source inspection (the DO/runtime paths cannot run
 * under vitest).
 */
import { describe, it, expect, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import {
  acquireScreenRunLock,
  isScreenRunning,
  releaseScreenRunLock,
} from "../src/services/screenRunLock";
import { createFakeLockSql } from "./screener_run_lock.test";
import { TEST_TIMEOUTS } from "../config/timeouts";

describe("atomic lock semantics (#1993)", () => {
  it("a stale-takeover race has exactly one winner", () => {
    const { exec } = createFakeLockSql();
    acquireScreenRunLock(exec, "u", "TECH", Date.now() - 10 * 60 * 1000);
    const a = acquireScreenRunLock(exec, "u", "TECH");
    const b = acquireScreenRunLock(exec, "u", "TECH");
    expect([a.acquired, b.acquired].filter(Boolean)).toHaveLength(1);
    expect(a.acquired).toBe(true);
    expect(b.acquired).toBe(false);
  });

  it("release frees only for the holder's token", () => {
    const { exec } = createFakeLockSql();
    const first = acquireScreenRunLock(exec, "u", "TECH");
    releaseScreenRunLock(exec, "u", "TECH", "not-the-holder");
    expect(isScreenRunning(exec, "u", "TECH").running).toBe(true);
    expect(acquireScreenRunLock(exec, "u", "TECH").acquired).toBe(false);
    releaseScreenRunLock(exec, "u", "TECH", first.token);
    expect(isScreenRunning(exec, "u", "TECH").running).toBe(false);
    expect(acquireScreenRunLock(exec, "u", "TECH").acquired).toBe(true);
  });

  it("isScreenRunning ignores stale rows and absent rows", () => {
    const { exec } = createFakeLockSql();
    expect(isScreenRunning(exec, "u", "TECH").running).toBe(false);
    acquireScreenRunLock(exec, "u", "TECH", Date.now() - 10 * 60 * 1000);
    expect(isScreenRunning(exec, "u", "TECH").running).toBe(false);
    acquireScreenRunLock(exec, "u", "TECH");
    expect(isScreenRunning(exec, "u", "TECH").running).toBe(true);
  });

  it("locks are scoped per user + universe", () => {
    const { exec } = createFakeLockSql();
    expect(acquireScreenRunLock(exec, "u1", "TECH").acquired).toBe(true);
    expect(acquireScreenRunLock(exec, "u2", "TECH").acquired).toBe(true);
    expect(acquireScreenRunLock(exec, "u1", "NASDAQ100").acquired).toBe(true);
    expect(acquireScreenRunLock(exec, "u1", "TECH").acquired).toBe(false);
  });
});

describe("sharded submission gate behavior (#1993)", () => {
  // Mirrors the #1412 test's construction: mock env + ORM, stubbed
  // auth guard, stubbed agent probe. The gate itself runs against
  // the real autonomousMarketScreenSharded path.
  async function gatedService(running: boolean) {
    const { ScheduledTasksService } = await import("../src/services/scheduledTasks");
    const { DatabaseORM } = await import("../src/orm");
    const mockEnv = {
      ETRADE_ENVIRONMENT: "sandbox",
      ETRADE_SANDBOX_BASE_URL: "https://apisb.etrade.com",
      // Phase 3 (#6550): monetization is ON via
      // environment.config.json; the paid gate refuses the submission
      // before the lock gate runs. These tests pin the lock gate, not
      // payment, so it stays off.
      MONETIZATION_ENABLED: "false",
    } as any;
    const service = new ScheduledTasksService(mockEnv, new DatabaseORM({ exec: () => [] } as any), "test_trader");
    (service as any).publishScreenerEvent = vi.fn(async () => {});
    (service as any).guardScheduledAuth = async () => ({ blocked: false });
    // #5828: the isScreenRunning DO probe is deleted with the
    // ScreenerAgent DO — admission is the D1 slot claim + engine
    // idempotent start, so no doors stub gates submission here.
    void running;
    // Issue #4280 ([One engine] #3550 S5): the submission fake is the
    // engine seam's submit-only entry now — the shard-submit port is
    // gone from the stock path. The fake echoes the job id the service
    // passed in (commandOverrides.jobId = chainId), as the real seam does.
    const submit = vi.fn(async (input: { commandOverrides: { jobId: string } }) => ({
      jobId: input.commandOverrides.jobId,
      workflowId: "wf-test-chain",
    }));
    (service as any).submitStockScreenViaEngine = submit;
    return { service, submit };
  }

  // #7036: the gated tests below import the full scheduledTasks +
  // ORM graph on first use (dynamic import inside gatedService),
  // which costs ~10s on pristine main alone and ~13s on this
  // branch alone — over half the 25s default timeout. Under shard
  // load (1.5 CPUs, import-bound) the first test twice exceeded
  // 25s (29.5s / 26.8s file time) with no assertion failure: the
  // assertion passes whenever the test gets time. Both gated tests
  // therefore carry a 60s timeout, which is headroom for the
  // measured import cost, not a behavior change.
  it("no longer refuses on the deleted DO lock probe; admission is the D1 slot claim (#5828)", async () => {
    const { service, submit } = await gatedService(true);
    const result = await service.autonomousMarketScreen({ sharded: true });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(result.success).toBe(true);
    expect((result as any).skipped).not.toBe(true);
  }, TEST_TIMEOUTS.screenRunLockRefusesSubmissionMs);

  it("submits when no run holds the lock", async () => {
    const { service, submit } = await gatedService(false);
    const result = await service.autonomousMarketScreen({ sharded: true });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(result.success).toBe(true);
  }, TEST_TIMEOUTS.screenRunLockSubmitsMs);
});

describe("wiring (#1993, #5828)", () => {
  // #5828: ScreenerAgent DO deleted; admission's live home is the
  // stage services' D1 scheduled-slot claim, doors carry no lock.
  const agentSrc =
    readFileSync("src/services/screenerStageServices.ts", "utf8") +
    readFileSync("src/supra/suprares/doors/screenerDoors.ts", "utf8");
  const tasksSrc = readFileSync("src/services/scheduledTasks.ts", "utf8");

  it("the DO run lock is deleted; the D1 slot claim is the admission gate", () => {
    expect(existsSync("src/agents/screener-agent.ts")).toBe(false);
    // §7 adaptation (#2361, #1976 step 4e): the lock moved behind
    // the ScreenRunLockPort (src/supra/suprares/ports/screenRunLockPorts.ts) and
    // runScreen now acquires/releases through the composed port
    // instead of the legacy module functions over lockSql(). The
    // invariant this pin exists for — runScreen acquires the
    // instance-local SQLite lock synchronously and always releases
    // it — is unchanged; only the wiring expression moved. The
    // port's statements are pinned by the fake-based suites in
    // this file (which reach the adapter through the legacy
    // delegate) and by the step-4e conformance suite.
    expect(agentSrc).not.toContain("this.screenRunLock().acquire(");
    expect(agentSrc).not.toContain("this.screenRunLock().release(");
    expect(agentSrc).toContain("async function claimScheduledSlot(");
    expect(agentSrc).toContain('createD1DeliveryClaims(d1).claim(key, "scheduled-slot"');
    expect(agentSrc).toContain("skippedDuplicate: true");
    // #2840: the refusal message moved into
    // src/services/screenInFlight.ts (formatScreenAlreadyRunning,
    // which preserves the "Screen already running for
    // <universe>" prefix verbatim); runScreen now throws the
    // typed ScreenAlreadyRunningError carrying run id + status.
    // The exact message shape is pinned in
    // tests/sessions_runs_quota_2840.test.ts.
    expect(agentSrc).not.toContain("new ScreenAlreadyRunningError(");
    // The async-KV lock is gone: no screen_lock: key remains anywhere.
    expect(agentSrc).not.toContain("screen_lock:");
  });

  it("the sharded path gates on the active-chain probe; the DO lock probe is deleted (#5828)", () => {
    expect(tasksSrc).not.toContain("isScreenRunning(universe, userLogin)");
    expect(tasksSrc).toContain("#5828: isScreenRunning DO probe deleted");
    expect(tasksSrc).toContain("hasActiveChain(rows, userLogin, universe)");
    expect(tasksSrc).toContain('skippedReason: "already-running"');
    // Gate sits before submission: the probe precedes the seam
    // submit call in the sharded function.
    const sharded = tasksSrc.slice(tasksSrc.indexOf("autonomousMarketScreenSharded"));
    expect(sharded.indexOf("hasActiveChain(rows, userLogin, universe)")).toBeLessThan(
      sharded.indexOf("await (this.submitStockScreenViaEngine ?? submitStockScreenViaEngine)("),
    );
  });
});

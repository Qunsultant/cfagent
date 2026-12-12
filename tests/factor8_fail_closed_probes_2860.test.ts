/**
 * Issue #2860 (15-factor re-audit, Factor 8 Concurrency) — fail-closed
 * chain lock / active-chain probes in autonomousMarketScreenSharded.
 *
 * The re-audit's remaining Factor 8 gap: both probes failed OPEN — a
 * probe that could not answer let the sharded chain proceed ungated
 * (a deliberate availability choice, documented in scheduledTasks.ts).
 * Fully-compliant remediation (user decision 2026-11-06, NOT the
 * risk-accepted alternative): a probe that cannot answer REFUSES the
 * submission — the skipped shape the caller already honors, with the
 * new skippedReason "gate-unavailable" and an audit record, so the
 * refusal is visible instead of silent. Per-owner locking still gates
 * execution where the probe answers (already-running, unchanged).
 *
 * Boundary, stated plainly: when platformDeps.sql is absent the
 * active-chain probe is not configured at all (only the lock probe
 * applies — the pre-#1993 host shape); fail-closed covers a probe
 * that was attempted and threw, not an unconfigured probe. That
 * boundary is pinned by the last test below.
 */
import { describe, it, expect, vi } from "vitest";
import { TEST_TIMEOUTS } from "../config/timeouts";
import { MockD1Database } from "./mock-sql";

async function gatedService(opts: {
  running?: boolean;
  lockThrows?: boolean;
  /** Rows the active-chain scan returns (undefined = no platform sql). */
  activeChainRows?: Array<Record<string, unknown>>;
  activeChainThrows?: boolean;
}) {
  const { ScheduledTasksService } = await import("../src/services/scheduledTasks");
  const { DatabaseORM } = await import("../src/orm");
  const mockEnv = {
    ETRADE_ENVIRONMENT: "sandbox",
    // Phase 3 (#6550): monetization is ON via
    // environment.config.json; these tests pin the probe outcomes,
    // not the paid gate, so it stays off.
    MONETIZATION_ENABLED: "false",
    ETRADE_SANDBOX_BASE_URL: "https://apisb.etrade.com",
  } as any;
  const probeSql = {
    exec: (query: string) => {
      if (opts.activeChainThrows) throw new Error("async-job store unavailable");
      if (String(query).includes("mas_async_jobs")) return opts.activeChainRows ?? [];
      return [];
    },
  };
  const platformDeps =
    opts.activeChainRows === undefined && !opts.activeChainThrows
      ? undefined
      : ({ sql: probeSql } as any);
  // #7505: the active-chain probe reads through env.AGENT_DB ports.
  if (platformDeps) mockEnv.AGENT_DB = new MockD1Database(probeSql as never);
  const service = new ScheduledTasksService(
    mockEnv,
    new DatabaseORM({ exec: () => [] } as any),
    "test_trader",
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    platformDeps,
  );
  (service as any).publishScreenerEvent = vi.fn(async () => {});
  (service as any).guardScheduledAuth = async () => ({ blocked: false });
  (service as any).getScreenerDoors = () => ({
    isScreenRunning: async () => {
      if (opts.lockThrows) throw new Error("lock store unavailable");
      const running = opts.running ?? false;
      return { running, startedAt: running ? Date.now() : null };
    },
  });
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

describe("fail-closed chain probes (#2860 Factor 8)", () => {
  // Phase 3 (#6550): this is the first test in the file and pays the
  // dynamic import of the service module (~15s under full-shard
  // load); the 25s global cap is too tight, so it gets the repo's
  // 120s slow-test timeout (same idiom as trading-boundary.test.ts).
  it("refuses submission when the lock probe cannot answer (no submit, gate-unavailable)", { timeout: TEST_TIMEOUTS.factor8FailClosedProbeMs }, async () => {
    const { service, submit } = await gatedService({ lockThrows: true });
    const result = await service.autonomousMarketScreen({ sharded: true });
    expect(submit).not.toHaveBeenCalled();
    expect((result as any).skipped).toBe(true);
    expect((result as any).skippedReason).toBe("gate-unavailable");
  });

  it("refuses submission when the active-chain probe cannot answer (no submit, gate-unavailable)", async () => {
    const { service, submit } = await gatedService({ activeChainThrows: true });
    const result = await service.autonomousMarketScreen({ sharded: true });
    expect(submit).not.toHaveBeenCalled();
    expect((result as any).skipped).toBe(true);
    expect((result as any).skippedReason).toBe("gate-unavailable");
  });

  it("still refuses with already-running when the lock probe answers held", async () => {
    const { service, submit } = await gatedService({ running: true });
    const result = await service.autonomousMarketScreen({ sharded: true });
    expect(submit).not.toHaveBeenCalled();
    expect((result as any).skippedReason).toBe("already-running");
  });

  it("still refuses with already-running when the active-chain probe answers active", async () => {
    const { service, submit } = await gatedService({
      activeChainRows: [
        {
          payload_json: JSON.stringify({
            // Issue #5516: the unselected run now screens the externalized
            // default universe, so the recorded chain must name it too.
            chain: { userLogin: "test_trader", universe: "NASDAQ100" },
          }),
        },
      ],
    });
    const result = await service.autonomousMarketScreen({ sharded: true });
    expect(submit).not.toHaveBeenCalled();
    expect((result as any).skippedReason).toBe("already-running");
  });

  it("still submits when both probes answer clear", async () => {
    const { service, submit } = await gatedService({ activeChainRows: [] });
    const result = await service.autonomousMarketScreen({ sharded: true });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(result.success).toBe(true);
  });

  it("submits when no platform sql is configured (lock probe only — the unconfigured-probe boundary)", async () => {
    const { service, submit } = await gatedService({});
    const result = await service.autonomousMarketScreen({ sharded: true });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(result.success).toBe(true);
  });
});

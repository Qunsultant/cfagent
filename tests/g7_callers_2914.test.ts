/**
 * Issue #2914 (G7) — must-fix private/direct callers.
 *
 * Pins (grep/source level — a new direct caller in a new
 * file fails, it does not slip past a behavior test):
 *  - NLQ parent commands come from the broker's one
 *    command builder: nlqPorts.ts contains no
 *    `type: "run-screen"` literal any more (#7838: mesh door retired).
 *  - Issue #4278: the NLQ direct fallback is GONE — the port
 *    routes only through the workflow (runChatScreenViaWorkflow)
 *    and refuses coded when the port is unavailable or the
 *    start fails. The #2914 broker-consult pin below is
 *    superseded: nlqPorts.ts contains no broker consult and no
 *    direct agent call any more.
 *  - Issue #4280 ([One engine] #3550 S5): the scheduled sharded
 *    chain moved onto the engine — the broker's chain start is
 *    RETIRED (archived path-mirrored at
 *    archive/src/workflows/startScheduledShardedChain.deprecated.ts,
 *    ledger entry), and scheduledTasks.ts contains no
 *    startScheduledShardedChain and no planFeedStart. The
 *    submission below is the engine seam's submit-only entry
 *    (submitStockScreenViaEngine, jobId = chainId); the G7
 *    note's three conditions are met (stageChain-in-workflow,
 *    chain-run-model migration, channel plumbing) — see the
 *    broker header note.
 *  - Direct .runScreen( lives only in the allow-listed files,
 *    each with its role named (NLQ port call, workflow runner
 *    seams); frozen .deprecated.ts files are excluded (#5828
 *    deleted the ScreenerAgent DO). Issue
 *    #4278 removed every routed direct call: the REST routes,
 *    the scheduled service, the NLQ port, the premium sync
 *    path, and the A2A dispatch all run through the one engine
 *    seam now.
 *  - Latest pointers are delivery cache, not a recorder: the
 *    screener doors (#5828) serve LATEST_KEYS pointers over D1
 *    canonical records and write no canonical row on read; the
 *    capability inventory names the cache entry.
 *  - Goal execution stays goal-owned by dated decision
 *    (2026-11-03, recorded in the inventory entry): the
 *    goal engine screens thesis legs internally, goal
 *    reports + delivery are goal-owned surfaces, and the
 *    broker guard (null for goal specs) is the routing
 *    decision, not a gap.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  buildParentScreenCommand,
  shardsForUniverse,
  startStockScreenWorkflowOrNull,
} from "../src/workflows/screenExecutionBroker";
import { submitStockScreenViaEngine } from "../src/workflows/runStockScreenViaEngine";
import { nlqStockScreenPort } from "../src/agents/orchestrator/nlqPorts";

const read = (p: string) => readFileSync(join("src", p), "utf8");

describe("one parent command builder (#2914)", () => {
  it("builds the broker's REST command shape exactly (deliver/provider/refs ride, absent stays absent)", () => {
    const command = buildParentScreenCommand({
      jobId: "screener:manual:NASDAQ100:2026-11-03T12:00:00.000Z",
      source: "manual",
      trigger: "manual",
      userLogin: "alice",
      tenantId: "tenant-1",
      shards: [{ shardId: "NASDAQ100", universe: "NASDAQ100" }],
      filters: { minPrice: 10 },
      deliver: false,
      provider: "yahoo",
    });
    expect(command).toEqual({
      jobId: "screener:manual:NASDAQ100:2026-11-03T12:00:00.000Z",
      type: "run-screen",
      source: "manual",
      trigger: "manual",
      userLogin: "alice",
      role: "parent",
      tenantId: "tenant-1",
      shards: [{ shardId: "NASDAQ100", universe: "NASDAQ100" }],
      filters: { minPrice: 10 },
      deliver: false,
      provider: "yahoo",
    });
  });

  it("carries NLQ extras (specTrigger, maxItems, pollIntervalMs, traceparent) and mesh extras (screenMode/intent)", () => {
    const nlq = buildParentScreenCommand({
      jobId: "screener:chat:TECH:2026-11-03T12:00:00.000Z:abcd1234",
      source: "nlq-chat",
      trigger: "manual",
      specTrigger: "nlq",
      userLogin: "alice",
      tenantId: "tenant-1",
      shards: shardsForUniverse("TECH"),
      filters: { minPrice: 5 },
      maxItems: 10,
      pollIntervalMs: 5000,
      traceparent: "00-abc-def-01",
    });
    expect(nlq.source).toBe("nlq-chat");
    expect(nlq.specTrigger).toBe("nlq");
    expect(nlq.maxItems).toBe(10);
    expect(nlq.pollIntervalMs).toBe(5000);
    expect(nlq.traceparent).toBe("00-abc-def-01");
    expect("deliver" in nlq).toBe(false);
    const mesh = buildParentScreenCommand({
      jobId: "screener:chat:TECH:2026-11-03T12:00:00.000Z:abcd1234",
      source: "mesh-door",
      trigger: "manual",
      specTrigger: "mesh",
      userLogin: "alice",
      tenantId: "tenant-1",
      shards: shardsForUniverse("TECH"),
      filters: {},
      maxItems: 10,
      pollIntervalMs: 5000,
      screenMode: "non-deterministic",
      screenIntent: "find momentum leaders",
    });
    expect(mesh.source).toBe("mesh-door");
    expect(mesh.specTrigger).toBe("mesh");
    expect(mesh.screenMode).toBe("non-deterministic");
    expect(mesh.screenIntent).toBe("find momentum leaders");
  });

  it("the broker start sends exactly the builder's command (no drift between builder and start)", async () => {
    const starter = vi.fn(async (_env: unknown, _command: unknown) => ({
      workflowId: "wf-1",
      jobId: "screener:manual:TECH:2026-11-03T12:00:00.000Z",
      status: "running" as const,
      existing: false,
      statusUrl: "/status/wf-1",
    }));
    const spec = {
      source: "etrade" as const,
      trigger: "manual" as const,
      deliver: true,
      filters: { minPrice: 10 },
      universe: "TECH",
      asyncRequested: true,
      delivery: {},
      userLogin: "alice",
      environment: "TEST" as const,
      portfolioContext: true,
    };
    const result = await startStockScreenWorkflowOrNull({
      env: {} as never,
      spec,
      userLogin: "alice",
      environment: "TEST",
      portfolioContext: true,
      starter: starter as never,
    });
    expect(result).not.toBeNull();
    const sent = starter.mock.calls[0][1] as Record<string, unknown>;
    const built = buildParentScreenCommand({
      jobId: result!.jobId,
      source: "manual",
      trigger: "manual",
      specTrigger: "manual",
      userLogin: "alice",
      tenantId: sent["tenantId"] as string,
      shards: [{ shardId: "TECH", universe: "TECH" }],
      filters: { minPrice: 10 },
      deliver: true,
      environment: "TEST",
      portfolioContext: true,
    });
    expect(sent).toEqual(built);
  });
});

describe("scheduled sharded start — engine seam submit (#2914, #4280)", () => {
  it("the scheduled chain submits through the engine seam with jobId = chainId", async () => {
    // Deprecated-archive-all (domain C): the retired chain start is
    // archived; the live successor submit is exercised directly.
    const started: Array<{ jobId: string; shards?: Array<{ universe?: string }> }> = [];
    const result = await submitStockScreenViaEngine({
      env: {} as never,
      spec: {
        source: "scheduled",
        trigger: "scheduled",
        deliver: true,
        filters: {},
        universe: "TECH",
        asyncRequested: false,
        delivery: { channels: ["slack"] },
        userLogin: "alice",
      } as never,
      userLogin: "alice",
      commandOverrides: { jobId: "chain-1" },
      chargeScreenQuota: async () => {},
      readScreenerRunHistory: async () => [],
      workflowPort: {
        start: async (command: never) => {
          started.push(command);
          return {
            workflowId: "wf-chain-1",
            jobId: "chain-1",
            status: "queued" as const,
            existing: false,
            statusUrl: "/api/jobs/history?chainId=chain-1",
          };
        },
        status: async () => ({ workflowId: "wf-chain-1", status: "running" }),
      } as never,
      readWorkflowJobHistory: async () => null as never,
      sleep: async () => {},
      nowMs: () => Date.parse("2026-11-03T12:00:00.000Z"),
    });
    expect(result.jobId).toBe("chain-1");
    expect(result.workflowId).toBe("wf-chain-1");
    expect(started).toHaveLength(1);
    expect(started[0].jobId).toBe("chain-1");
    expect(started[0].shards?.[0]?.universe).toBe("TECH");
  });
});

describe("NLQ port has no direct fallback (#4278, supersedes #2914)", () => {
  it("with no workflow binding, the port refuses coded — the agent is never called", async () => {
    const agentCalls: Array<Record<string, unknown>> = [];
    const ctx = {
      schedule: async () => ({}),
      scheduleEvery: async () => ({}),
      cancelSchedule: async () => true,
      listSchedules: async () => [],
      getScreenerDoors: () => ({
        runScreen: async (req: Record<string, unknown>) => {
          agentCalls.push(req);
          return { success: true, universe: req["universe"], totalScanned: 5, matchedCount: 1, opportunities: [], allStocks: [] };
        },
      }),
      getSocialBriefStore: () => null,
      env: {},
      ensureTables: () => {
        throw new Error("unused");
      },
      workflowPort: null,
    } as never;
    const port = nlqStockScreenPort(undefined, undefined, ctx);
    await expect(port.runScreen({ filters: { minPrice: 10 }, userLogin: "alice" })).rejects.toThrow(
      /workflow/i,
    );
    expect(agentCalls).toHaveLength(0);
  });
});

describe("caller pins (#2914)", () => {
  it("NLQ builds no parent command by hand", () => {
    for (const file of ["agents/orchestrator/nlqPorts.ts"]) {
      expect(read(file)).not.toContain('type: "run-screen"');
    }
  });

  it("the NLQ port routes only through the workflow — no broker consult, no direct agent call", () => {
    const text = read("agents/orchestrator/nlqPorts.ts");
    expect(text).toContain("runChatScreenViaWorkflow");
    expect(text).not.toContain("startStockScreenWorkflowOrNull");
    expect(text).not.toContain("planStockScreenRun");
    expect(text).not.toMatch(/\.runScreen\(/);
  });

  it("scheduledTasks no longer starts the sharded chain by hand", () => {
    expect(read("services/scheduledTasks.ts")).not.toContain("startScheduledShardedChain");
    expect(read("services/scheduledTasks.ts")).not.toContain("planFeedStart");
  });

  it("direct .runScreen( lives only in allow-listed live files (#5828)", () => {
    const allowed = new Map<string, string>([
      // Issue #4278: every routed direct call is gone — the REST
      // routes, the scheduled service, the NLQ port, the premium
      // sync path, and the A2A dispatch all run through the one
      // engine seam (runStockScreenViaEngine) now. What remains:
      // Issue #5828: src/agents/screener-agent.ts is deleted; its
      // frozen .deprecated.ts twin is excluded from the walk below.
      // Port calls, not agent calls: the NLQ executor calls the stock-screen port.
      ["src/agents/nlq/execution.ts", "port call (stockScreenPort)"],
      // Workflow execution seams: the adapter's canned steps
      // drive the injected runner (the test-only seam); the
      // retired flow stays listed while frozen.
      ["src/workflows/inMemoryWorkflowAdapter.ts", "workflow runner seam"],
    ]);
    const offenders: string[] = [];
    /** Issue #4247 — allow-list keys use "/", the walk yields "\" on Windows. */
    const posixPath = (p: string): string => p.split(/[\\/]/).join("/");
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        // Frozen deprecated files are not live callers (#5828).
        else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".deprecated.ts")) {
          const text = readFileSync(path, "utf8");
          if (/\.runScreen\(/.test(text) && !/runScreenInner/.test(text.split(".runScreen(")[0].slice(-40))) {
            // Count only genuine .runScreen( sites (runScreenInner excluded by name).
            const sites = (text.match(/(?<!Inner)\.runScreen\(/g) ?? []).length;
            const rel = posixPath(path);
            if (sites > 0 && !allowed.has(rel)) offenders.push(`${rel} (${sites})`);
          }
        }
      }
    };
    walk("src");
    expect(offenders).toEqual([]);
  });

  it("latest pointers are delivery cache, not a recorder (#5828)", () => {
    // The deleted agent's persistRun cache is gone; the doors read
    // D1 canonical records and serve LATEST_KEYS artifact pointers,
    // writing no canonical row on the read path.
    const text = read("supra/suprares/doors/screenerDoors.ts");
    expect(text).toContain("LATEST_KEYS");
    // #8007: key families live in core (screenerArtifactPlan).
    expect(read("supra/suprares/core/screenerArtifactPlan.ts")).toContain("screener:latest.pdf");
    expect(text).not.toContain("mas_reports");
    expect(text).not.toContain("storeReportAtGeneration");
    expect(text).not.toContain("persistRun");
  });

  it("the capability inventory reconciles the cache and records the goal decision", () => {
    const inv = read("workflows/stockScreenCapability.ts");
    expect(inv).toContain("screener-delivery-cache");
    expect(inv).toContain("delivery cache (not a recorder)");
    expect(inv).toContain("2026-11-03");
    expect(inv).toContain("stays goal-owned");
    expect(inv).toContain("buildParentScreenCommand");
    expect(inv).toContain("Engine seam submit");
  });
});

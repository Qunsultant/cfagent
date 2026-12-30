/**
 * Consolidation C3 (issue #1277, epic #1151) — one scheduling
 * capability: the creation-path enumeration pin required by the
 * epic's C3 acceptance ("a pin test enumerates all screen-schedule
 * creation paths").
 *
 * The claim under test: every screen-scheduling creation path writes
 * through the one schedule store with payloads built by the one
 * shared builder (buildSchedulePayload, src/trading/screeningSchemas):
 *
 *   1. REST create route        src/supra/supratik/doors/schedulesHandler.ts
 *   2. NLQ executor             src/agents/nlq/execution.ts (via the
 *                               scheduling port in nlqPorts.ts)
 *   3. UI (ScheduledOptionsManager / StrategyDiscoveryPanel) — via
 *      the REST create route; no client-side arming exists.
 *   4. PUT update path          src/services/unifiedScheduleManagement.ts
 *      (resolveScheduleUpdate re-validates through the builder)
 *   5. Strategy-scan baseline   src/agents/orchestrator/
 *      arm                        scheduleMaintenance.ts (#1277:
 *                               routed through the builder — it
 *                               previously hand-built its payload)
 *   6. Trigger routes (run-now, NOT creation) validate through the
 *      builder with applyCreationDefaults: false.
 *
 * The pin enumerates every `.schedule(` / `.scheduleEvery(` call
 * site in src/ by file with its role. A new arming site anywhere
 * fails this test until it is enumerated here and, if it arms a
 * screening callback, routed through the builder.
 */
import { describe, expect, it, beforeEach, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { buildSchedulePayload } from "../src/trading/screeningSchemas";
import {
  ensureStrategyScanSchedule,
  type ScheduleMaintenanceDeps,
} from "../src/supra/suprares/core/screenerBaselineBinding";
import { resolveScreenSelection } from "../src/services/providerConnections";
import { resolveTenantProviders } from "../src/services/tenantProviders";
import { resolveValidatedExecutionAccountContext } from "../src/services/accountBindings";

// Issue #5100 (F3 of #5094): the baseline arm resolves the tenant's
// broker selection + bound account and stamps the tuple — it never
// arms unstamped. Same stub as tests/strategy_scan_schedule.test.ts.
vi.mock("../src/services/providerConnections", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/services/providerConnections")>();
  return { ...actual, resolveScreenSelection: vi.fn() };
});
vi.mock("../src/services/tenantProviders", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/services/tenantProviders")>();
  return { ...actual, resolveTenantProviders: vi.fn() };
});
vi.mock("../src/services/accountBindings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/services/accountBindings")>();
  return { ...actual, resolveValidatedExecutionAccountContext: vi.fn() };
});

beforeEach(() => {
  vi.mocked(resolveScreenSelection).mockResolvedValue({
    resolved: true,
    selection: {
      connectionId: "conn-test",
      brokerId: "alpaca",
      environment: "TEST",
      mode: "paper",
      externalAccountId: "ext-test",
    },
  });
  vi.mocked(resolveTenantProviders).mockResolvedValue({
    brokerId: "alpaca",
    dataProviderId: "alpaca",
  });
  vi.mocked(resolveValidatedExecutionAccountContext).mockResolvedValue({
    ok: true,
    context: {
      broker: "alpaca",
      mode: "paper",
      accountType: "options",
      accountId: "acct-alice-1",
      scope: "schedule",
      resolvedFromScope: "schedule",
      source: "binding",
    },
  });
});

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
}

const ARMING_PATTERN = /\.(schedule|scheduleEvery)\s*\(/;

/** Post-C3 enumeration: file → number of arming call sites + role. */
const ARMING_SITES: Record<string, { count: number; role: string }> = {
  "src/supra/supravia/adapters/orchestratorWorkerHost.ts": {
    count: 6,
    role: "context binding arrows for the remaining class-owned modules + the #6503 onStart reconcile's makeScheduleAlarmsPort binding arrows (schedule/scheduleEvery bound into the reconcile context; actual arming happens in the alarms port, not inline). #6503 retired the three inline sweep arms as arms — the stale-ledger sweep (#618, 6h), the stale-async-job sweep (#3784, 15m) and the schedule-watchdog sweep (#3788, 15m) are stored schedules now, seeded/reconciled on start by reconcileSystemScheduleRecords (all-monthly per #6489); the six dispatcher arrows moved to supra/supravia/routeDispatch.ts by #2942 (12 = 6 + 6: the move's 11 plus the #3784 arm)",
  },
  "src/supra/supravia/routeDispatch.ts": {
    count: 7,
    role: "dispatcher context binding arrows moved verbatim from orchestrator.ts by #2942 (etrade-broker, etrade-broker-activity, migration, schedules — schedule/scheduleEvery bound into the delegation contexts; actual arming happens in the route modules, not inline) + the #3089 broker-order route context binding arrow (same pass-through pattern as the E*TRADE route context; no inline arming)",
  },
  "src/server/routes/handlers/orchestratorMigration.ts": {
    count: 3,
    role: "migration re-arm: re-arms exported schedules on the target instance from the migration payload (#2681)",
  },
  "src/supra/supratik/doors/schedulesHandler.ts": {
    count: 3,
    role: "the alarms adapter arm only (makeScheduleAlarmsPort, 3: cron/interval/delayed, #3123 unified-store alarms port) — the create route and the approve path write paused records instead of arming (#6482 P12), and resume/update re-arm through the adapter; payloads arrive builder-validated",
  },
  // #6503 — the capability module's alarms-port arm (makeScheduleAlarmsPort,
  // 3: cron/interval/delayed — the same shape as the schedules.ts port):
  // resume/update re-arm through it; the create path writes paused
  // records instead of arming, so no screening payload is built here.
  "src/services/agentScheduleCapability.ts": {
    count: 3,
    role: "the alarms adapter arm only (makeScheduleAlarmsPort, 3: cron/interval/delayed) — resume/update re-arm through the adapter; payloads arrive builder-validated",
  },
  // #7606: the 10 binding/arm lines moved out of the agent file
  // into the SupraTik folders (heartbeat arm + context binding
  // arrows); no screening schedule is armed from any of them.
  "src/supra/supratik/core/asyncJobsHost.ts": {
    count: 1,
    role: "async-jobs context binding arrow (#7606 extraction)",
  },
  // #7838: the heartbeat SDK alarm arm is retired (ensureHeartbeatAlarm
  // cancels, arms nothing — the Worker cron firer over D1 records is
  // the clock), leaving only the tick reflection binding arrow.
  "src/supra/supratik/core/goalExecution.ts": {
    count: 1,
    role: "tick reflection binding arrow (#7606 extraction); #7838 retired the heartbeat SDK alarm arm (#4234, ADR 0030) — ensureHeartbeatAlarm cancels any armed heartbeat and arms nothing",
  },
  // #7838: src/supra/supratik/core/serviceTriggers.ts is deliberately
  // ABSENT — its onStart reconcile arms through the D1 alarms port
  // (createD1ScheduleAlarms) directly, so it has no `.schedule(` /
  // `.scheduleEvery(` call site at all (was 2 binding arrows). If it
  // ever arms again, it must be enumerated here.
  "src/supra/supratik/doors/nlq.ts": {
    count: 2,
    role: "NLQ ports context binding arrows (#7606 extraction)",
  },
  "src/supra/supratik/doors/request.ts": {
    count: 3,
    role: "schedules-route + maintenance context binding arrows (#7606 extraction)",
  },
  // Issue #6482 — the capability's SDK adapter (nlqPortToAgentSdkAdapter)
  // is deliberately ABSENT from this table: its create records a
  // paused schedule and never arms the port (paused by default, P12),
  // so it has no `.schedule(` / `.scheduleEvery(` call site at all.
  // If it ever arms again, it must be enumerated here.
  "src/agents/nlq/execution.ts": {
    count: 4,
    role: "NLQ executor arming via the scheduling port; payloads built by buildSchedulePayload",
  },
  "src/supra/supravia/core/copilotPorts.ts": {
    count: 2,
    role: "NLQ scheduling port bindings onto the agent's SDK schedule methods",
  },
  "src/supra/supraflo/core/asyncJobs.ts": {
    count: 3,
    role: "async-job substrate arming executeAsyncJob (submit, recovery, not-before re-arm) — job execution, not schedule creation",
  },
  // #7406: arming lifecycle moved to the SupraTik home; payload
  // still built by buildSchedulePayload in the orchestrator's
  // product binding Strategy, supplied to the lifecycle.
  "src/supra/supratik/core/scheduleMaintenance.ts": {
    count: 2,
    role: "strategy-scan baseline arm (#1277 payload via product binding Strategy) + the #6301 blank-broker repair re-stamp (a re-arm, not a new creation: it overlays the resolved binding tuple onto the existing payload and preserves its cron)",
  },
  "src/server/routes/handlers/etradeBrokerOrders.ts": {
    count: 1,
    role: "order-draft expiry arm (expireStaleOrderDraft — not a screening schedule)",
  },
  "src/actors/cfAgentsAdapter.ts": {
    count: 2,
    role: "actor schedule port bindings onto the agent's SDK schedule methods (delegation, not arming — #1738)",
  },
  "src/actors/thinkAdapter.ts": {
    count: 2,
    role: "PortThink base schedule/scheduleEvery overrides: the fleet's single arming funnel, delegating to the SDK methods after the #3923 state-off enforcement check (delegation, not arming — the choke point that refuses capability_requires_state:scheduler on ephemeral instances, #3741/#3923)",
  },
  "src/supra/supraflo/core/jobPipelineEngine.ts": {
    count: 3,
    role: "job pipeline schedule arming through the JobScheduleHost port (#3534): the definition registration at defineJob + the stage control plane's schedule / re-schedule operations (#3549); payloads are validated job configs and arming is host-mediated, never an inline SDK call",
  },
  // Issue #7215 — the reflection rider moved to the direct door, so
  // the reflection route handler's SDK schedule leg is bound through
  // the tick host (one binding arrow in core/tick.ts, mirrored by
  // the host-side arrow in scheduled-agent.ts counted above):
  // delegation, not arming — actual arming happens in the alarms
  // port, not inline.
  "src/supra/supratik/core/tick.ts": {
    count: 1,
    role: "reflection route deps' schedule binding arrow onto the tick host's SDK schedule method (delegation, not arming — #7215)",
  },
};

describe("screen-schedule creation paths — enumeration pin", () => {
  it("enumerates every schedule-arming call site in src/", () => {
    const found: Record<string, number> = {};
    for (const file of walk("src")) {
      const rel = file.replace(/\\/g, "/");
      const count = readFileSync(file, "utf8")
        .split("\n")
        .filter((line) => ARMING_PATTERN.test(line)).length;
      if (count > 0) found[rel] = count;
    }
    const expected: Record<string, number> = {};
    for (const [file, site] of Object.entries(ARMING_SITES)) expected[file] = site.count;
    expect(found).toEqual(expected);
  });

  it("every screening creation/validation path routes through buildSchedulePayload", () => {
    for (const file of [
      "src/supra/supratik/doors/schedulesHandler.ts",
      "src/agents/nlq/execution.ts",
      "src/services/unifiedScheduleManagement.ts",
      "src/supra/suprares/core/screenerBaselineBinding.ts",
    ]) {
      expect(readFileSync(file, "utf8")).toContain("buildSchedulePayload");
    }
  });

  it("the three trigger routes are run-now paths validated by the builder (not creation paths)", () => {
    const src = readFileSync("src/supra/supratik/doors/schedulesHandler.ts", "utf8");
    const occurrences = src.split("applyCreationDefaults: false").length - 1;
    expect(occurrences).toBe(3);
  });

  it("the ScheduledAgent substrate stays out of the screening schedule store (delineation, #1236/#1224)", () => {
    // #7606: read the extracted homes, not the thin wrapper.
    const src = [
      "src/supra/supratik/core/asyncJobsHost.ts",
      "src/supra/supratik/core/goalExecution.ts",
      "src/supra/supratik/core/serviceTriggers.ts",
      "src/supra/supratik/doors/nlq.ts",
      "src/supra/supratik/doors/request.ts",
      "src/supra/supratik/config/host.ts",
    ]
      .map((f) => readFileSync(f, "utf8"))
      .join("\n");
    // #7838: NO direct arm remains in this substrate — the one
    // exception that used to exist (the #4234 heartbeat SDK alarm
    // via scheduleEvery in ensureHeartbeatAlarm) is retired:
    // ensureHeartbeatAlarm cancels any armed heartbeat and arms
    // nothing, and the onStart reconcile in serviceTriggers.ts arms
    // through the D1 alarms port directly (its 2 binding arrows are
    // gone). The delineation therefore counts exactly the 7
    // remaining delegation lines, enumerated verbatim below: the
    // async-jobs D1 scheduling-port arm, the tick reflection host
    // binding, the NLQ ports' D1 scheduling-port arrows (x2), and
    // the schedules-route + maintenance D1 scheduling-port arrows
    // (x3). Any new arming line — direct or delegated — fails until
    // enumerated here.
    const armingLines = src.split("\n").filter((line) => ARMING_PATTERN.test(line));
    expect(armingLines.map((line) => line.trim())).toEqual([
      ").schedule(when, callback, payload, options) as never,",
      "this.host.schedule(when, callback as never, payload),",
      "scheduling.schedule(when, callback, payload, options) as never,",
      "scheduling.scheduleEvery(intervalSeconds, callback, payload) as never,",
      "scheduling.schedule(when, callback, payload, options) as never,",
      "scheduling.scheduleEvery(intervalSeconds, callback, payload) as never,",
      "scheduling.schedule(when, callback, payload, options) as never,",
    ]);
    const directArms = armingLines.filter((line) => line.includes("await this.host.scheduleEvery"));
    expect(directArms).toHaveLength(0);
    expect(src).toContain("ensureHeartbeatAlarm");
    expect(src).toContain("NOT a screening scheduler");
  });
});

describe("ensureStrategyScanSchedule — baseline arm through the builder", () => {
  it("arms the payload buildSchedulePayload produces for the baseline criteria", async () => {
    const armed: Array<{ when: unknown; callback: string; payload: unknown; options: unknown }> =
      [];
    const throwingSql = {
      exec: () => {
        throw new Error("paused store unavailable in this harness");
      },
    };
    const ctx = {
      agentCtx: { storage: { sql: throwingSql } },
      env: {},
      listSchedules: async () => [],
      cancelSchedule: async () => true,
      schedule: async (when: unknown, callback: string, payload?: unknown, options?: unknown) => {
        armed.push({ when, callback, payload, options });
        return {};
      },
      audit: () => {},
    } as unknown as ScheduleMaintenanceDeps;

    await ensureStrategyScanSchedule(undefined, undefined, ctx, "0 * * * *", {
      userLogin: "alice",
      environment: "PROD",
    });

    expect(armed).toHaveLength(1);
    expect(armed[0].callback).toBe("autonomousOptionsAnalysis");
    expect(armed[0].when).toBe("0 * * * *");
    const expected = buildSchedulePayload(
      "autonomousOptionsAnalysis",
      { universe: "NASDAQ100" },
      {
        userLogin: "alice",
        environment: "PROD",
        trigger: "scheduled",
        // Issue #5100 (F3 of #5094): the baseline arm stamps the
        // resolved binding tuple on the armed payload.
        brokerId: "alpaca",
        dataProviderId: "alpaca",
        mode: "paper",
        accountType: "options",
        accountId: "acct-alice-1",
      },
    );
    expect(expected.ok).toBe(true);
    if (expected.ok) {
      // The armed record is the builder's record — including the
      // creation-default maxItems stamp the service would otherwise
      // apply itself at run time (same UNIVERSES default) — plus the
      // #4236 system provenance the Schedules home badges on.
      expect(armed[0].payload).toEqual({
        ...expected.value,
        provenance: expect.objectContaining({
          origin: "system",
          createdBy: "system",
          reason: "strategy-scan-baseline",
        }),
      });
      expect((armed[0].payload as { maxItems?: number }).maxItems).toBeGreaterThan(0);
    }
  });

  it("does not re-arm when a scan schedule already exists for the user", async () => {
    let scheduleCalls = 0;
    const ctx = {
      agentCtx: { storage: { sql: { exec: () => [] } } },
      listSchedules: async () => [
        { callback: "autonomousOptionsAnalysis", payload: { userLogin: "alice" } },
      ],
      cancelSchedule: async () => true,
      schedule: async () => {
        scheduleCalls++;
        return {};
      },
      audit: () => {},
    } as unknown as ScheduleMaintenanceDeps;
    await ensureStrategyScanSchedule(undefined, undefined, ctx, "0 * * * *", {
      userLogin: "alice",
      environment: "PROD",
    });
    expect(scheduleCalls).toBe(0);
  });
});

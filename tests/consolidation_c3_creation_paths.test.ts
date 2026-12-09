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
 *   1. REST create route        src/server/routes/handlers/schedules.ts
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
} from "../src/agents/orchestrator/scheduleMaintenance";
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
  vi.mocked(resolveTenantProviders).mockResolvedValue({ brokerId: "alpaca", dataProviderId: "alpaca" });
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
  "src/agents/orchestrator.ts": {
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
  "src/server/routes/handlers/schedules.ts": {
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
  // Issue #3121 (SupraTik phase 1) — the dispatch moved host: the
  // alarms-port / route / maintenance / async-job / NLQ contexts are
  // built on ScheduledAgent now, so its file carries the same
  // context binding arrows the orchestrator used to carry (9: the
  // onStart reconcile's makeScheduleAlarmsPort binding arrows ×2,
  // the schedules-route context ×2, the maintenance context ×1, the
  // async-jobs context ×1, the NLQ ports context ×2, the tick
  // reflection deps ×1 (#7215) — schedule / scheduleEvery bound
  // into the contexts; actual arming happens in the alarms port,
  // not inline) plus the heartbeat SDK alarm arm (#4234, ADR 0030)
  // — 10 total. No screening schedule is armed from this file: the
  // binding arrows carry no payload, and the one direct arm is the
  // agent's own onCron heartbeat.
  "src/agents/scheduled-agent.ts": {
    count: 10,
    role: "the heartbeat SDK alarm arm (#4234, ADR 0030): ensureHeartbeatAlarm arms the ONE recurring onCron alarm via scheduleEvery — not a screening schedule, so no builder payload: the callback is the agent's own onCron heartbeat, and goals are still polled via isDue per goal — plus 9 context binding arrows moved here by SupraTik phase 1 (onStart reconcile ×2, schedules-route context ×2, maintenance context ×1, async-jobs context ×1, NLQ ports context ×2, tick reflection deps ×1 (#7215): schedule/scheduleEvery bound into the contexts; actual arming happens in the alarms port, not inline)",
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
  "src/agents/orchestrator/nlqPorts.ts": {
    count: 2,
    role: "NLQ scheduling port bindings onto the agent's SDK schedule methods",
  },
  "src/agents/orchestrator/asyncJobs.ts": {
    count: 3,
    role: "async-job substrate arming executeAsyncJob (submit, recovery, not-before re-arm) — job execution, not schedule creation",
  },
  "src/agents/orchestrator/scheduleMaintenance.ts": {
    count: 2,
    role: "strategy-scan baseline arm; payload built by buildSchedulePayload (#1277) + the #6301 blank-broker repair re-stamp (a re-arm, not a new creation: it overlays the resolved binding tuple onto the existing payload and preserves its cron)",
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
  "src/services/jobPipelineEngine.ts": {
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
      "src/server/routes/handlers/schedules.ts",
      "src/agents/nlq/execution.ts",
      "src/services/unifiedScheduleManagement.ts",
      "src/agents/orchestrator/scheduleMaintenance.ts",
    ]) {
      expect(readFileSync(file, "utf8")).toContain("buildSchedulePayload");
    }
  });

  it("the three trigger routes are run-now paths validated by the builder (not creation paths)", () => {
    const src = readFileSync("src/server/routes/handlers/schedules.ts", "utf8");
    const occurrences = src.split("applyCreationDefaults: false").length - 1;
    expect(occurrences).toBe(3);
  });

  it("the ScheduledAgent substrate stays out of the screening schedule store (delineation, #1236/#1224)", () => {
    const src = readFileSync("src/agents/scheduled-agent.ts", "utf8");
    // #4234 (ADR 0030) is the ONE exception to "no arming here": the
    // agent arms exactly one schedule — its own heartbeat alarm via
    // scheduleEvery in ensureHeartbeatAlarm — never a screening
    // schedule. The delineation still holds: no screening callback
    // is armed from this file.
    // Issue #3121 (SupraTik phase 1) — the dispatch moved host, so
    // this file now also carries 9 context binding arrows (the
    // onStart reconcile's alarms-port arrows ×2, the schedules-route
    // context ×2, the maintenance context ×1, the async-jobs context
    // ×1, the NLQ ports context ×2, the tick reflection deps ×1
    // (#7215)): schedule/scheduleEvery bound into the contexts,
    // never an inline arm — actual arming happens in the alarms
    // port. The pin therefore counts 10 lines and separates the one
    // direct arm from the nine bindings.
    const armingLines = src
      .split("\n")
      .filter((line) => ARMING_PATTERN.test(line));
    expect(armingLines).toHaveLength(10);
    const directArms = armingLines.filter((line) => line.includes("await this.scheduleEvery"));
    expect(directArms).toHaveLength(1);
    expect(directArms[0]).toContain("scheduleEvery");
    for (const line of armingLines.filter((l) => !l.includes("await this.scheduleEvery"))) {
      expect(line.trim()).toMatch(/^this\.schedule(Every)?\(/);
    }
    expect(src).toContain("ensureHeartbeatAlarm");
    expect(src).toContain("NOT a screening scheduler");
  });
});

describe("ensureStrategyScanSchedule — baseline arm through the builder", () => {
  it("arms the payload buildSchedulePayload produces for the baseline criteria", async () => {
    const armed: Array<{ when: unknown; callback: string; payload: unknown; options: unknown }> = [];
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

    await ensureStrategyScanSchedule(undefined, undefined, ctx, "0 * * * *", { userLogin: "alice", environment: "PROD" });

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
    await ensureStrategyScanSchedule(undefined, undefined, ctx, "0 * * * *", { userLogin: "alice", environment: "PROD" });
    expect(scheduleCalls).toBe(0);
  });
});

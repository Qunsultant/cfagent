/**
 * #1185 Phase A — explicit service identity for unattended work (#1066).
 *
 * Pins:
 *  - getServiceUserLogin resolves the owner-configured SERVICE_USER_LOGIN
 *    (trimmed, login-shaped) and returns null when unset / blank / invalid
 *    — absence fails closed, never a hardcoded fallback.
 *  - The worker scheduled() handler dispatches its identity-bearing ticks
 *    (research / reflection / adaptation) under the service identity,
 *    addressed to the shared Orchestrator instance (an address, not an
 *    identity), and skips those dispatches entirely when no service
 *    identity is configured. #2331 slice 2 adds the second half of
 *    that gate: configuration alone is not enough — the tick and the
 *    dispatches run only while the service user holds a live
 *    platform-tier member binding.
 *  - The worker queue() handler dispatches options-analysis work under
 *    the queue payload's stored owner when present, else the service
 *    identity, and retries (never acks, never dispatches) when neither
 *    exists.
 *  - Source pin: src/server.ts contains no `default_trader` literal.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

vi.mock("@cloudflare/ai-chat", () => {
  return {
    AIChatAgent: class MockAIChatAgent {
      ctx: any;
      env: any;
      constructor(ctx: any, env: any) {
        this.ctx = ctx;
        this.env = env;
      }
    },
  };
});
vi.mock("agents", () => {
  return { routeAgentRequest: async () => null, Agent: class MockAgent {} };
});
vi.mock("agents/mcp", () => {
  return { McpAgent: class MockMcpAgent {} };
});
vi.mock("agents/x402", () => {
  return { withX402: (cls: any) => cls };
});

import worker from "../src/server";
import { ScheduledTasksService } from "../src/services/scheduledTasks";
import { getServiceUserLogin, SHARED_ORCHESTRATOR_INSTANCE } from "@supra/sec/identity/serviceIdentity";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";
import { createMembership } from "@supra/sec/authz/authorization";
import { wiredMembershipStore } from "@supra/sec/sessions/session";
import { createD1UnifiedSchedulePorts } from "../src/supra/supratik/adapters/createUnifiedSchedulePorts";

const SERVICE_LOGIN = "svc-background";

function fakeAgentNamespace() {
  const addressedTo: string[] = [];
  const requests: Request[] = [];
  const stub = {
    fetch: async (req: Request) => {
      requests.push(req);
      return new Response("ok");
    },
  };
  const ns = {
    idFromName: (name: string) => {
      addressedTo.push(name);
      return name;
    },
    get: (_id: unknown) => stub,
  };
  return { ns, addressedTo, requests };
}

async function fakeEnv(serviceLogin?: string, opts: { provisioned?: boolean } = {}) {
  const search = fakeAgentNamespace();
  const scheduledAgent = {
    idFromName: (name: string) => name,
    get: (_id: unknown) => ({ onCron: async () => ({}), runServiceTriggers: async () => ({}) }),
  };
  const env = {
    ORCHESTRATOR_AGENT: search.ns,
    SCHEDULED_AGENT: scheduledAgent,
    // #7036: the scheduled gate + queue fallback read the service
    // membership from D1 via wiredMembershipStore — an unbound
    // AGENT_DB throws (#6989). Bind a mock D1 (no DO is touched).
    AGENT_DB: new MockD1Database(),
    ...(serviceLogin !== undefined ? { SERVICE_USER_LOGIN: serviceLogin } : {}),
  } as unknown as Env;
  // #2331 slice 2: Worker dispatches run only while the service user
  // holds a live platform-tier member binding. The dispatch tests seed
  // one; the denial tests opt out with provisioned: false.
  // #7036: memberships live on D1 now — seed the binding there
  // (the DO fake's membership rows are never read).
  if (serviceLogin !== undefined && opts.provisioned !== false) {
    const seeded = await createMembership(
      wiredMembershipStore(env),
      {
        internalUserId: `service:${serviceLogin}`,
        tenantId: "primary",
        roleBindings: [{ role: "member", scope: "platform", grantedBy: "test" }],
        createdBy: "test",
        nowMs: Date.now(),
      },
    );
    if (!seeded.ok) throw new Error(seeded.error);
  }
  return { env, search };
}

describe("getServiceUserLogin (#1185)", () => {
  it("returns the configured service identity, trimmed", () => {
    expect(getServiceUserLogin({ SERVICE_USER_LOGIN: "  svc-background  " } as Env)).toBe(SERVICE_LOGIN);
  });

  // Phase 3 (#6550): SERVICE_USER_LOGIN moved to
  // environment.config.json (defaults.service.userLogin,
  // "svc-background"). An unset or blank env now falls back to the
  // FILE identity; a MALFORMED env value still yields null (fail
  // closed), exactly as before — the env value wins when set, and
  // only a login-shaped resolved value is an identity.
  it("falls back to the file identity when unset or blank, null when malformed", () => {
    expect(getServiceUserLogin({} as Env)).toBe(SERVICE_LOGIN);
    expect(getServiceUserLogin({ SERVICE_USER_LOGIN: "   " } as Env)).toBe(SERVICE_LOGIN);
    expect(getServiceUserLogin({ SERVICE_USER_LOGIN: "not a login!" } as Env)).toBeNull();
  });
});

describe("worker scheduled() (#1185)", () => {
  it("dispatches the 30-minute ticks under the service identity, addressed to the shared instance", async () => {
    const { env, search } = await fakeEnv(SERVICE_LOGIN);
    // #7838 deterministic firer input: seeded rows' due-ness varies
    // with wall-clock, so clear them and plant exactly one due
    // one-shot — the firer dispatch count is then exact at any hour.
    const scheduleStore = createD1UnifiedSchedulePorts({
      d1: (env as any).AGENT_DB,
    }).unifiedSchedules;
    for (const record of await scheduleStore.list()) {
      await scheduleStore.remove(record.id);
    }
    const nowIso = new Date().toISOString();
    await scheduleStore.save({
      id: "service-identity-due-one-shot",
      kind: "screen",
      state: "active",
      callback: "autonomousMarketScreen",
      definition: {
        type: "scheduled",
        callback: "autonomousMarketScreen",
        time: Math.floor(Date.now() / 1000) - 60,
        payload: { userLogin: SERVICE_LOGIN },
      },
      ownerLogin: SERVICE_LOGIN,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    await (worker as any).scheduled({ cron: "*/30 * * * *" }, env, undefined);
    // #7838: two addressings of the SAME shared instance — the
    // dispatcher's stub (riders + record) and the DO-free unified
    // firer's executeScheduleCallback dispatch of the one due
    // stored schedule. No other instance is ever addressed.
    expect(search.addressedTo).toEqual([
      SHARED_ORCHESTRATOR_INSTANCE,
      SHARED_ORCHESTRATOR_INSTANCE,
    ]);
    expect(search.requests.map((r) => new URL(r.url).pathname)).toEqual([
      // Issue #6299 — the research tick rider is RETIRED: the OODA cadence is
      // one stored schedule fired by the tick's own schedule evaluation, so this
      // tick no longer names /research/scheduled-tick. Its absence IS the change.
      "/reflection/run",
      "/adaptation/weights/run",
      // Issue #1169 (S4-4): the weekly corpus sync rides this tick.
      "/knowledge/corpus-sync",
      // Issue #3527 (S4): the weekly reports index-backfill sweep
      // rides this tick on its own rider (unbundled from the
      // corpus sync, which it used to ride as a leg).
      "/trading/reports/index-backfill-sweep",
      // Issue #2659 (Phase 2.4): the scheduled digest pass rides this tick.
      "/payments/agentic/commercial/lifecycle/digest/run-due",
      // Issue #3121 S5: the tick records its own dispatch — one
      // ledger-row POST to the record route, last, under the same
      // service identity.
      "/schedules/record-cron-dispatch",
    ]);
    for (const req of search.requests) {
      expect(req.headers.get("x-user-login")).toBe(SERVICE_LOGIN);
    }
  });

  it("skips the tick and the identity-bearing dispatches when the service user is unprovisioned (#2331 slice 2)", async () => {
    const { env, search } = await fakeEnv(SERVICE_LOGIN, { provisioned: false });
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      await (worker as any).scheduled({ cron: "*/30 * * * *" }, env, undefined);
      // Issue #3121 S5: the tick's six dispatches are skipped, but
      // the skip itself is recorded — exactly one ledger-row POST,
      // and nothing else.
      expect(search.requests.map((r) => new URL(r.url).pathname)).toEqual([
        "/schedules/record-cron-dispatch",
      ]);
      // The denial is logged LOUD through the structured logger
      // (#3515 S2 seam): the unbound sink writes the event as one
      // JSON line on console.info — assert on operation + level +
      // fields, not on a raw console.error call.
      const denial = infoSpy.mock.calls
        .map((call) => {
          try {
            return JSON.parse(String(call[0]));
          } catch {
            return null;
          }
        })
        .find(
          (event) =>
            event?.operation === "scheduled.cron-entry-point-error" &&
            event?.level === "error",
        );
      expect(denial).toBeDefined();
      expect(String(denial?.fields?.message)).toContain("not provisioned");
    } finally {
      infoSpy.mockRestore();
    }
  });

  it("skips the identity-bearing dispatches when no service identity is configured", async () => {
    const { env, search } = await fakeEnv(undefined);
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      await (worker as any).scheduled({ cron: "*/30 * * * *" }, env, undefined);
      // Issue #3121 S5: the tick's six dispatches are skipped, but
      // the skip itself is recorded — exactly one ledger-row POST,
      // and nothing else.
      expect(search.requests.map((r) => new URL(r.url).pathname)).toEqual([
        "/schedules/record-cron-dispatch",
      ]);
      // The denial is logged LOUD through the structured logger
      // (#3515 S2 seam) — see the unprovisioned test above.
      const denial = infoSpy.mock.calls
        .map((call) => {
          try {
            return JSON.parse(String(call[0]));
          } catch {
            return null;
          }
        })
        .find(
          (event) =>
            event?.operation === "scheduled.cron-entry-point-error" &&
            event?.level === "error",
        );
      expect(denial).toBeDefined();
      expect(String(denial?.fields?.message)).toContain("not provisioned");
    } finally {
      infoSpy.mockRestore();
    }
  });
});

describe("worker queue() (#1185)", () => {
  function batchWith(payload: unknown) {
    const state = { acked: 0, retried: 0 };
    const batch = {
      messages: [
        {
          body: { taskType: "options_analysis", payload },
          ack: () => { state.acked++; },
          retry: () => { state.retried++; },
        },
      ],
    };
    return { batch, state };
  }

  it("dispatches under the payload's stored owner when present without calling DO", async () => {
    const dispatchLogins: string[] = [];
    const spy = vi
      .spyOn(ScheduledTasksService.prototype, "autonomousOptionsAnalysis")
      .mockImplementation(async function (this: any) {
        dispatchLogins.push(this.userLogin);
        return { success: true, taskType: "options_analysis", timestamp: new Date().toISOString() } as any;
      });
    try {
      const { env, search } = await fakeEnv(SERVICE_LOGIN);
      const { batch, state } = batchWith({ userLogin: "owner-a", symbols: ["AAPL"] });
      await (worker as any).queue(batch, env, undefined);
      expect(state.acked).toBe(1);
      expect(search.requests).toHaveLength(0);
      expect(dispatchLogins).toEqual(["owner-a"]);
    } finally {
      spy.mockRestore();
    }
  });

  it("falls back to the service identity when the payload carries no owner without calling DO", async () => {
    const dispatchLogins: string[] = [];
    const spy = vi
      .spyOn(ScheduledTasksService.prototype, "autonomousOptionsAnalysis")
      .mockImplementation(async function (this: any) {
        dispatchLogins.push(this.userLogin);
        return { success: true, taskType: "options_analysis", timestamp: new Date().toISOString() } as any;
      });
    try {
      const { env, search } = await fakeEnv(SERVICE_LOGIN);
      const { batch, state } = batchWith({ symbols: ["AAPL"] });
      await (worker as any).queue(batch, env, undefined);
      expect(state.acked).toBe(1);
      expect(search.requests).toHaveLength(0);
      expect(dispatchLogins).toEqual([SERVICE_LOGIN]);
    } finally {
      spy.mockRestore();
    }
  });

  it("drops (acks, never retries) an ownerless message when the service user is unprovisioned (#2331 slice 2)", async () => {
    const { env, search } = await fakeEnv(SERVICE_LOGIN, { provisioned: false });
    const { batch, state } = batchWith({ symbol: "AAPL" });
    // #3515 S3 batch 6: the denied-dispatch warning now travels as a
    // structured event (queue.options_analysis_dispatch_denied) on the
    // console-info JSON fallback, not a console.warn line.
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      await (worker as any).queue(batch, env, undefined);
      expect(search.requests).toHaveLength(0);
      expect(state.acked).toBe(1);
      expect(state.retried).toBe(0);
      const denied = info.mock.calls
        .map((c) => {
          try {
            return JSON.parse(String(c[0]));
          } catch {
            return null;
          }
        })
        .filter((e) => e !== null && e.operation === "queue.options_analysis_dispatch_denied");
      expect(denied).toHaveLength(1);
      expect(denied[0].level).toBe("warn");
      expect(String(denied[0].fields?.message ?? "")).toContain("Dropping options_analysis");
    } finally {
      info.mockRestore();
    }
  });

  // Phase 3 (#6550): with no env identity, the FILE identity
  // ("svc-background") applies — "no service identity exists" is no
  // longer reachable via env. The unprovisioned file identity is
  // DENIED (not retried): the message is dropped (acked), never
  // dispatched, and never re-queued.
  it("drops (acks, never dispatches, never retries) when the file identity is unprovisioned", async () => {
    const { env, search } = await fakeEnv(undefined);
    const { batch, state } = batchWith({ symbol: "AAPL" });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await (worker as any).queue(batch, env, undefined);
      expect(search.requests).toHaveLength(0);
      expect(state.acked).toBe(1);
      expect(state.retried).toBe(0);
    } finally {
      warnSpy.mockRestore();
    }
  });
});

describe("source pin (#1185)", () => {
  it("src/server.ts contains no default_trader literal", () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(path.join(here, "../src/server.ts"), "utf8");
    expect(source).not.toContain("default_trader");
  });
});

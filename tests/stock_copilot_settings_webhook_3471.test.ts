/**
 * Issue #3471 — the Stock Copilot push leg: a broker/mode selection
 * change NOTIFIES the affected user's copilot, instead of the copilot
 * learning about it at the next cycle firing or the panel's next poll
 * (the #3470 stale-display defect).
 *
 * #7577 (f) — the delivery moved off the webhook channel: there is no
 * signed POST to the login's Orchestrator DO stub anymore (no secret,
 * no namespace, no timeout, no PortThink channel, no Agent-state
 * broadcast — that leg is gone with the move; the status route and
 * the cycle remain the source of truth). After a selection write
 * commits, the host calls the SupraSet subscriber IN-PROCESS through
 * the direct-call notifier; the subscriber re-resolves the selection
 * from D1 and compares it with the selection held in D1. The payload
 * still carries the FACT of change only (kind, login, changedAt) —
 * never a value the subscriber should trust.
 *
 * Pins:
 * - The signing seam: the port's verifier accepts exactly what the
 *   delivery side signs (HMAC-SHA256 over the raw body, the
 *   `sha256=<hex>` header) — one scheme, both sides in the port's
 *   pure mapping module. (The seam stays: other webhook sources
 *   still use PortThink; only the settings-change delivery through
 *   it is retired.)
 * - Delivery: the direct-call notifier runs the subscriber
 *   in-process, defers through the host's waitUntil when one is
 *   provided, and never throws — an unbound store drops the
 *   notification with a loud log; a D1 failure is caught and
 *   logged, never thrown into the write path.
 * - The subscriber: a notification for the subscriber's OWN login
 *   re-resolves the selection through the #3451 resolver over the
 *   D1 login-scoped settings reader and compares it with the
 *   selection held in D1 (`stock_copilot:held_selection`). A change
 *   writes a "selection changed" entry (old → new,
 *   source: notified) into the D1 copilot activity feed and audits.
 *   No change → no record, no audit. A different login's event →
 *   ignored. The first notification establishes the held baseline
 *   silently. An unresolved selection records nothing.
 * - Both real write routes notify after the write commits: the
 *   environment switch (mode) and the tenant providers POST
 *   (broker). Rejected writes notify nothing.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { DatabaseSync } from "node:sqlite";
import type { Env } from "../src/types";
import {
  signThinkWebhookSignature,
  verifyThinkWebhookSignature,
} from "../src/actors/thinkPortMapping";
import {
  createDirectSettingsChangeNotifier,
} from "@supra/set";
import {
  handleSettingsChangeNotification,
  readHeldCopilotSelectionD1,
  writeHeldCopilotSelectionD1,
  type SettingsChangeSubscriberDeps,
} from "@supra/set";
import {
  loginSettingsPort,
  readLoginSetting,
  resolveSupraSetSettings,
  writeLoginSetting,
  type AsyncSettingsPort,
} from "@supra/set";
import type { SettingsChangeNotification } from "@supra/set";
import { createStockCopilotActivityD1Db } from "../src/data/d1StockCopilotActivityAdapter";
import { createCommercialAdapter } from "../src/data/createCommercialPorts";
import {
  BROKER_ENVIRONMENT_SETTING_KEY,
  handleEnvironmentSwitch,
  type BrokerEnvironmentSwitchDeps,
} from "../src/server/routes/handlers/brokerEnvironment";
import {
  handleReportsRoutes,
  type ReportsRouteDeps,
} from "../src/server/routes/handlers/reports";
import { InMemoryCommercialAdapter } from "../src/data/inMemoryCommercialAdapter";
import { createInMemoryStockCopilotActivityPort } from "../src/data/createStockCopilotStorePorts";
import type { StockCopilotActivityPort } from "../src/data/stockCopilotStorePorts";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";

const SECRET = "test-webhook-secret-3471";
const LOGIN = "alice";
const CHANGED_AT = "2026-11-06T09:15:00.000Z";

afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

/** Minimal D1Database stand-in over node:sqlite (the data-foundation test pattern). */
class MockD1Database {
  readonly sqlite = new DatabaseSync(":memory:");
  constructor() {
    initTestD1Sqlite(this.sqlite);
  }
  prepare(sql: string) {
    const db = this.sqlite;
    return {
      bind(...params: unknown[]) {
        return {
          async run() {
            const info = db.prepare(sql).run(...(params as any[]));
            return { success: true, meta: { changes: info.changes, last_row_id: info.lastInsertRowid }, results: [] };
          },
          async all() {
            return { results: db.prepare(sql).all(...(params as any[])) };
          },
          async first() {
            return db.prepare(sql).get(...(params as any[])) ?? null;
          },
          async raw() {
            return db
              .prepare(sql)
              .all(...(params as any[]))
              .map((row: any) => Object.values(row));
          },
        };
      },
    };
  }
  async batch(statements: any[]) {
    const results: any[] = [];
    this.sqlite.exec("BEGIN");
    try {
      for (const stmt of statements) results.push(await stmt.run());
      this.sqlite.exec("COMMIT");
    } catch (err) {
      this.sqlite.exec("ROLLBACK");
      throw err;
    }
    return results;
  }
}

/** Structured-log JSON events captured off console.info (the S2 logger writes one JSON line per event). */
function capturedEvents(info: ReturnType<typeof vi.spyOn>) {
  return info.mock.calls
    .flatMap((args) => args.map(String))
    .map((line) => { try { return JSON.parse(line); } catch { return null; } })
    .filter(Boolean) as Array<{ type?: string; level?: string; fields?: Record<string, unknown> }>;
}

/** D1 copilot-activity rows for one login, oldest first. */
function listActivityRows(db: MockD1Database, login: string) {
  const rows = db.sqlite.prepare(
    "SELECT outcome, detail, entries_json AS entriesJson, exits_json AS exitsJson FROM stock_copilot_activity WHERE user_login = ? ORDER BY cycle_at, id",
  ).all(login) as Array<{ outcome: string; detail: string | null; entriesJson: string; exitsJson: string }>;
  return rows.map((row) => ({
    outcome: row.outcome,
    detail: row.detail,
    entries: JSON.parse(row.entriesJson) as unknown[],
    exits: JSON.parse(row.exitsJson) as unknown[],
  }));
}

/** Seed the D1 stores the subscriber's re-resolve reads: the stored env + the tenant broker. */
async function seedD1Selection(db: MockD1Database, opts: { environment: string; brokerId: string }) {
  const settings = resolveSupraSetSettings({ AGENT_DB: db })!;
  await loginSettingsPort(settings, LOGIN).set(BROKER_ENVIRONMENT_SETTING_KEY, opts.environment);
  const commercial = createCommercialAdapter({ AGENT_DB: db })!;
  await commercial.setTenantProviders(resolveIaaaTenant({}), { dataProviderId: "etrade", brokerId: opts.brokerId });
  return settings;
}

function heldSelection(brokerId: string, environment: string, mode: string) {
  return {
    brokerId,
    environment,
    mode,
    source: "notified" as const,
    updatedAt: "2026-11-06T08:00:00.000Z",
  };
}

interface SubscriberRig {
  db: MockD1Database;
  settings: AsyncSettingsPort;
  deps: SettingsChangeSubscriberDeps;
  commercial: InMemoryCommercialAdapter | null;
  audits: Array<{ type: string; payload: Record<string, unknown> }>;
  tenantId: string;
}

async function subscriberRig(opts?: {
  storedEnvironment?: string;
  brokerId?: string;
  held?: ReturnType<typeof heldSelection>;
  commercial?: InMemoryCommercialAdapter | null;
}): Promise<SubscriberRig> {
  const db = new MockD1Database();
  const settings = resolveSupraSetSettings({ AGENT_DB: db })!;
  const activityDb = createStockCopilotActivityD1Db(db as never);
  const commercial = opts && "commercial" in opts ? opts.commercial! : new InMemoryCommercialAdapter();
  const tenantId = resolveIaaaTenant({});
  if (commercial && opts?.brokerId) {
    await commercial.setTenantProviders(tenantId, { dataProviderId: "etrade", brokerId: opts.brokerId });
  }
  if (opts?.storedEnvironment) {
    await loginSettingsPort(settings, LOGIN).set(BROKER_ENVIRONMENT_SETTING_KEY, opts.storedEnvironment);
  }
  if (opts?.held) {
    await writeHeldCopilotSelectionD1(settings, LOGIN, opts.held);
  }
  const audits: SubscriberRig["audits"] = [];
  const deps: SettingsChangeSubscriberDeps = {
    env: { AGENT_DB: db } as Env,
    login: LOGIN,
    settings,
    activityDb,
    commercial,
    audit: (type, _agent, payload) => {
      audits.push({ type, payload });
    },
  };
  return { db, settings, deps, commercial, audits, tenantId };
}

// ---------------------------------------------------------------------------
// Signing seam
// ---------------------------------------------------------------------------

describe("webhook signing seam (#3471, beside the #3474 verifier)", () => {
  it("signs exactly what the port verifies: sha256 HMAC over the raw body", async () => {
    const body = JSON.stringify({ kind: "mode_changed", login: LOGIN, changedAt: CHANGED_AT });
    const header = await signThinkWebhookSignature(body, SECRET);
    expect(header).toMatch(/^sha256=[0-9a-f]{64}$/);
    await expect(verifyThinkWebhookSignature(body, header, SECRET)).resolves.toBe(true);
    await expect(verifyThinkWebhookSignature(body + " ", header, SECRET)).resolves.toBe(false);
    await expect(verifyThinkWebhookSignature(body, header, "other-secret")).resolves.toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Direct-call delivery (#7577 (f) — the webhook channel is gone)
// ---------------------------------------------------------------------------

describe("settings-change direct-call delivery (#3471, #7577 (f))", () => {
  const change: SettingsChangeNotification = { kind: "mode_changed", login: LOGIN, changedAt: CHANGED_AT };

  it("calls the subscriber in-process: no secret, no namespace, no webhook path — the held selection lands in D1", async () => {
    const db = new MockD1Database();
    await seedD1Selection(db, { environment: "paper", brokerId: "alpaca" });
    const deferred: Array<Promise<unknown>> = [];
    const notify = createDirectSettingsChangeNotifier({ AGENT_DB: db } as Env, {
      waitUntil: (p) => {
        deferred.push(p);
      },
    });
    expect(() => notify(change)).not.toThrow();
    expect(deferred).toHaveLength(1);
    await deferred[0];
    const settings = resolveSupraSetSettings({ AGENT_DB: db })!;
    expect(await readHeldCopilotSelectionD1(settings, LOGIN)).toEqual({
      brokerId: "alpaca",
      environment: "paper",
      mode: "paper",
      source: "notified",
      updatedAt: CHANGED_AT,
    });
    // First notification establishes the baseline: no activity record.
    expect(listActivityRows(db, LOGIN)).toHaveLength(0);
  });

  it("the notifier defers through waitUntil when the host provides it, and never throws", async () => {
    const db = new MockD1Database();
    await seedD1Selection(db, { environment: "paper", brokerId: "alpaca" });
    const deferred: Array<Promise<unknown>> = [];
    const notify = createDirectSettingsChangeNotifier({ AGENT_DB: db } as Env, {
      waitUntil: (p) => {
        deferred.push(p);
      },
    });
    expect(() => notify(change)).not.toThrow();
    expect(deferred).toHaveLength(1);
    await deferred[0];
    const settings = resolveSupraSetSettings({ AGENT_DB: db })!;
    expect(await readHeldCopilotSelectionD1(settings, LOGIN)).toMatchObject({
      brokerId: "alpaca",
      mode: "paper",
    });
  });

  it("an unbound AGENT_DB drops the notification with a loud log, never throws", async () => {
    // Issue #3515 S3: the drop logs through the S2 structured logger —
    // one JSON event line via console.info. Assert on the parsed event.
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      const deferred: Array<Promise<unknown>> = [];
      const notify = createDirectSettingsChangeNotifier({} as Env, {
        waitUntil: (p) => {
          deferred.push(p);
        },
      });
      expect(() => notify(change)).not.toThrow();
      expect(deferred).toHaveLength(1);
      await deferred[0];
      const dropped = capturedEvents(info).find((e) => e.type === "settingsChangeNotifier.store_unavailable");
      expect(dropped).toBeDefined();
      expect(dropped!.level).toBe("warn");
      expect(String(dropped!.fields?.login)).toBe(LOGIN);
    } finally {
      info.mockRestore();
    }
  });
});

// ---------------------------------------------------------------------------
// The SupraSet subscriber
// ---------------------------------------------------------------------------

describe("SupraSet settings-change subscriber (#3471, #7577 (f))", () => {
  it("first notification establishes the held baseline silently: held written in D1, no activity record, no audit", async () => {
    const rig = await subscriberRig({ storedEnvironment: "paper", brokerId: "alpaca" });
    await handleSettingsChangeNotification(rig.deps, { kind: "mode_changed", login: LOGIN, changedAt: CHANGED_AT });
    expect(await readHeldCopilotSelectionD1(rig.settings, LOGIN)).toEqual({
      brokerId: "alpaca",
      environment: "paper",
      mode: "paper",
      source: "notified",
      updatedAt: CHANGED_AT,
    });
    expect(listActivityRows(rig.db, LOGIN)).toHaveLength(0);
    expect(rig.audits).toHaveLength(0);
  });

  it("a mode change against the baseline records old → new (source: notified), updates the held selection, and audits", async () => {
    const rig = await subscriberRig({
      storedEnvironment: "live",
      brokerId: "alpaca",
      held: heldSelection("alpaca", "paper", "paper"),
    });
    await handleSettingsChangeNotification(rig.deps, { kind: "mode_changed", login: LOGIN, changedAt: CHANGED_AT });
    const records = listActivityRows(rig.db, LOGIN);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      outcome: "selection_changed",
      entries: [],
      exits: [],
      detail: "alpaca · paper → alpaca · live (source: notified)",
    });
    expect(await readHeldCopilotSelectionD1(rig.settings, LOGIN)).toMatchObject({
      brokerId: "alpaca",
      environment: "live",
      mode: "live",
    });
    expect(rig.audits).toEqual([
      {
        type: "stock_copilot.selection_changed",
        payload: expect.objectContaining({ userLogin: LOGIN, kind: "mode_changed" }),
      },
    ]);
  });

  it("a broker change against the baseline records the old → new broker", async () => {
    const rig = await subscriberRig({
      storedEnvironment: "paper",
      brokerId: "etrade",
      held: heldSelection("alpaca", "paper", "paper"),
    });
    await handleSettingsChangeNotification(rig.deps, { kind: "broker_selection_changed", login: LOGIN, changedAt: CHANGED_AT });
    const records = listActivityRows(rig.db, LOGIN);
    expect(records).toHaveLength(1);
    expect(records[0].detail).toBe("alpaca · paper → etrade · paper (source: notified)");
    expect(await readHeldCopilotSelectionD1(rig.settings, LOGIN)).toMatchObject({ brokerId: "etrade", mode: "paper" });
  });

  it("a notification that changes nothing is silent: no record, no audit", async () => {
    const rig = await subscriberRig({
      storedEnvironment: "paper",
      brokerId: "alpaca",
      held: heldSelection("alpaca", "paper", "paper"),
    });
    await handleSettingsChangeNotification(rig.deps, { kind: "mode_changed", login: LOGIN, changedAt: CHANGED_AT });
    expect(listActivityRows(rig.db, LOGIN)).toHaveLength(0);
    expect(rig.audits).toHaveLength(0);
  });

  it("an event naming a different login is ignored — the subscriber acts only for its own login", async () => {
    // Issue #3515 S3: the ignore logs through the S2 structured logger —
    // one JSON event line via console.info. Assert on the parsed event.
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      const rig = await subscriberRig({ storedEnvironment: "live", brokerId: "alpaca" });
      await handleSettingsChangeNotification(rig.deps, { kind: "mode_changed", login: "bob", changedAt: CHANGED_AT });
      expect(listActivityRows(rig.db, LOGIN)).toHaveLength(0);
      expect(rig.audits).toHaveLength(0);
      const ignored = capturedEvents(info).find((e) => e.type === "settingsWebhook.foreign_login_ignored");
      expect(ignored).toBeDefined();
      expect(ignored!.level).toBe("warn");
      expect(ignored!.fields?.login).toBe("bob");
    } finally {
      info.mockRestore();
    }
  });

  it("an unresolved selection (broker store unbound) records nothing", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      const rig = await subscriberRig({ storedEnvironment: "live", commercial: null });
      await handleSettingsChangeNotification(rig.deps, { kind: "mode_changed", login: LOGIN, changedAt: CHANGED_AT });
      expect(listActivityRows(rig.db, LOGIN)).toHaveLength(0);
      expect(rig.audits).toHaveLength(0);
      expect(await readHeldCopilotSelectionD1(rig.settings, LOGIN)).toBeNull();
      const failed = capturedEvents(info).find((e) => e.type === "settingsWebhook.selection_reresolve_failed");
      expect(failed).toBeDefined();
    } finally {
      info.mockRestore();
    }
  });

  it("malformed payloads are ignored", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      const rig = await subscriberRig({ storedEnvironment: "live", brokerId: "alpaca" });
      await handleSettingsChangeNotification(rig.deps, { kind: "something_else", login: LOGIN, changedAt: CHANGED_AT } as never);
      await handleSettingsChangeNotification(rig.deps, { login: LOGIN } as never);
      await handleSettingsChangeNotification(rig.deps, "not-a-record" as never);
      expect(listActivityRows(rig.db, LOGIN)).toHaveLength(0);
      expect(rig.audits).toHaveLength(0);
      const ignored = capturedEvents(info).filter((e) => e.type === "settingsWebhook.malformed_payload_ignored");
      expect(ignored.length).toBe(3);
    } finally {
      info.mockRestore();
    }
  });
});

// ---------------------------------------------------------------------------
// The write routes notify (after the write commits)
// ---------------------------------------------------------------------------

function switchCtx(overrides: Partial<BrokerEnvironmentSwitchDeps> = {}) {
  const store = new Map<string, string>();
  const notifications: SettingsChangeNotification[] = [];
  const ctx: BrokerEnvironmentSwitchDeps = {
    readSettingRaw: (key) => store.get(key) ?? null,
    writeSetting: (key, value) => {
      store.set(key, value);
    },
    env: {},
    notifySettingsChanged: (change) => {
      notifications.push(change);
    },
    ...overrides,
  };
  return { store, ctx, notifications };
}

function apiPost(path: string, body: unknown, login?: string): Request {
  const headers = new Headers({ "content-type": "application/json" });
  if (login) headers.set("x-user-login", login);
  return new Request(`https://agent.openaimp.com${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

describe("environment switch notifies the mode change (#3471)", () => {
  it("a persisted switch notifies mode_changed for the session login", async () => {
    const { ctx, notifications } = switchCtx();
    const res = await handleEnvironmentSwitch(undefined, undefined, ctx, apiPost("/api/environment/switch", { environment: "live" }, LOGIN));
    expect(res.status).toBe(200);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({ kind: "mode_changed", login: LOGIN });
    expect(typeof notifications[0].changedAt).toBe("string");
  });

  it("a rejected switch (invalid value) notifies nothing", async () => {
    const { ctx, notifications } = switchCtx();
    const res = await handleEnvironmentSwitch(undefined, undefined, ctx, apiPost("/api/environment/switch", { environment: "BOGUS" }, LOGIN));
    expect(res.status).toBe(400);
    expect(notifications).toHaveLength(0);
  });

  it("a switch that cannot persist (no writer) fails closed and notifies nothing", async () => {
    const { ctx, notifications } = switchCtx({ writeSetting: undefined });
    const res = await handleEnvironmentSwitch(undefined, undefined, ctx, apiPost("/api/environment/switch", { environment: "paper" }, LOGIN));
    expect(res.status).toBe(500);
    expect(notifications).toHaveLength(0);
  });

  it("a switch without a session login still persists, but no instance is notified", async () => {
    const { store, ctx, notifications } = switchCtx();
    const res = await handleEnvironmentSwitch(undefined, undefined, ctx, apiPost("/api/environment/switch", { environment: "paper" }));
    expect(res.status).toBe(200);
    expect(store.get(BROKER_ENVIRONMENT_SETTING_KEY)).toBe("paper");
    expect(notifications).toHaveLength(0);
  });
});

function reportsCtx(env: unknown, notifications: SettingsChangeNotification[]): ReportsRouteDeps {
  return {
    ensureTables: () => ({ exec: () => [] }) as never,
    env: env as ReportsRouteDeps["env"],
    getScreenerDoors: () => ({ getHistory: async () => [] }) as never,
    getScreenerExecutionContext: async () => undefined,
    getReportDispatchHitl: async () => false,
    setReportDispatchHitl: vi.fn(),
    getReportConfirmation: vi.fn(() => null),
    decideReportConfirmation: vi.fn(),
    createReportConfirmation: vi.fn(() => "conf-1"),
    confirmationDeliveryMeta: vi.fn(() => ({})),
    deliverStoredReportEmail: vi.fn(async () => "sent" as const),
    deliverStoredReportWebhook: vi.fn(async () => ({ outcome: "sent" as const, result: { success: true, status: 200 } })),
    sendReportEmail: vi.fn(async () => true),
    sendReportWebhook: vi.fn(async () => ({ success: true, status: 200 })),
    storeResearchReportCanonicalAsync: vi.fn(async () => ({ reportId: "r1", generationId: "g1" })),
    audit: vi.fn(),
    reportConfirmationTtlMs: async () => 24 * 60 * 60 * 1000,
    notifySettingsChanged: (change) => {
      notifications.push(change);
    },
  } as ReportsRouteDeps;
}

describe("tenant providers POST notifies the broker change (#3471)", () => {
  it("a committed provider write notifies broker_selection_changed for the session login", async () => {
    const notifications: SettingsChangeNotification[] = [];
    const ctx = reportsCtx({ AGENT_DB: new MockD1Database(), IAAA_TENANT_ID: "tenant-1" }, notifications);
    const req = apiPost("/api/tenant/settings/providers", { dataProviderId: "yahoo", brokerId: "alpaca" }, LOGIN);
    const res = await handleReportsRoutes(undefined, undefined, ctx, req, new URL(req.url), "/tenant/settings/providers", "sess");
    expect(res?.status).toBe(200);
    const body = (await res!.json()) as { brokerId?: string };
    expect(body.brokerId).toBe("alpaca");
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({ kind: "broker_selection_changed", login: LOGIN });
  });

  it("an invalid provider body is rejected and notifies nothing", async () => {
    const notifications: SettingsChangeNotification[] = [];
    const ctx = reportsCtx({ AGENT_DB: new MockD1Database(), IAAA_TENANT_ID: "tenant-1" }, notifications);
    const req = apiPost("/api/tenant/settings/providers", { dataProviderId: "schwab", brokerId: "alpaca" }, LOGIN);
    const res = await handleReportsRoutes(undefined, undefined, ctx, req, new URL(req.url), "/tenant/settings/providers", "sess");
    expect(res?.status).toBe(400);
    expect(notifications).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// End to end: route → direct-call notifier → SupraSet subscriber (D1)
// ---------------------------------------------------------------------------

describe("end to end through the direct-call notifier (#3471, #7577 (f))", () => {
  it("a mode switch lands as a selection-changed activity entry in D1", async () => {
    const db = new MockD1Database();
    // The broker lives in the D1 commercial store (the subscriber's
    // re-resolve reads it from there); the env starts unset in D1.
    const commercial = createCommercialAdapter({ AGENT_DB: db })!;
    await commercial.setTenantProviders(resolveIaaaTenant({}), { dataProviderId: "etrade", brokerId: "alpaca" });
    const settings = resolveSupraSetSettings({ AGENT_DB: db })!;
    const deferred: Array<Promise<unknown>> = [];
    const notify = createDirectSettingsChangeNotifier({ AGENT_DB: db } as Env, {
      waitUntil: (p) => {
        deferred.push(p);
      },
    });
    // The switch writes the env to D1 (login-scoped) and notifies
    // through the real notifier; the subscriber is deferred through
    // waitUntil and re-reads the committed value.
    const ctx: BrokerEnvironmentSwitchDeps = {
      readSettingRaw: (key) => readLoginSetting(settings, LOGIN, key),
      readSettingRawD1: (key) => readLoginSetting(settings, LOGIN, key),
      writeSettingD1: (key, value) => writeLoginSetting(settings, LOGIN, key, value),
      env: { AGENT_DB: db } as Env,
      notifySettingsChanged: notify,
    };

    // First switch (paper): the delivery establishes the held baseline.
    const first = await handleEnvironmentSwitch(undefined, undefined, ctx, apiPost("/api/environment/switch", { environment: "paper" }, LOGIN));
    expect(first.status).toBe(200);
    await deferred[0];
    expect(listActivityRows(db, LOGIN)).toHaveLength(0);
    expect(await readHeldCopilotSelectionD1(settings, LOGIN)).toMatchObject({
      brokerId: "alpaca",
      mode: "paper",
    });

    // The user flips to live in the panel menu; the stored setting
    // the subscriber reads is the new one by the time it runs.
    const second = await handleEnvironmentSwitch(undefined, undefined, ctx, apiPost("/api/environment/switch", { environment: "live" }, LOGIN));
    expect(second.status).toBe(200);
    await deferred[1];
    const records = listActivityRows(db, LOGIN);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      outcome: "selection_changed",
      detail: "alpaca · paper → alpaca · live (source: notified)",
    });
    expect(await readHeldCopilotSelectionD1(settings, LOGIN)).toMatchObject({
      brokerId: "alpaca",
      mode: "live",
    });
    // The switch's write landed in D1, not in any DO store.
    expect(await readLoginSetting(settings, LOGIN, BROKER_ENVIRONMENT_SETTING_KEY)).toBe("live");
  });

  it("with AGENT_DB unbound the switch still succeeds and nothing is delivered (the #3473 floor owns convergence)", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      const store = new Map<string, string>();
      const deferred: Array<Promise<unknown>> = [];
      const notify = createDirectSettingsChangeNotifier({} as Env, {
        waitUntil: (p) => {
          deferred.push(p);
        },
      });
      const ctx: BrokerEnvironmentSwitchDeps = {
        readSettingRaw: (key) => store.get(key) ?? null,
        writeSetting: (key, value) => {
          store.set(key, value);
        },
        env: {},
        notifySettingsChanged: notify,
      };
      const res = await handleEnvironmentSwitch(undefined, undefined, ctx, apiPost("/api/environment/switch", { environment: "live" }, LOGIN));
      expect(res.status).toBe(200);
      expect(store.get(BROKER_ENVIRONMENT_SETTING_KEY)).toBe("live");
      await deferred[0];
      const dropped = capturedEvents(info).find((e) => e.type === "settingsChangeNotifier.store_unavailable");
      expect(dropped).toBeDefined();
    } finally {
      info.mockRestore();
    }
  });
});

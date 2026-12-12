// @vitest-environment node
/**
 * Issue #6547 — the settings-change delivery is bounded, so a hung
 * delivery cannot hold the write path open.
 *
 * #7577 (f) — there is no delivery to bound anymore: the webhook
 * channel is gone and the notifier calls the SupraSet subscriber
 * IN-PROCESS. There is no network hop, no secret, no namespace, no
 * timeout to resolve — the whole failure class the timeout existed
 * for (a hung self-fetch holding the Durable Object resident) no
 * longer exists. The `SETTINGS_WEBHOOK_TIMEOUT_MS` var is dead
 * config; `resolveSettingsWebhookTimeoutMs` and
 * `deliverSettingsChangeWebhook` are deleted with the sender module.
 *
 * Pins (the #6547 contract, restated for the direct call):
 *  - 6547-P01 a hung D1 still settles the write path: notify() returns
 *    immediately and never blocks on the deferred subscriber work;
 *  - 6547-P02 there is no request to abort — no fetch, no signal, no
 *    namespace is consulted;
 *  - 6547-P03 the timeout var is dead config: passing it (even
 *    garbage) changes nothing;
 *  - 6547-P04 a healthy delivery is unchanged, and a D1 failure is
 *    caught and logged, never thrown into the write path.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { DatabaseSync } from "node:sqlite";
import type { Env } from "../src/types";
import { createDirectSettingsChangeNotifier } from "../src/supra/supraset/service/settingsService";
import {
  loginSettingsPort,
  resolveSupraSetSettings,
} from "../src/supra/supraset/core/settings/settingsPort";
import { readHeldCopilotSelectionD1 } from "../src/supra/supraset/core/webhook/settingsWebhook";
import type { SettingsChangeNotification } from "../src/supra/supraset/config/notificationSchemas";
import { createCommercialAdapter } from "../src/data/createCommercialPorts";
import { BROKER_ENVIRONMENT_SETTING_KEY } from "../src/server/routes/handlers/brokerEnvironment";
import { resolveIaaaTenant } from "../src/security/iaaaGithubEndToEnd";

const LOGIN = "owner@example.com";
const CHANGED_AT = "2026-11-26T12:00:00.000Z";

const change: SettingsChangeNotification = {
  kind: "mode_changed",
  login: LOGIN,
  changedAt: CHANGED_AT,
};

afterEach(() => {
  vi.restoreAllMocks();
});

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

/** A D1 that reads fine but fails every write — the subscriber's held write is the one uncaught throw path. */
function writeFailingD1(real: MockD1Database) {
  return {
    prepare(sql: string) {
      const trimmed = sql.trim().toUpperCase();
      if (trimmed.startsWith("INSERT") || trimmed.startsWith("UPDATE") || trimmed.startsWith("DELETE")) {
        return {
          bind() {
            const fail = async () => {
              throw new Error("D1 write failed (test stub)");
            };
            return { run: fail, all: fail, first: fail, raw: fail };
          },
        };
      }
      return real.prepare(sql);
    },
    batch: (statements: any[]) => real.batch(statements),
  };
}

/** A D1 whose reads never resolve — the subscriber hangs on its first read. */
function hangingD1() {
  const hang = () => new Promise<never>(() => {});
  return {
    prepare() {
      return { bind: () => ({ run: hang, all: hang, first: hang, raw: hang }) };
    },
    batch: () => hang(),
  };
}

/** Structured-log JSON events captured off console.info (the S2 logger writes one JSON line per event). */
function capturedEvents(info: ReturnType<typeof vi.spyOn>) {
  return info.mock.calls
    .flatMap((args) => args.map(String))
    .map((line) => { try { return JSON.parse(line); } catch { return null; } })
    .filter(Boolean) as Array<{ type?: string; level?: string; fields?: Record<string, unknown> }>;
}

/** Seed the D1 stores the subscriber's re-resolve reads: the stored env + the tenant broker. */
async function seedD1Selection(db: MockD1Database) {
  const settings = resolveSupraSetSettings({ AGENT_DB: db })!;
  await loginSettingsPort(settings, LOGIN).set(BROKER_ENVIRONMENT_SETTING_KEY, "paper");
  const commercial = createCommercialAdapter({ AGENT_DB: db })!;
  await commercial.setTenantProviders(resolveIaaaTenant({}), { dataProviderId: "etrade", brokerId: "alpaca" });
  return settings;
}

describe("6547-P01 a hung D1 never blocks the write path", () => {
  it("notify() returns immediately; the deferred work stays pending and never throws into the caller", async () => {
    const deferred: Array<Promise<unknown>> = [];
    const notify = createDirectSettingsChangeNotifier({ AGENT_DB: hangingD1() } as Env, {
      waitUntil: (p) => {
        deferred.push(p);
      },
    });
    const started = Date.now();
    expect(() => notify(change)).not.toThrow();
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(deferred).toHaveLength(1);
    // The deferred work is still pending (the hung D1 never answers) —
    // the write path was never blocked. Do NOT await it: it never settles.
    const state = await Promise.race([
      deferred[0].then(() => "settled"),
      new Promise((resolve) => setTimeout(() => resolve("pending"), 50)),
    ]);
    expect(state).toBe("pending");
  });
});

describe("6547-P02 there is no request to abort", () => {
  it("no fetch, no signal, no namespace is consulted — the subscriber runs in-process", async () => {
    const db = new MockD1Database();
    await seedD1Selection(db);
    const fetched: Request[] = [];
    const throwingNamespace = {
      idFromName: (name: string) => ({ name }),
      get: () => ({
        fetch: (request: Request) => {
          fetched.push(request);
          throw new Error("no network hop in the direct-call path (test guard)");
        },
      }),
    };
    const deferred: Array<Promise<unknown>> = [];
    const notify = createDirectSettingsChangeNotifier(
      { AGENT_DB: db, ORCHESTRATOR_AGENT: throwingNamespace } as Env,
      { waitUntil: (p) => { deferred.push(p); } },
    );
    expect(() => notify(change)).not.toThrow();
    await deferred[0];
    expect(fetched).toHaveLength(0);
    const settings = resolveSupraSetSettings({ AGENT_DB: db })!;
    expect(await readHeldCopilotSelectionD1(settings, LOGIN)).toMatchObject({
      brokerId: "alpaca",
      mode: "paper",
    });
  });
});

describe("6547-P03 the timeout var is dead config", () => {
  it("passing SETTINGS_WEBHOOK_TIMEOUT_MS (even garbage) changes nothing", async () => {
    for (const timeoutValue of ["soon", "25", undefined]) {
      const db = new MockD1Database();
      await seedD1Selection(db);
      const deferred: Array<Promise<unknown>> = [];
      const env = { AGENT_DB: db } as Env & Record<string, unknown>;
      if (timeoutValue !== undefined) env.SETTINGS_WEBHOOK_TIMEOUT_MS = timeoutValue;
      const notify = createDirectSettingsChangeNotifier(env, {
        waitUntil: (p) => { deferred.push(p); },
      });
      expect(() => notify(change)).not.toThrow();
      await deferred[0];
      const settings = resolveSupraSetSettings({ AGENT_DB: db })!;
      expect(await readHeldCopilotSelectionD1(settings, LOGIN)).toMatchObject({
        brokerId: "alpaca",
        mode: "paper",
      });
    }
  });
});

describe("6547-P04 a healthy delivery is unchanged, and a D1 failure never throws", () => {
  it("still delivers: the held selection lands in D1", async () => {
    const db = new MockD1Database();
    await seedD1Selection(db);
    const deferred: Array<Promise<unknown>> = [];
    const notify = createDirectSettingsChangeNotifier({ AGENT_DB: db } as Env, {
      waitUntil: (p) => { deferred.push(p); },
    });
    expect(() => notify(change)).not.toThrow();
    await deferred[0];
    const settings = resolveSupraSetSettings({ AGENT_DB: db })!;
    expect(await readHeldCopilotSelectionD1(settings, LOGIN)).toEqual({
      brokerId: "alpaca",
      environment: "paper",
      mode: "paper",
      source: "notified",
      updatedAt: CHANGED_AT,
    });
  });

  it("a D1 write failure is caught and logged, never thrown into the write path", async () => {
    // Issue #3515 S3: the failure logs through the S2 structured logger —
    // one JSON event line via console.info. Assert on the parsed event.
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      const db = new MockD1Database();
      await seedD1Selection(db);
      const deferred: Array<Promise<unknown>> = [];
      const notify = createDirectSettingsChangeNotifier({ AGENT_DB: writeFailingD1(db) } as Env, {
        waitUntil: (p) => { deferred.push(p); },
      });
      expect(() => notify(change)).not.toThrow();
      expect(deferred).toHaveLength(1);
      // The deferred work settles (it does not reject): the notifier
      // catches the subscriber's held-write failure and logs it.
      await expect(deferred[0]).resolves.toBeUndefined();
      const failed = capturedEvents(info).find((e) => e.type === "settingsChangeNotifier.delivery_failed");
      expect(failed).toBeDefined();
      expect(failed!.level).toBe("warn");
    } finally {
      info.mockRestore();
    }
  });
});

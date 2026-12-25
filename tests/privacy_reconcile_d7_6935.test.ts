// @vitest-environment node
/**
 * Issue #6935 (slice 6, D7) — the chain/schedule reconcile runs
 * Worker-side over the D1 synthesized-source home.
 *
 * Pinned contracts:
 *  - The route reads the D1 home and reconciles from it: a missing
 *    projection is projected, a current one is left alone, a stale
 *    one is re-projected.
 *  - A corrupt home row is a per-record error, never a throw, and
 *    never blocks the other rows.
 *  - Unbound AGENT_DB answers the empty report with no audit write.
 *  - The audit row names the threaded operator, else "scheduled-agent".
 *  - The D7 route no longer constructs an agent stub, and the service
 *    holds no gateway-call literal.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import {
  createD1ChainScheduleDb,
  ensureChainScheduleSchema,
} from "../src/supra/supratik/adapters/d1ChainScheduleAdapter";
import {
  createD1SynthesizedSourceDb,
  ensureSynthesizedSourceSchema,
} from "../src/data/d1SynthesizedSourceAdapter";
import {
  createSynthesizedSourceAdapter,
  sourceRowFromRecord,
  syncSynthesizedSource,
} from "../src/data/createSynthesizedSourcePorts";
import type { SynthesizedSourceRow } from "../src/data/synthesizedSourcePorts";
import {
  listD1SynthesizedSourceRecords,
  reconcileChainSchedulesFromSource,
} from "../src/services/privacyReconcileService";
import type { SynthesizedSchedule } from "../src/agentic/jobSynthesis";

// Captured audit drafts from the mocked audit port (hoisted: the
// mock factory runs before the module top level).
const auditDrafts = vi.hoisted(() => [] as any[]);

vi.mock("../src/data/createAuditReportPorts", () => ({
  recordAuditEventBestEffort: async (_env: unknown, draft: unknown) => {
    auditDrafts.push(draft);
  },
}));

/** Minimal D1Database stand-in over node:sqlite (test-only, same as #7167). */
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
            return {
              success: true,
              meta: {
                changes: info.changes,
                last_row_id: info.lastInsertRowid,
              },
              results: [],
            };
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
      for (const stmt of statements) {
        results.push(await stmt.run());
      }
      this.sqlite.exec("COMMIT");
    } catch (err) {
      this.sqlite.exec("ROLLBACK");
      throw err;
    }
    return results;
  }
}

function record(
  overrides: Partial<SynthesizedSchedule> & { id: string },
): SynthesizedSchedule {
  return {
    goal: "test goal",
    kind: "one-shot",
    steps: [
      {
        id: "step-1",
        capabilityId: "feed-dataprovider",
        stage: "feed" as never,
        args: {},
        dependsOn: [],
      },
    ],
    cron: null,
    budgetCents: 0,
    budgetCapCents: null,
    deliveryChannels: ["slack"],
    reusesStoredReport: false,
    status: "pending",
    createdAt: new Date(1000).toISOString(),
    approvedAt: null,
    firedAt: null,
    ...overrides,
  };
}

async function makeWorld(): Promise<{ env: any }> {
  const mock = new MockD1Database();
  const env = { AGENT_DB: mock as any };
  // Either ensure applies ALL_MIGRATIONS; calling both keeps the
  // setup explicit about the two stores the service touches.
  await ensureSynthesizedSourceSchema(
    createD1SynthesizedSourceDb(mock as any),
  );
  await ensureChainScheduleSchema(createD1ChainScheduleDb(mock as any));
  return { env };
}

async function seedHome(env: any, records: SynthesizedSchedule[]) {
  await syncSynthesizedSource(env, {
    tenantId: "primary",
    workspaceId: "primary",
    records,
    nowMs: 2000,
  });
}

async function reconcileFromHome(env: any, actor?: string) {
  const source = await listD1SynthesizedSourceRecords(env, "primary");
  expect(source).not.toBeNull();
  return reconcileChainSchedulesFromSource(env, {
    tenantId: "primary",
    actor,
    records: source!.records,
    provenanceSourceDo: "D1:agent_synthesized_source",
    sourceErrors: source!.errors,
  });
}

describe("privacy reconcile from the D1 source home (#6935 S6 D7)", () => {
  beforeEach(() => {
    auditDrafts.length = 0;
  });

  it("reconciles a missing projection from the home", async () => {
    const { env } = await makeWorld();
    await seedHome(env, [record({ id: "rec-1" })]);
    const report = await reconcileFromHome(env, "operator-a");
    expect(report).toEqual({
      checked: 1,
      reconciled: 1,
      alreadyCurrent: 0,
      errors: [],
    });
    expect(auditDrafts).toHaveLength(1);
    expect(auditDrafts[0].actor).toBe("operator-a");
  });

  it("a second run finds the projection already current", async () => {
    const { env } = await makeWorld();
    await seedHome(env, [record({ id: "rec-1" })]);
    await reconcileFromHome(env, "operator-a");
    const report = await reconcileFromHome(env, "operator-a");
    expect(report).toEqual({
      checked: 1,
      reconciled: 0,
      alreadyCurrent: 1,
      errors: [],
    });
  });

  it("re-projects a stale projection when the home advances", async () => {
    const { env } = await makeWorld();
    await seedHome(env, [record({ id: "rec-1", status: "pending" })]);
    await reconcileFromHome(env, "operator-a");
    await seedHome(env, [record({ id: "rec-1", status: "approved" })]);
    const report = await reconcileFromHome(env, "operator-a");
    expect(report).toEqual({
      checked: 1,
      reconciled: 1,
      alreadyCurrent: 0,
      errors: [],
    });
  });

  it("a corrupt home row is a per-record error; other rows still reconcile", async () => {
    const { env } = await makeWorld();
    const good = sourceRowFromRecord(record({ id: "rec-1" }), {
      tenantId: "primary",
      workspaceId: "primary",
      nowMs: 2000,
    });
    const badJson: SynthesizedSourceRow = {
      tenantId: "primary",
      workspaceId: "primary",
      id: "bad-json",
      status: "pending",
      kind: "one-shot",
      cron: null,
      createdAtMs: 1000,
      updatedAtMs: 2000,
      provenanceWriter: "scheduled-agent:saveSynthesized",
      provenanceSourceDo: "ScheduledAgent",
      provenanceSourceVersion: "1",
      recordJson: "{",
    };
    const mismatchedId: SynthesizedSourceRow = {
      ...badJson,
      id: "mismatch",
      recordJson: JSON.stringify(record({ id: "other-id" })),
    };
    const adapter = createSynthesizedSourceAdapter(env)!;
    await adapter.syncRecords("primary", [good, badJson, mismatchedId]);
    const source = await listD1SynthesizedSourceRecords(env, "primary");
    expect(source!.records.map((r) => r.id)).toEqual(["rec-1"]);
    expect(source!.errors).toHaveLength(2);
    const report = await reconcileChainSchedulesFromSource(env, {
      tenantId: "primary",
      actor: "operator-a",
      records: source!.records,
      provenanceSourceDo: "D1:agent_synthesized_source",
      sourceErrors: source!.errors,
    });
    expect(report.checked).toBe(1);
    expect(report.reconciled).toBe(1);
    expect(report.errors).toHaveLength(2);
    expect(report.errors.join(" ")).toContain("bad-json");
    expect(report.errors.join(" ")).toContain("mismatch");
  });

  it("unbound AGENT_DB answers the empty report with no audit write", async () => {
    expect(await listD1SynthesizedSourceRecords({}, "primary")).toBeNull();
    const report = await reconcileChainSchedulesFromSource(
      {},
      {
        tenantId: "primary",
        records: [],
        provenanceSourceDo: "D1:agent_synthesized_source",
      },
    );
    expect(report).toEqual({
      checked: 0,
      reconciled: 0,
      alreadyCurrent: 0,
      errors: [],
    });
    expect(auditDrafts).toHaveLength(0);
  });

  it("the audit row names the threaded operator, else scheduled-agent", async () => {
    const { env } = await makeWorld();
    await seedHome(env, [record({ id: "rec-1" })]);
    await reconcileFromHome(env, "operator-a");
    expect(auditDrafts).toHaveLength(1);
    expect(auditDrafts[0].actor).toBe("operator-a");
    expect(auditDrafts[0].provenanceWriter).toBe(
      "scheduled-agent:reconcileChainScheduleProjection",
    );
    expect(auditDrafts[0].provenanceSourceDo).toBe(
      "D1:agent_synthesized_source",
    );

    auditDrafts.length = 0;
    await reconcileFromHome(env);
    expect(auditDrafts).toHaveLength(1);
    expect(auditDrafts[0].actor).toBe("scheduled-agent");
  });

  it("the D7 route no longer constructs an agent stub", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/server/routes/privacy.ts"),
      "utf8",
    );
    expect(src).toContain("reconcileChainSchedulesFromSource");
    expect(src).not.toContain("reconcileChainScheduleProjection");
  });

  it("the service holds no gateway-call literal", () => {
    const src = fs.readFileSync(
      path.resolve(
        process.cwd(),
        "src/services/privacyReconcileService.ts",
      ),
      "utf8",
    );
    expect(src).not.toMatch(/\bactorGateway\.(stub|dispatch)\b/);
    expect(src).not.toMatch(/\.idFromName\(|\.idFromString\(/);
    expect(src).not.toMatch(/env\.[A-Z0-9_]+_(AGENT|STORE)\?\.get\(/);
  });
});

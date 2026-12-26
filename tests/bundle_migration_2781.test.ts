/**
 * Issue #2781 (Monetization Phase 2.15) — migration 0053.
 *
 * Per-feature migration test: asserts only this migration's
 * registration (position-independent containment, never "latest")
 * and its own DDL/schema parity, per the registry ownership rule
 * (tests/migration_registry.test.ts, #3189). Number 0053: 0051/0052
 * are reserved for #3263 (settled assignment, 2026-11-06).
 */
import { DatabaseSync } from "node:sqlite";
import { initTestD1Sqlite } from "./mock-d1";
import { describe, expect, it } from "vitest";
import { getTableName, isTable } from "drizzle-orm";
import { DRIZZLE_MIGRATIONS, applyMigrations, type MigrationDb } from "../src/data/migrationRunner";
import { INITIAL_SCHEMA_SQL } from "../src/data/migrations/index";
import { createD1ProductBundleDb } from "../src/data/d1ProductBundleAdapter";
import * as drizzleSchema from "../src/data/drizzleSchema";

/** Minimal D1Database stand-in over node:sqlite (mirrors tests/product_bundles_2781.test.ts). */
class MockD1Database {
  readonly sqlite = new DatabaseSync(":memory:");
  constructor(empty = false) {
    if (!empty) initTestD1Sqlite(this.sqlite);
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
              meta: { changes: info.changes, last_row_id: info.lastInsertRowid },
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
  async batch(statements: Array<{ run: () => Promise<unknown> }>) {
    const out = [];
    for (const s of statements) out.push(await s.run());
    return out;
  }
}

describe("migration 0053 — commercial product bundles (#2781)", () => {
  it("defines the commercial product bundle tables in externalized DDL", () => {
    // S4 (#6118): 12 migrations (0000-0011); 0011 is the S4 join-tables
    // migration, renumbered from 0010 after CFO landed 0010_same_exodus
    // (originally 0007, renumbered after main landed 0007/0008/0009).
    expect(DRIZZLE_MIGRATIONS.map((m) => m.version)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
    ]);
    expect(INITIAL_SCHEMA_SQL).toContain("agent_product_bundles");
    expect(INITIAL_SCHEMA_SQL).toContain("agent_bundle_purchases");
    expect(INITIAL_SCHEMA_SQL).toContain("agent_bundle_entitlements");
    expect(INITIAL_SCHEMA_SQL).toContain("approval_status");
    expect(INITIAL_SCHEMA_SQL).toContain("approved_by");
    expect(INITIAL_SCHEMA_SQL).toContain("approved_at_ms");
    expect(INITIAL_SCHEMA_SQL).toContain("provider_subscription_id");
  });

  it("creates the three bundle tables on a fresh database, and seeds nothing", async () => {
    const mock = new MockD1Database(true);
    const db = createD1ProductBundleDb(mock as unknown as D1Database);
    await applyMigrations(db as unknown as MigrationDb);
    for (const table of [
      "agent_product_bundles",
      "agent_bundle_purchases",
      "agent_bundle_entitlements",
    ]) {
      const columns = mock.sqlite.prepare(`PRAGMA table_info(${table})`).all() as Array<{
        name: string;
      }>;
      expect(columns.length).toBeGreaterThan(0);
      const count = mock.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as {
        n: number;
      };
      expect(count.n).toBe(0);
    }
    const bundleColumns = (
      mock.sqlite.prepare("PRAGMA table_info(agent_product_bundles)").all() as Array<{
        name: string;
      }>
    ).map((c) => c.name);
    expect(bundleColumns).toEqual(
      expect.arrayContaining([
        "id",
        "name",
        "price_usd",
        "period_days",
        "included_runs_per_member",
        "approval_status",
        "approved_by",
        "approved_at_ms",
        "active",
      ]),
    );
    // S4 (#6118): the JSON member list is gone from the bundle row —
    // members live in the agent_bundle_members join table.
    expect(bundleColumns).not.toContain("member_product_ids");
    const memberColumns = (
      mock.sqlite.prepare("PRAGMA table_info(agent_bundle_members)").all() as Array<{
        name: string;
      }>
    ).map((c) => c.name);
    expect(memberColumns).toEqual(expect.arrayContaining(["bundle_id", "product_id"]));
    const purchaseColumns = (
      mock.sqlite.prepare("PRAGMA table_info(agent_bundle_purchases)").all() as Array<{
        name: string;
      }>
    ).map((c) => c.name);
    expect(purchaseColumns).toEqual(
      expect.arrayContaining([
        "id",
        "user_id",
        "tenant_id",
        "bundle_id",
        "provider_payment_ref",
        "provider_subscription_id",
        "status",
      ]),
    );
    // The provider subscription id is UNIQUE — the replay guard.
    const purchaseIndexes = mock.sqlite
      .prepare("PRAGMA index_list(agent_bundle_purchases)")
      .all() as Array<{ name: string; unique: number }>;
    const uniqueIndexes = purchaseIndexes.filter((i) => i.unique === 1).map((i) => i.name);
    expect(uniqueIndexes.length).toBeGreaterThan(0);
    const entitlementColumns = (
      mock.sqlite.prepare("PRAGMA table_info(agent_bundle_entitlements)").all() as Array<{
        name: string;
      }>
    ).map((c) => c.name);
    expect(entitlementColumns).toEqual(
      expect.arrayContaining([
        "id",
        "bundle_purchase_id",
        "user_id",
        "tenant_id",
        "product_id",
        "included_runs",
        "status",
      ]),
    );
  });

  it("drizzle schema maps the three bundle tables (DDL/schema parity)", () => {
    const tables = Object.values(drizzleSchema).filter(isTable);
    for (const name of [
      "agent_product_bundles",
      "agent_bundle_purchases",
      "agent_bundle_entitlements",
      "agent_bundle_members",
    ]) {
      const found = tables.find((t) => getTableName(t) === name);
      expect(found).toBeDefined();
    }
    const bundles = tables.find(
      (t) => getTableName(t) === "agent_product_bundles",
    ) as unknown as Record<string, { name: string }>;
    expect(bundles.approvalStatus.name).toBe("approval_status");
    expect(bundles.approvedBy.name).toBe("approved_by");
    expect(bundles.approvedAtMs.name).toBe("approved_at_ms");
    // S4 (#6118): the JSON member list is gone from the bundle row —
    // members live in the agent_bundle_members join table.
    expect(bundles.memberProductIds).toBeUndefined();
    const members = tables.find(
      (t) => getTableName(t) === "agent_bundle_members",
    ) as unknown as Record<string, { name: string }>;
    expect(members.bundleId.name).toBe("bundle_id");
    expect(members.productId.name).toBe("product_id");
    const purchases = tables.find(
      (t) => getTableName(t) === "agent_bundle_purchases",
    ) as unknown as Record<string, { name: string }>;
    expect(purchases.providerSubscriptionId.name).toBe("provider_subscription_id");
    expect(purchases.providerPaymentRef.name).toBe("provider_payment_ref");
  });
});

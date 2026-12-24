// @deprecated #8439 — successor: scripts/reset-pristine.ps1 clean start + Drizzle Kit. Zero callers; archived path-mirrored.
/**
 * #8399 regression: existing (pre-Drizzle) volume adoption.
 * Legacy DB = tables + d1_migrations, no __drizzle_migrations rows.
 * Adoption must reconcile missing schema objects and stamp Drizzle
 * markers so `drizzle-kit migrate` applies cleanly instead of
 * replaying 0000 onto existing tables (exit 1, no error text).
 */
// @ts-expect-error plain .mjs entrypoint, no types
import { adoptLegacyMigrations, runDrizzleMigrate } from "../scripts/docker-entrypoint.mjs";
import { createClient } from "@libsql/client";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

function fixture() {
  const dir = mkdtempSync(path.join(tmpdir(), "legacy-adopt-8399-"));
  const migrations = path.join(dir, "migrations");
  mkdirSync(path.join(migrations, "meta"), { recursive: true });
  writeFileSync(
    path.join(migrations, "meta/_journal.json"),
    JSON.stringify({
      version: "7",
      dialect: "sqlite",
      entries: [
        { idx: 0, version: "6", when: 1000, tag: "0000_base", breakpoints: true },
        { idx: 1, version: "6", when: 2000, tag: "0001_extra", breakpoints: true },
      ],
    }),
  );
  writeFileSync(
    path.join(migrations, "0000_base.sql"),
    "CREATE TABLE `alpha` (`id` text PRIMARY KEY);--> statement-breakpoint\nCREATE TABLE `beta` (`id` text PRIMARY KEY);",
  );
  writeFileSync(
    path.join(migrations, "0001_extra.sql"),
    "ALTER TABLE `alpha` ADD COLUMN `mode` text;--> statement-breakpoint\nCREATE TABLE IF NOT EXISTS `gamma` (`id` text PRIMARY KEY);",
  );
  return { dir, migrations, db: path.join(dir, "legacy.db") };
}

async function tables(db: string) {
  const c = createClient({ url: `file:${db}` });
  const rows = (await c.execute("SELECT name FROM sqlite_master WHERE type='table'")).rows.map((r) => String(r.name));
  c.close();
  return rows;
}

describe("legacy DB adoption (#8399)", () => {
  it("adopts existing volume: reconciles missing objects, stamps markers", async () => {
    const { migrations, db } = fixture();
    const c = createClient({ url: `file:${db}` });
    await c.execute("CREATE TABLE alpha (id text PRIMARY KEY)");
    await c.execute("CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY, name TEXT UNIQUE)");
    await c.execute("INSERT INTO d1_migrations (name) VALUES ('0000_base.sql')");
    await c.execute('CREATE TABLE "__drizzle_migrations" (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)');
    c.close();

    const result = await adoptLegacyMigrations(db, migrations);
    expect(result.reason).toBe("legacy-adopted");
    expect(result.adopted).toEqual(["0000_base", "0001_extra"]);
    expect(result.reconciled).toBeGreaterThanOrEqual(2); // beta + gamma (+ mode)
    expect(await tables(db)).toEqual(expect.arrayContaining(["alpha", "beta", "gamma"]));

    const check = createClient({ url: `file:${db}` });
    const markers = await check.execute("SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at");
    expect(markers.rows).toHaveLength(2);
    expect(String(markers.rows[0].hash)).toMatch(/^[0-9a-f]{64}$/);
    const cols = (await check.execute("PRAGMA table_info(alpha)")).rows.map((r) => String(r.name));
    expect(cols).toContain("mode");
    check.close();

    // Second run: already adopted, untouched.
    expect((await adoptLegacyMigrations(db, migrations)).reason).toBe("already-adopted");
  });

  it("fresh database is untouched (drizzle-kit creates everything)", async () => {
    const { migrations, db } = fixture();
    const result = await adoptLegacyMigrations(db, migrations);
    expect(result).toEqual({ adopted: [], reconciled: 0, reason: "fresh" });
  });

  it("migrate failure surfaces exit + db path instead of null stdout/stderr", () => {
    const exec = () => {
      const err = new Error("Command failed") as Error & { status: number };
      err.status = 1;
      throw err;
    };
    expect(() => runDrizzleMigrate({}, "/tmp/legacy.db", {}, exec)).toThrow(/drizzle-kit migrate failed \(exit 1\)/);
  });
});

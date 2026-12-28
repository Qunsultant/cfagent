// @vitest-environment node
/**
 * Generated mirrored suite (#7827 seeding conformance, check (r)):
 * seeding assertion derived from the generated seed index, plus
 * flat manual test tests/no_runtime_d1_ddl_pin.test.ts retired into this home
 * title-preserved on generated equivalence.
 */
import { describe, expect, it } from "vitest";
import { existsSync as existsSync7827, readdirSync, readFileSync } from "node:fs";
import { SEED_INDEX as SEED_INDEX_7827 } from "../../../../src/supra/suprareg/seeding/seedIndex.generated";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { GENERATED_SQL_MIGRATIONS, splitSqlBreakpoints } from "../../../../src/data/migrations/index";

/**
 * Issue #7331 — Permanent CI gate: zero runtime D1 DDL in application/business code.
 *
 * All DDL must execute pre-deployment (`drizzle-kit migrate`,
 * vendor-agnostic), never inside Worker request handlers or
 * runtime D1 adapters.
 */

const ROOT = path.resolve(__dirname, "../../../..");
const SRC = path.join(ROOT, "src");

function walkTs(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkTs(full));
    } else if (entry.isFile() && /\.(ts|tsx|mts|cts)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function stripCommentsAndStringsForCallCheck(src: string): string {
  // Remove block and line comments so JSDoc references don't trigger false positives.
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

const MIGRATION_ONLY_MODULES = new Set([
  "src/data/migrationRunner.ts", // S4 (#6118) renamed migrationRunner.ts → migrationRunner.ts (gitops §22); same file, same role.
  "src/data/migrationReconciler.ts",
  "src/data/externalDdl.ts",
  "src/supra/suprapod/core/migrationJob.ts", // #7654 startup-gate migration job (DDL-only, before seeding/serve)
  "src/supra/supraflo/adapters/startupGateRunner.ts", // #7827 startup-gate runner: migration+seeding once before serve, same pre-deploy role
]);

describe("zero runtime D1 DDL pin (#7331)", () => {
  it("no runtime module outside pre-deploy/test migration infrastructure calls applyMigrations/migrateD1Database/reconcileMigrations", () => {
    const violations: string[] = [];
    for (const full of walkTs(SRC)) {
      const rel = path.relative(ROOT, full).replace(/\\/g, "/");
      if (
        MIGRATION_ONLY_MODULES.has(rel) ||
        rel.startsWith("src/data/migrations/") ||
        rel.startsWith("src/data/schemaComponent/")
      ) {
        continue;
      }
      const code = stripCommentsAndStringsForCallCheck(readFileSync(full, "utf8"));
      if (
        /\b(applyMigrations|migrateD1Database|reconcileMigrations|reconcileReferentialSpine)\b/.test(
          code,
        )
      ) {
        violations.push(rel);
      }
    }
    expect(violations).toEqual([]);
  });

  it("no D1 adapter issues raw DDL statements or uses d1TableSql/externalTableSql at runtime", () => {
    const violations: string[] = [];
    for (const full of walkTs(SRC)) {
      const rel = path.relative(ROOT, full).replace(/\\/g, "/");
      if (rel.startsWith("src/data/schemaComponent/")) continue;
      const base = path.basename(rel);
      if (!/^d1[A-Z].*\.ts$/.test(base)) continue;
      const code = stripCommentsAndStringsForCallCheck(readFileSync(full, "utf8"));
      if (
        /\b(d1TableSql|remainderD1TableSql|externalTableSql|externalIndexSql|externalDropTableSql)\b/.test(
          code,
        ) ||
        /CREATE\s+(?:TABLE|UNIQUE\s+INDEX|INDEX)\b|ALTER\s+TABLE\b|DROP\s+(?:TABLE|INDEX)\b/i.test(
          code,
        )
      ) {
        violations.push(rel);
      }
    }
    expect(violations).toEqual([]);
  });

  it("deploy workflow runs drizzle-kit migrate before wrangler deploy", () => {
    const deployYml = readFileSync(path.join(ROOT, ".github/workflows/deploy.yml"), "utf8");
    const migrateIdx = deployYml.indexOf("node scripts/ci/deploy/worker.mjs migrate");
    const deployIdx = deployYml.indexOf("node scripts/ci/deploy/worker.mjs deploy");
    expect(migrateIdx).toBeGreaterThan(-1);
    expect(deployIdx).toBeGreaterThan(-1);
    expect(migrateIdx).toBeLessThan(deployIdx);
  });
});

/**
 * #9035 — no data migration (owner ruling 2026-12-28): migrations
 * structure-only, no legacy tables, no transforms, canonical seed
 * only, history restarts.
 */
describe("#9035: no legacy tables or transforms", () => {
  it("every shipped migration statement is DDL, no INSERT..SELECT", () => {
    expect(GENERATED_SQL_MIGRATIONS.length).toBeGreaterThan(0);
    for (const migration of GENERATED_SQL_MIGRATIONS) {
      for (const statement of migration.statements) {
        const stripped = statement.replace(/--.*$/gm, "").trim();
        expect(stripped, migration.tag).not.toMatch(/^(UPDATE|DELETE|REPLACE)\b/i);
        expect(stripped, migration.tag).not.toMatch(/^INSERT\b[^;]*\bSELECT\b/i);
        expect(stripped, migration.tag).not.toMatch(/_legacy\b/i);
      }
    }
  });

  it("baseline creates 248 tables, legacy 0, seed index 18", () => {
    const db = new DatabaseSync(":memory:");
    for (const migration of GENERATED_SQL_MIGRATIONS)
      for (const statement of splitSqlBreakpoints(migration.sql)) db.exec(statement);
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .all() as Array<{ name: string }>;
    expect(tables.filter((t) => t.name.endsWith("_legacy"))).toEqual([]);
    expect(tables).toHaveLength(248);
    expect(SEED_INDEX_7827).toHaveLength(18);
    expect(existsSync7827(path.join(ROOT, "src/data/legacySeedTransforms.ts"))).toBe(false);
  });
});

describe("suprapod seeding conformance (#7827)", () => {
  it("exactly one generated seed-index entry, path exists", () => {
    const entries = SEED_INDEX_7827.filter((e) => e.owner === "suprapod");
    expect(entries).toHaveLength(1);
    expect(existsSync7827(entries[0].path)).toBe(true);
  });
});

// @vitest-environment node
/**
 * Issue #7331 — Permanent CI gate: zero runtime D1 DDL in application/business code.
 *
 * All D1 DDL must execute pre-deployment (`scripts/ci/predeploy-d1-migrate.mjs` /
 * `wrangler d1 migrations apply`), never inside Worker request handlers or
 * runtime D1 adapters.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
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
  "src/data/migrationRunner.deprecated.ts", // S4 (#6118) renamed migrationRunner.ts → migrationRunner.deprecated.ts (gitops §22); same file, same role.
  "src/data/migrationReconciler.ts",
  "src/data/externalDdl.ts",
  "src/supra/suprapod/core/migrationJob.ts", // #7654 startup-gate migration job (DDL-only, before seeding/serve)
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

  it("deploy workflow runs predeploy-d1-migrate before wrangler deploy", () => {
    const deployYml = readFileSync(path.join(ROOT, ".github/workflows/deploy.yml"), "utf8");
    const migrateIdx = deployYml.indexOf("node scripts/ci/predeploy-d1-migrate.mjs --remote");
    const deployIdx = deployYml.indexOf("node scripts/ci/deploy-worker.mjs");
    expect(migrateIdx).toBeGreaterThan(-1);
    expect(deployIdx).toBeGreaterThan(-1);
    expect(migrateIdx).toBeLessThan(deployIdx);
  });
});

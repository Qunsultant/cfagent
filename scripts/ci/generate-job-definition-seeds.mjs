#!/usr/bin/env node
/**
 * Issue #7146 — generate the job-definition seed migration.
 *
 * The SQL seed migrations create zero job-definition rows, so the
 * instance, run-record and stage-event writes fail their definition
 * FKs. This generator is the ONE seed place for job definitions: it
 * reads the file-based definitions (the job-definition catalog, the
 * feed pipeline catalog, the screener family ids, the maintenance
 * ledger identities — see scripts/ci/jobDefinitionSeedRows.ts) and
 * emits src/data/migrations/0007_job_definition_seeds.sql, which the
 * migration runner applies. A wiped DB rebuilds from the files
 * because re-running this generator re-derives the same rows.
 *
 * Usage:
 *   node scripts/ci/generate-job-definition-seeds.mjs          # regenerate the seed SQL
 *   node scripts/ci/generate-job-definition-seeds.mjs --check  # exit 1 if the seed SQL is stale
 *
 * The seed SQL is generated, not hand-written: never hand-edit it;
 * change the file-based definitions (or jobDefinitionSeedRows.ts)
 * and re-run this script. The pin test
 * tests/job_definition_seeds_7146.test.ts fails the build if the
 * checked-in file drifts from the generator.
 *
 * The bundle lives inside the repo (not os.tmpdir()): with
 * `packages: "external"` its bare node_modules imports resolve from
 * here, next to the repo's node_modules. Deleted after the import.
 * The `.sql` text loader is for the migrations index the engine
 * graph imports (its .sql imports resolve to their text content).
 */
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const outPath = path.join(
  root,
  "src",
  "data",
  "migrations",
  "0007_job_definition_seeds.sql",
);
const bundle = path.join(
  root,
  "scripts",
  "ci",
  `.job-definition-seeds-${process.pid}.mjs`,
);
const check = process.argv.includes("--check");

/**
 * The engine graph imports `cloudflare:workers` (DurableObject, the
 * SessionStore base class; WorkerEntrypoint / RpcTarget, the agents
 * framework's base classes) and `@cloudflare/think`. The generator
 * never runs a Durable Object, a workflow, or an agent — it only
 * builds seed rows — so the bundle stubs those modules. Plain Node
 * cannot load the `cloudflare:` URL scheme, and the stubs keep the
 * imports from failing at module scope. This mirrors the vitest
 * aliases in vite.config.ts (tests/stubs/cloudflareWorkers.ts),
 * extended with the two base classes the agents framework imports.
 * Everything is bundled (no `packages: "external"`): the external
 * `agents` package itself imports `cloudflare:workers`, and an
 * external package's imports are never seen by the bundler, so
 * leaving it external would fail at load time in plain Node.
 */
const cloudflareStub = {
  name: "cloudflare-stub",
  setup(build) {
    build.onResolve({ filter: /^cloudflare:/ }, () => ({
      path: "cloudflare-stub",
      namespace: "cloudflare-stub",
    }));
    build.onLoad({ filter: /.*/, namespace: "cloudflare-stub" }, () => ({
      contents:
        "export class DurableObject {}" +
        "export class WorkerEntrypoint {}" +
        "export class RpcTarget {}",
      loader: "js",
    }));
    build.onResolve({ filter: /^@cloudflare\/think(\/workflows)?$/ }, (args) => ({
      path: path.join(
        root,
        "tests",
        "stubs",
        args.path.endsWith("/workflows")
          ? "cloudflareThinkWorkflows.ts"
          : "cloudflareThink.ts",
      ),
    }));
  },
};

await build({
  entryPoints: [path.join(root, "scripts", "ci", "jobDefinitionSeedRows.ts")],
  bundle: true,
  format: "esm",
  platform: "node",
  loader: { ".sql": "text" },
  plugins: [cloudflareStub],
  outfile: bundle,
  logLevel: "error",
});
const { buildJobDefinitionSeedRows } = await import(pathToFileURL(bundle).href);
await rm(bundle, { force: true });

/** Escape a value for a single-quoted SQLite string literal. */
function sqlStr(value) {
  return `'${value.replace(/'/g, "''")}'`;
}

const rows = buildJobDefinitionSeedRows();
const lines = [];
for (const { jobId, definition } of rows) {
  const json = JSON.stringify(definition);
  lines.push(
    `INSERT OR IGNORE INTO job_pipeline_definitions (job_id, name, definition_json, version, updated_at) VALUES (${sqlStr(jobId)}, ${sqlStr(definition.name)}, ${sqlStr(json)}, 1, ${sqlStr(definition.updatedAt)});`,
    "--> statement-breakpoint",
    `INSERT OR IGNORE INTO job_pipeline_definition_versions (job_id, version, definition_json, updated_at) VALUES (${sqlStr(jobId)}, 1, ${sqlStr(json)}, ${sqlStr(definition.updatedAt)});`,
    "--> statement-breakpoint",
  );
}

// #7523 — the system capture identity: provider captures stamp
// user_login='system' for unattributed collection (#4617), an FK to
// users(tenant_id,user_login) that no seed ever wrote, so every
// capture row silently failed. Seed it for both seeded tenants.
for (const tenantId of ["primary", "iros"]) {
  lines.push(
    `INSERT OR IGNORE INTO users (tenant_id, user_login, internal_user_id, display_name, email, created_at) VALUES (${sqlStr(tenantId)}, 'system', 'system', 'System (unattributed collection)', NULL, '2026-12-10T00:00:00.000Z');`,
    "--> statement-breakpoint",
  );
}

const source = lines.join("\n");
if (check) {
  const current = readFileSync(outPath, "utf8");
  if (current !== source) {
    console.error(
      "src/data/migrations/0007_job_definition_seeds.sql is stale — run `node scripts/ci/generate-job-definition-seeds.mjs` to regenerate it.",
    );
    process.exit(1);
  }
  console.log("src/data/migrations/0007_job_definition_seeds.sql is up to date.");
} else {
  writeFileSync(outPath, source);
  console.log(
    `Regenerated src/data/migrations/0007_job_definition_seeds.sql (${rows.length} definitions).`,
  );
}

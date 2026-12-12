/**
 * Issue #7146 — job-definition seed pins.
 *
 * The SQL seed migrations created zero job-definition rows, so the
 * instance, run-record and stage-event writes failed their definition
 * FKs (the run-scoped chain id can never be pre-seeded). Migration
 * 0007 seeds the definition rows from the file-based definitions.
 * These pins keep the seed honest: every file-based definition has a
 * seeded row, the checked-in SQL matches the generator, and the rows
 * satisfy the definition FKs.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { listJobDefinitionSpecs } from "../src/config/jobDefinitionCatalog";
import { FEED_PIPELINE_CATALOG } from "@supra/tap";
import {
  STALE_ASYNC_JOB_SWEEP_RECORD_ID,
  STALE_LEDGER_SWEEP_RECORD_ID,
} from "../src/services/sweepWatchdogSchedule";
import { SCHEDULE_WATCHDOG_HEARTBEAT_JOB_ID } from "../src/services/scheduleWatchdog";
import { resolveJobDefinition } from "../src/supra/supraflo/config/jobPipelineConfig";
import {
  buildJobDefinitionSeedRows,
  jobDefinitionSeedJobIds,
} from "../scripts/ci/jobDefinitionSeedRows";

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite") as {
  DatabaseSync: new (path: string) => {
    exec(sql: string): void;
    prepare(sql: string): {
      run(...args: unknown[]): unknown;
      all(...args: unknown[]): unknown[];
      get(...args: unknown[]): unknown;
    };
  };
};

const SEED_SQL_PATH = path.join(
  __dirname,
  "..",
  "src",
  "data",
  "migrations",
  "0007_job_definition_seeds.sql",
);

function readSeedSql(): string {
  return readFileSync(SEED_SQL_PATH, "utf8");
}

describe("job-definition seeds (#7146)", () => {
  it("seeds one definition per catalog spec, under its spec id and its shortId", () => {
    const ids = new Set(jobDefinitionSeedJobIds());
    for (const spec of listJobDefinitionSpecs()) {
      expect(ids.has(spec.id)).toBe(true);
      if (spec.shortId && spec.shortId !== spec.id) {
        expect(ids.has(spec.shortId)).toBe(true);
      }
    }
    // The screener's stable id is the one the dispatch writes.
    expect(ids.has("screener")).toBe(true);
  });

  it("seeds one definition per feed pipeline catalog entry", () => {
    const ids = new Set(jobDefinitionSeedJobIds());
    for (const entry of FEED_PIPELINE_CATALOG) {
      expect(ids.has(entry.jobId)).toBe(true);
    }
  });

  it("seeds the screener family derivatives for every nasdaq100-quotes feed job", () => {
    const ids = new Set(jobDefinitionSeedJobIds());
    const nasdaqQuotes = FEED_PIPELINE_CATALOG.filter(
      (e) => e.dataset === "quotes" && e.jobId.endsWith("-nasdaq100-quotes"),
    );
    expect(nasdaqQuotes.length).toBeGreaterThan(0);
    for (const entry of nasdaqQuotes) {
      expect(ids.has(`${entry.jobId}-enrich`)).toBe(true);
      expect(ids.has(`${entry.jobId}-enrich-analyze`)).toBe(true);
      expect(ids.has(`${entry.jobId}-enrich-analyze-generate`)).toBe(true);
    }
  });

  it("seeds the maintenance ledger identities", () => {
    const ids = new Set(jobDefinitionSeedJobIds());
    expect(ids.has(STALE_ASYNC_JOB_SWEEP_RECORD_ID)).toBe(true);
    expect(ids.has(STALE_LEDGER_SWEEP_RECORD_ID)).toBe(true);
    expect(ids.has(SCHEDULE_WATCHDOG_HEARTBEAT_JOB_ID)).toBe(true);
  });

  it("seeds no job id twice", () => {
    const ids = jobDefinitionSeedJobIds();
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every seeded definition is a valid resolved definition", () => {
    for (const { jobId, definition } of buildJobDefinitionSeedRows()) {
      expect(definition.jobId).toBe(jobId);
      expect(definition.version).toBe(1);
      // The stored raw config re-resolves to the same definition:
      // the seed never stores a definition the engine cannot load.
      const resolved = resolveJobDefinition(definition.rawConfig);
      expect(resolved.jobId).toBe(jobId);
      expect(resolved.config).toEqual(definition.config);
    }
  });

  it("the checked-in seed SQL inserts every seeded id into both definition tables", () => {
    const sql = readSeedSql();
    for (const jobId of jobDefinitionSeedJobIds()) {
      expect(sql).toContain(
        `INSERT OR IGNORE INTO job_pipeline_definitions (job_id, name, definition_json, version, updated_at) VALUES ('${jobId}',`,
      );
      expect(sql).toContain(
        `INSERT OR IGNORE INTO job_pipeline_definition_versions (job_id, version, definition_json, updated_at) VALUES ('${jobId}', 1,`,
      );
    }
  });

  it("the seed SQL applies and satisfies the definition FKs", () => {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec("PRAGMA foreign_keys = ON;");
    sqlite.exec(
      "CREATE TABLE job_pipeline_definitions (job_id TEXT PRIMARY KEY, name TEXT NOT NULL, definition_json TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL);",
    );
    sqlite.exec(
      "CREATE TABLE job_pipeline_definition_versions (job_id TEXT NOT NULL REFERENCES job_pipeline_definitions(job_id), version INTEGER NOT NULL, definition_json TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (job_id, version));",
    );
    // The FK parents a run write needs.
    sqlite.exec(
      "CREATE TABLE job_pipeline_instances (job_id TEXT PRIMARY KEY, run_definition_version INTEGER NOT NULL, FOREIGN KEY (job_id, run_definition_version) REFERENCES job_pipeline_definition_versions(job_id, version));",
    );
    // #7523: migration 0007 also seeds the system capture user.
    sqlite.exec(
      "CREATE TABLE users (tenant_id TEXT, user_login TEXT, internal_user_id TEXT, display_name TEXT, email TEXT, created_at TEXT, PRIMARY KEY (tenant_id, user_login));",
    );
    sqlite.exec(
      "CREATE TABLE job_run_records (id INTEGER PRIMARY KEY AUTOINCREMENT, job_id TEXT NOT NULL REFERENCES job_pipeline_definitions(job_id));",
    );
    const sql = readSeedSql();
    // Strip the generated-file header comment lines, then split on
    // the statement breakpoints. (Dropping a chunk that starts with
    // a comment would drop its INSERT too.)
    const body = sql
      .split("\n")
      .filter((line) => !line.trim().startsWith("--") || line.trim().startsWith("-->"))
      .join("\n");
    const statements = body
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    for (const statement of statements) {
      sqlite.exec(statement);
    }
    const defCount = (
      sqlite
        .prepare("SELECT COUNT(*) AS n FROM job_pipeline_definitions")
        .get() as { n: number }
    ).n;
    expect(defCount).toBe(jobDefinitionSeedJobIds().length);
    // A run write against the seeded parents now succeeds: the
    // instance FK (job_id, version) and the run-record FK (job_id).
    sqlite
      .prepare("INSERT INTO job_pipeline_instances (job_id, run_definition_version) VALUES (?, ?)")
      .run("screener", 1);
    sqlite
      .prepare("INSERT INTO job_run_records (job_id) VALUES (?)")
      .run("screener");
    sqlite
      .prepare("INSERT INTO job_run_records (job_id) VALUES (?)")
      .run("sweep-stale-async-jobs");
    // And the seed is idempotent: re-applying changes nothing.
    for (const statement of statements) {
      sqlite.exec(statement);
    }
    expect(
      (
        sqlite
          .prepare("SELECT COUNT(*) AS n FROM job_pipeline_definitions")
          .get() as { n: number }
      ).n,
    ).toBe(defCount);
  });
});

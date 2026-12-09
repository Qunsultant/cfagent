/**
 * Issue #7375 — Regenerate prod agentdb from the One Master DDL.
 *
 * Tests for the pure functions of `scripts/ci/regenerate-d1-from-master.mjs`.
 * The wrangler-spawning I/O (empty step, pre-deploy apply, verification
 * reads) is exercised by the local scratch run, not unit-tested here; the
 * pure planning/parsing/verification functions carry the contract.
 *
 * TDD: these tests are the red step. Run green with:
 *   npx vitest run tests/regenerate_d1_from_master_7375.test.ts
 * as part of Tier 1 (`scripts/verify-tier1.sh`) on the #7375 branch.
 */
import { describe, expect, it } from "vitest";
import {
  assertDestructiveGuards,
  filterRegenerableTables,
  orderDropsByDependency,
  parseMasterObjectNames,
  parseRegenerateArgs,
  parseSeedIdentityRows,
  parseTableReferences,
  planDropStatements,
  resolveLocationFlags,
  resolveRegenerateConfig,
  verifyRegenerationState,
} from "../scripts/ci/regenerate-d1-from-master.mjs";

const SAMPLE_SEEDS = [
  "INSERT OR IGNORE INTO agent_referral_rules (id) VALUES ('default');",
  "INSERT OR IGNORE INTO platforms (id, display_name, created_at) VALUES ('supralab', 'SupraLab', '2026-12-08T00:00:00.000Z');",
  "INSERT OR IGNORE INTO tenants (id, kind, display_name, created_at) VALUES ('iros', 'real', 'IROS', '2026-12-08T00:00:00.000Z');",
].join("\n--> statement-breakpoint\n");

const SAMPLE_SCHEMA = [
  "CREATE TABLE `tenants` (`id` TEXT PRIMARY KEY, `kind` TEXT NOT NULL);",
  "CREATE TABLE `job_run_records` (`job_id` TEXT NOT NULL);",
  "CREATE UNIQUE INDEX `job_run_records_identity_idx` ON `job_run_records` (`job_id`,`started`,`finished`);",
  "CREATE INDEX `tenants_kind_idx` ON `tenants` (`kind`);",
].join("\n--> statement-breakpoint\n");

function passingDb() {
  return {
    tables: ["tenants", "job_run_records", "platforms", "d1_migrations"],
    indexes: new Map([
      ["job_run_records_identity_idx", "job_run_records"],
      ["tenants_kind_idx", "tenants"],
    ]),
    migrations: ["0000_initial_schema.sql", "0001_seeds.sql"],
    tenants: [{ id: "iros", kind: "real", display_name: "IROS", created_at: "2026-12-08T00:00:00.000Z" }],
    platforms: [{ id: "supralab", display_name: "SupraLab", created_at: "2026-12-08T00:00:00.000Z" }],
  };
}

function passingExpected() {
  return {
    tables: new Set(["tenants", "job_run_records", "platforms", "d1_migrations"]),
    indexes: new Set(["job_run_records_identity_idx", "tenants_kind_idx"]),
    migrations: ["0000_initial_schema.sql", "0001_seeds.sql"],
    tenants: [{ id: "iros", kind: "real", display_name: "IROS", created_at: "2026-12-08T00:00:00.000Z" }],
    platforms: [{ id: "supralab", display_name: "SupraLab", created_at: "2026-12-08T00:00:00.000Z" }],
  };
}

describe("parseRegenerateArgs (#7375)", () => {
  it("defaults to --local with no flags", () => {
    expect(parseRegenerateArgs([])).toMatchObject({
      location: "local",
      confirm: false,
      dryRun: false,
      persistTo: null,
      binding: null,
    });
  });

  it("accepts --remote, --confirm, --dry-run, --persist-to, --binding", () => {
    expect(
      parseRegenerateArgs(["--remote", "--confirm", "--dry-run", "--persist-to", "/tmp/scratch", "--binding", "AGENT_DB"]),
    ).toMatchObject({
      location: "remote",
      confirm: true,
      dryRun: true,
      persistTo: "/tmp/scratch",
      binding: "AGENT_DB",
    });
  });

  it("refuses an unknown flag by name", () => {
    expect(() => parseRegenerateArgs(["--prod"])).toThrow(/Unknown flag: --prod/);
  });

  it("refuses --local and --remote together", () => {
    expect(() => parseRegenerateArgs(["--local", "--remote"])).toThrow(/mutually exclusive/);
  });

  it("refuses --persist-to without a directory", () => {
    expect(() => parseRegenerateArgs(["--persist-to"])).toThrow(/--persist-to requires a directory/);
  });
});

describe("assertDestructiveGuards (#7375)", () => {
  const remote = { location: "remote", confirm: false, dryRun: false };

  it("refuses --remote without --confirm by name", () => {
    expect(() =>
      assertDestructiveGuards(remote, { CLOUDFLARE_API_TOKEN: "t", CLOUDFLARE_ACCOUNT_ID: "a" }),
    ).toThrow(/--confirm/);
  });

  it("refuses --remote without CLOUDFLARE_API_TOKEN by name", () => {
    expect(() =>
      assertDestructiveGuards({ ...remote, confirm: true }, { CLOUDFLARE_ACCOUNT_ID: "a" }),
    ).toThrow(/CLOUDFLARE_API_TOKEN/);
  });

  it("refuses --remote without CLOUDFLARE_ACCOUNT_ID by name", () => {
    expect(() =>
      assertDestructiveGuards({ ...remote, confirm: true }, { CLOUDFLARE_API_TOKEN: "t" }),
    ).toThrow(/CLOUDFLARE_ACCOUNT_ID/);
  });

  it("allows --remote --dry-run without --confirm (no mutation)", () => {
    expect(() =>
      assertDestructiveGuards(
        { ...remote, dryRun: true },
        { CLOUDFLARE_API_TOKEN: "t", CLOUDFLARE_ACCOUNT_ID: "a" },
      ),
    ).not.toThrow();
  });

  it("allows --remote with token, account, and --confirm", () => {
    expect(() =>
      assertDestructiveGuards(
        { ...remote, confirm: true },
        { CLOUDFLARE_API_TOKEN: "t", CLOUDFLARE_ACCOUNT_ID: "a" },
      ),
    ).not.toThrow();
  });

  it("allows --local without credentials or --confirm", () => {
    expect(() => assertDestructiveGuards({ location: "local", confirm: false, dryRun: false }, {})).not.toThrow();
  });
});

describe("resolveLocationFlags (#7375)", () => {
  it("pins an explicit --persist-to scratch dir for --local even when none is given", () => {
    const { locationFlags, persistDir } = resolveLocationFlags({ location: "local", persistTo: null });
    expect(locationFlags[0]).toBe("--local");
    expect(locationFlags[1]).toBe("--persist-to");
    expect(typeof persistDir).toBe("string");
    expect(persistDir.length).toBeGreaterThan(0);
    expect(locationFlags[2]).toBe(persistDir);
  });

  it("uses the given --persist-to dir for --local", () => {
    const { locationFlags } = resolveLocationFlags({ location: "local", persistTo: "/tmp/scratch" });
    expect(locationFlags).toEqual(["--local", "--persist-to", "/tmp/scratch"]);
  });

  it("uses --remote with no persist dir for --remote", () => {
    expect(resolveLocationFlags({ location: "remote" })).toEqual({
      locationFlags: ["--remote"],
      persistDir: null,
    });
  });
});

describe("resolveRegenerateConfig (#7375)", () => {
  it("resolves the AGENT_DB binding and the migration files from the repo config", () => {
    const { d1Binding, migrationFiles } = resolveRegenerateConfig({});
    expect(d1Binding.database_name).toBe("agentdb");
    expect(typeof d1Binding.database_id).toBe("string");
    expect(d1Binding.database_id.length).toBeGreaterThan(0);
    expect(migrationFiles).toContain("0000_initial_schema.sql");
    expect(migrationFiles).toContain("0001_seeds.sql");
  });

  it("refuses an unknown binding by name", () => {
    expect(() => resolveRegenerateConfig({ binding: "NO_SUCH_BINDING" })).toThrow(/NO_SUCH_BINDING/);
  });
});

describe("filterRegenerableTables / planDropStatements (#7375)", () => {
  it("excludes sqlite_* and _cf_* tables, keeps user tables sorted", () => {
    expect(
      filterRegenerableTables([
        "job_run_records",
        "sqlite_sequence",
        "_cf_KV",
        "d1_migrations",
        "_migrations",
        "job_run_records_legacy",
      ]),
    ).toEqual([
      "_migrations",
      "d1_migrations",
      "job_run_records",
      "job_run_records_legacy",
    ]);
  });

  it("plans DROP TABLE IF EXISTS per table plus a separate sqlite_sequence clear", () => {
    const plan = planDropStatements(["job_run_records", "d1_migrations"]);
    expect(plan.drops).toEqual([
      'DROP TABLE IF EXISTS "job_run_records"',
      'DROP TABLE IF EXISTS "d1_migrations"',
    ]);
    expect(plan.clearSequence).toBe("DELETE FROM sqlite_sequence");
  });

  it("quotes identifiers containing a double quote", () => {
    expect(planDropStatements(['we"ird']).drops).toEqual(['DROP TABLE IF EXISTS "we""ird"']);
  });
});

describe("parseTableReferences / orderDropsByDependency (#7375)", () => {
  const sql = (body) => `CREATE TABLE \`t\` (${body});`;

  it("reads column-level and table-level REFERENCES", () => {
    expect(
      parseTableReferences(
        "CREATE TABLE `child` (`id` TEXT PRIMARY KEY, `parent_id` TEXT REFERENCES `parent` (`id`), " +
          "FOREIGN KEY (`other_id`) REFERENCES `other` (`id`));",
      ),
    ).toEqual(["parent", "other"]);
  });

  it("dedupes repeated references and returns [] with none", () => {
    expect(
      parseTableReferences(sql("`a` TEXT REFERENCES `p` (`id`), `b` TEXT REFERENCES `p` (`id`)")),
    ).toEqual(["p"]);
    expect(parseTableReferences(sql("`id` TEXT PRIMARY KEY"))).toEqual([]);
  });

  it("orders children before parents along a chain", () => {
    expect(
      orderDropsByDependency([
        ["grandparent", sql("`id` TEXT PRIMARY KEY")],
        ["parent", sql("`id` TEXT PRIMARY KEY, `g_id` TEXT REFERENCES `grandparent` (`id`)")],
        ["child", sql("`id` TEXT PRIMARY KEY, `p_id` TEXT REFERENCES `parent` (`id`)")],
      ]),
    ).toEqual(["child", "parent", "grandparent"]);
  });

  it("orders a diamond with the root last and is deterministic for unrelated tables", () => {
    expect(
      orderDropsByDependency([
        ["d", sql("`id` TEXT PRIMARY KEY")],
        ["b", sql("`id` TEXT PRIMARY KEY, `d_id` TEXT REFERENCES `d` (`id`)")],
        ["c", sql("`id` TEXT PRIMARY KEY, `d_id` TEXT REFERENCES `d` (`id`)")],
        ["a", sql("`id` TEXT PRIMARY KEY, `b_id` TEXT REFERENCES `b` (`id`), `c_id` TEXT REFERENCES `c` (`id`)")],
        ["zeta", sql("`id` TEXT PRIMARY KEY")],
        ["alpha", sql("`id` TEXT PRIMARY KEY")],
      ]),
    ).toEqual(["a", "alpha", "zeta", "b", "c", "d"]);
  });

  it("tolerates self-references and ignores references to tables outside the graph", () => {
    expect(
      orderDropsByDependency([
        ["parent", sql("`id` TEXT PRIMARY KEY")],
        ["self_ref", sql("`id` TEXT PRIMARY KEY, `parent_id` TEXT REFERENCES `self_ref` (`id`)")],
        ["child", sql("`id` TEXT PRIMARY KEY, `s_id` TEXT REFERENCES `self_ref` (`id`)")],
        ["loner", sql("`references` TEXT")],
        ["ghost_ref", sql("`id` TEXT PRIMARY KEY, `x_id` TEXT REFERENCES `not_a_table` (`id`)")],
      ]),
    ).toEqual(["child", "ghost_ref", "loner", "parent", "self_ref"]);
  });

  it("fails by name on a non-self FK cycle", () => {
    expect(() =>
      orderDropsByDependency([
        ["a", sql("`id` TEXT PRIMARY KEY, `b_id` TEXT REFERENCES `b` (`id`)")],
        ["b", sql("`id` TEXT PRIMARY KEY, `a_id` TEXT REFERENCES `a` (`id`)")],
      ]),
    ).toThrow(/FK dependency cycle.*a.*b/);
  });

  it("orders an empty graph to an empty order", () => {
    expect(orderDropsByDependency([])).toEqual([]);
  });
});

describe("parseSeedIdentityRows (#7375)", () => {
  it("parses the tenants and platforms rows from the master seeds", () => {
    const rows = parseSeedIdentityRows(SAMPLE_SEEDS);
    expect(rows.platforms).toEqual([
      { id: "supralab", display_name: "SupraLab", created_at: "2026-12-08T00:00:00.000Z" },
    ]);
    expect(rows.tenants).toEqual([
      { id: "iros", kind: "real", display_name: "IROS", created_at: "2026-12-08T00:00:00.000Z" },
    ]);
  });

  it("ignores unrelated seed statements", () => {
    const rows = parseSeedIdentityRows(SAMPLE_SEEDS);
    expect(rows.tenants).toHaveLength(1);
    expect(rows.platforms).toHaveLength(1);
  });

  it("refuses by name when the master has no tenants seed", () => {
    const noTenants = SAMPLE_SEEDS.split("\n--> statement-breakpoint\n")
      .filter((s) => !s.includes("INTO tenants"))
      .join("\n--> statement-breakpoint\n");
    expect(() => parseSeedIdentityRows(noTenants)).toThrow(/no tenants seed/);
  });

  it("refuses by name when the master has no platforms seed", () => {
    const noPlatforms = SAMPLE_SEEDS.split("\n--> statement-breakpoint\n")
      .filter((s) => !s.includes("INTO platforms"))
      .join("\n--> statement-breakpoint\n");
    expect(() => parseSeedIdentityRows(noPlatforms)).toThrow(/no platforms seed/);
  });
});

describe("parseMasterObjectNames (#7375)", () => {
  it("computes table and index name sets from the schema SQL", () => {
    const { tables, indexes } = parseMasterObjectNames(SAMPLE_SCHEMA);
    expect([...tables].sort()).toEqual(["job_run_records", "tenants"]);
    expect([...indexes].sort()).toEqual(["job_run_records_identity_idx", "tenants_kind_idx"]);
  });

  it("returns empty sets for empty SQL", () => {
    expect(parseMasterObjectNames("")).toEqual({ tables: new Set(), indexes: new Set() });
  });
});

describe("verifyRegenerationState (#7375)", () => {
  it("passes a fully regenerated state", () => {
    expect(verifyRegenerationState(passingDb(), passingExpected())).toEqual([]);
  });

  it("names a present *_legacy table", () => {
    const db = passingDb();
    db.tables.push("job_run_records_legacy");
    const failures = verifyRegenerationState(db, passingExpected());
    expect(failures.join(" ")).toMatch(/legacy table\(s\) present: job_run_records_legacy/);
  });

  it("names present legacy trackers", () => {
    const db = passingDb();
    db.tables.push("_migrations", "__drizzle_migrations");
    const failures = verifyRegenerationState(db, passingExpected());
    expect(failures.join(" ")).toMatch(/legacy tracker table\(s\) present: _migrations, __drizzle_migrations/);
  });

  it("names a missing table and an unexpected table", () => {
    const db = passingDb();
    db.tables = db.tables.filter((t) => t !== "platforms");
    db.tables.push("surprise_table");
    const failures = verifyRegenerationState(db, passingExpected());
    expect(failures.join(" ")).toMatch(/missing table\(s\): platforms/);
    expect(failures.join(" ")).toMatch(/unexpected table\(s\): surprise_table/);
  });

  it("names a missing index and an unexpected index", () => {
    const db = passingDb();
    db.indexes.delete("tenants_kind_idx");
    db.indexes.set("surprise_idx", "tenants");
    const failures = verifyRegenerationState(db, passingExpected());
    expect(failures.join(" ")).toMatch(/missing index\(es\): tenants_kind_idx/);
    expect(failures.join(" ")).toMatch(/unexpected index\(es\): surprise_idx/);
  });

  it("names a missing identity index", () => {
    const db = passingDb();
    db.indexes.delete("job_run_records_identity_idx");
    const failures = verifyRegenerationState(db, passingExpected());
    expect(failures.join(" ")).toMatch(/identity index job_run_records_identity_idx is missing/);
  });

  it("names an identity index on the wrong table", () => {
    const db = passingDb();
    db.indexes.set("job_run_records_identity_idx", "job_run_records_legacy");
    const failures = verifyRegenerationState(db, passingExpected());
    expect(failures.join(" ")).toMatch(/identity index .* is on job_run_records_legacy, not on job_run_records/);
  });

  it("names missing and unexpected d1_migrations entries", () => {
    const db = passingDb();
    db.migrations = ["0000_initial_schema.sql", "0002_restore_stock_market_screen.sql"];
    const failures = verifyRegenerationState(db, passingExpected());
    expect(failures.join(" ")).toMatch(/d1_migrations missing: 0001_seeds.sql/);
    expect(failures.join(" ")).toMatch(/d1_migrations has unexpected entries: 0002_restore_stock_market_screen.sql/);
  });

  it("names a missing seed tenant and a seed platform that differs from the master", () => {
    const db = passingDb();
    db.tenants = [];
    db.platforms = [{ id: "supralab", display_name: "SupraLab", created_at: "2026-12-07T00:00:00.000Z" }];
    const failures = verifyRegenerationState(db, passingExpected());
    expect(failures.join(" ")).toMatch(/seed tenant missing: id='iros'/);
    expect(failures.join(" ")).toMatch(/seed platform 'supralab' differs from the master/);
  });
});

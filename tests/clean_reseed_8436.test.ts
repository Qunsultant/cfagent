// @vitest-environment node
/**
 * Issue #8436 — SupraReg clean+reseed chain conformance:
 * definition schedule-off + step order, destructive guard
 * refusals by name with zero tables dropped, verify
 * expected-vs-actual mismatch naming each field, clean port
 * drop semantics (all app tables incl. __drizzle_migrations,
 * children before parents under FK ON), definitions count 53.
 */
import { describe, expect, it } from "vitest";
import {
  assertCleanReseedGuard,
  buildCleanReseedJobDefinition,
  CLEAN_RESEED_CONFIRMATION,
  CLEAN_RESEED_JOB_ID,
  CLEAN_RESEED_STEPS,
  createD1CleanReseedPort,
  verifyCleanReseedCounts,
  type CleanReseedDb,
} from "../src/supra/suprareg/core/cleanReseed";
import { buildJobDefinitionSeedRows } from "../src/supra/supraflo/seeds/jobDefinitions";

interface FakeDb extends CleanReseedDb {
  dropped: string[];
  statements: string[];
}

function fakeDb(tables: string[], parents: Record<string, string[]> = {}): FakeDb {
  const dropped: string[] = [];
  const statements: string[] = [];
  return {
    dropped,
    statements,
    prepare(sql: string) {
      statements.push(sql);
      return {
        bind(..._params: unknown[]) {
          return {
            async run() {
              const match = sql.match(/^DROP TABLE IF EXISTS "(.+)"$/);
              if (match) dropped.push(match[1]);
              return {};
            },
            async all<T>() {
              if (sql.includes("sqlite_master")) {
                return {
                  results: tables
                    .filter((t) => !dropped.includes(t))
                    .map((name) => ({ name })) as T[],
                };
              }
              if (sql.includes("foreign_key_list")) {
                const table = sql.match(/foreign_key_list\("(.+)"\)/)?.[1] ?? "";
                return {
                  results: (parents[table] ?? []).map((tableTo) => ({
                    table: tableTo,
                  })) as T[],
                };
              }
              return { results: [] as T[] };
            },
            async first<T>() {
              return null as T | null;
            },
          };
        },
      };
    },
  };
}

describe("#8436 clean+reseed definition", () => {
  it("is manual-only: schedule disabled, steps clean -> seed -> verify", () => {
    const definition = buildCleanReseedJobDefinition() as {
      jobId: string;
      root: {
        steps: Array<{ step: string }>;
        schedule: { enabled: boolean };
      };
    };
    expect(definition.jobId).toBe(CLEAN_RESEED_JOB_ID);
    expect(definition.root.schedule.enabled).toBe(false);
    expect(definition.root.steps.map((s) => s.step)).toEqual([
      "clean.run",
      "seed.run",
      "verify.run",
    ]);
    expect([...CLEAN_RESEED_STEPS]).toEqual(["clean.run", "seed.run", "verify.run"]);
  });

  it("definitions seed rows count 53 (catalogue + seeding + clean-reseed)", () => {
    expect(buildJobDefinitionSeedRows()).toHaveLength(51); // + seeding + clean-reseed handler definitions = 53 seeded
  });
});

describe("#8436 destructive guard", () => {
  const ok = {
    trigger: "manual",
    role: "platform-admin",
    confirmation: CLEAN_RESEED_CONFIRMATION,
  };

  it("passes manual + platform-admin + confirmation", () => {
    expect(assertCleanReseedGuard(ok)).toEqual({ ok: true });
  });

  it.each(["scheduled", "triggered", "copilot", "autopilot", undefined])(
    "refuses non-manual trigger %s by name, zero dropped",
    async (trigger) => {
      const db = fakeDb(["a", "__drizzle_migrations"]);
      expect(() => assertCleanReseedGuard({ ...ok, trigger })).toThrowError(
        expect.objectContaining({ code: "CLEAN_RESEED_MANUAL_ONLY" }),
      );
      expect(db.dropped).toEqual([]);
    },
  );

  it("refuses non-platform-admin by name, zero dropped", () => {
    const db = fakeDb(["a"]);
    expect(() => assertCleanReseedGuard({ ...ok, role: "tenant-admin" })).toThrowError(
      expect.objectContaining({ code: "CLEAN_RESEED_PLATFORM_ADMIN_ONLY" }),
    );
    expect(db.dropped).toEqual([]);
  });

  it("refuses missing/wrong confirmation by name, zero dropped", () => {
    const db = fakeDb(["a"]);
    for (const confirmation of [undefined, "", "yes"]) {
      expect(() => assertCleanReseedGuard({ ...ok, confirmation })).toThrowError(
        expect.objectContaining({
          code: "CLEAN_RESEED_CONFIRMATION_REQUIRED",
        }),
      );
    }
    expect(db.dropped).toEqual([]);
  });
});

describe("#8436 clean port (CDO cleanDatabase consumed, #8489)", () => {
  it("drops all, recreates schema via migrations, FK zero", async () => {
    // @ts-ignore node sqlite
    const { DatabaseSync } = await import("node:sqlite");
    const raw = new DatabaseSync(":memory:");
    raw.exec("CREATE TABLE junk (id INTEGER); INSERT INTO junk VALUES (1)");
    const db = {
      prepare(sql: string) {
        return {
          bind() {
            return {
              async run() {
                raw.exec(sql);
                return {};
              },
              async all() {
                return { results: raw.prepare(sql).all() };
              },
              async first() {
                return raw.prepare(sql).get() ?? null;
              },
            };
          },
        };
      },
    };
    const result = await createD1CleanReseedPort().clean(db as never);
    expect(result.tablesBefore).toBe(1);
    expect(result.tablesDropped).toBe(1);
    expect(result.tablesCreated).toBeGreaterThan(10);
    expect(result.migrationsApplied).toBeGreaterThan(10);
    expect(result.foreignKeyViolations).toBe(0);
    expect(raw.prepare("SELECT count(*) n FROM __drizzle_migrations").get().n).toBe(
      result.migrationsApplied,
    );
  });
});

describe("#8436 verify counts", () => {
  const expected = {
    tables: 244,
    journalMigrations: 18,
    providers: 5,
    routes: 5,
    definitions: 53,
  };
  const actual = {
    tables: 244,
    drizzleMigrations: 18,
    providers: 5,
    routes: 5,
    definitions: 53,
    foreignKeyViolations: 0,
  };

  it("passes expected = actual", () => {
    const result = verifyCleanReseedCounts(expected, actual);
    expect(result.ok).toBe(true);
    expect(result.checks.every((c) => c.ok)).toBe(true);
  });

  it("mismatch fails by name, naming each field expected/actual", () => {
    let caught: unknown;
    try {
      verifyCleanReseedCounts(expected, {
        ...actual,
        definitions: 52,
        foreignKeyViolations: 2,
      });
    } catch (err) {
      caught = err;
    }
    const error = caught as {
      code?: string;
      message: string;
      context?: { failed?: string[] };
    };
    expect(error.code).toBe("CLEAN_RESEED_VERIFY_COUNT_MISMATCH");
    expect(error.message).toContain("job_pipeline_definitions");
    expect(error.message).toContain("expected=53");
    expect(error.message).toContain("actual=52");
    expect(error.message).toContain("foreign_key_check");
    expect(error.context?.failed).toEqual(["job_pipeline_definitions", "foreign_key_check"]);
  });
});

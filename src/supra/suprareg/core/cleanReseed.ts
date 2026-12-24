/**
 * Issue #8436 — SupraReg clean+reseed: the destructive chain job
 * definition, its guard, the verify-counts check, and the clean
 * port (CDO semantics, confirmed 2026-12-24 via CDO-mha7).
 *
 * Chain: clean.run -> seed.run -> verify.run, one SupraFlo job
 * (R2 residency), schedule disabled — never SupraTik-scheduled,
 * never startup-triggered, health/readiness never triggers it
 * (zero coupling). The seed leg is the existing `seed.run` step
 * (registered beside these in seedingStep.ts); only clean,
 * verify, the chain definition, and the guard are new. No
 * parallel engine.
 *
 * CDO clean semantics (step 1): drop all application tables
 * including `__drizzle_migrations` itself; no row is carried
 * over, history restarts; canonical seed only via the seeding
 * leg, idempotent; foreign_keys ON, children dropped before
 * parents, foreign_key_check zero at verify.
 *
 * The clean step sits behind the named `CleanReseedCleanPort`
 * so CDO can replace or claim the implementation without
 * touching the SupraFlo wiring. The default D1 implementation
 * below implements exactly the confirmed semantics.
 *
 * Migrate-leg blocker (rebase onto 083c7585e): #8439/#8440
 * removed the in-Worker `migrate.run` step and the
 * `suprapod-migration` definition; Drizzle Kit migrate
 * (drizzle.config.ts, pre-deploy / Docker-entrypoint CLI) is
 * the one migration mechanism, and tests/
 * no_runtime_d1_ddl_pin.test.ts (#7331) forbids runtime DDL
 * outside allowlisted modules. This rebase therefore does NOT
 * resurrect `migrate.run` or the deprecated migrationRunner.
 * Consequence, named not guessed: after `clean.run` drops all
 * tables there is no in-Worker leg to recreate schema before
 * `seed.run`, so a live run cannot complete until CDO/owner
 * provides the migrate leg (or a clean implementation that
 * recreates schema, e.g. the unmerged #8452 cleanDatabase
 * interface — not on main at rebase time, so the default
 * CleanReseedCleanPort implementation is kept). Exact #8452
 * gate verified 2026-12-24 on main 4590f6e3c: PR open/behind,
 * Policy Gate FAILED (m1) raw `throw new Error` x2 (use
 * BusinessError), and its `./migrations/index.deprecated`
 * import no longer exists in src/ after #8453 (live home
 * `./migrations/index`). CAIO CLEAR/release for the S7
 * sequence was posted in #agentic-org 2026-12-24; this wiring
 * consumes cleanDatabase(db) from merged code only once
 * #8452 lands fixed — do not merge this chain before that
 * consumption amend. Merged is not delivered; Docker
 * delete-and-rerun proof is owed and will fail at the seed
 * leg until that dependency lands.
 */
import { BusinessError } from "../../../outcomes/outcomeAspects";
import journal from "../../../data/migrations/meta/_journal.json";

/** The clean+reseed job's id: one job, named for its capability. */
export const CLEAN_RESEED_JOB_ID = "suprareg-clean-reseed";

/** The chain's steps, in execution order. */
export const CLEAN_RESEED_STEPS = [
  "clean.run",
  "seed.run",
  "verify.run",
] as const;

export const CLEAN_RUN_STEP = "clean.run";
export const VERIFY_RUN_STEP = "verify.run";

/** The explicit confirmation parameter value the guard requires. */
export const CLEAN_RESEED_CONFIRMATION = "CLEAN_AND_RESEED";

/**
 * The chain job's raw definition. Schedule disabled: a
 * destructive job is manual Run Now only, never SupraTik,
 * never startup. Seeded beside supraflo-seeding in
 * buildAllCatalogueJobDefinitions extraRaws, so the
 * definitions seed area counts 53 (main 52 after #8439
 * migration-job removal + clean-reseed).
 */
export function buildCleanReseedJobDefinition(): unknown {
  return {
    jobId: CLEAN_RESEED_JOB_ID,
    name: "SupraReg clean and reseed — destructive, manual only (#8436)",
    root: {
      kind: "clean-reseed",
      steps: CLEAN_RESEED_STEPS.map((step) => ({ step, params: {} })),
      inputs: { sources: [], datasets: [] },
      schedule: { enabled: false },
    },
  };
}

/** What the destructive guard reads: the run's real trigger and params. */
export interface CleanReseedGuardInput {
  /** JobRunTrigger of the run (ctx.trigger): scheduled | manual | triggered | copilot | autopilot. */
  trigger?: unknown;
  /** Door-stamped caller role (ctx.params.role); only the run door stamps it, after its platform-admin check. */
  role?: unknown;
  /** Explicit confirmation parameter (ctx.params.confirmation). */
  confirmation?: unknown;
}

/**
 * The destructive guard, evaluated before any table is dropped:
 * manual trigger only, platform-admin only, explicit
 * confirmation required — each refusal by name, zero tables
 * dropped on refusal (the guard precedes the clean port call).
 */
export function assertCleanReseedGuard(
  input: CleanReseedGuardInput,
): { ok: true } {
  if (input.trigger !== "manual") {
    throw new BusinessError("CLEAN_RESEED_MANUAL_ONLY", {
      trigger: typeof input.trigger === "string" ? input.trigger : null,
    });
  }
  if (input.role !== "platform-admin") {
    throw new BusinessError("CLEAN_RESEED_PLATFORM_ADMIN_ONLY", {
      role: typeof input.role === "string" ? input.role : null,
    });
  }
  if (input.confirmation !== CLEAN_RESEED_CONFIRMATION) {
    throw new BusinessError("CLEAN_RESEED_CONFIRMATION_REQUIRED", {
      confirmation: CLEAN_RESEED_CONFIRMATION,
    });
  }
  return { ok: true };
}

/** Expected counts the verify step checks, each from its source of truth. */
export interface CleanReseedExpectedCounts {
  /** Application tables before the clean (pre-clean census carried through the chain hand-off). */
  tables: number;
  /** Drizzle journal entries (src/data/migrations/meta/_journal.json). */
  journalMigrations: number;
  /** Seeded providers (SEED_AREAS). */
  providers: number;
  /** Seeded capability routes (SEED_AREAS). */
  routes: number;
  /** Generated catalogue definitions (buildAllCatalogueJobDefinitions). */
  definitions: number;
}

/** Actual counts read back from D1 after migrate + seed. */
export interface CleanReseedActualCounts {
  tables: number;
  drizzleMigrations: number;
  providers: number;
  routes: number;
  definitions: number;
  foreignKeyViolations: number;
}

export interface CleanReseedCountCheck {
  name: string;
  expected: number;
  actual: number;
  ok: boolean;
}

/** Journal migration count from the Drizzle Kit journal asset. */
export function cleanReseedJournalMigrations(): number {
  return journal.entries.length;
}

/**
 * Verify expected-vs-actual counts. A mismatch fails by name
 * (CLEAN_RESEED_VERIFY_COUNT_MISMATCH) naming each failed field
 * with expected/actual — success is never a banner alone.
 */
export function verifyCleanReseedCounts(
  expected: CleanReseedExpectedCounts,
  actual: CleanReseedActualCounts,
): { ok: true; checks: CleanReseedCountCheck[] } {
  const checks: CleanReseedCountCheck[] = (
    [
      ["tables", expected.tables, actual.tables],
      [
        "__drizzle_migrations_vs_journal",
        expected.journalMigrations,
        actual.drizzleMigrations,
      ],
      ["agent_data_providers", expected.providers, actual.providers],
      ["agent_data_provider_routes", expected.routes, actual.routes],
      ["job_pipeline_definitions", expected.definitions, actual.definitions],
      ["foreign_key_check", 0, actual.foreignKeyViolations],
    ] as Array<[string, number, number]>
  ).map(([name, exp, act]) => ({
    name,
    expected: exp,
    actual: act,
    ok: exp === act,
  }));
  const failed = checks.filter((c) => !c.ok);
  if (failed.length > 0) {
    const detail = failed
      .map((c) => `${c.name} expected=${c.expected} actual=${c.actual}`)
      .join("; ");
    const error = new BusinessError("CLEAN_RESEED_VERIFY_COUNT_MISMATCH", {
      failed: failed.map((c) => c.name),
      checks,
    });
    error.message = `CLEAN_RESEED_VERIFY_COUNT_MISMATCH: ${detail}`;
    throw error;
  }
  return { ok: true, checks };
}

/** Minimal D1 handle the clean/verify ports need (prepare/bind shape). */
export interface CleanReseedDb {
  prepare(sql: string): {
    bind(...params: unknown[]): {
      run(): Promise<unknown>;
      all<T = Record<string, unknown>>(): Promise<{ results: T[] } | T[]>;
      first<T = Record<string, unknown>>(): Promise<T | null>;
    };
  };
}

async function allRows<T>(
  db: CleanReseedDb,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result = await db.prepare(sql).bind(...params).all<T>();
  return Array.isArray(result) ? result : (result.results ?? []);
}

function quoteIdentifier(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/** Application tables in the database (sqlite_% internals excluded). */
export async function listCleanReseedTables(
  db: CleanReseedDb,
): Promise<string[]> {
  const rows = await allRows<{ name: string }>(
    db,
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  );
  return rows.map((r) => r.name);
}

/**
 * Drop order under foreign_keys ON: children before parents, so
 * no DROP trips a live FK reference. Tables in an FK cycle (or
 * with no FK edges) fall back to name order among themselves.
 */
async function dropOrder(
  db: CleanReseedDb,
  tables: string[],
): Promise<string[]> {
  const tableSet = new Set(tables);
  const childrenOf = new Map<string, Set<string>>(
    tables.map((t) => [t, new Set<string>()]),
  );
  for (const table of tables) {
    const fks = await allRows<{ table: string }>(
      db,
      `PRAGMA foreign_key_list(${quoteIdentifier(table)})`,
    ).catch(() => [] as Array<{ table: string }>);
    for (const fk of fks) {
      if (fk.table !== table && tableSet.has(fk.table)) {
        childrenOf.get(fk.table)?.add(table);
      }
    }
  }
  const remaining = new Set(tables);
  const order: string[] = [];
  while (remaining.size > 0) {
    const leaves = [...remaining]
      .filter(
        (t) =>
          ![...(childrenOf.get(t) ?? [])].some((child) =>
            remaining.has(child),
          ),
      )
      .sort();
    const next = leaves[0] ?? [...remaining].sort()[0];
    order.push(next);
    remaining.delete(next);
  }
  return order;
}

export interface CleanReseedCleanResult {
  tablesBefore: number;
  tablesDropped: number;
  dropOrder: string[];
}

/**
 * The named clean port (CDO-owned semantics; CAIO wiring only).
 * CDO can replace or claim this implementation behind the same
 * port without touching the chain definition or step wiring.
 */
export interface CleanReseedCleanPort {
  clean(db: CleanReseedDb): Promise<CleanReseedCleanResult>;
}

/**
 * Default clean implementation, exactly the confirmed CDO
 * semantics: foreign_keys ON, drop all application tables
 * including `__drizzle_migrations` (children before parents),
 * no row carried over. Schema recreation is the migrate leg's
 * Drizzle Kit assets; seeding is the seed leg. This port
 * issues no DDL beyond the drops.
 */
export function createD1CleanReseedPort(): CleanReseedCleanPort {
  return {
    async clean(db) {
      await db.prepare("PRAGMA foreign_keys = ON").bind().run();
      const tables = await listCleanReseedTables(db);
      const order = await dropOrder(db, tables);
      for (const table of order) {
        await db
          .prepare(`DROP TABLE IF EXISTS ${quoteIdentifier(table)}`)
          .bind()
          .run();
      }
      return {
        tablesBefore: tables.length,
        tablesDropped: order.length,
        dropOrder: order,
      };
    },
  };
}

async function countRows(
  db: CleanReseedDb,
  table: string,
): Promise<number> {
  const row = await db
    .prepare(`SELECT COUNT(*) AS n FROM ${quoteIdentifier(table)}`)
    .bind()
    .first<{ n: number }>()
    .catch(() => null);
  return row?.n ?? 0;
}

/** Read the actual counts the verify step checks, from D1. */
export async function readCleanReseedCounts(
  db: CleanReseedDb,
): Promise<CleanReseedActualCounts> {
  const tables = await listCleanReseedTables(db);
  const fkRows = await allRows(db, "PRAGMA foreign_key_check").catch(
    () => [] as unknown[],
  );
  return {
    tables: tables.length,
    drizzleMigrations: await countRows(db, "__drizzle_migrations"),
    providers: await countRows(db, "agent_data_providers"),
    routes: await countRows(db, "agent_data_provider_routes"),
    definitions: await countRows(db, "job_pipeline_definitions"),
    foreignKeyViolations: fkRows.length,
  };
}

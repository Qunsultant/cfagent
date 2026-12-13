// @vitest-environment node
/**
 * #4282 P5 — transactionAspect as first production consumer.
 *
 * The recreate is the aspect's first production consumer, and this
 * suite PROVES it under the recreate's failure modes — it does not
 * merely call it. The D1 leg commits in chunked batches (#7284):
 * at most MIGRATION_BATCH_CHUNK_SIZE statements per batch() call
 * (the aspect's D1 primitive), each chunk its own atomic batch, run
 * sequentially; a failure in one chunk discards that chunk's batch
 * — earlier chunks stay executed and the report says so, later
 * chunks are skipped, and a re-run re-selects the missing steps
 * (selection is diff-based). A re-create sequence (rename, rebuild
 * creation, copy-from-legacy seed, legacy drop) is never split
 * across chunks, because a seed is re-selected only when its
 * table's creation is selected. The DO leg cannot use the aspect at
 * all: the DO backend refuses async work and the executor is async,
 * so the DO leg stops at the first failure with an honest partial
 * report and claims no atomicity; a failed run is re-run safely
 * because selection is diff-based.
 *
 * The doubles are the #2288 idiom (MockD1Database with batchCalls;
 * MockDoStorage with transactionSync), copied here so this suite
 * stands alone against the recreate's own steps. Fidelity caveat
 * (same as #2288): these pins prove the aspect and the runner USE
 * the primitives correctly; they cannot detect the real D1/DO
 * facades deviating from the doubles' contract — that residual
 * proof runs only under workerd (#2348). The control block proves
 * the rollback pins would go RED against a lying primitive.
 */
import { describe, it, expect } from "vitest";
import { DatabaseSync } from "node:sqlite";
import {
  withTransaction,
  doSqlTransactionBackend,
  type TransactionOutcome,
} from "../src/aspects/transactionAspect";
import {
  DataFoundationCode,
  DataFoundationError,
} from "../src/aspects/errorCodes";
import {
  buildCombinedCatalogue,
  chunkD1LegSteps,
  d1SchemaProbe,
  executeD1Leg,
  executeDoLeg,
  expectedModelForLeg,
  introspectSchema,
  planForLeg,
  resolveRecreatePlan,
  selectSteps,
  verifyRecreate,
  type RecreateStep,
} from "../src/data/schemaComponent/recreateRunner.deprecated";
import { emptySchemaModel } from "../src/data/schemaComponent/equalityHarness";

const REBUILD_CREATE_CODE = "schema.d1.agent_price_catalogue.create_table";
const LEGACY_SEED_CODE = "seed.d1.job_pipeline_definition_versions.seed_3";
const GENERATION_INDEX_CODE =
  "schema.d1.mas_reports.create_unique_index_idx_mas_reports_generation";

/* ------------------------------------------------------------------ */
/* Doubles (the #2288 idiom)                                           */
/* ------------------------------------------------------------------ */

/** D1 double over node:sqlite, in the data_foundation_slice0 shape. */
class MockD1Database {
  readonly sqlite = new DatabaseSync(":memory:");
  batchCalls = 0;
  /** Fail this 1-based batch() call (0 = never): the batch-time failure double. */
  failBatchCall = 0;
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
        };
      },
    };
  }
  async batch(statements: any[]) {
    this.batchCalls += 1;
    if (this.failBatchCall !== 0 && this.batchCalls === this.failBatchCall) {
      throw new Error("test double: the D1 batch failed");
    }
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

/** Sabotaged D1 primitive for the control block: no transaction at all. */
class LyingD1Database extends MockD1Database {
  override async batch(statements: any[]) {
    this.batchCalls += 1;
    const results: any[] = [];
    for (const stmt of statements) {
      results.push(await stmt.run());
    }
    return results;
  }
}

/** DO storage double over node:sqlite (the #2288 shape). */
class MockDoStorage {
  readonly sqlite = new DatabaseSync(":memory:");
  readonly sql = {
    exec: (query: string, ...params: unknown[]) => this.execSql(query, params),
  };

  private execSql(query: string, params: unknown[]) {
    const stmt = this.sqlite.prepare(query);
    if (/^\s*SELECT/i.test(query)) {
      const rows = stmt.all(...(params as any[]));
      return { toArray: () => rows, rowsRead: rows.length, rowsWritten: 0 };
    }
    const info = stmt.run(...(params as any[]));
    return { toArray: () => [], rowsRead: 0, rowsWritten: info.changes };
  }

  transactionSync<T>(closure: () => T): T {
    this.sqlite.exec("BEGIN");
    try {
      const result = closure();
      this.sqlite.exec("COMMIT");
      return result;
    } catch (err) {
      this.sqlite.exec("ROLLBACK");
      throw err;
    }
  }
}

function outcomeRecorder() {
  const outcomes: TransactionOutcome[] = [];
  return {
    outcomes,
    emit: (o: TransactionOutcome) => outcomes.push(o),
  };
}

function stepByCode(plan: ReturnType<typeof resolveRecreatePlan>, code: string): RecreateStep {
  const step = plan.steps.find((s) => s.code === code);
  if (!step) throw new Error(`test setup: no step with code ${code}`);
  return step;
}

/** The D1 leg's selected steps on a fresh store, in plan order. */
function freshD1Steps(): RecreateStep[] {
  const plan = resolveRecreatePlan();
  const legPlan = planForLeg(plan, "d1");
  const selected = selectSteps(legPlan, emptySchemaModel(), []);
  return [...selected.schema, ...selected.seeds].sort(
    (a, b) => a.order - b.order,
  );
}

/** The framework-owned tables the D1 leg's indexes attach to. */
function createFrameworkStubs(d1: MockD1Database): void {
  d1.sqlite.exec(
    `CREATE TABLE cf_agents_jobs (time TEXT, exclusive TEXT, singleflight TEXT, running TEXT, execution_started_at TEXT, hung_timeout_seconds TEXT)`,
  );
}

function tableExists(d1: MockD1Database, table: string): boolean {
  return (
    d1.sqlite
      .prepare(
        `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`,
      )
      .get(table) !== undefined
  );
}

/* ------------------------------------------------------------------ */
/* D1 leg — chunked batches, per-chunk atomicity (#7284)              */
/* ------------------------------------------------------------------ */

describe("#4383 proof — D1 leg commits in chunked batches", () => {
  it("commits the whole fresh D1 leg in chunks of at most 50, TX_COMMITTED per chunk", async () => {
    const d1 = new MockD1Database();
    createFrameworkStubs(d1);
    const rec = outcomeRecorder();
    const steps = freshD1Steps();
    const chunks = chunkD1LegSteps(steps);
    const report = await executeD1Leg(d1 as any, buildCombinedCatalogue(), steps, {
      emit: rec.emit,
    });
    expect(report.outcome).toBe("succeeded");
    expect(report.selected).toHaveLength(steps.length);
    expect(report.executed).toEqual(report.selected);
    expect(report.failed).toEqual([]);
    expect(report.rolledBack).toEqual([]);
    // 656 steps in chunks of at most 50: 14 batches, one per chunk.
    // #7424 adds the watchdog markers (2 tables): 647 → 649;
    // #6118 S4 adds the three join tables + three reverse indexes: 649 → 655;
    // #7558 adds migration 0012 (catalog kind equity rename, one step): 655 → 656.
    // (#7353 adds the 0002 seed restore, one step: 522 → 523;
    // #7380 adds migration 0116: iaaa_mail_suppressions, one step: 523 → 524;
    // #7375 adds 2 seed rows to 0001_seeds.sql (platforms supralab, tenants iros) and #7320 slice 2 adds migration 0003: schedule_tick_history, 1 table + 1 index: 524 → 528;
    // #7381 adds migration 0117: iaaa_privacy_preferences, one step: 528 → 529;
    // #7146 (one fix) adds migration 0004 (spine default parents: 2 seed rows): 529 → 531;
    // #7481 adds migration 0005: agent_schedule_loop_settings, one step: 531 → 532.
    // #6117 (S3 key atomization) removes 4 D1 index statements (the 2 subsumed UNIQUE indexes + the 2 redundant indexes): 532 → 528.
    // #7146 (seed fix) adds migration 0007 (52 job-definition rows + 52 version rows): 528 → 632.
    // #7402 S3 adds migration 0008 (broker ALTER entry, one step): 632 → 633;
    // #7424 adds migration 0010: watchdog markers, 2 tables: 647 → 649;
    // #6118 S4 adds migration 0011: join tables + reverse indexes: 651 → 657 (#7523 base 651).)
    expect(chunks.length).toBe(14);
    expect(chunks.every((c) => c.length <= 50)).toBe(true);
    expect(d1.batchCalls).toBe(chunks.length);
    expect(rec.outcomes.map((o) => o.code)).toEqual(
      Array(chunks.length).fill(DataFoundationCode.TX_COMMITTED),
    );
    // The leg's tables actually landed (including migration 0114 D1 tables + 0115 mas_reports).
    expect(tableExists(d1, "agent_price_catalogue")).toBe(true);
    expect(tableExists(d1, "mas_reports")).toBe(true);
    expect(tableExists(d1, "mas_transactions")).toBe(true);
    expect(tableExists(d1, "mas_messages")).toBe(true);
  });

  it("never splits a synthetic re-create sequence across chunks", async () => {
    const baseSteps = freshD1Steps().slice(0, 60);
    const renameStep: RecreateStep = {
      leg: "d1",
      code: "schema.d1.synthetic_tbl.alter_table_rename_to_synthetic_tbl_legacy",
      table: "synthetic_tbl",
      order: 1000,
      entry: {
        code: "schema.d1.synthetic_tbl.alter_table_rename_to_synthetic_tbl_legacy",
        plane: "d1",
        table: "synthetic_tbl",
        statement: "ALTER TABLE synthetic_tbl RENAME TO synthetic_tbl_legacy",
        kind: "schema",
        form: "literal",
      },
    };
    const rebuildStep: RecreateStep = {
      leg: "d1",
      code: "schema.d1.synthetic_tbl.create_table",
      table: "synthetic_tbl",
      order: 1001,
      entry: {
        code: "schema.d1.synthetic_tbl.create_table",
        plane: "d1",
        table: "synthetic_tbl",
        statement: "CREATE TABLE synthetic_tbl (id TEXT PRIMARY KEY)",
        kind: "schema",
        form: "literal",
      },
    };
    const seedStep: RecreateStep = {
      leg: "d1",
      code: "seed.d1.synthetic_tbl.insert_from_legacy",
      table: "synthetic_tbl",
      order: 1002,
      entry: {
        code: "seed.d1.synthetic_tbl.insert_from_legacy",
        plane: "d1",
        table: "synthetic_tbl",
        statement: "INSERT INTO synthetic_tbl SELECT id FROM synthetic_tbl_legacy",
        kind: "seed",
        form: "literal",
      },
    };
    const dropStep: RecreateStep = {
      leg: "d1",
      code: "schema.d1.synthetic_tbl_legacy.drop_table",
      table: "synthetic_tbl_legacy",
      order: 1003,
      entry: {
        code: "schema.d1.synthetic_tbl_legacy.drop_table",
        plane: "d1",
        table: "synthetic_tbl_legacy",
        statement: "DROP TABLE synthetic_tbl_legacy",
        kind: "schema",
        form: "literal",
      },
    };
    const synthetic = [
      ...baseSteps.slice(0, 48),
      renameStep,
      rebuildStep,
      seedStep,
      dropStep,
      ...baseSteps.slice(48),
    ];
    const chunks = chunkD1LegSteps(synthetic);
    expect(chunks[0]).toHaveLength(48);
    expect(chunks[1].slice(0, 4)).toEqual([renameStep, rebuildStep, seedStep, dropStep]);
  });

  it("moves a chunk boundary back to a synthetic sequence start instead of splitting it", async () => {
    const steps = freshD1Steps();
    const seq = steps.slice(0, 4).map((s, idx) =>
      idx === 0
        ? {
            ...s,
            entry: {
              ...s.entry,
              statement: "ALTER TABLE synthetic_tbl RENAME TO synthetic_tbl_legacy",
            },
          }
        : idx === 3
          ? {
              ...s,
              table: "synthetic_tbl_legacy",
              entry: {
                ...s.entry,
                statement: "DROP TABLE synthetic_tbl_legacy",
              },
            }
          : s,
    );
    const rest = steps.slice(4);
    const synthetic = [...rest.slice(0, 48), ...seq, ...rest.slice(48)];
    expect(synthetic).toHaveLength(steps.length);
    const chunks = chunkD1LegSteps(synthetic);
    expect(chunks[0]).toHaveLength(48);
    expect(chunks[1].slice(0, 4)).toEqual(seq);
    expect(chunks.every((c) => c.length <= 50)).toBe(true);
  });

  it("a mid-leg batch failure attributes to its chunk: earlier chunks stay, later chunks skip", async () => {
    const d1 = new MockD1Database();
    createFrameworkStubs(d1);
    // The second batch call fails at batch time: chunk 1 commits,
    // chunk 2 is discarded whole, chunks 3+ never run.
    d1.failBatchCall = 2;
    const rec = outcomeRecorder();
    const steps = freshD1Steps();
    const chunks = chunkD1LegSteps(steps);
    const report = await executeD1Leg(d1 as any, buildCombinedCatalogue(), steps, {
      emit: rec.emit,
    });
    expect(report.outcome).toBe("failed");
    expect(report.executed).toEqual(chunks[0].map((s) => s.code));
    expect(report.failed).toHaveLength(1);
    expect(report.failed[0].code).toBe("schema.recreate.d1");
    expect(report.failed[0].error).toContain("chunk 2 of 14");
    expect(report.failed[0].error).toContain("steps 51-100 of 664");
    expect(report.rolledBack).toEqual(chunks[1].map((s) => s.code));
    expect(report.skipped).toEqual(
      chunks
        .slice(2)
        .flat()
        .map((s) => s.code),
    );
    expect(d1.batchCalls).toBe(2);
    expect(rec.outcomes.map((o) => o.code)).toEqual([
      DataFoundationCode.TX_COMMITTED,
      DataFoundationCode.TX_ROLLED_BACK,
    ]);
    // Chunk 1's tables landed; chunk 2's did not.
    expect(tableExists(d1, chunks[0][0].table)).toBe(true);
    expect(tableExists(d1, chunks[1][0].table)).toBe(false);
  });

  it("a partial leg is re-runnable through re-selection: applied steps are not re-selected", async () => {
    const d1 = new MockD1Database();
    createFrameworkStubs(d1);
    d1.failBatchCall = 2;
    const plan = resolveRecreatePlan();
    const steps = freshD1Steps();
    const chunks = chunkD1LegSteps(steps);
    const failed = await executeD1Leg(
      d1 as any,
      buildCombinedCatalogue(),
      steps,
    );
    expect(failed.outcome).toBe("failed");
    expect(failed.executed).toHaveLength(chunks[0].length);
    expect(d1.batchCalls).toBe(2);
    // Re-select against the partially applied store: chunk 1's steps
    // are gone from the selection, chunk 2's are back (rolled back),
    // later chunks are untouched.
    const actual = await introspectSchema(d1SchemaProbe(d1 as any));
    const legPlan = planForLeg(plan, "d1");
    const reselected = selectSteps(legPlan, actual, []);
    const ordered = [...reselected.schema, ...reselected.seeds].sort(
      (a, b) => a.order - b.order,
    );
    const chunk1Codes = new Set(chunks[0].map((s) => s.code));
    expect(ordered.some((s) => chunk1Codes.has(s.code))).toBe(false);
    // Chunk 2 was rolled back whole, so every one of its steps is
    // back in the selection.
    const chunk2Codes = new Set(chunks[1].map((s) => s.code));
    expect(ordered.filter((s) => chunk2Codes.has(s.code))).toHaveLength(
      chunks[1].length,
    );
    // The selection is strictly smaller than the fresh leg: the
    // applied creations are gone, and so are the column-adds their
    // creations already provide.
    expect(ordered.length).toBeLessThan(steps.length);
    // The re-run (healthy batches now) succeeds and completes the leg.
    d1.failBatchCall = 0;
    const retried = await executeD1Leg(
      d1 as any,
      buildCombinedCatalogue(),
      ordered,
    );
    expect(retried.outcome).toBe("succeeded");
    expect(retried.executed).toHaveLength(ordered.length);
    expect(tableExists(d1, "agent_price_catalogue")).toBe(true);
    // The leg is now complete: a fresh verification passes.
    const after = await introspectSchema(d1SchemaProbe(d1 as any));
    expect(verifyRecreate(expectedModelForLeg(plan, "d1"), after).ok).toBe(
      true,
    );
  });

  it("a mid-DDL throw discards the whole batch: the batch runs and fails whole, nothing lands, TX_ROLLED_BACK", async () => {
    const d1 = new MockD1Database();
    createFrameworkStubs(d1);
    // Pre-create mas_reports without user_login so creating
    // idx_mas_reports_generation fails in SQLite at batch time.
    d1.sqlite.exec(`CREATE TABLE mas_reports (id TEXT PRIMARY KEY)`);
    const plan = resolveRecreatePlan();
    const first = stepByCode(
      plan,
      "schema.d1.agent_referral_rules.create_table",
    );
    const failing = stepByCode(plan, GENERATION_INDEX_CODE);
    const rec = outcomeRecorder();
    const report = await executeD1Leg(
      d1 as any,
      buildCombinedCatalogue(),
      [first, failing],
      { emit: rec.emit },
    );
    expect(report.outcome).toBe("failed");
    expect(report.executed).toEqual([]);
    expect(report.failed).toHaveLength(1);
    expect(report.failed[0].code).toBe("schema.recreate.d1");
    expect(report.failed[0].error).toContain("no such column");
    expect(report.rolledBack).toEqual([first.code, failing.code]);
    expect(report.skipped).toEqual([]);
    expect(d1.batchCalls).toBe(1);
    expect(rec.outcomes.map((o) => o.code)).toEqual([
      DataFoundationCode.TX_ROLLED_BACK,
    ]);
    // The buffered creation never landed — the batch failed whole,
    // not partially.
    expect(tableExists(d1, "agent_referral_rules")).toBe(false);
  });

  it("a mid-seed failure after DDL discards the DDL too: the whole batch fails, TX_ROLLED_BACK", async () => {
    const d1 = new MockD1Database();
    createFrameworkStubs(d1);
    // The target table exists, but the source table job_pipeline_definitions
    // does not — so the backfill seed fails at its SELECT, after the DDL step
    // was buffered.
    d1.sqlite.exec(
      `CREATE TABLE job_pipeline_definition_versions (id TEXT PRIMARY KEY, job_id TEXT NOT NULL, version INTEGER NOT NULL, definition_json TEXT NOT NULL, updated_at TEXT NOT NULL)`,
    );
    const plan = resolveRecreatePlan();
    const ddl = stepByCode(
      plan,
      "schema.d1.agent_referral_rules.create_table",
    );
    const seed = stepByCode(plan, LEGACY_SEED_CODE);
    const rec = outcomeRecorder();
    const report = await executeD1Leg(d1 as any, buildCombinedCatalogue(), [ddl, seed], {
      emit: rec.emit,
    });
    expect(report.outcome).toBe("failed");
    expect(report.executed).toEqual([]);
    expect(report.failed).toHaveLength(1);
    expect(report.failed[0].code).toBe("schema.recreate.d1");
    expect(report.failed[0].error).toContain("no such table");
    expect(report.rolledBack).toEqual([ddl.code, seed.code]);
    expect(report.skipped).toEqual([]);
    expect(d1.batchCalls).toBe(1);
    expect(rec.outcomes.map((o) => o.code)).toEqual([
      DataFoundationCode.TX_ROLLED_BACK,
    ]);
    expect(tableExists(d1, "agent_referral_rules")).toBe(false);
  });

  it("a failed leg is re-runnable: the same steps succeed once the store is repaired", async () => {
    const d1 = new MockD1Database();
    createFrameworkStubs(d1);
    const plan = resolveRecreatePlan();
    const ddl = stepByCode(
      plan,
      "schema.d1.agent_referral_rules.create_table",
    );
    const seed = stepByCode(plan, LEGACY_SEED_CODE);
    const failed = await executeD1Leg(
      d1 as any,
      buildCombinedCatalogue(),
      [ddl, seed],
    );
    expect(failed.outcome).toBe("failed");
    expect(d1.batchCalls).toBe(1); // the failed batch ran once
    // Repair: the source table now exists with a row to backfill, and
    // the target table exists — so the seed can run.
    d1.sqlite.exec(
      `CREATE TABLE job_pipeline_definition_versions (id TEXT PRIMARY KEY, job_id TEXT NOT NULL, version INTEGER NOT NULL, definition_json TEXT NOT NULL, updated_at TEXT NOT NULL)`,
    );
    d1.sqlite.exec(
      `CREATE TABLE job_pipeline_definitions (job_id TEXT PRIMARY KEY, name TEXT NOT NULL, definition_json TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL)`,
    );
    d1.sqlite.exec(
      `INSERT INTO job_pipeline_definitions VALUES ('job-1', 'Test', '{}', 1, '2026-11-20T00:00:00.000Z')`,
    );
    const retried = await executeD1Leg(
      d1 as any,
      buildCombinedCatalogue(),
      [ddl, seed],
    );
    expect(retried.outcome).toBe("succeeded");
    expect(d1.batchCalls).toBe(2); // one failed batch, one successful
    expect(tableExists(d1, "agent_referral_rules")).toBe(true);
    expect(
      d1.sqlite
        .prepare(`SELECT COUNT(*) AS n FROM job_pipeline_definition_versions`)
        .get() as { n: number },
    ).toMatchObject({ n: 1 });
  });
});

/* ------------------------------------------------------------------ */
/* DO leg — no aspect, honest partial report                           */
/* ------------------------------------------------------------------ */

describe("#4383 proof — DO leg refuses the aspect and reports partial honestly", () => {
  it("an async executor inside doSqlTransactionBackend is refused with TX_CANNOT_HONOUR", async () => {
    const storage = new MockDoStorage();
    const backend = doSqlTransactionBackend(storage as any);
    // The recreate's executor is async (withAspects is async), so
    // the DO backend refuses it — this is the documented limit,
    // not a defect: the DO leg never claims atomicity.
    await expect(
      withTransaction(
        backend,
        { operationName: "schema.recreate.do" },
        async (unit) => {
          unit.exec("CREATE TABLE proof_items (id TEXT PRIMARY KEY)");
          await Promise.resolve();
        },
      ),
    ).rejects.toMatchObject({
      code: DataFoundationCode.TX_CANNOT_HONOUR,
    });
    expect(
      storage.sqlite
        .prepare(
          `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'proof_items'`,
        )
        .get(),
    ).toBeUndefined();
  });

  it("a mid-leg DO failure leaves an honest partial report — earlier steps stay, later steps never run", async () => {
    const sqlite = new DatabaseSync(":memory:");
    const executor = {
      exec: (sql: string) => {
        sqlite.exec(sql);
      },
    };
    const plan = resolveRecreatePlan();
    // A creation that succeeds, then an index creation whose table
    // was never created — a genuine DO failure mode.
    // #7298 moved mas_data_captures + generation index to D1; exercise
    // executeDoLeg directly with those two steps to pin its non-TX partial report.
    const create = stepByCode(
      plan,
      "schema.d1.mas_data_captures.create_table",
    );
    const failingIndex = stepByCode(plan, GENERATION_INDEX_CODE);
    const report = await executeDoLeg(executor, buildCombinedCatalogue(), [
      create,
      failingIndex,
    ]);
    expect(report.outcome).toBe("failed");
    expect(report.executed).toEqual([create.code]);
    expect(report.failed).toHaveLength(1);
    expect(report.failed[0].code).toBe(GENERATION_INDEX_CODE);
    expect(report.skipped).toEqual([]);
    expect(report.rolledBack).toEqual([]);
    // No rollback is claimed or performed: the successful creation
    // stays, and the report says so. A re-run is safe because
    // selection is diff-based (the creation is no longer selected).
    expect(
      sqlite
        .prepare(
          `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'mas_data_captures'`,
        )
        .get(),
    ).toBeDefined();
  });
});

/* ------------------------------------------------------------------ */
/* Control — the rollback pins detect a lying primitive                */
/* ------------------------------------------------------------------ */

describe("#4383 proof — control: the D1 rollback pins go red against a lying batch", () => {
  it("a batch that applies without a transaction leaves the buffered DDL in place", async () => {
    const d1 = new LyingD1Database();
    createFrameworkStubs(d1);
    d1.sqlite.exec(`CREATE TABLE mas_reports (id TEXT PRIMARY KEY)`);
    const plan = resolveRecreatePlan();
    const first = stepByCode(
      plan,
      "schema.d1.agent_referral_rules.create_table",
    );
    const failing = stepByCode(plan, GENERATION_INDEX_CODE);
    const report = await executeD1Leg(
      d1 as any,
      buildCombinedCatalogue(),
      [first, failing],
    );
    expect(report.outcome).toBe("failed");
    // Against the honest batch this table does not exist (the pin
    // above). Against the lying one the buffered creation survives
    // — which is exactly what makes the real rollback pin a proof
    // and not a tautology.
    expect(tableExists(d1, "agent_referral_rules")).toBe(true);
  });

  it("the cannot-honour error is a typed catalog error, never a bare string", () => {
    const err = new DataFoundationError(DataFoundationCode.TX_CANNOT_HONOUR);
    expect(err.code).toBe("DATA_TX_CANNOT_HONOUR");
    expect(err.toJSON().code).toBe("DATA_TX_CANNOT_HONOUR");
  });
});

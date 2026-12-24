/**
 * Issue #6892 — the D1 adapter for the four research stores
 * (`research_settings`, `research_task_store`, `research_runs`,
 * `research_evaluations`). The async twin of the
 * DO-SQLite ports (`researchStorePorts.ts`): same methods, same
 * projections, same orders — but the rows live in D1, so workflow
 * residency can read and write them with no DO sql handle. The DO
 * tables are frozen and unread; new rows write here natively. The
 * tables ship in the generated Drizzle SQL (`0000_initial_schema`,
 * #7279) — there is no per-feature migration anymore. The
 * ONLY module (with its in-memory test double, if any) that may
 * import drizzle-orm for the research rows, and the only module
 * that knows their column names.
 */
import { asc, desc, eq, like } from "drizzle-orm";
import { createDrizzleD1Db } from "./d1QueryLogger";
import {
  researchEvaluations,
  researchRuns,
  researchSettings,
  researchTaskStore,
} from "./drizzleSchema";
import type {
  ResearchEvaluationInsert,
  ResearchRunInsert,
  ResearchRunRef,
} from "./researchStorePorts";
import type {
  ResearchEvaluationPortAsync,
  ResearchRunPortAsync,
  ResearchSettingsPortAsync,
  ResearchStorePortsAsync,
  ResearchTaskStorePortAsync,
} from "./researchStoreD1Ports";

export type D1ResearchStoreDb = ReturnType<typeof createD1ResearchStoreDb>;

export function createD1ResearchStoreDb(d1: unknown) {
  return createDrizzleD1Db(d1 as never, {
    schema: {
      researchSettings,
      researchTaskStore,
      researchRuns,
      researchEvaluations,
    },
  });
}

/**
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by drizzle-kit migrate (drizzle.config.ts) (D1 DDL runs pre-deploy only). Do not call from new code.
 * Legacy no-op schema hook; superseded by drizzle-kit migrate (drizzle.config.ts).
 * @deprecated (#7331) Superseded by `drizzle-kit migrate (drizzle.config.ts)` (pre-deployment D1 DDL only).
 */
export async function ensureResearchStoreSchema(
  db: D1ResearchStoreDb,
): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

type EnsureFn = () => Promise<number[]>;

function nowIso(): string {
  return new Date().toISOString();
}

/** The async D1 implementation of the research-settings KV port. */
class D1ResearchSettingsStore implements ResearchSettingsPortAsync {
  constructor(
    readonly db: D1ResearchStoreDb,
    private readonly ensure: EnsureFn,
  ) {}

  async ensureSchema(): Promise<void> {
    await this.ensure();
  }

  async get(key: string): Promise<string | null> {
    try {
      await this.ensure();
      const rows = await this.db
        .select()
        .from(researchSettings)
        .where(eq(researchSettings.key, key))
        .limit(1);
      return rows.length === 0 ? null : rows[0].value;
    } catch {
      // FAIL-SOFT: absent OR any storage error reads as null.
      return null;
    }
  }

  async set(key: string, value: string): Promise<void> {
    await this.ensure();
    await this.db
      .delete(researchSettings)
      .where(eq(researchSettings.key, key));
    await this.db.insert(researchSettings).values({
      key,
      value,
      updatedAt: nowIso(),
    });
  }
}

/** The async D1 implementation of the research task-store KV port. */
class D1ResearchTaskStore implements ResearchTaskStorePortAsync {
  constructor(
    readonly db: D1ResearchStoreDb,
    private readonly ensure: EnsureFn,
  ) {}

  async ensureSchema(): Promise<void> {
    await this.ensure();
  }

  async get(key: string): Promise<string | null> {
    try {
      await this.ensure();
      const rows = await this.db
        .select()
        .from(researchTaskStore)
        .where(eq(researchTaskStore.key, key))
        .limit(1);
      return rows.length === 0 ? null : rows[0].value;
    } catch {
      // FAIL-SOFT: absent OR any storage error reads as null.
      return null;
    }
  }

  async set(key: string, value: string): Promise<void> {
    await this.ensure();
    await this.db
      .delete(researchTaskStore)
      .where(eq(researchTaskStore.key, key));
    await this.db.insert(researchTaskStore).values({
      key,
      value,
      updatedAt: nowIso(),
    });
  }

  async delete(key: string): Promise<void> {
    await this.ensure();
    await this.db
      .delete(researchTaskStore)
      .where(eq(researchTaskStore.key, key));
  }

  async list(prefix: string): Promise<Array<{ key: string; value: string }>> {
    try {
      await this.ensure();
      const rows = await this.db
        .select()
        .from(researchTaskStore)
        .where(like(researchTaskStore.key, `${prefix}%`));
      return rows.map((r) => ({ key: r.key, value: r.value }));
    } catch {
      // FAIL-SOFT: any storage error reads as [].
      return [];
    }
  }
}

/** The async D1 implementation of the research-runs port. */
class D1ResearchRunStore implements ResearchRunPortAsync {
  constructor(
    readonly db: D1ResearchStoreDb,
    private readonly ensure: EnsureFn,
  ) {}

  async ensureSchema(): Promise<void> {
    await this.ensure();
  }

  async replaceRun(record: ResearchRunInsert): Promise<void> {
    await this.ensure();
    await this.db
      .delete(researchRuns)
      .where(eq(researchRuns.runId, record.runId));
    await this.db.insert(researchRuns).values({
      runId: record.runId,
      trigger: record.trigger,
      userLogin: record.userLogin,
      createdAt: record.createdAt,
      rulesVersion: record.rulesVersion,
      status: record.status,
      ideasCount: record.ideasCount,
      reportJson: record.reportJson,
    });
  }

  async listReportJsonValues(): Promise<unknown[]> {
    await this.ensure();
    const rows = await this.db
      .select({ reportJson: researchRuns.reportJson })
      .from(researchRuns)
      .orderBy(desc(researchRuns.createdAt));
    return rows.map((r) => r.reportJson);
  }

  async listReportJsonValuesForUser(
    userLogin: string,
    limit: number,
  ): Promise<unknown[]> {
    await this.ensure();
    const rows = await this.db
      .select({ reportJson: researchRuns.reportJson })
      .from(researchRuns)
      .where(eq(researchRuns.userLogin, userLogin))
      .orderBy(desc(researchRuns.createdAt))
      .limit(limit);
    return rows.map((r) => r.reportJson);
  }

  async getReportJsonValue(runId: string): Promise<unknown> {
    await this.ensure();
    const rows = await this.db
      .select({ reportJson: researchRuns.reportJson })
      .from(researchRuns)
      .where(eq(researchRuns.runId, runId))
      .limit(1);
    return rows.length === 0 ? undefined : rows[0].reportJson;
  }

  async listRunRefs(): Promise<ResearchRunRef[]> {
    await this.ensure();
    const rows = await this.db
      .select({
        runId: researchRuns.runId,
        createdAt: researchRuns.createdAt,
      })
      .from(researchRuns);
    return rows.map((r) => ({ runId: r.runId, createdAt: r.createdAt }));
  }
}

/** The async D1 implementation of the research-evaluations port. */
class D1ResearchEvaluationStore implements ResearchEvaluationPortAsync {
  constructor(
    readonly db: D1ResearchStoreDb,
    private readonly ensure: EnsureFn,
  ) {}

  async ensureSchema(): Promise<void> {
    await this.ensure();
  }

  async insertEvaluation(record: ResearchEvaluationInsert): Promise<void> {
    await this.ensure();
    // Insert-or-throw (ADR D-E.1): a duplicate id surfaces the
    // storage error, never overwrites.
    await this.db.insert(researchEvaluations).values({
      id: record.id,
      runId: record.runId,
      evaluatedAt: record.evaluatedAt,
      evaluationJson: record.evaluationJson,
    });
  }

  async listEvaluationJsonValues(): Promise<unknown[]> {
    await this.ensure();
    const rows = await this.db
      .select({ evaluationJson: researchEvaluations.evaluationJson })
      .from(researchEvaluations)
      .orderBy(asc(researchEvaluations.evaluatedAt));
    return rows.map((r) => r.evaluationJson);
  }

  async listEvaluatedRunIds(): Promise<unknown[]> {
    await this.ensure();
    const rows = await this.db
      .select({ runId: researchEvaluations.runId })
      .from(researchEvaluations);
    return rows.map((r) => r.runId);
  }
}

/**
 * The async D1 implementation of the research store family: the
 * four ports over one D1 database, sharing one memoized ensure.
 */
export class D1ResearchStorePorts implements ResearchStorePortsAsync {
  readonly settings: ResearchSettingsPortAsync;
  readonly tasks: ResearchTaskStorePortAsync;
  readonly runs: ResearchRunPortAsync;
  readonly evaluations: ResearchEvaluationPortAsync;

  private ensured: Promise<number[]> | null = null;
  private readonly ensure: EnsureFn = () => {
    if (!this.ensured) this.ensured = ensureResearchStoreSchema(this.db);
    return this.ensured;
  };

  constructor(readonly db: D1ResearchStoreDb) {
    this.settings = new D1ResearchSettingsStore(db, this.ensure);
    this.tasks = new D1ResearchTaskStore(db, this.ensure);
    this.runs = new D1ResearchRunStore(db, this.ensure);
    this.evaluations = new D1ResearchEvaluationStore(db, this.ensure);
  }

  async ensureSchema(): Promise<void> {
    await this.ensure();
  }
}

/** Build the D1 research store family over one D1 database. */
export function createD1ResearchStorePorts(
  db: D1ResearchStoreDb,
): D1ResearchStorePorts {
  return new D1ResearchStorePorts(db);
}

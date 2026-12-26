/**
 * Issue #7895 — the D1 adapter for the research task ledger
 * (`research_tasks` + `research_task_history`), under SupraRec's
 * run-ledger contract (suprarec-SW-3). The ONLY module that may
 * import drizzle-orm for the ledger rows and the only module
 * that knows their column names.
 *
 * One schema drives every surface (supravia-SW-2/3): writes
 * validate with the drizzle-zod insert projections; reads
 * assemble the domain record relationally — `db.query` with
 * `with: { history }` over the declared `relations()` — and
 * parse through the derived record schema. History is one row
 * per transition in the child table, never a JSON blob.
 *
 * D1 starts empty (suprarec-SW-3): no DO→D1 data migration. The
 * DO-held `research_task_store` rows remain frozen history in
 * the deprecated DO store; new rows write here natively. The
 * tables ship in the kit-generated migration
 * (20261218001338_research_tasks_7895); DDL runs pre-deployment
 * only (#7331) — this adapter executes no DDL.
 */
import { asc, desc, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import {
  researchRuns,
  researchTaskHistory,
  researchTaskHistoryRelations,
  researchTasks,
  researchTasksRelations,
} from "./drizzleSchema";
import {
  researchTaskHistoryInsertSchema,
  researchTaskInsertSchema,
  researchTaskRecordSchema,
} from "./drizzleSchemas";
import {
  ResearchTaskLedger,
  type ResearchTask,
  type ResearchTaskLedgerStore,
} from "../services/researchTaskLedger";

export type D1ResearchTaskLedgerDb = ReturnType<typeof createD1ResearchTaskLedgerDb>;

export function createD1ResearchTaskLedgerDb(d1: unknown) {
  // Direct drizzle(): the shared createDrizzleD1Db wrapper (d1QueryLogger)
  // closes an import cycle back to this adapter via workflow stage deps
  // (SupraOps QA architecture gate, no-circular).
  return drizzle(d1 as never, {
    schema: {
      researchTasks,
      researchTaskHistory,
      researchRuns,
      researchTasksRelations,
      researchTaskHistoryRelations,
    },
  });
}

type EnvWithAgentDb = { AGENT_DB?: unknown };

/** Null when AGENT_DB is not bound; never throws. Callers fail closed. */
export function createResearchTaskLedgerFromD1(env: EnvWithAgentDb): ResearchTaskLedger | null {
  if (!env.AGENT_DB) return null;
  return new ResearchTaskLedger(
    new D1ResearchTaskLedgerStore(createD1ResearchTaskLedgerDb(env.AGENT_DB)),
  );
}

const ACTIVE_STATUSES = ["queued", "claimed", "running"] as const;

type TaskRowWithHistory = typeof researchTasks.$inferSelect & {
  history: Array<typeof researchTaskHistory.$inferSelect>;
};

function rowToTask(row: TaskRowWithHistory): ResearchTask {
  return researchTaskRecordSchema.parse({
    id: row.id,
    idempotencyKey: row.idempotencyKey,
    trigger: row.trigger,
    userLogin: row.userLogin,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    heartbeatAt: row.heartbeatAt,
    path: row.path,
    reportRunId: row.reportRunId,
    error: row.error,
    evaluation: row.evaluationJson ? JSON.parse(row.evaluationJson) : undefined,
    history: row.history.map((h) => ({
      status: h.status,
      at: h.at,
      ...(h.note === null ? {} : { note: h.note }),
    })),
  });
}

function taskToRow(task: ResearchTask) {
  return researchTaskInsertSchema.parse({
    id: task.id,
    idempotencyKey: task.idempotencyKey,
    trigger: task.trigger,
    userLogin: task.userLogin,
    status: task.status,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    heartbeatAt: task.heartbeatAt,
    path: task.path ?? null,
    reportRunId: task.reportRunId ?? null,
    error: task.error ?? null,
    evaluationJson: task.evaluation ? JSON.stringify(task.evaluation) : null,
  });
}

function historyRows(task: ResearchTask, fromIndex: number) {
  return task.history.slice(fromIndex).map((h) =>
    researchTaskHistoryInsertSchema.parse({
      taskId: task.id,
      status: h.status,
      at: h.at,
      note: h.note ?? null,
    }),
  );
}

/** The D1 implementation of the research task-ledger port. */
export class D1ResearchTaskLedgerStore implements ResearchTaskLedgerStore {
  constructor(readonly db: D1ResearchTaskLedgerDb) {}

  private async findOne(where: ReturnType<typeof eq>): Promise<ResearchTask | null> {
    const row = await this.db.query.researchTasks.findFirst({
      where,
      orderBy: desc(researchTasks.createdAt),
      with: { history: { orderBy: asc(researchTaskHistory.id) } },
    });
    return row ? rowToTask(row as TaskRowWithHistory) : null;
  }

  async get(id: string): Promise<ResearchTask | null> {
    return this.findOne(eq(researchTasks.id, id));
  }

  async findByIdempotencyKey(idempotencyKey: string): Promise<ResearchTask | null> {
    return this.findOne(eq(researchTasks.idempotencyKey, idempotencyKey));
  }

  async insert(task: ResearchTask): Promise<void> {
    await this.db.insert(researchTasks).values(taskToRow(task));
    const rows = historyRows(task, 0);
    if (rows.length > 0) {
      await this.db.insert(researchTaskHistory).values(rows);
    }
  }

  async update(task: ResearchTask): Promise<void> {
    await this.db.update(researchTasks).set(taskToRow(task)).where(eq(researchTasks.id, task.id));
    // History is append-only: persist only the transitions not
    // yet stored (the ledger core only ever appends).
    const stored = await this.db
      .select({ id: researchTaskHistory.id })
      .from(researchTaskHistory)
      .where(eq(researchTaskHistory.taskId, task.id));
    const rows = historyRows(task, stored.length);
    if (rows.length > 0) {
      await this.db.insert(researchTaskHistory).values(rows);
    }
  }

  async list(limit: number): Promise<ResearchTask[]> {
    const rows = await this.db.query.researchTasks.findMany({
      orderBy: desc(researchTasks.createdAt),
      limit,
      with: { history: { orderBy: asc(researchTaskHistory.id) } },
    });
    return rows.map((r) => rowToTask(r as TaskRowWithHistory));
  }

  async listActive(limit: number): Promise<ResearchTask[]> {
    const rows = await this.db.query.researchTasks.findMany({
      where: inArray(researchTasks.status, [...ACTIVE_STATUSES]),
      orderBy: asc(researchTasks.heartbeatAt),
      limit,
      with: { history: { orderBy: asc(researchTaskHistory.id) } },
    });
    return rows.map((r) => rowToTask(r as TaskRowWithHistory));
  }

  async delete(id: string): Promise<void> {
    // research_task_history rows cascade on task delete.
    await this.db.delete(researchTasks).where(eq(researchTasks.id, id));
  }
}

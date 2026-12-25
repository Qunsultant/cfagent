/**
 * Issue #7895 — in-memory test double for the research task
 * ledger port (the D1 adapter's twin for tests). Same contract:
 * records validated through the drizzle-zod-derived record
 * schema on the way in and out, most-recent-first listing,
 * active listing oldest-heartbeat first.
 */
import { researchTaskRecordSchema } from "./drizzleSchemas";
import type {
  ResearchTask,
  ResearchTaskLedgerStore,
} from "../services/researchTaskLedger";

const ACTIVE: ReadonlySet<ResearchTask["status"]> = new Set([
  "queued",
  "claimed",
  "running",
]);

function clone(task: ResearchTask): ResearchTask {
  return researchTaskRecordSchema.parse(JSON.parse(JSON.stringify(task)));
}

export class InMemoryResearchTaskLedgerStore
  implements ResearchTaskLedgerStore
{
  private readonly rows = new Map<string, ResearchTask>();

  async get(id: string): Promise<ResearchTask | null> {
    const row = this.rows.get(id);
    return row ? clone(row) : null;
  }

  async findByIdempotencyKey(
    idempotencyKey: string
  ): Promise<ResearchTask | null> {
    const matches = [...this.rows.values()]
      .filter((t) => t.idempotencyKey === idempotencyKey)
      .sort((a, b) =>
        a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0
      );
    return matches.length === 0 ? null : clone(matches[0]);
  }

  async insert(task: ResearchTask): Promise<void> {
    this.rows.set(task.id, clone(task));
  }

  async update(task: ResearchTask): Promise<void> {
    this.rows.set(task.id, clone(task));
  }

  async list(limit: number): Promise<ResearchTask[]> {
    return [...this.rows.values()]
      .sort((a, b) =>
        a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0
      )
      .slice(0, limit)
      .map(clone);
  }

  async listActive(limit: number): Promise<ResearchTask[]> {
    return [...this.rows.values()]
      .filter((t) => ACTIVE.has(t.status))
      .sort((a, b) =>
        a.heartbeatAt < b.heartbeatAt
          ? -1
          : a.heartbeatAt > b.heartbeatAt
            ? 1
            : 0
      )
      .slice(0, limit)
      .map(clone);
  }

  async delete(id: string): Promise<void> {
    this.rows.delete(id);
  }
}

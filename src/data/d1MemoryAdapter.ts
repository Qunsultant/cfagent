/**
 * src/data/d1MemoryAdapter.ts — issue #7980 (#7456 PR3): the
 * D1 implementation of AsyncMemoryPort over mas_memory,
 * binding the generic D1 repository engine
 * (d1RepositoryAdapter.ts) to the family's drizzle table.
 * Semantics mirror DoSqliteMemoryAdapter exactly: clear
 * returns rows removed; keysUpdatedBefore is the retention
 * selector (oldest first, bounded); search/listRecent are
 * the recall reads (newest first, bounded, case-insensitive
 * LIKE over key+value).
 */
import { masMemory } from "./drizzleSchema";
import {
  D1RepositoryAdapter,
  type D1RepositoryDb,
} from "./d1RepositoryAdapter";
import type { AsyncMemoryPort } from "./memoryPorts";
import type { MemoryRecord } from "../types";

export class D1MemoryAdapter
  extends D1RepositoryAdapter<MemoryRecord>
  implements AsyncMemoryPort
{
  constructor(db: D1RepositoryDb) {
    super(db, { tableName: "mas_memory", table: masMemory, idField: "key" });
  }

  async clear(): Promise<number> {
    const removed = await this.count();
    // eslint-disable-next-line drizzle/enforce-delete-with-where -- clear() intentionally deletes every row in the table (the port contract).
    await this.db.delete(this.config.table);
    return removed;
  }

  async keysUpdatedBefore(cutoffIso: string, limit: number): Promise<string[]> {
    const rows = await this.findMany({
      where: { updatedAt: { $lt: cutoffIso } },
      orderBy: "updated_at ASC",
      limit,
    });
    return rows.map((r) => r.key).filter((k) => k.length > 0);
  }

  async search(term: string, limit: number): Promise<MemoryRecord[]> {
    const like = `%${term.toLowerCase()}%`;
    return this.findMany({
      where: { $or: [{ key: { $like: like } }, { value: { $like: like } }] },
      orderBy: "updated_at DESC",
      limit,
    });
  }

  async listRecent(limit: number): Promise<MemoryRecord[]> {
    return this.findMany({ orderBy: "updated_at DESC", limit });
  }
}

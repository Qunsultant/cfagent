/**
 * src/data/d1EventLogReaderAdapter.ts — issue #7980 (#7456
 * PR3): the D1 implementation of AsyncEventLogReaderPort
 * over mas_events. READ-ONLY by composition: the generic
 * engine is held privately and only reader methods are
 * exposed, so no unchained writer can exist on this port
 * (Q7 tamper-evidence chain semantics stay with the audit
 * write path, already D1-resident behind SupraLin).
 * payload is JSON text in storage, an object on the record
 * (the DO chained repository's exact mapping, #2178).
 */
import { masEvents } from "./drizzleSchema";
import {
  D1RepositoryAdapter,
  type D1RepositoryDb,
} from "./d1RepositoryAdapter";
import type { AsyncEventLogReaderPort } from "./eventLogPorts";
import type {
  RepositoryQueryOptions,
  RepositoryWhere,
} from "./repositoryPorts";
import type { AuditEvent } from "../types";

export class D1EventLogReaderAdapter implements AsyncEventLogReaderPort {
  readonly tableName = "mas_events";
  private readonly engine: D1RepositoryAdapter<AuditEvent>;

  constructor(db: D1RepositoryDb) {
    this.engine = new D1RepositoryAdapter<AuditEvent>(db, {
      tableName: "mas_events",
      table: masEvents,
      idField: "id",
      serialize: {
        payload: (value) =>
          typeof value === "string" ? value : JSON.stringify(value ?? {}),
      },
      deserialize: {
        payload: (value) => {
          if (typeof value !== "string") return value;
          try {
            return JSON.parse(value) as Record<string, unknown>;
          } catch {
            return {};
          }
        },
      },
    });
  }

  findMany(options?: RepositoryQueryOptions): Promise<AuditEvent[]> {
    return this.engine.findMany(options);
  }

  findById(id: string): Promise<AuditEvent | null> {
    return this.engine.findById(id);
  }

  findOne(where: RepositoryWhere): Promise<AuditEvent | null> {
    return this.engine.findOne(where);
  }

  count(where?: RepositoryWhere): Promise<number> {
    return this.engine.count(where);
  }

  async idsCreatedBefore(cutoffIso: string, limit: number): Promise<string[]> {
    const rows = await this.engine.findMany({
      where: { createdAt: { $lt: cutoffIso } },
      orderBy: "created_at ASC",
      limit,
    });
    return rows.map((r) => r.id).filter((id) => id.length > 0);
  }

  async readChainWindow(
    afterCreatedAt: string | null,
    limit: number,
  ): Promise<AuditEvent[]> {
    return this.engine.findMany({
      where: afterCreatedAt
        ? { createdAt: { $gt: afterCreatedAt } }
        : undefined,
      orderBy: "created_at ASC, id ASC",
      limit,
    });
  }
}

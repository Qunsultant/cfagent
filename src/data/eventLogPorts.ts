/**
 * src/data/eventLogPorts.ts — #2345 (#1976 step 3a, ADR 0022
 * D-A): the mas_events port. DO residency (D-0 (a),(b),(e)).
 *
 * SHAPE FROZEN (gate G-5): the Q7 tamper-evidence wiring
 * (#945) owns this table's chain semantics — creates chain
 * previousEventHash → eventHash exactly as the pre-port
 * ChainedAuditRepository did (#2178), and this slice changes
 * no column, no hash input, and no verification rule. The port
 * adds only the retention selector the storage-retention pass
 * used to run through execQuery.
 *
 * #CDO-mha7
 */
import type { AuditEvent } from "../types";
import type { RepositoryPort } from "./repositoryPorts";

export interface EventLogPort extends RepositoryPort<AuditEvent> {
  /** Ids with created_at < cutoffIso, oldest first, ≤ limit. */
  idsCreatedBefore(cutoffIso: string, limit: number): string[];
}

/**
 * Issue #7980 (#7456 PR3) — the async (D1) events READER.
 * Read-only by design: mas_events writes chain
 * previousEventHash → eventHash (Q7 tamper evidence, #945 /
 * #2178, shape frozen gate G-5) and the audit write path is
 * already D1-resident behind SupraLin; a second unchained
 * writer here would break the chain semantics. This port is
 * the reader the chain verification / retention / audit
 * surfaces consume at cutover. Implemented by
 * D1EventLogReaderAdapter over mas_events in D1.
 */
import type { RepositoryQueryOptions, RepositoryWhere } from "./repositoryPorts";

export interface AsyncEventLogReaderPort {
  readonly tableName: string;
  findMany(options?: RepositoryQueryOptions): Promise<AuditEvent[]>;
  findById(id: string): Promise<AuditEvent | null>;
  findOne(where: RepositoryWhere): Promise<AuditEvent | null>;
  count(where?: RepositoryWhere): Promise<number>;
  /** Ids with created_at < cutoffIso, oldest first, ≤ limit. */
  idsCreatedBefore(cutoffIso: string, limit: number): Promise<string[]>;
  /** Chain-order window: events after the given created_at/id
   *  cursor, oldest first — the verification reader's page. */
  readChainWindow(
    afterCreatedAt: string | null,
    limit: number,
  ): Promise<AuditEvent[]>;
}

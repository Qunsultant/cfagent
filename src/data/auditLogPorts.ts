/**
 * Issue #2435 (#1976 step 5d, ADR 0022 D-I.5 / D-F.3 as scoped
 * by Q-1) — the IAAA audit log family port: the `AuditStore`
 * contract, carried into the data layer in src/data/ shape.
 * The contract's semantics are UNCHANGED from its #945/#1760
 * definition (it lived in src/security/iaaaAudit.ts until this
 * slice; that module now re-exports it — the pure model,
 * validation and failure policy do NOT move).
 *
 * FLAG REMOVED (#7080, #6803 Audit family): `AUDIT_PORTS_ENABLED`
 * (Q-2(b), #1169 semantics) is gone. The flag used to select
 * between two DO compositions of this family — flag-off the
 * atomic client in security/iaaaAuditStore.ts (segment
 * substrate), flag-on the composition root
 * (src/data/createAuditPorts.ts) over the SAME SessionStore DO
 * (the append-only `iaaa_audit_events` table, #3251 O1). Both
 * compositions are removed in this slice: the canonical store
 * is the D1 audit store (src/data/d1AuditAdapter.ts), wired
 * unconditionally by createWiredAuditStore, with no flag and
 * no DO fallback. The in-memory adapter
 * (src/data/inMemoryAuditLogAdapter.ts) keeps mirroring the
 * old DO op shapes as a test double only.
 *
 * THE MECHANISM THAT MOVED (#3251, O1 — historical): the DO
 * adapter's append was the SessionStore `audit-append` op —
 * one DO request reads the tail, chains the event, and writes
 * back, serialized by the DO runtime — with the substrate
 * behind the op the append-only table when the flag was on.
 * That op and its client are gone; the D1 store chains in
 * the Worker (computeEventHash) and inserts one row per event,
 * with the seq PRIMARY KEY as the concurrency arbiter and a
 * bounded retry on seq conflict.
 *
 * APPEND ATOMICITY IS THE CONTRACT'S CENTRE: one backend
 * operation chains and stores; a caller-chained event can
 * never be stored verbatim (the atomic backend's `append()`
 * throws by design). recordAuditEvent prefers `appendAtomic`
 * whenever the backend exposes it.
 *
 * CAP SEMANTICS ARE CONTRACT (capacity, NOT retention) — for
 * the in-memory test double only: the live key holds at most
 * liveMax events (default 2000); when it overflows, the oldest
 * segmentSize events (default 2000) rotate into the next
 * archive segment key, oldest first, chain order preserved; at
 * most maxArchiveSegments segments (default 10) exist, so the
 * store caps at liveMax + maxArchiveSegments * segmentSize
 * (default 22,000) events. The production D1 store carries NO
 * cap (see src/data/d1AuditAdapter.ts): appends never refuse
 * for capacity, and AUDIT_STORE_FULL is never returned there.
 * A caller may request SMALLER caps only — the DO clamps
 * larger requests to these hard ceilings. Reaching the cap
 * refuses the append as AUDIT_STORE_FULL data; NO audit event
 * is ever deleted for age (Q-4), and the cap-refusal is the
 * designed end-state until the Q7 retention answer lands
 * elsewhere.
 *
 * CORRUPTION IS LOUD: a live or archive value that is not a
 * JSON array fails the append/read, and the corrupt bytes
 * are left untouched — never overwritten with a fresh log.
 *
 * list() IS AN ADMIN/INTEGRITY READ: it returns the full
 * chain (archive segments in key order, then the live key)
 * so chain verification stays meaningful. It must NOT become
 * a per-request audit path; new consumers append through
 * recordAuditEvent and never list-and-filter per request.
 *
 * FAILURE VISIBILITY (§3.8): appendAtomic returns
 * AUDIT_WRITE_FAILED / AUDIT_STORE_FULL as DATA (AuditResult),
 * never as a thrown exception into the caller; the failure
 * policy itself (classifyAuditFailure / isAuditedSuccess)
 * stays in the pure model, security/iaaaAudit.ts.
 *
 * TRANSACTION HONESTY (ADR D-C / §7): the one operation that
 * claims atomicity — the DO's audit-append — IS atomic (one
 * serialized DO request). Nothing else here claims more: the
 * in-memory adapter serializes its appends through a promise
 * chain precisely so it does not claim a weaker store has
 * the DO's input gate.
 *
 * #CDO-mha7
 */
import type {
  AuditResult,
  CreateIaaaAuditEventInput,
  IaaaAuditEvent,
} from "../security/iaaaAudit";

/** Prefix for every IAAA audit key in the SessionStore DO. */
export const IAAA_AUDIT_KEY_PREFIX = "iaaa-audit:";

/** The live log key holding the JSON array of newest audit events. */
export const IAAA_AUDIT_LOG_KEY = `${IAAA_AUDIT_KEY_PREFIX}events`;

/** Prefix for rotated archive segment keys (`iaaa-audit:archive:NNNNNN`). */
export const IAAA_AUDIT_ARCHIVE_KEY_PREFIX = `${IAAA_AUDIT_KEY_PREFIX}archive:`;

/**
 * #3251 (O1) — the append-only audit table in the SAME SessionStore
 * DO SQLite (`src/data/schemaComponent/doCatalogue.ts`,
 * `schema.do.iaaa_audit_events.create_table`): one row per event,
 * `seq` = 1-based chain position. Historical: the flag-ON
 * composition appended and listed through this DO table; the
 * flag-OFF composition kept the segment substrate. Both are
 * removed in #7080 — the canonical table is now the D1
 * `iaaa_audit_events` table (migration 0104), and these
 * constants survive only for the in-memory test double's op
 * mirror and the DO fake. Old segment rows are RETAINED (their
 * removal is a separate named step after migration verification).
 */
export const IAAA_AUDIT_TABLE_NAME = "iaaa_audit_events";

/** Entry-key prefix for one table row in `audit-list` replies (`iaaa-audit:table:NNNNNN`). */
export const IAAA_AUDIT_TABLE_KEY_PREFIX = `${IAAA_AUDIT_KEY_PREFIX}table:`;

/** Hard ceilings: live key size, segment size, archive segment count. */
export const IAAA_AUDIT_DEFAULT_LIVE_MAX = 2000;
export const IAAA_AUDIT_DEFAULT_SEGMENT_SIZE = 2000;
export const IAAA_AUDIT_DEFAULT_MAX_ARCHIVE_SEGMENTS = 10;

/** Options for composing an audit log store over a backend. */
export interface AuditLogPortOptions {
  liveMax?: number;
  segmentSize?: number;
  maxArchiveSegments?: number;
  /** DO instance name; one instance holds every bucket. */
  instanceName?: string;
  /**
   * #3251 (O1) — which append substrate the composed store speaks.
   * "segments" (default) is the whole-log JSON store (#1760);
   * "table" is the append-only `iaaa_audit_events` table in the
   * same DO. #7080 removed the DO composition root that set
   * "table": the substrate option now only steers the
   * in-memory test double's op mirror.
   */
  substrate?: "segments" | "table";
}

/**
 * Append-only: deliberately no update, delete, or remove operation.
 *
 * #1760 — transactional append: a backend that can chain and store
 * an event atomically exposes `appendAtomic`, and recordAuditEvent
 * prefers it over the list-then-link-then-append path. The legacy
 * path (list + append) stays for backends without an atomic op
 * (the in-memory store), but it is NOT safe under
 * concurrency: two parallel recordAuditEvent calls can read the
 * same tail and fork the chain or lose an event. Production wiring
 * (createWiredAuditStore) is atomic; an atomic backend's append()
 * throws, because storing a caller-chained event verbatim would
 * bypass the atomic chaining — append through recordAuditEvent.
 */
export interface AuditStore {
  append(event: IaaaAuditEvent): Promise<void>;
  list(): Promise<IaaaAuditEvent[]>;
  /**
   * Atomically chain (assign id, previousEventHash, eventHash) and
   * store one validated event input. The whole step is one backend
   * operation on atomic backends (one D1 insert, seq-conflict
   * retried, on the D1 store), so parallel appends cannot
   * interleave between the tail read and the write. Absent on
   * legacy backends.
   */
  appendAtomic?(input: CreateIaaaAuditEventInput): Promise<AuditResult>;
}

/**
 * The AuditLog family port (issue #2435): the AuditStore
 * contract under its family name. Adapters in this family
 * implement this port; consumers keep programming to the
 * contract's long-standing shape.
 */
export type AuditLogPort = AuditStore;

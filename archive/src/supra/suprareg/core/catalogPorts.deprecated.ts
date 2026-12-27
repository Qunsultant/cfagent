// superseded-by: src/supra/suprareg/core/catalogPorts.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * Issue #6604 (P0, #6593) — the CatalogService port.
 *
 * The port is the ONLY way server consumers read definition data:
 * only port types/interfaces are imported, never the catalog
 * module. The catalog is D1-only by design — there is no DO
 * adapter and no code-definition fallback to test against, so the
 * D1 adapter is the sole implementation (tested via MockD1).
 *
 * Versioning rule (design §Formula registry): a parameter change
 * creates a NEW version; history is never mutated. Every result
 * traces to rule id + version + parameters + data provenance.
 * Unknown ids are rejected with a named error, never silently
 * dropped (the service raises it; the store returns null).
 */
import type {
  CatalogDefinition,
  CatalogEntryInput,
  CatalogEntryKind,
  CatalogEntryStatus,
  CatalogGates,
} from "../../suprares/seeds/catalogContract";

export {
  CATALOG_CORRUPT_ROW,
  CATALOG_DUPLICATE_ID,
  CATALOG_INVALID_DEFINITION,
  CATALOG_UNKNOWN_ID,
  CATALOG_UNKNOWN_VERSION,
  CATALOG_VERSION_CONFLICT,
  CatalogDuplicateIdError,
  CatalogError,
  CatalogInvalidDefinitionError,
  CatalogUnknownIdError,
  CatalogUnknownVersionError,
  type CatalogDataRequirements,
  type CatalogDefinition,
  type CatalogEntryInput,
  type CatalogEntryKind,
  type CatalogEntryStatus,
  type CatalogGates,
  type CatalogParameter,
} from "../../suprares/seeds/catalogContract";

/** One catalog entry: the current version of a canonical rule. */
export interface CatalogEntry {
  id: string;
  kind: CatalogEntryKind;
  name: string;
  status: CatalogEntryStatus;
  version: number;
  definition: CatalogDefinition;
  gates: CatalogGates;
  owner: string;
  createdAt: string;
  updatedAt: string;
  /**
   * Set by the route layer (not stored): true when the entry's id is
   * a file-backed definition (src/supra/suprares/assets). False = a UI-only test
   * entry with no file yet. Absent on entries built before the
   * amendment — treat absent as false.
   */
  fileBacked?: boolean;
}

/** One append-only version row. */
export interface CatalogVersion {
  strategyId: string;
  version: number;
  definition: CatalogDefinition;
  gates: CatalogGates;
  status: CatalogEntryStatus;
  changeReason: string | null;
  createdBy: string | null;
  createdAt: string;
}

/** One append-only usage row: a run used this catalog id + version. */
export interface CatalogUsageRecord {
  strategyId: string;
  strategyVersion: number;
  runRef: string;
  tenantId: string | null;
  usedAt: string;
}

/** The catalog port: the only surface server code reads/writes the catalog through. */
export interface CatalogStore {
  /** Create an entry at version 1 (strategies row + version row, batched). Rejects a duplicate id with a named error. */
  create(input: CatalogEntryInput): Promise<CatalogEntry>;
  get(id: string): Promise<CatalogEntry | null>;
  list(kind?: CatalogEntryKind): Promise<CatalogEntry[]>;
  listVersions(strategyId: string): Promise<CatalogVersion[]>;
  getVersion(strategyId: string, version: number): Promise<CatalogVersion | null>;
  /**
   * Write a new version (N+1) and update the entry to it — the one
   * place a parameter change lands. The version row's primary key
   * is the race arbiter: a concurrent writer loses with a named
   * version-conflict error, never a silent overwrite.
   */
  updateDefinition(
    id: string,
    definition: CatalogDefinition,
    gates: CatalogGates,
    opts: {
      changeReason?: string;
      createdBy?: string;
      updatedAt: string;
      status?: CatalogEntryStatus;
    },
  ): Promise<CatalogEntry>;
  /**
   * Lifecycle only: flip an entry's status (draft → active, active
   * → disabled, …) WITHOUT writing a new version — status is
   * lifecycle state, version is definition state. Updates the entry
   * row and its current version row in one batch. This is the
   * review-before-activation step: entries are created as draft and
   * activated from the UI after review.
   */
  setStatus(
    id: string,
    status: CatalogEntryStatus,
    updatedAt: string,
  ): Promise<CatalogEntry>;
  /**
   * Record that a run used a catalog id + version. Idempotent by
   * primary key: returns true when the row was written, false when
   * the run already recorded this id + version.
   */
  recordUsage(
    usage: Omit<CatalogUsageRecord, "usedAt"> & { usedAt?: string },
  ): Promise<boolean>;
  /** Usage-by-id, newest first. */
  listUsage(strategyId: string): Promise<CatalogUsageRecord[]>;
}

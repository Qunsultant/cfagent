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
export type CatalogEntryKind = "equity" | "options";

export type CatalogEntryStatus =
  | "draft"
  | "active"
  | "disabled"
  | "deprecated"
  | "retired";

/** One parameter in a rule's parameter schema (design §Formula registry). */
export interface CatalogParameter {
  name: string;
  type: "number" | "integer" | "percent" | "enum" | "boolean" | "bars";
  unit?: string;
  /** Allowed range or set — themselves data, enforced by UX and evaluator. */
  bounds?: { min?: number; max?: number; values?: Array<string | number> };
  /** Seeded from the code constant it replaces; the source is cited in the seed. */
  default: string | number | boolean;
  version: number;
}

/** The data a rule needs; missing/below-minimum data => the rule abstains, never a display default. */
export interface CatalogDataRequirements {
  fields: string[];
  barsMinimum: number;
  timeframe: string;
  provider: string;
  freshness: string;
  failClosed: boolean;
}

/** A rule's definition: parameters + data requirements + output contract. */
export interface CatalogDefinition {
  parameters: CatalogParameter[];
  dataRequirements: CatalogDataRequirements;
  /** What the rule determines once applied (thesis, outputs). */
  outputContract: { thesis: string; outputs: string[] };
  /** Entry-specific data (indicators, signature, paired strategies, risk notes). */
  details?: Record<string, unknown>;
}

/** Entry guardrails, e.g. { volumeRatioMin: 1.2 } or { rsiMax: 30 }. */
export type CatalogGates = Record<string, number>;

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

/** Input for creating an entry: version 1 is written by the store. */
export interface CatalogEntryInput {
  id: string;
  kind: CatalogEntryKind;
  name: string;
  status: CatalogEntryStatus;
  definition: CatalogDefinition;
  gates: CatalogGates;
  owner: string;
  createdAt: string;
  updatedAt: string;
  changeReason?: string;
  createdBy?: string;
}

/** Named catalog errors — codes, never bare messages. */
export const CATALOG_UNKNOWN_ID = "catalog_unknown_id";
export const CATALOG_UNKNOWN_VERSION = "catalog_unknown_version";
export const CATALOG_INVALID_DEFINITION = "catalog_invalid_definition";
export const CATALOG_DUPLICATE_ID = "catalog_duplicate_id";
export const CATALOG_VERSION_CONFLICT = "catalog_version_conflict";
export const CATALOG_CORRUPT_ROW = "catalog_corrupt_row";

export class CatalogError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = "CatalogError";
    this.code = code;
  }
}

export class CatalogUnknownIdError extends CatalogError {
  constructor(id: string) {
    super(
      CATALOG_UNKNOWN_ID,
      `no catalog entry with id "${id}" (retired ids are not resolved — see the P0 reconciliation record)`,
    );
    this.name = "CatalogUnknownIdError";
  }
}

/** Raised when a versioned read names a version the entry never had. */
export class CatalogUnknownVersionError extends CatalogError {
  constructor(id: string, version: number) {
    super(
      CATALOG_UNKNOWN_VERSION,
      `catalog entry "${id}" has no version ${version} — versions are append-only; a parameter change creates a new version, never a rewrite`,
    );
    this.name = "CatalogUnknownVersionError";
  }
}

/** Raised when a definition fails structural validation (bounds, required blocks). */
export class CatalogInvalidDefinitionError extends CatalogError {
  constructor(id: string, reason: string) {
    super(
      CATALOG_INVALID_DEFINITION,
      `catalog definition for "${id}" is invalid: ${reason}`,
    );
    this.name = "CatalogInvalidDefinitionError";
  }
}

export class CatalogDuplicateIdError extends CatalogError {
  constructor(id: string) {
    super(
      CATALOG_DUPLICATE_ID,
      `a catalog entry with id "${id}" already exists — re-submitting an entry must not duplicate rows or versions`,
    );
    this.name = "CatalogDuplicateIdError";
  }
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

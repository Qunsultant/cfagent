// superseded-by: src/supra/suprares/seeds/catalogContract.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * #7827 item 1 — catalog definition contract, travelling with
 * the SupraRes seed definitions it governs (assets + contract
 * in the owning capability's seeds/ home). SupraReg's catalog
 * port/service consume and re-export this one definition;
 * definitions.ts imports it locally, so no deep import into
 * suprareg/core and no @supra/reg barrel cycle (the barrel
 * re-exports this seed home + catalogue projections of it;
 * importing it here TDZ-fails at load — proven 2026-12-18).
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

/**
 * Validate a definition's structure before it is written. This is
 * the structural half of §1f: every rule carries a parameter
 * schema (name/type/bounds/default/version per parameter) and a
 * data-requirements block; a malformed one is rejected, never
 * stored and discovered later at evaluation time.
 */
export function validateCatalogDefinition(
  id: string,
  definition: CatalogDefinition,
): void {
  if (!definition || typeof definition !== "object") {
    throw new CatalogInvalidDefinitionError(id, "definition must be an object");
  }
  if (!Array.isArray(definition.parameters) || definition.parameters.length === 0) {
    throw new CatalogInvalidDefinitionError(
      id,
      "parameters must be a non-empty array",
    );
  }
  for (const param of definition.parameters) {
    if (!param.name || typeof param.name !== "string") {
      throw new CatalogInvalidDefinitionError(id, "every parameter needs a name");
    }
    if (!param.type) {
      throw new CatalogInvalidDefinitionError(
        id,
        `parameter "${param.name}" needs a type`,
      );
    }
    if (param.default === undefined) {
      throw new CatalogInvalidDefinitionError(
        id,
        `parameter "${param.name}" needs a default`,
      );
    }
    if (param.version === undefined || param.version < 1) {
      throw new CatalogInvalidDefinitionError(
        id,
        `parameter "${param.name}" needs a version >= 1`,
      );
    }
    const bounds = param.bounds;
    if (
      bounds &&
      bounds.min !== undefined &&
      bounds.max !== undefined &&
      bounds.min > bounds.max
    ) {
      throw new CatalogInvalidDefinitionError(
        id,
        `parameter "${param.name}" has min > max`,
      );
    }
  }
  const req = definition.dataRequirements;
  if (!req || typeof req !== "object") {
    throw new CatalogInvalidDefinitionError(id, "dataRequirements is required");
  }
  if (!Array.isArray(req.fields) || req.fields.length === 0) {
    throw new CatalogInvalidDefinitionError(
      id,
      "dataRequirements.fields must be a non-empty array",
    );
  }
  if (!req.barsMinimum || req.barsMinimum < 1) {
    throw new CatalogInvalidDefinitionError(
      id,
      "dataRequirements.barsMinimum must be >= 1",
    );
  }
  if (!req.timeframe || !req.provider || !req.freshness) {
    throw new CatalogInvalidDefinitionError(
      id,
      "dataRequirements needs timeframe, provider and freshness",
    );
  }
  if (typeof req.failClosed !== "boolean") {
    throw new CatalogInvalidDefinitionError(
      id,
      "dataRequirements.failClosed must be a boolean",
    );
  }
  const out = definition.outputContract;
  if (!out || typeof out.thesis !== "string" || out.thesis.length === 0) {
    throw new CatalogInvalidDefinitionError(
      id,
      "outputContract.thesis is required",
    );
  }
  if (!Array.isArray(out.outputs) || out.outputs.length === 0) {
    throw new CatalogInvalidDefinitionError(
      id,
      "outputContract.outputs must be a non-empty array",
    );
  }
}


/**
 * Issue #6604 (P0, #6593) — CatalogService: the one service that
 * serves the strategy catalog to all consumers. It does not exist
 * on main today; P0 creates it and P1 converges the 13 consumers
 * onto it.
 *
 * The service is built over the catalog PORT only (`CatalogStore`
 * from `src/data/catalogPorts.ts`) — it never imports the D1
 * adapter, the Drizzle schema, or any code definition. Every read
 * is a D1 read; every result traces to rule id + version +
 * parameters + data provenance.
 *
 * Selection model (design §Formula registry): a caller resolves
 * one / some / all catalog ids for a job. `resolve` is
 * fail-closed: an unknown id in the selection rejects the whole
 * resolution with a named error listing EVERY unknown id — never a
 * silent drop, never a partial resolution that changes the job's
 * meaning.
 *
 * Bounds are data, enforced by the UX and the evaluator; an
 * out-of-bounds value is rejected, never clamped silently (design
 * §Formula registry). This service enforces the STRUCTURAL half:
 * a definition whose parameter schema or data-requirements block
 * is malformed is rejected with a named error at write time.
 * Value-level bounds (a parameter outside its min/max) are
 * enforced by the UX at entry time and the evaluator at run time.
 */
import {
  CatalogError,
  CatalogInvalidDefinitionError,
  CatalogUnknownIdError,
  CatalogUnknownVersionError,
  type CatalogDefinition,
  type CatalogEntry,
  type CatalogEntryInput,
  type CatalogEntryKind,
  type CatalogGates,
  type CatalogStore,
  type CatalogUsageRecord,
  type CatalogVersion,
} from "../data/catalogPorts";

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

/** Canonical JSON for definition equality across D1 round-trips. */
export function canonicalCatalogJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalCatalogJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalCatalogJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** Version stamp for a served catalog view; changes when any entry version/status/update changes. */
export function catalogVersionStamp(entries: readonly CatalogEntry[]): string {
  const basis = entries
    .map((e) => `${e.id}@${e.version}:${e.status}:${e.updatedAt}`)
    .sort()
    .join("|");
  let hash = 2166136261;
  for (let i = 0; i < basis.length; i++) {
    hash ^= basis.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `catalog-${entries.length}-${(hash >>> 0).toString(16)}`;
}

export interface CatalogSyncResult {
  created: number;
  updated: number;
  skipped: number;
  activated: number;
  entries: CatalogEntry[];
}

/** The catalog service: `get` / `list` / `resolve`, versioned, over the port. */
export class CatalogService {
  constructor(private readonly store: CatalogStore) {}

  /** One entry by id. Unknown id → named error, never null, never a silent drop. */
  async get(id: string): Promise<CatalogEntry> {
    const entry = await this.store.get(id);
    if (!entry) throw new CatalogUnknownIdError(id);
    return entry;
  }

  /** Entries by kind (or all when kind is omitted), id order. */
  async list(kind?: CatalogEntryKind): Promise<CatalogEntry[]> {
    return this.store.list(kind);
  }

  /**
   * Resolve a set of ids for a job (the one/some/all selection
   * model). Fail-closed: every unknown id is named in one error —
   * the caller fixes the selection, the job never runs on a
   * silently narrowed set.
   */
  async resolve(ids: string[]): Promise<CatalogEntry[]> {
    const entries: CatalogEntry[] = [];
    const unknown: string[] = [];
    for (const id of ids) {
      const entry = await this.store.get(id);
      if (entry) entries.push(entry);
      else unknown.push(id);
    }
    if (unknown.length > 0) {
      throw new CatalogUnknownIdError(unknown.join(", "));
    }
    return entries;
  }

  /** A versioned read: the entry as it stood at `version`. */
  async getVersion(id: string, version: number): Promise<CatalogVersion> {
    const entry = await this.store.get(id);
    if (!entry) throw new CatalogUnknownIdError(id);
    const found = await this.store.getVersion(id, version);
    if (!found) throw new CatalogUnknownVersionError(id, version);
    return found;
  }

  /** Full version history for an entry, oldest first. */
  async listVersions(id: string): Promise<CatalogVersion[]> {
    await this.get(id);
    return this.store.listVersions(id);
  }

  /**
   * Create an entry (the UX seeding flow writes through here).
   * Idempotent by canonical id: re-submitting an entry is rejected
   * with a named duplicate error — it must not duplicate rows or
   * versions (plan §8 risk 1).
   */
  async createEntry(input: CatalogEntryInput): Promise<CatalogEntry> {
    validateCatalogDefinition(input.id, input.definition);
    // The store rejects a duplicate canonical id with the named
    // duplicate error — it propagates untouched.
    return this.store.create(input);
  }

  /**
   * Write a new version of an entry (a parameter change creates a
   * new version — history is never mutated). Validates the new
   * definition first; the store owns the version bump + race
   * arbitration.
   */
  async updateDefinition(
    id: string,
    definition: CatalogDefinition,
    gates: CatalogGates,
    opts: {
      changeReason?: string;
      createdBy?: string;
      updatedAt: string;
      status?: CatalogEntry["status"];
    },
  ): Promise<CatalogEntry> {
    validateCatalogDefinition(id, definition);
    return this.store.updateDefinition(id, definition, gates, opts);
  }

  /**
   * Lifecycle only: flip an entry's status without writing a new
   * version (the review-before-activation step — entries are
   * created as draft and activated from the UI after review).
   */
  async setStatus(
    id: string,
    status: CatalogEntry["status"],
    updatedAt: string = new Date().toISOString(),
  ): Promise<CatalogEntry> {
    return this.store.setStatus(id, status, updatedAt);
  }

  /**
   * Load bundled file definitions into D1 through the service.
   * Missing entries land as drafts, changed definitions land as a
   * new draft version, identical definitions skip. Activation is
   * explicit per kind so stock review flow stays draft-first while
   * the reviewed canonical options files can activate in slice 2.
   */
  async syncFileDefinitions(
    inputs: Array<Omit<CatalogEntryInput, "createdAt" | "updatedAt">>,
    opts: { actor: string; activateKinds?: CatalogEntryKind[]; now?: string },
  ): Promise<CatalogSyncResult> {
    const now = opts.now ?? new Date().toISOString();
    const activateKinds = new Set(opts.activateKinds ?? []);
    let created = 0;
    let updated = 0;
    let skipped = 0;
    let activated = 0;
    const entries: CatalogEntry[] = [];
    const retired: string[] = [];
    for (const input of inputs) {
      const existing = await this.store.get(input.id);
      if (existing && (existing.status === "deprecated" || existing.status === "retired")) {
        retired.push(input.id);
      }
    }
    if (retired.length > 0) {
      throw new CatalogError(
        "catalog_load_conflict",
        `file load would resurrect retired catalog entries: ${retired.join(", ")}`,
      );
    }
    for (const input of inputs) {
      validateCatalogDefinition(input.id, input.definition);
      let entry = await this.store.get(input.id);
      if (!entry) {
        entry = await this.store.create({
          ...input,
          status: "draft",
          createdAt: now,
          updatedAt: now,
          createdBy: opts.actor,
          changeReason: "load from file",
        });
        created++;
      } else if (
        canonicalCatalogJson(entry.definition) !== canonicalCatalogJson(input.definition) ||
        canonicalCatalogJson(entry.gates) !== canonicalCatalogJson(input.gates) ||
        entry.kind !== input.kind ||
        entry.name !== input.name ||
        entry.owner !== input.owner
      ) {
        entry = await this.store.updateDefinition(input.id, input.definition, input.gates, {
          changeReason: "load from file",
          createdBy: opts.actor,
          updatedAt: now,
          status: "draft",
        });
        updated++;
      } else {
        skipped++;
      }
      if (activateKinds.has(input.kind) && entry.status !== "active") {
        entry = await this.store.setStatus(input.id, "active", now);
        activated++;
      } else if (activateKinds.has(input.kind)) {
        activated++;
      }
      entries.push(entry);
    }
    return { created, updated, skipped, activated, entries };
  }

  /**
   * Record that a run used a catalog id + version — the trace link
   * between a run and the rule it evaluated. Returns true when the
   * row was written, false when the run already recorded this id +
   * version.
   */
  async recordUsage(
    usage: Omit<CatalogUsageRecord, "usedAt"> & { usedAt?: string },
  ): Promise<boolean> {
    return this.store.recordUsage(usage);
  }

  /** Usage-by-id, newest first. */
  async listUsage(strategyId: string): Promise<CatalogUsageRecord[]> {
    await this.get(strategyId);
    return this.store.listUsage(strategyId);
  }
}

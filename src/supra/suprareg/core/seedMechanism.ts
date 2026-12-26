/**
 * Issue #7654 / #7827 item 5 — the ONE seeding mechanism
 * (SupraReg owns, SupraFlo executes on R2): smart seeding in
 * one table per thing with per-row provenance — insert new,
 * update seed-owned unmodified, delete removed unmodified,
 * preserve operator rows. Every area is verified against its
 * expected count; a mismatch refuses by name — success is
 * never reported unverified.
 */
import { seedRowId, type SeedRowStore, type SpineSeedArea } from "./seedRows";

export interface SeedAreaResult {
  name: string;
  table: string;
  expected: number;
  before: number;
  inserted: number;
  after: number;
  action: "inserted" | "skipped-non-empty";
}

export class SeedVerificationError extends Error {
  readonly code = "SEED_COUNT_MISMATCH";
  constructor(area: string, expected: number, actual: number) {
    super(
      `SEED_COUNT_MISMATCH: seed area "${area}" expected ${expected} persisted rows, found ${actual} after insert — refusing to report seeding success.`,
    );
    this.name = "SeedVerificationError";
  }
}

/**
 * #7827 smart seeding, one table: seed rows and operator rows
 * live in the SAME table. Provenance per row: seedHash (hash of
 * seed content last applied) + operatorModified flag.
 * - operator-modified row: preserved untouched, always.
 * - seed-owned unmodified row: updated when seed content changes.
 * - removed seed row: deleted only if unmodified.
 * - new seed row: inserted.
 * - operator-created row (no seedHash): preserved.
 */
export interface SmartSeedRow {
  id: string;
  /** Hash of current content. */
  hash: string;
  /** Hash of seed content last applied; null = operator-created. */
  seedHash: string | null;
  operatorModified: boolean;
}
export interface SmartSeedPlan {
  insert: string[];
  update: string[];
  delete: string[];
  preserve: string[];
}
export function planSmartSeed(
  desired: readonly { id: string; hash: string }[],
  existing: readonly SmartSeedRow[],
): SmartSeedPlan {
  const plan: SmartSeedPlan = { insert: [], update: [], delete: [], preserve: [] };
  const desiredById = new Map(desired.map((d) => [d.id, d]));
  const existingIds = new Set(existing.map((e) => e.id));
  for (const d of desired) if (!existingIds.has(d.id)) plan.insert.push(d.id);
  for (const e of existing) {
    const d = desiredById.get(e.id);
    // Operator-modified flag, operator-created row, or content
    // drifted from the last-applied seed hash (an operator edit
    // the flag missed): preserved untouched, always.
    if (e.operatorModified || e.seedHash === null || e.hash !== e.seedHash) {
      plan.preserve.push(e.id);
      continue;
    }
    if (!d) {
      plan.delete.push(e.id);
      continue;
    }
    if (d.hash !== e.hash) plan.update.push(e.id);
    else plan.preserve.push(e.id);
  }
  return plan;
}

/** Deterministic content hash for seed provenance (FNV-1a, sync). */
export function seedContentHash(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `seed-${(hash >>> 0).toString(16)}`;
}

/** One desired seed row: id + the value the seed file declares. */
export interface SmartSeedDesiredRow {
  id: string;
  value: string;
}

/**
 * The one-table store the smart-seeding executor drives. `put`
 * writes value + provenance (seedHash/seedVersion,
 * operatorModified=false) in the SAME table operator writes use;
 * there is no second override table.
 */
export interface SmartSeedStore {
  list(): Promise<Array<SmartSeedRow & { value: string }>>;
  put(id: string, value: string, hash: string, version: number): Promise<void>;
  remove(id: string): Promise<void>;
}

/**
 * Execute smart seeding (#7827 item 5): plan against live
 * provenance, then insert/update/delete/preserve exactly as
 * planned. The planner's only production caller path — the
 * seeding job (settings area) and the SupraSet store adapter.
 */
export async function applySmartSeed(
  desired: readonly SmartSeedDesiredRow[],
  store: SmartSeedStore,
  version: number,
): Promise<SmartSeedPlan> {
  const existing = await store.list();
  const plan = planSmartSeed(
    desired.map((d) => ({ id: d.id, hash: seedContentHash(d.value) })),
    existing,
  );
  const desiredById = new Map(desired.map((d) => [d.id, d]));
  for (const id of [...plan.insert, ...plan.update]) {
    const row = desiredById.get(id)!;
    await store.put(id, row.value, seedContentHash(row.value), version);
  }
  // Adoption: a pre-provenance row whose content already equals
  // the seed row is stamped seed-owned (content unchanged), so
  // future seed changes can update it; a differing row is an
  // operator row and stays preserved untouched.
  const existingById = new Map(existing.map((e) => [e.id, e]));
  for (const id of plan.preserve) {
    const row = desiredById.get(id);
    const current = existingById.get(id);
    if (
      row &&
      current &&
      current.seedHash === null &&
      !current.operatorModified &&
      current.hash === seedContentHash(row.value)
    ) {
      await store.put(id, row.value, seedContentHash(row.value), version);
    }
  }
  for (const id of plan.delete) await store.remove(id);
  return plan;
}

/**
 * #7827 item 5 — smart seeding for row areas (spine, providers,
 * capability routes): the same planner as settings, driven
 * against the area's own table with per-row provenance.
 * Content hash excludes volatile columns (timestamps), so an
 * operator write that changes a real column reads as drift
 * and is preserved; a seed-owned unmodified row updates when
 * the seed file changes; a removed seed row deletes only when
 * unmodified; operator-created rows (no seed hash) preserve.
 * Verified after execution: every desired row is present.
 */

export function seedRowContentHash(
  area: SpineSeedArea,
  cells: readonly (string | number | null)[],
): string {
  const volatile = new Set(area.volatileColumns ?? []);
  const basis = area.columns
    .map((column, i) => [column, cells[i] ?? null] as const)
    .filter(([column]) => !volatile.has(column));
  return seedContentHash(JSON.stringify(basis));
}

export async function applySmartSeedRows(
  area: SpineSeedArea,
  store: SeedRowStore,
  version: number,
): Promise<SmartSeedPlan> {
  const existing = await store.listSeedRows(area);
  const desired = area.rows.map((cells) => ({
    id: seedRowId(area, cells),
    cells,
    hash: seedRowContentHash(area, cells),
  }));
  const plan = planSmartSeed(
    desired.map((d) => ({ id: d.id, hash: d.hash })),
    existing.map((row) => ({
      id: row.id,
      hash: seedRowContentHash(area, row.cells),
      seedHash: row.seedHash,
      operatorModified: row.operatorModified,
    })),
  );
  const desiredById = new Map(desired.map((d) => [d.id, d]));
  for (const id of [...plan.insert, ...plan.update]) {
    const row = desiredById.get(id)!;
    await store.putSeedRow(area, row.cells, row.hash, version);
  }
  for (const id of plan.delete) await store.deleteSeedRow(area, id);
  // Adoption (see applySmartSeed): stamp identical pre-provenance rows.
  const existingById = new Map(existing.map((row) => [row.id, row]));
  for (const id of plan.preserve) {
    const row = desiredById.get(id);
    const current = existingById.get(id);
    if (
      row &&
      current &&
      current.seedHash === null &&
      !current.operatorModified &&
      seedRowContentHash(area, current.cells) === row.hash
    ) {
      await store.putSeedRow(area, row.cells, row.hash, version);
    }
  }
  const after = new Set((await store.listSeedRows(area)).map((r) => r.id));
  const missing = desired.filter((d) => !after.has(d.id));
  if (missing.length > 0) {
    throw new SeedVerificationError(area.name, desired.length, desired.length - missing.length);
  }
  return plan;
}

export interface SeedAreaRun {
  name: string;
  table: string;
  expected: number;
  count: () => Promise<number>;
  insert: () => Promise<void>;
}

/** Run seed areas empty->insert with expected-vs-actual verification. */
export async function runSeedAreas(areas: readonly SeedAreaRun[]): Promise<SeedAreaResult[]> {
  const results: SeedAreaResult[] = [];
  for (const area of areas) {
    const before = await area.count();
    if (before === 0) await area.insert();
    const after = await area.count();
    if (after < area.expected) {
      throw new SeedVerificationError(area.name, area.expected, after);
    }
    results.push({
      name: area.name,
      table: area.table,
      expected: area.expected,
      before,
      inserted: after - before,
      after,
      action: before === 0 ? "inserted" : "skipped-non-empty",
    });
  }
  return results;
}

/**
 * Issue #7654 — the ONE seeding mechanism (SupraReg owns,
 * SupraFlo executes on R2): empty table -> insert from seed
 * files, never upsert, never drift-repair in place. A non-empty
 * area is skipped untouched (pristine state comes from an empty
 * database + this mechanism, target-independent). Every inserted
 * area is verified against its expected count; a mismatch
 * refuses by name — success is never reported unverified.
 */
export interface SeedAreaPlan {
  /** Logical area name (SupraReg registry name). */
  name: string;
  /** D1 table the area's rows land in. */
  table: string;
  /** Rows the seed file declares for this area. */
  expected: number;
  /** Current persisted row count for the area. */
  count: () => Promise<number>;
  /** Insert the seed file's rows (called only when empty). */
  insert: () => Promise<void>;
}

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

/** Run seed areas in order: empty -> insert -> verify count. */
export async function runSeedAreas(
  plans: readonly SeedAreaPlan[],
): Promise<SeedAreaResult[]> {
  const results: SeedAreaResult[] = [];
  for (const plan of plans) {
    const before = await plan.count();
    if (before > 0) {
      results.push({
        name: plan.name, table: plan.table, expected: plan.expected,
        before, inserted: 0, after: before, action: "skipped-non-empty",
      });
      continue;
    }
    await plan.insert();
    const after = await plan.count();
    if (after !== plan.expected) {
      throw new SeedVerificationError(plan.name, plan.expected, after);
    }
    results.push({
      name: plan.name, table: plan.table, expected: plan.expected,
      before, inserted: after - before, after, action: "inserted",
    });
  }
  return results;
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
    if (e.operatorModified || e.seedHash === null) { plan.preserve.push(e.id); continue; }
    if (!d) { plan.delete.push(e.id); continue; }
    if (d.hash !== e.hash) plan.update.push(e.id); else plan.preserve.push(e.id);
  }
  return plan;
}

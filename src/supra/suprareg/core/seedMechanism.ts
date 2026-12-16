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

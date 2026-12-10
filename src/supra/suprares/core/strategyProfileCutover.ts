/**
 * Issue #7402 (S3) — the one-time, lazy, per-user cutover of live DO
 * strategy profiles into D1.
 *
 * SupraRes home (InvHub; #7402 S3, capability-folder ruling
 * 2026-12-10): the carry-over semantics live in this capability's
 * core/ — the cutover is the capability's residency move (DO → D1),
 * not a store implementation. The one barrel
 * (src/supra/suprares/index.ts) is the only importable entry.
 *
 * The discovery/scan D1 cutovers started EMPTY (old DO rows abandoned).
 * Profiles must NOT follow that: live DO profiles carry over, because
 * a user's saved strategies are their own data and silently dropping
 * them would be data loss.
 *
 * The cutover runs lazily on the first legacy profile read (list/get)
 * after deploy, only when BOTH the D1 binding and the DO sql handle
 * are present (i.e. the DO host): it copies each DO row the D1 store
 * does not already have, stamps it with the owner's current selected
 * broker, and records a marker row in `mas_strategy_profile_cutover`
 * so it never runs twice for the same user. It is idempotent and
 * concurrent-safe: copies are INSERT OR IGNORE by id, and the marker
 * insert is INSERT OR IGNORE too.
 *
 * Name clashes: a DO profile whose (case-folded) name already exists
 * in D1 is SKIPPED — D1 wins, first-wins — and counted, never
 * overwriting a profile the user created after the cutover.
 *
 * ADR 0044 tension, named plainly: ADR 0044 says no DO-to-D1
 * migration/backfill ever. This cutover IS a DO-to-D1 copy, done
 * because the owner directed it in this slice ("fix this as part of
 * this work") — it is recorded in the PR body as an owner-directed
 * cutover exception to ADR 0044, not a standing pattern. The DO rows
 * are left in place (never deleted) until the DO-independence
 * programme decides their fate; dormant users' profiles stay in DO
 * until their first legacy read after deploy.
 */
import { eq } from "drizzle-orm";
import type { BrokerId } from "../../../trading/brokerCatalog";
import {
  D1StrategyProfileStore,
  type D1StrategyProfileDb,
} from "../adapters/d1StrategyProfileAdapter";
import { masStrategyProfileCutover } from "../../../data/drizzleSchema";
import {
  nameKey,
  type StrategyProfileStore,
} from "../ports/strategyProfilePorts";

export interface StrategyProfileCutoverResult {
  /** DO rows copied into D1 on this run. */
  copied: number;
  /** DO rows skipped because D1 already has a profile with that name (D1 wins). */
  skipped: number;
  /** True when a marker row already existed — nothing was copied. */
  alreadyComplete: boolean;
}

export async function cutoverStrategyProfilesForUser(args: {
  db: D1StrategyProfileDb;
  doStore: StrategyProfileStore;
  userLogin: string;
  broker: BrokerId;
}): Promise<StrategyProfileCutoverResult> {
  const { db, doStore, userLogin, broker } = args;
  const marker = await db
    .select()
    .from(masStrategyProfileCutover)
    .where(eq(masStrategyProfileCutover.userLogin, userLogin))
    .limit(1);
  if (marker.length > 0) {
    return { copied: 0, skipped: 0, alreadyComplete: true };
  }

  const d1Store = new D1StrategyProfileStore(db);
  const d1Rows = await d1Store.list(userLogin);
  const doRows = await doStore.list(userLogin);
  const existingIds = new Set(d1Rows.map((row) => row.id));
  const existingNames = new Set(d1Rows.map((row) => nameKey(row.name)));

  let copied = 0;
  let skipped = 0;
  for (const row of doRows) {
    if (existingIds.has(row.id)) continue;
    if (existingNames.has(nameKey(row.name))) {
      skipped += 1;
      continue;
    }
    const inserted = await d1Store.insertCopy(row, broker);
    if (inserted) {
      copied += 1;
      existingIds.add(row.id);
      existingNames.add(nameKey(row.name));
    }
  }

  await db
    .insert(masStrategyProfileCutover)
    .values({
      userLogin,
      broker,
      copiedCount: copied,
      skippedCount: skipped,
      completedAt: new Date().toISOString(),
    })
    .onConflictDoNothing();

  return { copied, skipped, alreadyComplete: false };
}

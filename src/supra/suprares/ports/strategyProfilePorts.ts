/**
 * Issue #2337 (#1976 step 2, ADR 0022 D-I step 2) — strategy-
 * profile port: per-user saved strategy profiles (issue #28).
 *
 * ADR D-0 ruled this family DO-resident behind a port: per-user
 * config CRUD whose readers/writers are the owning user's
 * orchestrator surfaces. Name uniqueness (per user,
 * case-insensitive, trimmed) was enforced by read-then-write in
 * code with no storage constraint — correct only under
 * per-instance serialization (menu property (b)), which is
 * therefore genuinely consumed, not presumed (step-2 audit
 * §2.6, judgement call recorded).
 *
 * THE UNIQUENESS INVARIANT IS PART OF THE PORT CONTRACT: the
 * key is a normalized expression (trim + case-fold), not stored
 * data, so enforcement is the check-then-write unit itself —
 * on the DO adapter it runs INSIDE the transaction aspect
 * (withTransaction) when the host supplies the transaction-
 * capable storage object, making check + insert/update one
 * unit rather than merely serialized (R-3 ruling on #2337:
 * fix with disclosure; no schema UNIQUE retrofit on existing
 * per-instance tables). The SQL adapter also verifies
 * affected rows on update/delete (ADR D-E.2): a write that
 * lands on no row — or leaves the row in a state other than
 * the one written — throws instead of reporting success.
 * Behaviour changes are confined to silently-wrong cases.
 *
 * The store enforces only identity and per-user name
 * uniqueness. Spec VALIDATION is the caller's job
 * (validateStrategyProfile in strategyProfile.ts) — routes and
 * services validate before writing.
 *
 * This module carries the port interface and its options ONLY
 * (ADR 0002 R1/R2). Adapters: src/data/doSqliteStrategyProfileAdapter
 * .ts (production), src/data/inMemoryStrategyProfileAdapter.ts (test
 * double), and the D1 adapter in this capability
 * (adapters/d1StrategyProfileAdapter.ts). The interface moved here
 * from src/trading/options/strategyProfileStore.ts, which is now a
 * re-export shim over the capability barrel.
 *
 * SupraRes home (InvHub; #7402 S3, capability-folder ruling
 * 2026-12-10): strategy profiles are research artifacts, and this
 * port is the capability's contract — the one barrel
 * (src/supra/suprares/index.ts) is the only importable entry.
 */

import type { BrokerId } from "../../../trading/brokerCatalog";
import type { StrategyProfile, StrategyProfileSpec } from "../../../trading";
import type { ScanSqlExecutor } from "../../../data/scanRunPorts";

/** The normalized name key: trim + case-fold. Part of the port contract. */
export function nameKey(name: string): string {
  return name.trim().toLowerCase();
}

export function duplicateNameError(name: string): Error {
  return new Error(`A profile named "${name.trim()}" already exists`);
}

/** Name-ascending order (case-insensitive, then case, then id). Part of the port contract. */
export function compareByName(a: StrategyProfile, b: StrategyProfile): number {
  const keyA = a.name.toLowerCase();
  const keyB = b.name.toLowerCase();
  if (keyA !== keyB) return keyA < keyB ? -1 : 1;
  if (a.name !== b.name) return a.name < b.name ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** The one profile-id minter (#5175): one format, one site — every adapter defaults to it. */
export function newStrategyProfileId(): string {
  return `profile_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Issue #7402 (S3): broker provenance on a stored profile. A row
 * stamped with a broker serves only that broker's tenant; a row with
 * no stamp reads as the legacy broker — the family's
 * legacy-default discipline (cf. normalizeDiscoveryRunBroker /
 * normalizeScanRunBroker, which predate the multi-broker catalog).
 */
export function normalizeStrategyProfileBroker(value: unknown): BrokerId {
  return value === "alpaca" || value === "public" || value === "tastytrade" ? value : "etrade";
}

export interface StrategyProfileStore {
  /** Create a profile at version 1. Throws on a duplicate name (per user, case-insensitive). */
  create(userLogin: string, name: string, spec: StrategyProfileSpec, options?: { broker?: BrokerId }): Promise<StrategyProfile>;
  /** All of the user's profiles, name ascending. With `broker`, only that broker's rows. */
  list(userLogin: string, options?: { broker?: BrokerId }): Promise<StrategyProfile[]>;
  get(userLogin: string, id: string, options?: { broker?: BrokerId }): Promise<StrategyProfile | null>;
  /** Case-insensitive, trimmed name lookup. */
  getByName(userLogin: string, name: string): Promise<StrategyProfile | null>;
  /**
   * Replace the spec (and optionally rename) — version + 1, updatedAt
   * refreshed. Returns null when the profile does not exist for the
   * user; throws on a rename that clashes with a DIFFERENT profile.
   */
  update(userLogin: string, id: string, spec: StrategyProfileSpec, name?: string): Promise<StrategyProfile | null>;
  delete(userLogin: string, id: string): Promise<boolean>;
}

export interface StrategyProfileStoreOptions {
  idFactory?: () => string;
  /** Injectable clock for deterministic tests; defaults to wall clock. */
  now?: () => Date;
}

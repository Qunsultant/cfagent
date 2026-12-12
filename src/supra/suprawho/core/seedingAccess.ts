/**
 * Issue #7523 — SupraWho seeding access: who may trigger a re-seed
 * on demand. The on-demand trigger is runnable by platform admins
 * and tenant admins (owner, 2026-12-10). The route resolves the
 * caller's admin status through the existing membership stores and
 * applies this one rule — no second access rule, no per-surface
 * variation.
 */
export interface SeedingAccess {
  /** The caller holds a live platform-admin binding. */
  isPlatformAdmin: boolean;
  /** The caller is a tenant admin (for the tenant the trigger scopes to). */
  isTenantAdmin: boolean;
}

/** True when the caller may trigger a re-seed. */
export function canTriggerReseed(access: SeedingAccess): boolean {
  return access.isPlatformAdmin || access.isTenantAdmin;
}

/** The refusal a non-admin caller gets, naming the rule. */
export function seedingAccessRefusal(): string {
  return "Re-seeding requires a platform admin or a tenant admin.";
}

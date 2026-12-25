/**
 * Issue #8541 — tenant parent ensure, the one mechanism.
 *
 * S6 (#8489) added tenant_id FKs to tenants(id) across the
 * homogeneous family, but tenants rows were only ever seeded
 * (iros/primary). A login-derived tenant (login:<login>, #4602)
 * has no parent row, so the first write naming it — first-run
 * account setup — failed FK and rendered
 * FAILURE_UNEXPECTED_ERROR. Adapters that write tenant-FK rows
 * ensure the parent first with insert-or-ignore; the FK is
 * never relaxed, and an existing tenant row is never modified.
 */
import { tenants } from "./drizzleSchema";

/** The insert-or-ignore statement ensuring one tenants parent row. */
export function ensureTenantParentQuery(
  db: { insert: (table: typeof tenants) => any },
  tenantId: string,
  nowMs: number = Date.now(),
) {
  const login = tenantId.startsWith("login:") ? tenantId.slice("login:".length) : null;
  return db
    .insert(tenants)
    .values({
      id: tenantId,
      kind: login ? "personal" : "real",
      displayName: login ?? tenantId,
      createdAt: new Date(nowMs).toISOString(),
    })
    .onConflictDoNothing();
}

/** Ensure the tenants parent row exists before a child write. */
export async function ensureTenantParent(
  db: { insert: (table: typeof tenants) => any },
  tenantId: string | null | undefined,
  nowMs: number = Date.now(),
): Promise<void> {
  if (!tenantId) return;
  await ensureTenantParentQuery(db, tenantId, nowMs);
}

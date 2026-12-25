/**
 * Test-only seed for the payments ledger gate (#5572) on D1.
 *
 * Issue #8482: the ledger clients dispatch in-process to the
 * agentic-payments handler, whose gate reads the service
 * identity's memberships from the D1 store wired from AGENT_DB —
 * no injected store, no stub namespace. Harnesses that drive the
 * clients therefore bind a FakeD1/MockD1 as AGENT_DB and seed the
 * provisioned tenant-admin binding here, synchronously over the
 * fixture's sqlite handle (the harnesses are sync factories).
 */
import { serviceUserInternalUserId } from "@supra/sec/identity/serviceIdentity";

interface SqliteLike {
  prepare(sql: string): { run(...params: unknown[]): unknown };
}

export function seedLedgerGateMembership(
  db: { sqlite: SqliteLike },
  serviceLogin: string,
  tenantId = "tenant-a",
): void {
  const membership = {
    membershipId: `m-gate-${serviceLogin}`,
    internalUserId: serviceUserInternalUserId(serviceLogin),
    tenantId,
    roleBindings: [
      { role: "tenant-admin", scope: "tenant", grantedBy: "admin-1" },
    ],
    createdBy: "admin-1",
    createdAtMs: Date.now(),
  };
  db.sqlite
    .prepare(
      `INSERT OR REPLACE INTO iaaa_memberships
         (id, internal_user_id, tenant_id, role, status, granted_by,
          granted_at_ms, expires_at_ms, revoked_at_ms, revoked_reason,
          membership_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      membership.membershipId,
      membership.internalUserId,
      tenantId,
      "tenant-admin",
      "active",
      "admin-1",
      membership.createdAtMs,
      null,
      null,
      null,
      JSON.stringify(membership),
    );
}

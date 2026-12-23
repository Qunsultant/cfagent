/**
 * Issue #6151 — classify a caller's nav persona from the
 * resolved tenant + memberships. Moved from
 * src/server/routes/nav.ts (#7838) so every door that needs the
 * persona (nav availability, the screener audience check)
 * reuses the ONE machinery instead of re-deriving it.
 *
 * Platform-admin via holdsPlatformAdmin (reused); tenant-admin
 * via a live, non-revoked, tenant-scope binding in the resolved
 * tenant; else paid/non-paid by the resolved tier fact.
 */
import type { MembershipStore } from "../authz/authorization";
import type { StoreTier } from "../../../../data/commercialPorts";
import type { NavPersona } from "../../../../client/navConfig";
import { holdsPlatformAdmin } from "../../doors/iaaaGithubEndToEnd";

export async function classifyNavPersona(
  membershipStore: MembershipStore,
  internalUserId: string,
  tenantId: string,
  tier: StoreTier,
  nowMs: number,
): Promise<NavPersona> {
  if (await holdsPlatformAdmin(membershipStore, internalUserId, nowMs)) {
    return "platform-admin";
  }
  const memberships = await membershipStore.getMembershipsByUser(internalUserId);
  const isTenantAdmin = memberships.some(
    (m) =>
      m.tenantId === tenantId &&
      m.revokedAtMs === undefined &&
      m.roleBindings.some(
        (b) =>
          b.role === "tenant-admin" &&
          b.scope === "tenant" &&
          (b.expiresAtMs === undefined || b.expiresAtMs > nowMs),
      ),
  );
  if (isTenantAdmin) return "tenant-admin";
  return tier === "Subscribed" ? "paid" : "non-paid";
}

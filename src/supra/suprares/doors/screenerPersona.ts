/**
 * Issue #7838 — screener caller persona + audience minimum.
 *
 * Classification reuses the ONE nav machinery
 * (classifyNavPersona: platform-admin / tenant-admin / paid /
 * non-paid from memberships + tier) and the ONE mapping
 * (nav-config.json personaDefaults: platform-admin → admin,
 * tenant-admin → tenant, paid/non-paid → consumer). No second
 * persona derivation lives here.
 *
 * Defined principal kinds:
 * - service-token: a tenant-bound service token (verifyServiceToken
 *   already proved the tenant) classifies as "tenant" — it may
 *   act for its tenant, never as platform/admin.
 * - api-key / bearer-jwt (MCP credentials): user-scoped, no
 *   admin claim — "consumer".
 * - session without a wired internalUserId (legacy session): the
 *   consumer floor — authenticated, user-scoped, no admin claim
 *   (the nav endpoint refuses persona DISPLAY for such sessions;
 *   operation access at the consumer minimum does not). A
 *   classification store
 *   failure for an identified session degrades to the consumer
 *   floor (the admin legs are membership facts; consumer is the
 *   minimum every authenticated caller meets) — never above it.
 *
 * Audiences nest consumer ⊆ tenant ⊆ platform ⊆ admin; an
 * operation's audience is its minimum persona.
 */
import type { Env, SessionData } from "../../../types";
import { classifyNavPersona } from "@supra/sec/identity";
import { wiredMembershipStore } from "@supra/sec/sessions/session";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";
import { createCommercialAdapter } from "../../../data/createCommercialPorts";
import { createSubscriptionAdapter } from "../../../data/createSubscriptionPorts";
import { resolveEffectiveTier } from "../../../data/subscriptionPorts";
import type { NavPersona } from "../../../client/navConfig";
import { navConfigData } from "@supra/exp";
import {
  PERSONA_IDS,
  type PersonaId,
} from "../../supraset/core/personaSettings";

export type ScreenerAudience = PersonaId;

export interface ScreenerCaller {
  userLogin: string;
  principalKind: string;
  session?: SessionData | null;
}

export const SCREENER_AUDIENCE_FORBIDDEN = "SCREENER_AUDIENCE_FORBIDDEN";

/** The one NavPersona → persona mapping (nav-config data). */
export function personaForNavPersona(navPersona: NavPersona): PersonaId {
  const mapped = (
    navConfigData.personaDefaults as unknown as Record<string, string>
  )[navPersona];
  return (PERSONA_IDS as readonly string[]).includes(mapped)
    ? (mapped as PersonaId)
    : "consumer";
}

/** Audience minimum check: persona rank must meet the operation's. */
export function personaMeetsAudience(
  persona: PersonaId | null,
  audience: ScreenerAudience,
): boolean {
  if (!persona) return false;
  return PERSONA_IDS.indexOf(persona) >= PERSONA_IDS.indexOf(audience);
}

export async function classifyScreenerCaller(
  env: Env,
  caller: ScreenerCaller,
  nowMs: number = Date.now(),
): Promise<PersonaId | null> {
  if (caller.principalKind === "service-token") return "tenant";
  if (caller.principalKind === "api-key" || caller.principalKind === "bearer-jwt") {
    return "consumer";
  }
  // Queued async-job execution runs as the system principal acting
  // for the job's login: user-scoped, no admin claim — consumer.
  if (caller.principalKind === "system" && caller.userLogin) {
    return "consumer";
  }
  const internalUserId = caller.session?.internalUserId;
  if (!internalUserId) return caller.userLogin ? "consumer" : null;
  try {
    const membershipStore = wiredMembershipStore(env);
    const tenantId = resolveIaaaTenant(env);
    // Tier fact for paid/non-paid; both map to consumer, so a
    // billing-store miss degrades to Free rather than refusing —
    // the admin legs above it are membership facts, not tier.
    let tier: "Free" | "PayPerUse" | "Subscribed" = "Free";
    const commercial = createCommercialAdapter(env);
    const subscriptions = createSubscriptionAdapter(env);
    if (commercial && subscriptions) {
      const [account, rows] = await Promise.all([
        commercial.getAccount(internalUserId).catch(() => null),
        subscriptions.listSubscriptions(internalUserId).catch(() => []),
      ]);
      tier = resolveEffectiveTier(account, rows, nowMs);
    }
    const navPersona = await classifyNavPersona(
      membershipStore,
      internalUserId,
      tenantId,
      tier,
      nowMs,
    );
    return personaForNavPersona(navPersona);
  } catch {
    return "consumer";
  }
}

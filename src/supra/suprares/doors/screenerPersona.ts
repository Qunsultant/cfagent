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

/**
 * The minimum persona for one nav surface, derived from the ONE
 * composition registry (nav-config.json personaCompositions):
 * the lowest persona (consumer < tenant < platform < admin)
 * whose composition contains the surface id. Consumer surfaces
 * are research/execution only; schedules/jobs surfaces first
 * appear in tenant, workflow/agent surfaces in platform, and
 * platform-admin/security surfaces in admin — the door audience
 * is that derivation, never a hand-carried literal. An unknown
 * surface yields null and every caller is refused (fail closed).
 */
export function minimumPersonaForSurface(surfaceId: string): PersonaId | null {
  const compositions = navConfigData.personaCompositions as unknown as Record<
    string,
    readonly string[]
  >;
  for (const persona of PERSONA_IDS) {
    if (compositions[persona]?.includes(surfaceId)) return persona;
  }
  // Deep-link / sub surfaces not separately governed by a
  // composition derive from their registry audience (routes,
  // subMenus, deepLinkSurfaces) — same one registry, fail closed
  // when nothing names the surface.
  const data = navConfigData as unknown as {
    routes?: { id: string; audience?: string }[];
    subMenus?: Record<string, { id: string; audience?: string }[]>;
    deepLinkSurfaces?: { surface: string; audience?: string }[];
  };
  const audienceOf = (audience?: string): PersonaId | null =>
    (PERSONA_IDS as readonly string[]).includes(audience ?? "")
      ? (audience as PersonaId)
      : null;
  const route = data.routes?.find((r) => r.id === surfaceId);
  if (route) return audienceOf(route.audience);
  const [parent, sub] = surfaceId.split(":");
  const subItem = sub
    ? data.subMenus?.[parent]?.find((i) => i.id === sub || i.id === surfaceId)
    : undefined;
  if (subItem) return audienceOf(subItem.audience);
  const deep = data.deepLinkSurfaces?.find((d) => d.surface === parent);
  if (deep && sub) return audienceOf(deep.audience);
  return null;
}

/** Generic door guard (#7838): any door naming its surface enforces
 * the persona minimum server-side with the coded refusal. */
export function personaDoorRefusal(
  operationName: string,
  surfaceId: string,
  persona: PersonaId | null,
): { error: string; code: string } | null {
  const minimum = minimumPersonaForSurface(surfaceId);
  if (minimum === null) {
    return {
      error: `Forbidden: surface ${surfaceId} has no persona composition; refusing fail-closed.`,
      code: SCREENER_AUDIENCE_FORBIDDEN,
    };
  }
  return personaMeetsAudience(persona, minimum)
    ? null
    : audienceRefusalBody(operationName, minimum, persona);
}

/** The coded 403 body every screener/InvHub door refuses with. */
export function audienceRefusalBody(
  operationName: string,
  audience: PersonaId,
  persona: PersonaId | null,
): { error: string; code: string } {
  return {
    error: `Forbidden: operation ${operationName} requires the ${audience} audience; the caller's persona is ${persona ?? "unclassified"}.`,
    code: SCREENER_AUDIENCE_FORBIDDEN,
  };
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

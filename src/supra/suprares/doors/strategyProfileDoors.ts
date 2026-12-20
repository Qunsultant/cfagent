/**
 * Issue #7402 (S3) — the saved-strategy-profiles doors (SupraRes).
 *
 * SupraRes home (InvHub; #7402 S3, capability-folder ruling
 * 2026-12-10): the neutral profiles reads live here as doors — they
 * validate and route into the capability's stores; doors execute
 * nothing beyond the store read. The router
 * (src/server/routes/handlers/brokerOptions.ts) matches the path and
 * delegates here; the one barrel (src/supra/suprares/index.ts) is
 * the only importable entry.
 *
 * User records, not broker-produced data, so no catalog gate (the
 * scans list's ungated parity): the store's broker filter is the
 * scoping, and a profile another broker owns reads exactly like a
 * missing one (404). A store that is not bound fails closed with a
 * coded 502, never a raw 500 and never an empty success. The
 * envelopes match the neutral family: `{ broker, environment,
 * <key> }`, with the stored row spread after the envelope keys on
 * the by-id read.
 */
import type { BrokerId } from "../../../trading";
import { unauthenticatedResponse } from "../../../server/routes/handlers/routeIdentity";
import type { StrategyProfileStore } from "../ports/strategyProfilePorts";
import {
  audienceRefusalBody,
  minimumPersonaForSurface,
  personaMeetsAudience,
} from "./screenerPersona";
import type { PersonaId } from "../../supraset/core/personaSettings";

/** InvHub surface governing these doors; audience derived from personaCompositions. */
export const STRATEGY_PROFILE_SURFACE = "options-screener:strategy-panel";

/** The coded answer for a failed profiles read (SW-54: a named 502, never a raw 500). */
export const STRATEGY_PROFILES_FAILED_CODE = "BROKER_STRATEGY_PROFILES_FAILED";

/** What the profiles doors need: the store, the resolved broker, and the request identity. */
export interface StrategyProfileDoorDeps {
  /** The strategy-profiles store from the env-aware build (D1 when bound). */
  store: StrategyProfileStore;
  /** The tenant's selected broker — the only broker whose rows serve. */
  broker: BrokerId;
  environment: string;
  userLogin: string;
  /** False when the D1 binding is absent: the doors fail closed before any read. */
  d1Bound: boolean;
  /**
   * The caller's classified persona (#7838/#7946). Undefined only
   * for internal callers that already enforced; a classified or
   * unclassified (null) persona below the surface audience is a
   * coded 403 before any store read.
   */
  persona?: PersonaId | null;
}

/** Reasons already end with a full stop when they come from the adapter, so
 *  appending another produced the `..` visible in every panel message.
 *  (Mirrors the stored-reads helper in brokerOptions.ts; the doors own
 *  their copy so the capability never imports from the router.) */
function sentence(reason: string): string {
  return reason.replace(/\.+$/, "");
}

function strategyProfilesFailedResponse(broker: string, reason: string): Response {
  return Response.json(
    {
      code: STRATEGY_PROFILES_FAILED_CODE,
      broker,
      message: `The selected broker (${broker}) could not read strategy profiles: ${sentence(reason)}.`,
      retryable: true,
    },
    { status: 502 },
  );
}

/**
 * Serve the profiles reads. Returns null when neither branch matches,
 * so the router falls through to its unknown-read 404.
 */
export async function handleStrategyProfileReads(
  deps: StrategyProfileDoorDeps,
  wants: { profiles: boolean; profileId: string | null },
): Promise<Response | null> {
  const { store, broker, environment, userLogin, d1Bound } = deps;
  if (deps.persona !== undefined && (wants.profiles || wants.profileId !== null)) {
    const audience = minimumPersonaForSurface(STRATEGY_PROFILE_SURFACE) ?? "admin";
    if (!personaMeetsAudience(deps.persona, audience)) {
      return Response.json(
        audienceRefusalBody("api_screener_strategy_profiles_read", audience, deps.persona),
        { status: 403 },
      );
    }
  }

  if (wants.profiles) {
    if (!userLogin) return unauthenticatedResponse();
    try {
      if (!d1Bound) {
        return strategyProfilesFailedResponse(broker, "the D1 store is not bound");
      }
      const profiles = await store.list(userLogin, { broker });
      return Response.json({ broker, environment, count: profiles.length, profiles });
    } catch (err) {
      return strategyProfilesFailedResponse(broker, err instanceof Error ? err.message : "the strategy profiles read failed");
    }
  }

  if (wants.profileId !== null) {
    if (!userLogin) return unauthenticatedResponse();
    try {
      if (!d1Bound) {
        return strategyProfilesFailedResponse(broker, "the D1 store is not bound");
      }
      const profile = await store.get(userLogin, wants.profileId, { broker });
      if (!profile) {
        return Response.json({ error: "strategy profile not found" }, { status: 404 });
      }
      // The profile carries its own broker provenance; the envelope keys
      // go last so the selected broker and environment are authoritative.
      return Response.json({ ...profile, broker, environment });
    } catch (err) {
      return strategyProfilesFailedResponse(broker, err instanceof Error ? err.message : "the strategy profile read failed");
    }
  }

  return null;
}

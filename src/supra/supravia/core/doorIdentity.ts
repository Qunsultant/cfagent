/**
 * SupraVia door identity + coded refusals (#8128 slice 6c-1, General
 * Copilot extraction) — moved verbatim from
 * src/supra/supraflo/core/pipelineGatewayOperations.ts into the SupraVia core home.
 *
 * One door discipline for every capability door (doors-and-layers
 * section 11.1): identity resolves first, gates second, dispatch
 * third. A call whose acting identity is missing, blank, or the
 * retired synthetic literal "default" is refused BEFORE any stub is
 * resolved — never defaulted, never substituted. Refusals are honest,
 * typed, and coded (MeshDoorError) so API and MCP doors generated
 * from the same operation definition surface the identical code.
 *
 * Consume via the @supra/via/door-identity subpath (server-only,
 * no barrel pull of the route-dispatch estate; precedent
 * @supra/sec/doors/*, @supra/pub/jobs). The @supra/via barrel also
 * re-exports these symbols for catalogue consumers.
 */


// ---------------------------------------------------------------------------
// Errors — honest, typed, coded (doors-and-layers §11.1)
// ---------------------------------------------------------------------------

export type MeshDoorErrorCode =
  | "identity_required"
  | "door_unavailable"
  // Issue #5057: the governed proposal filing leg's refusals — no
  // explicit human approval, no matching proposal, or no GitHub token.
  | "proposal_approval_required"
  | "proposal_not_found"
  | "proposal_filer_unavailable"
  | "goal_not_found"
  | "asset_not_found"
  // Issue #3535: the feed-job door's unknown/ambiguous job name.
  | "feed_job_not_found"
  // Issue #3536: the enrich-job door's unknown/ambiguous job name.
  | "enrich_job_not_found"
  // Issue #3537: the analyze-job door's unknown/ambiguous job name.
  | "analyze_job_not_found"
  // Issue #3538: the generate-job door's unknown/ambiguous job name.
  | "generate_job_not_found"
  // Issue #3539: the deliver-job door's unknown/ambiguous job name.
  | "deliver_job_not_found"
  // Issue #3540: the feedsrc-chain door's unknown/ambiguous
  // chain name, and a stage action that names no stage.
  // (Issue #4774 renamed the door's chain "pipeline chain" to
  // "feedsrc chain"; the refusal CODES are unchanged — a code is
  // an identifier clients may match, not a label.)
  | "pipeline_chain_not_found"
  | "pipeline_chain_stage_required"
  // Issue #2488: the generated screener door's (#7838; ex-mesh-screen-door)
  // fail-closed refusal codes — budget_denied (the S5 budget
  // door refused the paid path), price_unavailable (no stored
  // catalogue price), checkout_email_required (no receipt
  // email supplied for the chat turn — ask the user for it;
  // issue #4435).
  | "budget_denied"
  | "price_unavailable"
  | "checkout_email_required"
  // Issue #7146 (Gap 3): the approved-free quota cap refusal —
  // the gate's probe says the run is refused at the approved-free
  // quota cap (no checkout minted, no email may be demanded).
  | "approved_free_quota_exhausted"
  // Issue #2530: the screen door's dual-mode refusal codes —
  // nd_mode_unavailable (a non-deterministic run was requested
  // while SCREENER_ND_MODE is off; never a silent downgrade to
  // a deterministic screen), screen_intent_required (ND mode
  // without its intent, or an intent supplied without ND mode).
  | "nd_mode_unavailable"
  | "screen_intent_required"
  // Issue #2581: the options-strategy door's catalog refusal —
  // invalid_strategy_type (the requested strategy type does not
  // resolve against the engine's strategy catalog; refused
  // before any engine call).
  | "invalid_strategy_type"
  // Issue #4434 (S6/N5): the screen door's preset refusal —
  // preset_not_found (the requested presetId has no row for
  // the acting login — missing and foreign read identically,
  // no existence oracle; refused before any workflow start,
  // never a silent unfiltered run).
  | "preset_not_found";

export class MeshDoorError extends Error {
  readonly code: MeshDoorErrorCode;
  constructor(code: MeshDoorErrorCode, message: string) {
    super(message);
    this.name = "MeshDoorError";
    this.code = code;
  }
}

/**
 * The door's identity gate. Returns the trimmed acting login, or
 * throws identity_required — before the caller resolves any stub.
 */
export function requireActingLogin(
  actingLogin: string | undefined | null,
): string {
  const login = typeof actingLogin === "string" ? actingLogin.trim() : "";
  if (!login || login === "default") {
    throw new MeshDoorError(
      "identity_required",
      "This door requires the chat turn's acting identity (the signed-in user's login); " +
        "no identity was supplied, or the retired synthetic identity was presented. " +
        "Refusing before dispatch — identities are never defaulted.",
    );
  }
  return login;
}

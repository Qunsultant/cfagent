/**
 * SupraOps barrel (#9061) — delivery automation, gate/QA/proof.
 * The generation pipeline extracted to SupraKit generators
 * (#9170, solution section 16.3); generation/ retains the
 * review-owner registry data and SupraOne proof that consume
 * kit generators. Home slots core/ports/adapters/doors do not
 * exist yet, recorded truthfully in tests/one_way_register.json.
 */
export {
  DUTY_ROSTER,
  MANUAL_APPROVAL_ENABLED,
  REVIEW_OWNERS,
  type DutyRoster,
  type ReviewOwnerEntry,
} from "./generation/reviewOwners";
export {
  deriveSupraOneProof,
  supraOneProofRatchetFailures,
  type SupraOneCensus,
  type SupraOneProof,
} from "./generation/supraOneProof";

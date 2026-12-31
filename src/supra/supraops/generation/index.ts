/**
 * SupraOps generation — the one generation pipeline module home
 * (#8163; CTO-mbshr single owner, CDO-mha7 pipeline, collaborators
 * build modules). Consumers import this barrel only.
 */
export {
  GenerationError,
  catalogueParityViolations,
  generateOperationContractCases,
  generatePermissionCases,
  generatedOperationInvariants,
  missingSecurityMetadata,
  type GeneratedContractCase,
  type GeneratedPermissionCase,
  type GenerationOptions,
  type OperationDefinition,
  type PermissionPersona,
} from "./operationContractGenerator";
export {
  GenerationRunner,
  GeneratorRegistry,
  defaultGeneratorRegistry,
  operationContractGenerator,
} from "./generator";
export type { GeneratedArtifact, GenerationContext, Generator } from "./generatorContract";
export {
  OPERATION_CONTRACT_OPTIONS,
  operationContractArtifacts,
  operationContractDefinitions,
} from "./operationContractDefinitions";
export {
  deriveSupraOneProof,
  supraOneProofRatchetFailures,
  type SupraOneCensus,
  type SupraOneProof,
} from "./supraOneProof";
export {
  componentContractGenerator,
  generateComponentContract,
  validateComponentContract,
  type ComponentContractDefinition,
  type ComponentContractStep,
} from "./componentContractGenerator";
export {
  DUTY_ROSTER,
  MANUAL_APPROVAL_ENABLED,
  REVIEW_OWNERS,
  type DutyRoster,
} from "./reviewOwners";
export {
  codeownersGenerator,
  generateCodeowners,
  reviewOwnerEntryPaths,
  validateReviewOwners,
  type ReviewOwnerEntry,
} from "./codeownersGenerator";

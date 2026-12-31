/**
 * SupraKit generators — the one generation pipeline module home
 * (issue #9170, solution sections 16.3/16.5/16.12 step 3;
 * extracted move-as-is from SupraOps generation, #8163;
 * CTO-mbshr single owner, collaborators build modules).
 * Build-time only (solution 16.6): never shipped to the Worker.
 * The kit barrel re-exports these types only; build-time
 * consumers import this barrel.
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
export type {
  DutyRoster,
  GeneratedArtifact,
  GenerationContext,
  Generator,
  ReviewOwnerEntry,
} from "./generatorContract";
export {
  OPERATION_CONTRACT_OPTIONS,
  operationContractArtifacts,
  operationContractDefinitions,
} from "./operationContractDefinitions";
export {
  componentContractGenerator,
  generateComponentContract,
  validateComponentContract,
  type ComponentContractDefinition,
  type ComponentContractStep,
} from "./componentContractGenerator";
export {
  codeownersGenerator,
  generateCodeowners,
  reviewOwnerEntryPaths,
  validateReviewOwners,
} from "./codeownersGenerator";
export {
  CAPABILITY_CATALOGUE_PATH,
  capabilityCatalogueGenerator,
  projectCapabilityCatalogue,
} from "../projections/capabilityProjection";

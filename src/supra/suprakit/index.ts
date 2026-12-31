/**
 * SupraKit — the platform foundation kit (issues #9162, #9170).
 * One barrel per capability: definition contract, hybrid
 * creator, fail-closed validator. Generators/projections are
 * build-time only (solution 16.6), so this barrel re-exports
 * their types only and never pulls generator code into a
 * runtime bundle; build-time consumers import
 * generators/index directly. Bindings/operator/TCK land with
 * their slices (solution 16.5); no empty stub folders claim a
 * mechanism that does not exist.
 */
export * from "./definition/index";
export * from "./creator/index";
export * from "./validator/index";
export type {
  DutyRoster,
  GeneratedArtifact,
  GenerationContext,
  Generator,
  ReviewOwnerEntry,
} from "./generators/generatorContract";

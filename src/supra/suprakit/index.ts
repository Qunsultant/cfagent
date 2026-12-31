/**
 * SupraKit — the platform foundation kit (issue #9162, first code
 * slice). One barrel per capability: definition contract, hybrid
 * creator, fail-closed validator. Generators/projections/bindings/
 * operator/TCK folders land with their slices (solution 16.5);
 * no empty stub folders claim a mechanism that does not exist.
 */
export * from "./definition/index";
export * from "./creator/index";
export * from "./validator/index";

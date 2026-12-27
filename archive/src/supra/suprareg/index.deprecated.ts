// superseded-by: src/supra/suprareg/index.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * SupraReg — registry machinery (#7558 catalog + #7523/#7654 seed areas) — the ONE server barrel.
 * Consumers import via @supra/reg; no deep imports. SupraReg owns
 * catalog machinery, seeding mechanism, capability-route registry
 * bindings and spine seed rows; SupraFlo executes seeding.
 */
export * from "./core/catalogPorts";
export * from "./core/seedMechanism";
export * from "./core/seedRows";
export * from "./core/capabilityRoutes";
export * from "./core/capabilityBindings"; // #7829 capability registry bindings (one registry)
export * from "./adapters/seedRowStores";
export * from "./core/catalogService";
export * from "./store/d1CatalogAdapter";
export * from "./store/createCatalogPorts";
export * from "./seeding/fileDefinitions";
export * from "./seeding/seedingJobDefinition";
export * from "./seeding/seedIndex";
export { SEED_INDEX } from "./seeding/seedIndex.generated";
export * from "./api/catalogRoutes";
export * from "./integrity/index";
export * from "./catalogue/index"; // #7743 one catalogue/pickers
export * from "./core/capabilityDescriptor"; // #7610 One-Way census descriptor
export * from "./seeding/legacyTransforms";
export * from "./seeding/seedHandlers"; // #7951 capability seed handlers

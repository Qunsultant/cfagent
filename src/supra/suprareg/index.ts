/**
 * SupraReg public surface — the barrel, only importable entry.
 * Consumers import via the @supra/reg alias; no deep imports.
 * #7654: SupraReg owns the seeding mechanism + capability-route
 * registry bindings + spine seed rows; SupraFlo executes.
 */
export * from "./core/seedAreas";
export * from "./core/seedMechanism";
export * from "./core/seedRows";
export * from "./core/capabilityRoutes";
export * from "./adapters/seedRowStores";

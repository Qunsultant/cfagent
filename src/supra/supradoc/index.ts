/** SupraDoc barrel (#7153): config/core/ports/adapters/doors, one public surface. */
export * from "./config/index";
export * from "./core/types";
export * from "./core/registry";
export * from "./core/tabular";
export * from "./core/contentRenderers";
export * from "./core/engine";
export * from "./adapters/writer";
export * from "./adapters/fetch";
export * from "./adapters/serve";
export * from "./core/generateApply";
export * from "./core/reportAssets";
export * from "./ports/index";
export * from "./doors/index";

// Document publish/index legs (#7579 slice 5) export through
// @supra/doc/publish (init-cycle precedent), not this barrel.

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
export * from "./doors/mcpTools";

// Document publish/index legs (#7579 slice 5) export through
// @supra/doc/publish (init-cycle precedent), not this barrel.
export * from "./core/reportPipeline";
export * from "./core/stockArtifacts";
export * from "./core/generateJobs";
export * from "./core/renderers/discoveryReportPdf";
export * from "./core/renderers/opportunityHuntReportPdf";
export * from "./core/renderers/optionsReportPdf";
export * from "./core/renderers/researchReportPdf";
export * from "./core/renderers/screenerReportPdf";
export * from "./core/renderers/strategyReport";
export * from "./core/renderers/discoveryReportXlsx";
export * from "./core/renderers/researchReportXlsx";
export * from "./core/renderers/screenerReportXlsx";
export * from "./core/renderers/optionsReportXlsx";
export * from "./core/renderers/discoveryReportCsv";
export * from "./core/renderers/researchReportCsv";
export * from "./core/renderers/screenerReportCsv";
export * from "./core/renderers/goalScreenReports";
export * from "./core/renderers/screenerReportTemplate";
export * from "./core/renderers/pdfText";
export * from "./core/renderers/pdfDrawing";
export * from "./client/index";
/** Seed areas (#7951): SupraReg seeding consumes through the barrel only. */
export { SEED_AREAS as SUPRADOC_SEED_AREAS } from "./seeds/index";

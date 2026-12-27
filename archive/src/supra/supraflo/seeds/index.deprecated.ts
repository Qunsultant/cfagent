// superseded-by: src/supra/supraflo/seeds/index.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * SupraFlo seed set (#7827 item 1): job definition seed rows
 * (53 definitions smart-seeded into job_pipeline_definitions).
 * SupraFlo executes them; SupraTik schedules them.
 */
export * from "./jobDefinitions";
export * from "./vocabulary";
export * from "./jobCatalogue";
export * from "./jobDefinitionCatalog";
export * from "./jobDefinitionParamRegistry";
export * from "./jobDefinitionScheduling";

/** #7827 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "supraflo-seeds",
  owner: "supraflo",
  dependencies: ["suprareg", "supratap", "suprapub", "suprapod"],
  version: 1,
} as const;

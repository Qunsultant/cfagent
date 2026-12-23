/**
 * Schema component barrel.
 *
 * One schema-creation component owns the catalogue format +
 * registry, statement codes, the AOP-logged executor (including
 * the production recreate runner), the recreate planner / report
 * (in catalogue.ts), the DML catalogue, and the schema-equality
 * harness. The DDL catalogue entries themselves are derived in
 * `src/data/externalDdl.ts` from the externalized migration SQL —
 * import them from there, not through this barrel.
 */
export * from "./catalogueTypes";
export * from "./statementCodes";
export * from "./schemaErrors";
export * from "./catalogue";
export * from "./dmlCatalogue";
export * from "./dmlEntries";
export * from "./dmlExecutor";
export * from "./executor";
export * from "./equalityHarness";

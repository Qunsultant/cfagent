/**
 * SupraKno public surface — the ONE capability barrel
 * (docs/supra/suprahub.md §4: one barrel per capability,
 * implementation under src/supra/suprakno/).
 *
 * Owner: WisHub (CDO). SupraKno: institutional memory: reports, search, stored knowledge.
 *
 * Structure created 2026-12-15 ahead of DO-exit #7530
 * (adapter census, main e5107fa). D1 adapters landing here:
 * CanonicalReportStore, ResearchStore, Learnings, WorkspaceStore, StockCopilotStore, StockCopilotSurface. Consumers import via the barrel alias only;
 * no deep imports into capability internals.
 */
export { SUPRAKNO_IDENTITY } from "./core/identity";
export { D1LearningsStore } from "./adapters/d1LearningsAdapter";
export { D1StockCopilotPositionStore } from "./adapters/d1StockCopilotStoreAdapter";
export {
  D1StockCopilotActivityStore,
  D1StockCopilotControlStore,
  D1StockCopilotMemoryStore,
} from "./adapters/d1StockCopilotSurfaceAdapter";

export {
  deleteWorkspaceSqlFile,
  listWorkspaceSqlFiles,
  readWorkspaceSqlFile,
} from "./adapters/d1WorkspaceStoreAdapter";

export { writeWorkspaceSqlFile } from "./adapters/d1WorkspaceStoreAdapter";
/** Seed areas (#7951): SupraReg seeding consumes through the barrel only. */
export { SEED_AREAS as SUPRAKNO_SEED_AREAS } from "./seeds/index";
export { knowledgeCorpusSeedManifest } from "./seeds/knowledgeCorpusSeedManifest";
export * from "./corpusSync";
// Chat skill packs (#7614 architecture conformance): SupraVia composition
// consumes the skill sources through this barrel.
export { buildChatSkillSources } from "./core/skillPacks";

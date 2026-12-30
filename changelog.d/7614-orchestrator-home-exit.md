### Changed

- **Orchestrator home eliminated (#7614):** all 17 files formerly in
  `src/agents/orchestrator/` extracted to their owning capability homes
  (SupraTik, SupraFlo, SupraExp, SupraRes, SupraVia, SupraKno), split into
  modules of at most 300 lines behind Facade barrels, consumers migrated,
  deprecated bodies archived path-mirrored. Census: orchestrator files 17 to 0.

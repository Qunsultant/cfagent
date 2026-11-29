### Changed

- **Services (`#6769`, Epic `#6765`):** Extracted shared goal-chain runner (`src/services/goalChainRunner.ts`), agent schedule tool (`src/services/agentScheduleTool.ts`), unified GoF command registry (`src/services/platformCommandRegistry.ts` + `src/services/platformDomainCommands.ts`), and D1-backed MCP resource helpers (`src/services/workerMcpResources.ts`) so `ScheduledAgent`, `restToolBridge.ts`, and `payments.ts` have zero imports from `src/mcps/` and Worker-hosted MCP can execute tools and resources over D1 (`AGENT_DB`) without a Durable Object `DatabaseORM`.

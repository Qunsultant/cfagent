### Changed

- **Agentic Capabilities (`#6771`, Epic `#6765`):** Removed `/mcp` route handling from `src/agents/routes/mcpChatNlq.ts`, removed `this.mcp` (`waitForMcpConnections`, `ensureMeshMcpDiscovery`) from `src/agents/orchestrator.ts` (deprecating `src/agents/orchestrator/meshMcpClient.ts` in place in favor of `src/services/platformTurnTools.ts`), switched `src/agents/orchestrator/asyncJobs.ts` `mcp.tool` to `executePlatformCommand`, and removed `RemoteMcpClient` / `AI_SEARCH_MCP_ENDPOINT` fallback from `src/agents/aiSearchPaths.ts`.

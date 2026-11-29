### Changed

- **#6774** (`lane:cpo-dhmp`): Add UX conformance pin (`tests/mcp_ux_surfaces_6774.test.tsx`) verifying `McpApiExplorer.tsx`, `IaaaAdminPanel.tsx`, `ApiKeysPanel.tsx`, `ToolSearchTab.tsx`, and `WorkflowsHub.tsx` carry zero Durable Object MCP references, use `src/client/components/ui/` primitives, and consume `GET /api/mcp/catalog` + `POST /api/mcp`.

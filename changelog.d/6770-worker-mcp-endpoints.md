### Changed

- **MCP Endpoints (`#6770`, Epic `#6765`):** Added stateless Worker handlers `src/mcps/openaimp/workerHandler.ts` (`/mcp`, `/api/mcp`) and `src/mcps/scanner/workerScannerHandler.ts` (`/mcp/scanner`, `/mcp/scanner/*`) wired through `src/server/routes/platform.ts`, eliminating Durable Object (`ORCHESTRATOR_AGENT`, `OPTIONS_SCANNER_MCP`) dispatch for MCP HTTP endpoints and securing `/mcp/scanner` job reads with HMAC-SHA256 `receiptToken`s.

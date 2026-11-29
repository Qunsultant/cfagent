### Changed

- **#6773** (`lane:cpo-dhmp`): Register `FAILURE_MCP_SCANNER_RECEIPT_REQUIRED` in `src/outcomes/outcomeCatalog.json` and add AOP conformance pins (`tests/mcp_aop_conformance_6773.test.ts`) verifying externalized `workerSettings.mcp` config, structured logging, `establishMcpToolContext`, and `ExecutionContext` (`executionWaiter`) across Worker MCP & scanner handlers.

### Changed

- **BizCopilot administration is MCP-only (Qunsultant/cfagent#7985):** tenant, account, and channel administration in BizCopilot chat runs through the `manage_tenants`, `manage_accounts`, and `manage_channels` MCP tools over the existing page-route executors. The deterministic branches and regex parsers in the Orchestrator turn are deleted; the Orchestrator is a thin think wrapper for this capability.

### Changed

- **Options Copilot doors moved to SupraRes (Qunsultant/cfagent#8127):** `run_options_strategy_screen` and `options_copilot_stage_control` doors now live in `src/supra/suprares/doors/` instead of the Orchestrator folder; tool names, schemas, identity gate and audit unchanged. Originals archived under `archive/src/agents/orchestrator/`.
- **Options Copilot tools are direct SupraRes MCP doors (Qunsultant/cfagent#8127):** `run_options_strategy_screen` and `options_copilot_stage_control` command classes retired; both register directly on the one MCP server from the SupraRes operations registry, catalogue derived from that registry. Names, schemas, mcp:write scope, identity gate, queued execution and audit unchanged.

### Changed

- **Records/data commands are SupraRec direct doors (#7793):** `list_database_tables`, `query_table_data`, `manage_session_memory`, `get_audit_events` and the five `agentdb.*` projection reads moved off `PlatformCommandRegistry` (command classes + bootstrap registrations removed, registration baseline 166 → 153) into the SupraRec home (`@supra/rec`), generating `api_rec_*` REST routes and `mcp_rec_*` MCP tools from one schema per operation with scopes preserved (admin/write/read). Agent memory helpers, REST schema/audit/memory routes, the openaimp catalog and the queued mcp.tool executor reroute to the door; `agentDbReadCommands.ts` archived path-mirrored.
- Version bump: minor

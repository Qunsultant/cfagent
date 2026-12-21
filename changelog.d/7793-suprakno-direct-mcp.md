### Changed

Version bump: minor

- **SupraKno direct registration (#7793):** the seven KNOWLEDGE/WEB commands (`knowledge_search`, `query_platform_knowledge`, `execute_nlq`, `web_search`, `web_fetch`, `ai_search_financial_docs`, `ai_search_agent_search`) moved off `PlatformCommandRegistry` to direct registration from the SupraKno home (`@supra/kno`): one `doors/operations.ts` registry generates `api_kno_*` REST routes and `mcp_kno_*` MCP tools over the same core, with derived metadata in the v2 MCP server and dynamic tool scopes. Logic moved, never copied; the emptied web command files are archived path-mirrored. Provider-not-configured and other coded refusals are preserved in-band, never fabricated. Command-registry pin baseline lowered exactly 166 to 159. Named gap: the NLQ engine (`src/agents/nlq`) has not moved yet — `execute_nlq` uses an injected executor port and refuses coded (`nlq_execution_unavailable`) when no host orm/facade is bound.

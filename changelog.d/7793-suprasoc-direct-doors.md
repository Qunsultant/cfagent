### Changed

- **SupraSoc generated operations (Qunsultant/cfagent#7793):** manage_categories, manage_referrals, manage_external_ads, get_revenue_summary, and manage_tenants are defined once (defineDoor) in the SupraSoc home (BizHub, slug soc) feeding the single existing generator: generated api_soc_* REST routes via the SupraVia gateway registrar and mcp_soc_* MCP tools via registerDoors over the core biz service, with SupraReg/client/OpenAPI parity. Legacy command classes and domain-tool entry removed; bizCopilotTenantCommands archived path-mirrored.
- Version bump: minor

### Changed

- **SupraSoc direct doors (Qunsultant/cfagent#7793):** manage_categories, manage_referrals, manage_external_ads, get_revenue_summary, and manage_tenants moved off the deprecated PlatformCommandRegistry to direct registration from the SupraSoc home (BizHub, slug soc): one operations array derives api_soc_* REST routes and mcp_soc_* MCP tools over the core biz service. Registry baseline lowered 166 to 160; bizCopilotTenantCommands archived path-mirrored.
- Version bump: minor

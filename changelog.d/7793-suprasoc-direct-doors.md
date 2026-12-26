### Changed

- **SupraSoc direct doors (Qunsultant/cfagent#7793):** manage_categories, manage_referrals, manage_external_ads, get_revenue_summary, and manage_tenants moved off the deprecated PlatformCommandRegistry to direct registration from the SupraSoc home (BizHub, slug soc): one operations array derives api_soc_* REST routes and mcp_soc_* MCP tools over the core biz service. Registry baseline exact-recounted to 137 (main actual 143, stale 160 baseline); legacy census 524 api + 311 mcp, 24 migrated definitions; bizCopilotTenantCommands archived path-mirrored.
- Version bump: minor

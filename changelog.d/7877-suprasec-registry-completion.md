### Added

- **SupraSec registry completion (Qunsultant/cfagent#7877):** all 72 `/api/v2/sec/*` routes are now registered operations or named exclusions — 70 operations (5 security-settings service + 65 route) generate `api_sec_*` API doors and `mcp_sec_*` MCP tools with identical remainder from one registry/schema; the 2 deprecated role-grants aliases (#6165) are named-excluded and keep serving API-only. Existing paths and handler auth gates unchanged.

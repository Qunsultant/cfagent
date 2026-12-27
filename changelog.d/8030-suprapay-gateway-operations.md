### Changed

- **SupraPay one-definition operations (#8030 successor, gateway #8769):** the ten payment operations are defined once in `src/supra/suprapay/operations.ts`; the one Hono middleware gateway generates the `api_pay_<operation>` REST/OpenAPI surface and `registerMcpOperations` the MCP tools (served names canonical mcp_pay_<operation>, authored overrides refused, scope `mcp:payments` unchanged, HITL confirm preserved). Legacy command implementations retired zero-live (agentic-payment commands archived path-mirrored); legacy census 268 -> 253 MCP entries.

Version bump: minor

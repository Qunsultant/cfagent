### Changed

- Payment tools (draft/confirm/gateways/transactions, paid screener/research/wallet, budget check/read/overview) now register directly from the SupraPay home (`src/supra/suprapay/doors/operations.ts`) with generated `api_pay_*` v2 routes from the same operations array, instead of PlatformCommandRegistry commands (Qunsultant/cfagent#7793). Served MCP names and `mcp:payments` scope are preserved; the `mcp_pay_*` rename is a named gap pending a coordinated consumer rename.
- Version bump: minor

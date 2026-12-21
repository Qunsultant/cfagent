### Changed

- **SupraMkt direct MCP/API doors (Qunsultant/cfagent#7793):** the 44 market/broker operations (market data, Alpaca, E*TRADE, Public.com, broker-neutral orders, account binding, trading limits) moved from `src/mcps/openaimp/*Commands.ts` into the SupraMkt home (`src/supra/supramkt/{core,doors,ports,adapters}`) and register directly as `mcp_mkt_*` MCP tools and `api_mkt_*` API routes generated from the one operations registry — no PlatformCommandRegistry registration, no SupraFlo in invocation. The 9 `foss_*` DeprecatedToolAlias registrations are removed (no legacy aliases end-state), the emptied command files are archived path-mirrored under `archive/`, and the #7793 registration baseline ratchets 166 → 113. Broker-neutral selection, paper-first defaults, and FILLED-only-on-explicit-success honesty are preserved in the moved core. #clo-arsi

Version bump: minor

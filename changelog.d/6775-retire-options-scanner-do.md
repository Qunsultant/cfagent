### Changed

- **#6775** (`lane:cpo-dhmp`): Retire `OptionsScannerMCP` DO (`OPTIONS_SCANNER_MCP` removed from `wrangler.jsonc`, Wrangler migration `v16` adds `deleted_classes: ["OptionsScannerMCP"]`, export removed from `src/server.ts` / `src/server/exports.ts`, `src/mcps/scanner/cloudflareWalletsScanner.ts` deprecated in place and recorded in `docs/architecture/planning/transition/deprecations.md`, `SessionStore` untouched for zero historical migration) and add permanent CI boundary gate `tests/mcp_zero_do_boundary.test.ts`.

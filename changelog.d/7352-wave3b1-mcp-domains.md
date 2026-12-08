### Added

- Consolidated `/mcp`, `/api/mcp`, `/api/mcp/catalog`, and `/mcp/scanner*` onto the unified `OpenAPIHono` + `@hono/mcp` mount (`src/api/v2/routes/mcpMountRoutes.ts`) and migrated Market Data, Schedules/Runs/Jobs, and IAAA domains onto declarative `OpenAPIHono` `createRoute` registrations (`src/api/v2/platformApp.ts`, `Part of #7352`).

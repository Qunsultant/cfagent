### Added

- **Unidirectional Agent -> Platform boundary gate (#6933, part of #6928):** `tests/unidirectional_do_boundary.test.ts` now fails the build on any direct or indirect Durable Object call from platform layers — direct `actorGateway` / `idFromName` / `idFromString` / `getAgentByName` use in value positions, banned value-imports (the gateway module, agent DO class modules, agent route handlers), and any transitive value-import closure reaching `cloudflareActorGateway`. Type-only imports are excluded throughout (they erase at compile time and cannot reach a DO). The allowlist is a ratchet baseline: every entry names its reason and owning issue, and a stale entry fails with instructions to remove it. ESLint `no-restricted-imports` in `eslint.config.mjs` carries the same ban for files a PR touches (type imports allowed; agent class modules matched by anchored regex, since a glob would also match the `src/agents/orchestrator/` directory).

### Changed

- **Auth quota reads D1 (#6933):** the quota usage/grant routes in `src/server/routes/auth.ts` now read the D1 user-request-quota port instead of the ScreenerAgent DO stub; the agent's own quota methods already used D1, so the route was the only DO leg.
- **Dead `listJobRuns` removed (#6933):** `src/server/routes/trading.ts` carried a dead `SCHEDULED_AGENT.listJobRuns` interface line; `/api/schedule/runs` already reads D1 job_run_records.
- **Agent route handlers moved (#6933):** `meshRegistryRoute` and `productCatalogRoute` moved from `src/agents/` to `src/server/routes/handlers/` (the #6934 precedent), with importers updated.
- **Pure helpers extracted (#6933):** `tradingAgentName` / `tradingAgentUserLogin` → `src/agents/tradingAgentName.ts`; `TICKER_INSTANCE_NAME` / `resolveTickerPushStaleAfterIntervals` → `src/agents/tickerAgentName.ts`; `loadPortfolioBook` → `src/services/portfolioBook.ts`. All re-exported from their original modules, so existing importers keep working.

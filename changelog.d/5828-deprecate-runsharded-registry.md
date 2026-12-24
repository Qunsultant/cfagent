### Deprecated

- chore(screener): retire `ScreenerAgent.runSharded` and `createScreenerStepRegistry` in place per §22 no-deletion rule (owner direction 2026-12-01) — renamed `runShardedRetired5828` / `createScreenerStepRegistryRetired5828`, marked `@deprecated`, recorded in `docs/architecture/planning/transition/deprecations.md` (#5828). Partial #5828: the screener.* steps stay live; their deletion is blocked on #4437's generic redefinition.

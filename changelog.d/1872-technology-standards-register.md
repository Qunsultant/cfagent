### Added

- Technology standards one home and technology register one home, split from #9173; foundations/technology locations are pointers only. Harvested the Pulumi, Backstage, and OPA decisions into the new register and redirected the regression pin to that canonical home.
- Regression/RCA: the prior generator only rewrote its existing test file and was absent from `gen:check`, so the claimed generated successor could drift; it now derives interval expectations from `src/client/pollingConfig.ts`, runs in `gen`/`gen:all`/`gen:check`, and checks for drift. The retired manual test is retained at `archive/tests/auto_refresh_config.deprecated.ts` with its titles preserved; the recomputed `manualTest` baseline is 2,553.

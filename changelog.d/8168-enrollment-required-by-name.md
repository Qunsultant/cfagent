### Fixed

- Merge-queue enrollment (and the draft ready-flip) verdict is now required-checks-by-name from `config/auto-merge.json` `requiredChecks`, judged by the one mechanism `scripts/ci/enrollment-verdict.mjs`: advisory checks (Playwright rendered-page shards, coverage, auto-merge's own checks) are excluded and never block enrollment when every required check is green, and a required check missing from the rollup fails closed (#8168; regression after the #8277 advisory aggregator, live on #8335)

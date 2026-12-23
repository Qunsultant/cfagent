### Changed

- Playwright rendered-page tracking is advisory again in the ci.yml aggregator: a playwright-gate failure or cancellation (e.g. job timeout) no longer fails the required Test & Build check when fast gates pass, separate from the blocking screener tests (#8168)
- Playwright route universe is generated from the one nav catalogue — every route dispositioned template/hub/shell/exception with named reason/owner, explicit exclusions only, no pinned route count; nightly runs all configured routes, PRs run related routes plus shared/global critical smoke (#8168)
- Playwright workers/shards/waits/timeouts/screenshot threshold/server mode/URL overrides/exceptions/duration budget/fail-fast are externalized in config/quality-gates.json `ci.playwright`; shard/worker parallelism keeps the worst case inside the job timeout instead of cancelling at it (#8168)

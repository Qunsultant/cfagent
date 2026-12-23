### Changed

- Playwright rendered-page tracking is advisory again in the ci.yml aggregator: a playwright-gate failure or cancellation (e.g. job timeout) no longer fails the required Test & Build check when fast gates pass (#8168)

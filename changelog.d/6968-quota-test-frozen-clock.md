### Fixed

- **Payment workflow quota test no longer fails at the month boundary (#6968):** `tests/payment_workflow_quota_3263.test.ts` now freezes the clock (vitest fake timers at a fixed instant) so the seed and the flow share one time source — the quota period is the same UTC month no matter when the test runs. No production behavior change.

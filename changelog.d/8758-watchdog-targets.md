### Changed

- **Watchdog modularization slice 2/5 (#8758):** `watchdog.yml` thinned (1052 → 191 lines) to trigger/permissions/concurrency/env/one entrypoint per job; logic in `scripts/ci/watchdog/` targets + cadence gate, policy in `config/ci/watchdog.json` (closed-pr-sweep hourly, delegating to the `pr_closure` verdict core, no label bypass), replay fixtures; `config/watchdogs.json` and `scripts/ci/closed_pr_sweep.py` deprecated/archived path-mirrored, no bridges.

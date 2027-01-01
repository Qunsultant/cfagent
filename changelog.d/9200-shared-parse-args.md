### Changed

- **SupraOps scripts share one argument parser (Qunsultant/cfagent#9200):** `scripts/supraops/shared/parse-args.mjs` is the one parameterized implementation; changelog, startup-budget, and live-proof-support delegate to it, deleting three local parseArgs copies with behavior preserved.


### Changed

- **SupraOps scripts share one argument parser (Qunsultant/cfagent#9200):** `scripts/supraops/shared/parse-args.mjs` is the one parameterized implementation; changelog, startup-budget, and live-proof-support delegate to it, deleting three local parseArgs copies with behavior preserved.

- **Policy Gate merge_group aggregate (Qunsultant/cfagent#9200):** check (ai) renamed-generated leg is body-dependent and no longer ejects queued PRs in the diff-only aggregate (empty body); per-PR evaluation still enforces the Generation declaration naming the generator.

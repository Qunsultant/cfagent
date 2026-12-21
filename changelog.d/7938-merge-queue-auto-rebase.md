### Added

- **Merge-queue auto-rebase (Qunsultant/cfagent#7938):** ready `auto-merge`-labelled unqueued PRs rebase onto current `main` automatically on push to main (bounded, rebase-only, conflict named on PR, never enrolls). Workflow `merge-queue-auto-rebase.yml`, logic `scripts/ci/mergeQueueAutoRebase.mjs`, config `config/auto-merge.json` `autoRebase`, ADR 0048.

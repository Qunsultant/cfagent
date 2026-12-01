### Changed

- Hardened CI/CD workflows with pinned actions, least-privilege permissions, dependency checks, and coverage aggregation. All file paths, including workflow, CI, deployment, environment, rollout, quarantine, and pin-test changes, remain eligible for automatic queue enrollment behind required checks and merge-group validation; Dependabot remains excluded. Deployments use direct production smoke verification; versioned canary rollout is deferred to #7034 until candidate and stable versions have distinct URLs and version-specific metrics.

### Changed

- Hardened CI/CD workflows with pinned actions, least-privilege permissions, dependency checks, and coverage aggregation. Deployments use direct production smoke verification; versioned canary rollout is deferred to #7034 until candidate and stable versions have distinct URLs and version-specific metrics.

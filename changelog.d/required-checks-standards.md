### Changed

- SupraOps QA is now a required check by name in enrollment/auto-merge config and gating workflows; Policy Gate check (ac) (`scripts/supraops/verify/policy_gate/boundary/standards.py`) enforces the externalized standards allow/block in `config/full-verification.json` (trusted-base, diff-scoped, block wins, expired allow fails).

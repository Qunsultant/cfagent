# Security — fixtures

Executor `security` (scaffolded): auth fail-closed, permission matrix, secret/dependency/code scanning verdicts.

This folder holds reviewed expected-output records the specs compare against; generated or seeded by the mechanism, then reviewed as the baseline — an unreviewed experimental baseline is never compared against.

Grouping is by owning hub, then capability:
`tests/supra/supraivv/security/fixtures/<hub>/<capability>/`
(hub/capability ownership: `docs/supra/suprahub.md` section 3B;
machine-readable index: `tests/supra/supraivv/executors.json`).
Content lands in the owning capability's folder; an empty
hub/capability folder is structure, not coverage — coverage is
claimed only from generated proof in the executor's `proof/` tree.

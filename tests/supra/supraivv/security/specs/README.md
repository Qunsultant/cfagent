# Security — specs

Executor `security` (scaffolded): auth fail-closed, permission matrix, secret/dependency/code scanning verdicts.

This folder holds executable checks (the tests), generated from the definition wherever generation covers the behavior; manual only for custom behavior generation does not yet cover.

Grouping is by owning hub, then capability:
`tests/supra/supraivv/security/specs/<hub>/<capability>/`
(hub/capability ownership: `docs/supra/suprahub.md` section 3B;
machine-readable index: `tests/supra/supraivv/executors.json`).
Content lands in the owning capability's folder; an empty
hub/capability folder is structure, not coverage — coverage is
claimed only from generated proof in the executor's `proof/` tree.

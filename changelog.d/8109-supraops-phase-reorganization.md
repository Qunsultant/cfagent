### SupraOps phase reorganization (#8109)

- Moved every live `scripts/ci/` script into its SupraOps phase home under `scripts/supraops/<phase>/` (build, verify, deliver, release, operate, automate; shared at `scripts/supraops/shared/`), updating workflows, package scripts, config, tests, and docs in the same change. Duplicate db-evolution/check-migration-pins/rederive copies archived; survivors are `scripts/data/`.

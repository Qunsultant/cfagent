### SupraOps phase reorganization (#8109)

- Moved every live `scripts/ci/` script into its SupraOps phase home under `scripts/supraops/<phase>/` (build, verify, deliver, release, operate, automate; shared at `scripts/supraops/shared/`), updating workflows, package scripts, config, tests, and docs in the same change. Duplicate db-evolution/check-migration-pins/rederive copies archived; survivors are `scripts/data/`.

- DB evolution: transient `*_legacy` shape divergence syncs declaratively (drop + baseline recreate + journal adopt) instead of `DB_EVOLUTION_SCHEMA_DIVERGED`; other objects still fail closed. Proof case `legacy-sync` added.

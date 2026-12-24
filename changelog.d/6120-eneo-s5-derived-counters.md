### Changed

- **ENEO S5 (#6120): derived counters computed, never stored.** `mas_options_chain_cache.contract_count` and `research_runs.ideas_count` dropped by migration `20261224140000_eneo_s5_derived_counters_6120`; `contractCount` computed from `chains_json` on read in `ormFacade.getOptionsChain`; catalogue (`externalDdl`) now folds `DROP COLUMN` into table shape and emits `alter_table_drop_column_*` entries. Remaining `*_count` columns are recorded facts (redemption caps, bulk-move outcomes, job-stage units), dispositioned in #6120. #CDO-mha7

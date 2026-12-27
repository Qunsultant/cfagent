### Added

- **Daily mechanically generated SupraOne proof (Qunsultant/cfagent#8719, census Qunsultant/cfagent#8290):** one proof component in the one generation pipeline consumes the existing archive census and generates `src/generated/supraone-proof.generated.json` in `gen:all`/`gen:check`; unnamed survivors fail the verdict and rising gap counts fail the check named. No parallel census, no hand list.
- Retired flat manual tests/kv_bindings_removed.test.ts and tests/deprecated_dependency_census.test.ts into the generated mirrored SupraOps suite, titles/assertions preserved.
- Renamed CI job display name to exactly `Fast gates` (Mars decision 2026-12-27) so it satisfies the protectmain required status context; dedup anchor selectors and enrollment replay fixtures updated to the same name. Job id and needs graph unchanged.

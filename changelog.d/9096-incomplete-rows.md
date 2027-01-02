### Fixed
- Screener incomplete result: report bodies no longer sliced at a hardcoded 200k cap that destroyed 101-row JSON; oversize bodies offload to R2 past the externalized threshold in config/report-storage.json, full inline fallback coded, child-body parse failures coded in collation (#9096).
- Default screener presets externalized to config/screener-presets.json; Patterns section publishes screener_patterns_list with populated rows (#9096).

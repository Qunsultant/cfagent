### Fixed

- **Affected-test selection is depth-bounded so Fast gates stop timing out (Qunsultant/cfagent#8168):** unbounded transitive import closure through hub modules selected 2,154 behavior tests (the full suite in disguise) on PRs #8204/#8201/#8203, and all three Fast gates jobs were cancelled at the 30-minute timeout. Selection now stops at `affectedTestMaxDepth` hops (2, externalized in `config/ci/quality-gates.json`): the same three diffs select 82/807/161 tests. Changed tests and pin exclusion are unchanged; typecheck covers transitive compile breakage beyond the bound.

### Added
- Policy Gate check (ad) PR scope boundary: Scope-Product/Feature/Capability/Paths declaration measured against the generated changed-file census, parameters in `config/ci/pr-scope.json` (#9080).
- Issue definition validation: task template Plan/Design/Build/Verify Scope block, `validate_issue_definition.py`, required fields/phases externalized in `config/ci/pr-scope.json`; same definition measured by check (ad) in Verify (#9080).
- Enrollment rollup pagination: contexts paginated to exhaustion (page size in `config/ci/enrollment.json`), required checks past page one seen; advisory checks planted through `enrollDecision` never block (#9080).
- Line-scoped format check: one-line touch no longer inherits whole-file formatting debt; untouched debt named as baseline, changed unformatted lines block by name (#9080).
- Full verification: one named `::error` annotation per failing sub-step; planted CI suites wired as the `ci-planted` full-verification step (#9080).

### Fixed
- Inherited main-red stale pins (13 files/14 tests failing identically on main) fixed in this PR so required checks can go green: canonical nav hrefs, journal-derived catalog, gen:check ctrlk pin, async D1 kill-switch drill, api_pub_/mcp_pub_ naming, moved quality-gates config, baseline DML count, SupraFlo root shape, archived ApprovalsPanel imports (#9080).
- Catalog pin scope follows capability after the #7614 extraction; formatters import through the @supra/exp barrel (#9080).

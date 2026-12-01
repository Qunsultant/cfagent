### Added

- DTCG token-tier enforcement (#3833): stdlib-only auditor (`scripts/token-tiers-audit.mjs`) + committed baseline (`tests/token_tiers_baseline_3833.json`, zero violations on main) + regression gate (`tests/token_tiers_gate_3833.test.ts`) covering theme equivalence (140/140/140 roles), tier inversions, Tier 3 literals, `--color-*` placement, and brand-token use.
- Rule-of-Three survivor register (`tests/rule_of_three_survivors_3833.json` + gate): the six deviation families (margins ratchet, ui-grow, ui-clip, ui-workspace-grid, truncation pair, SummaryCard cap) registered with justifications and pinned counts; a family with no registered justification fails.
- Anti-drift manifest (`tests/anti_drift_manifest_3833.json` + gate): the single inventory of the design-system guards — all four §6.3 checks plus contrast drift, tokens:gen drift, token tiers, and RoT survivors — with a gate proving each check still exists and still asserts.
- Audit report (`docs/plans/UX/baseline/token-tiers-3833-audit.md`) recording the tier model as implemented and the doc-vs-code gaps.

### Changed

- Standards doc §6.1/§6.3 wording corrected to the implemented bar: the third button variant is Danger (ghost folds to Secondary); style conformance is the inline-style ratchet (per-file baselines + ceiling 551), not an absolute ban.

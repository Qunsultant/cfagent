### Added

- WCAG 2.2 AA conformance is now measured and gated (#3830): `scripts/wcag-audit.mjs` audits the client tree against the §2.1 bar, `tests/wcag_baseline_3830.json` records the baseline (127 findings on main `39faa3d`), `tests/wcag_gate_3830.test.ts` fails CI on new regressions, and `docs/plans/UX/baseline/wcag-3830-audit.md` is the audit report. Token-pair contrast stays owned by the existing drift test; the gate cross-checks it.

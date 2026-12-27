### Changed
- Docs: correct successor rule to same-PR by default, successor only when same-PR genuinely impossible (owner correction 2026-12-26); governing text in docs/supra/supraops.md §11, pointers in gitops and templates.
- Docs: document CI required-checks reality in docs/supra/supraops.md §19.4/§22, pointer in machinery-reference: protectmain spec was five required checks, SupraOps QA never in spec; owner decision 2026-12-26 make SupraOps QA sixth required check, bypass list empty (nobody skips), archive census successorLess restored 575 -> 519 in this PR.
- Fixed: restore 56 `superseded-by` markers stripped from archive files in #8941 and regenerate `config/archive-census-baseline.json` (successorLess 575 -> 519, unmarked 560 -> 504); archive census passes on the restored count.
- Fixed: Policy Gate doc-sync exemption no longer skips duplicate-stamp rejection — exemption waives only owning-doc obligation; stamp check runs regardless (defect proven by #8952 stamped paragraphs merging; stamped lines themselves are CFO fix-forward, not removed here). Planted tests: stamp+exemption fails, distinct+exemption passes.


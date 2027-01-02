### Changed

- SupraTap one parameterized acquisition job: declared universe/dataset/primary/gap-fill/freshness/shard-size/concurrency parameters, Template Method dataset strategies, declared universe dependency, merged provenance with delayed completeness, and the wired `feed.acquire` pipeline step consumer; the index-list delegate remainder is archived and its importers repointed to the SupraTap barrel.

- Architecture: SupraFlo step types consumed through the @supra/flo barrel only.
- Census regenerated against latest main: nonResident 1778->1777, manualTest 2545->2543.
- Retrigger checks on settled body census truth.
- Retrigger SupraOps QA; all legs pass locally on this tree.
- Census regenerated on latest main: nonResident 1756->1755, manualTest 2540->2538; Generation line corrected to tests actually retired in this diff (pr-preflight root cause).
- Retrigger Policy Gate and SupraOps QA on corrected body claims.

### Changed

- SupraTap one parameterized acquisition job: declared universe/dataset/primary/gap-fill/freshness/shard-size/concurrency parameters, Template Method dataset strategies, declared universe dependency, merged provenance with delayed completeness, and the wired `feed.acquire` pipeline step consumer; the index-list delegate remainder is archived and its importers repointed to the SupraTap barrel.

- Census regenerated against latest main: nonResident 1779->1778, manualTest 2551->2549.
- Architecture: SupraFlo step types consumed through the @supra/flo barrel only.
- Census regenerated against latest main: nonResident 1778->1777, manualTest 2548->2546.
- Retrigger on latest main merge.

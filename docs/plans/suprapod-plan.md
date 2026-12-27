# suprapod plan

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 1 file(s) under `src/supra/suprapod/`
(seeds/index.ts). Seed definitions live in `src/supra/suprapod/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

## Daily generated SupraOne proof (#8719 / #8290)

The daily SupraOne proof is mechanically generated in the one
generation pipeline (#8163): `scripts/generate/generate-supraone-proof.mjs`
(in `gen:all`/`gen:check`) consumes the existing archive census
(`scripts/ci/archive-census.mjs`, the #8290 census layer — no
parallel census) through the one proof component
(`src/supra/supraops/generation/supraOneProof.ts`) and writes
`src/generated/supraone-proof.generated.json` (ratchet counts,
verdict, failures, delta vs prior artifact). `--json` prints every
named gap: successor-less entries, deprecated successors, duplicate
groups, archive-equals-live, evidence-record gaps. An unnamed
survivor fails the proof verdict; any gap count rising vs the
prior artifact fails `gen:check` named. No hand list, no hand pin.

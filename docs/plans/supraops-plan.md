# SupraOps plan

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

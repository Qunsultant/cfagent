# SupraPod solution — platform foundation

Solution architecture for SupraPod: how the platform foundation
conforms to the enterprise architecture. Capability definition:
`docs/supra/suprapod.md`. Platform workers design record:
`suprapod-workers-solution.md` in this folder.

Legacy batch #8142 (2026-12-23): canonical-home cutover of the final
20 deprecated-in-src files; SupraPod migration job import rewires
only, bodies unchanged, deprecated copies archived path-mirrored,
pin 20 -> 0.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 1 file(s) under `src/supra/suprapod/`
(seeds/index.ts). Seed definitions live in `src/supra/suprapod/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

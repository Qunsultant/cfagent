# supraset plan

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 7 file(s) under `src/supra/supraset/`
(adapters/d1SettingsStore.ts, client.ts, doorCatalogue.ts, index.ts, mcp/settingsTools.ts, ports/settingsStore.ts, seeds/index.ts). Seed definitions live in `src/supra/supraset/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

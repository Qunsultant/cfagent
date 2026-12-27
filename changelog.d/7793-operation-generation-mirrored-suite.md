### Fixed

- **Operation-generation mirrored suite runs again (Qunsultant/cfagent#7793):** the generated contract suite reads the legacy census and generator at their current paths (`src/generated/operations/legacy-census.json`, `scripts/generate/generate-operations.mjs`), asserts build wiring through `gen:check`, and harvests the canonical-or-legacy operation-name validity assertion from the superseded flat suite. One definition + one Zod schema continues to generate API/MCP/OpenAPI/client/SupraReg seed parity for the migrated set; no catalogue, door, or manual pin is added.

Version bump: patch

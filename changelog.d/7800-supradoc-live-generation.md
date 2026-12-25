### Fixed

- SupraDoc live generation (#7800): canonical markdown rendering for every type, generation-time timestamp normalization, coded per-format failure outcomes, existing-run reference resolution, MCP catalogue served shape, generated-form optional-schedule fix, SupraDoc validation code. Amendment: CTO operation generation from SUPRADOC_OPERATIONS (manifest/client/OpenAPI/SupraReg seed + shrink-only legacy census, gen:check in CI/preflight); MCP catalogue legacy fields retired to one server/tools/resources/prompts shape.

Version bump: patch

- Successor reconformed onto current main after #8609/#8613/#8616; census 19 migrated, 524 API + 316 MCP legacy remainder (main #8480 added GET /api/chat/history).
- Generated mirrored tests per touched capability and flat manual-test retirement (#8621 check (r)).

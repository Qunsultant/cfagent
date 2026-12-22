# SupraRes design

Capability: SupraRes (`docs/supra/suprares.md`). Ways: `docs/supra/supraways/suprares-supraway.md`.

## DO-exit D1 adapters (#7530)

Slice: the SupraRes share of the 23-adapter DO-exit build (#7530, census `docs/architecture/data/do-adapter-census-7530.md`), all adapters in one PR per owner directive 2026-12-16.

Files: `src/supra/suprares/adapters/d1ChallengerAdapter.ts`, `src/supra/suprares/adapters/d1GoalScenarioAdapter.ts`, `src/supra/suprares/adapters/d1ReselectionAdapter.ts`, `src/supra/suprares/adapters/d1ScreenerPresetAdapter.ts`, `src/supra/suprares/adapters/d1StrategyPolicyAdapter.ts`, `src/supra/suprares/adapters/d1StrategyReviewAdapter.ts`, `src/supra/suprares/adapters/d1StrategyWeightsAdapter.ts`, exported from `src/supra/suprares/adapters/index.ts`.

Design: each adapter is the D1 twin of its DO SQLite predecessor, same port shape made async, portable ANSI/ISO SQL (`ON CONFLICT` upserts, `CURRENT_TIMESTAMP`), no runtime DDL or ensure-hooks, dialect confined to the adapter seam so the store can move to Postgres without application-code change. Tables keep their current names (rename is a later per-domain pass); no historical rows migrate — history restarts in D1, canonical seed data reseeds idempotently (S7).

Strangler plan: adapters land first (this slice), consumers async-ify onto them next, then #7531 deprecates/archives the DO adapters and #7533 pins zero DO data/logic. Until consumers move, this is landed-but-not-consumed and must not be reported as a completed migration.

## Run-form contract (#8103)

The generated run form's picked properties, the page form data, and the wire payload are one field set derived from the operation schema: delivery selection (pushToSlack, generatePdf) is presented in the form, caller formData is projected to declared properties before RJSF/AJV validation, and buildStockScreenRunPayload builds both form data and POST body. The builder is hand-typed residue until the generated typed client (CLO #8005) replaces the seam; the #8103 pin fails in CI if a builder field is not declared in the strict door schema.

## Options Copilot doors home (#8127)

Design: deterministic copilot doors are capability code, not agent code. The two options doors moved verbatim from `src/agents/orchestrator/` to `src/supra/suprares/doors/`; only relative import depth changed. The shared mesh-door identity gate (`MeshDoorError`/`requireActingLogin`) still resolves from `meshDoors.ts` until the General leg (6c, #8128) rehomes the shared mesh surface — named residue, not a second implementation. No new MCP tool, no command registry; existing tools unchanged.

Fix round (#8127): the two options command classes are retired; both tools register directly from `optionsCopilotMcpTools.ts` (one operations registry generating /mcp/v2 registration, catalogue definitions and dispatch), preserving mcp:write scope, identity gate, queued execution and audit.

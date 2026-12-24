---
type: survey
status: snapshot
domains: [quality]
capabilities: [SupraRes]
issue: null
adr: []
---

# OODA vs engine issue separation — audit (2026-11-23)

User order 2026-11-23 18:11 EST: OODA-specific issues under #5109, engine-specific issues under #6324, separately tracked — no mixing.

## Rule

Classify by **what the issue changes**: engine mechanism (the J-stack engine, `jobPipelineEngine`, control factory, observers, artifacts, queues, transactions — usable by every family) vs OODA-family behavior (the research pipeline, its rules/strategies/theses/regimes, its pages, its dispatch seams). Research-family *applications* of engine mechanisms count as OODA-specific; the engine half lives in its own engine issue under #6324.

## Counts (verified by read-back 2026-11-23 ~18:15 EST)

- **#5109: 46 sub-issues — 14 closed, 32 open.** (`sub_issues_summary.total: 46, completed: 14`.) `get_sub_issues` truncates at 30, so the full open set was assembled from the truncated list (30) + direct `get` reads of #6356–#6366 + `get_parent` verification of each.
- **#6324: 10 sub-issues — all open.** (`get_sub_issues` returns all 10; not truncated.)
- Nested (not counted in either total): **#6359** (Fix 2 tuning, OTEL/Grafana) — parent is #6346, which is itself a #5109 sub-issue.

## OODA-specific — under #5109 (32 open, 14 closed)

### Open (32)

| # | Title (short) | Why OODA-specific |
|---|---|---|
| 6317 | Connect an Alpaca credential in Settings | Provisioning for alpaca/paper research |
| 6318 | Decide and set ALPACA_OPTIONS_FEED | Research feed config (indicative vs OPRA) |
| 6319 | Nightly research never fires | Research schedule trigger + service user |
| 6320 | Live probe: single nasdaq100 symbol vs Alpaca snapshots | Research feed probe (HTTP 400) |
| 6322 | Discriminate the near-band hole cause | Research chain-selection RCA |
| 6323 | Read the tenant's stored broker selection | Research venue default |
| 6327 | Research steps consume `ctx.shardKey` | **Moved from #6324 2026-11-23.** Changes `researchPipelineJobs.ts` / `researchFeedHandoff.ts` only; step-side, "NO engine change" |
| 6328 | Wire the research feed through the alpaca breaker | **Moved from #6324.** Changes the research feed path; engine half reused #3956 |
| 6329 | Verify research deliver `(runId, destination)` suppression | **Moved from #6324.** Research deliver path; verification-only |
| 6330 | `research_engine_direct_rollback` flag: record or remove | **Moved from #6324.** Research-only emergency flag |
| 6332 | Concurrent OODA jobs decision | **Moved from #6324.** OODA-specific decision (allow N vs keep refusal) |
| 6334 | Align analyze inner budgets with the stage timeout | **Moved from #6324.** "Small, research-scoped" |
| 6342 | Analyze direct-call contract (`research_stage_input_missing`) | **Moved from #6324.** Research analyze-step contract: `researchPublish.ts` / `researchPipelineJobs.ts` wiring, A2A door, MCP stub |
| 6346 | Fix 2 — research job runs the resilient exec-mode combination | Research job-spec exec modes (per-stage timeouts/retryBuckets) |
| 6347 | OODA via the workflow page (Define + run) | Research dispatch mode |
| 6348 | OODA via schedule | Research dispatch mode |
| 6349 | OODA via Copilot | Research dispatch mode |
| 6350 | OODA via autopilot | Research dispatch mode |
| 6351 | OODA via API | Research dispatch mode |
| 6352 | Research rules: UX-editable test values + effective rules on the report | Research rules values |
| 6353 | OODA via MCP (`run_research_job` runs the real job) | Research dispatch mode |
| 6354 | Report contradicts itself: quote_quality vs chain_failed | Research report correctness |
| 6355 | feed/enrich/generate/deliver run as `not_configured` (0 ms) | Research job definition drops `userLogin` — FIRST fix |
| 6356 | OODA provenance: every data source + one CSV per stage | Research report provenance |
| 6357 | DataHub cannot show/download an OODA run's feed/enrich data | Research data in DataHub |
| 6360 | Externalize ALL OODA selection dimensions (strategies × theses × regimes + rules) | Research selection config; Copilot-settable; extends #6333's surface |
| 6361 | 'Schedule this definition' must actually work | Research Define → schedule wiring (per-spec callback) |
| 6362 | One reusable stage-control component (OODA page first) | Research stage controls; extracts existing `ResearchStageControl` |
| 6363 | OODA reads the 75-strategy catalog | Research structure selection from the catalog |
| 6364 | One thesis vocabulary | Research theses vs pipeline outlooks |
| 6365 | Regime is selectable and reachable | Research regime detection/selection (`high_vol` never returned) |
| 6366 | Copilot can set research config | Research config-writing tool (`ResearchConfigService.save`) |

Nested under #6346 (not a direct #5109 sub-issue): **#6359** Fix 2 tuning (OTEL/Grafana measurement).

### Closed (14) — all original OODA slices, OODA-specific by definition

#5116 UX-URL, #5117 MCP endpoints, #5118 Services, #5119 AOP compliance (research job's config/codes, not the engine), #5120 API endpoints, #5121 Data layer, #5122 Release & operations, #5123 Agentic capabilities, #5237 execute research via `control.runJob`, #5273 durable DO SqlStorage in OODA dispatch, #5283 durable/in-memory OODA adapter mode, #5286 door + MCP dispatch on durable stores, #5287 real researchDeps into dispatch, #5288 `define_pipeline_chain` wire-or-remove.

No engine-specific issue sits under #5109: the #5109 list was clean — all mixing was on the #6324 side.

## Engine-specific — under #6324 (10, all open)

| # | Title (short) | Why engine-specific |
|---|---|---|
| 6325 | Engine: partial-run outcome (`partial` terminal state) | Engine `JobRunSettledInfo` + `executeRun`; usable by every family |
| 6326 | Engine: retry `timed_out` units within the stage budget | Engine `executeUnit`; usable by every family |
| 6333 | Consolidated: ALL exec vars externalized + UX-manageable in one surface | Cross-family exec-var surface (N8 umbrella); research config gaps join it, the surface itself is for all families |
| 6335 | Transactional semantics for the engine (decision) | Engine-wide definition; decision only |
| 6336 | Combination-matrix pins + engine improvement (per-child input binding or refusal) | Engine exec axes; per-child binding is an engine mechanism |
| 6337 | Cross-family direct-caller survey | Engine-wide survey, family by family |
| 6338 | Dedicated Inngest / Restate evaluations | Engine parity evaluations |
| 6343 | Exec-vars inventory (N8 acceptance list) | Engine programme inventory (~200 rows, all families) |
| 6344 | Engine: one stage-artifact download route | One engine route serving all jobs |
| 6358 | Engine: one trace per run (run-context seam + traceparent) | Engine observers/settle info; first engine slice of #2808 |

## Re-parenting done (verified by read-back 2026-11-23)

All seven via `sub_issue_write` add with `replace_parent=true` (the tool's documented move path: "To move a sub-issue to a new parent, use `add` with `replace_parent=true`"). Internal numeric sub-issue IDs were read from the `get_sub_issues` payload (the `id` field — not the issue number). Each verified via `get_parent` on the child after the move; #6324's `get_sub_issues` then returned exactly the 10 engine issues; #5109's `sub_issues_summary.total` went 39 → 46.

| Issue | Old parent → new parent |
|---|---|
| #6327 Research steps consume `ctx.shardKey` | #6324 → #5109 |
| #6328 Wire the research feed through the alpaca breaker | #6324 → #5109 |
| #6329 Verify research deliver suppression | #6324 → #5109 |
| #6330 `direct_rollback` flag record-or-remove | #6324 → #5109 |
| #6332 Concurrent OODA jobs decision | #6324 → #5109 |
| #6334 Align analyze inner budgets | #6324 → #5109 |
| #6342 Analyze direct-call contract | #6324 → #5109 |

No issue was closed, deleted, or re-parented outside #5109/#6324. No CAIO issue (#5272/#3550/#3552) and no CFO issue (#5109 itself) was touched. No stale parent link remains — `replace_parent` removed the old link (verified: each child's `get_parent` now returns #5109 only, and #6324's sub-issue list no longer contains any of the seven).

## Issues deliberately left cross-referenced instead of moved

None were left in the wrong container. The following span both containers and are cross-referenced (home container named):

- **#6333 (engine, home #6324)** ↔ #6360 (OODA selectors extend its surface), #6352 (rules editor joins it), #6346/#6359 (Fix 2 values are edited through it). Home is #6324 because the surface serves all families.
- **#6344 (engine, home #6324)** ↔ #6356/#6357 (OODA, first consumers of the one download route).
- **#6325 (engine)** ↔ #6327 (OODA): sharded research needs partial tolerance before parallel-and-sharded is usable.
- **#6326 (engine)** ↔ #6334 (OODA): analyze budget alignment depends on the engine's `timed_out` retry behaviour; also bounds Fix 2's timeouts (#6346).
- **#6336 (engine)** ↔ #6346 (OODA): Fix 2's combination is verified against the matrix; #6336's per-child binding unblocks parallel research only when #6327 + #6325 land.
- **#6343 (engine)** ↔ #6333 (its acceptance list), #6352/#6360 (values half).
- **#6358 (engine)** ↔ #6359 (OODA, nested under #6346): tuning measurement rides the one-trace-per-run seam.
- **#6337 (engine)** ↔ #6342 (OODA): research half is answered; #6337's correction points at #6342. #6349/#6350/#6353 (OODA dispatch modes) depend on #6342's contract.

## Container-body updates (2026-11-23 — DONE, verified by read-back)

- **#6324 body**: sub-issue list corrected 16 → 10 engine-specific (with #6358 added — it was filed after the last body update); the seven moved issues listed as re-parented to #5109; the G1–G11 mapping annotates N3/N4/N5/N6/N7/N9 as now under #5109; the "Research direct callers" theme-map row notes #6342's move; the Engine-promotions PENDING lines resolved (AOP/OTEL → #6358 filed under #6324; DataHub → #6357 filed under #5109; 0 ms RCA → #6355 filed under #5109); "Where #6324 sits" count corrected 16 → 10; Reuse-class count corrected 16 → 10. Verified: body 18,273 chars, labels `['lane:clo-arsi']` intact, all new markers present, all stale "16" lines gone, `sub_issues_summary.total: 10`.
- **#5109 body**: at 65,292 / 65,536 chars (GitHub body limit), so the full annotated list cannot fit in the body. The body carries a compact separation note (rule, the seven moved issues, counts 46 total / 14 closed / 32 open, cross-reference to #6324); the full annotated lists live in this audit record. No existing line was removed. Verified: body 65,500 chars, note present at the tail.

## Collision found while auditing (recorded, not a separation issue)

The gaps-per-issue record (`~/workspace/ooda-followups/gaps-per-issue.md`) lists Gap 1 → #6361 and Gap 2 → #6362, but direct read-back shows #6361 is 'Schedule this definition' and #6362 is the reusable stage-control component (stage-controls agent — filed concurrently, won the numbers). The gap issues are actually #6363 (strategy catalog), #6364 (thesis vocabulary), #6365 (regime), #6366 (Copilot config tool) — all verified open with parent #5109 via `get_parent`. The gaps record's numbers are stale; the live read-back above is authoritative.

# Opportunity Hunt API/MCP Pilot — Plan

## Where this plan lives (per owner direction, verified against repo conventions)

- Plan: `docs/plans/opportunity-hunt-api-mcp-pilot-2026-11-28.md` (this file).
- Design: the hunt's design is recorded in the plan issue and the slices; the strategy catalog design lives at `docs/architecture/solution/strategy-catalog.md` (CIO Investment Program #6593).
- ADR: ADR 0034 (#5343) — the new API stack (Hono/chanfana/zod); ADR 0040 (#6593) — D1 is the system of record.
- Survey: the hunt research was verified live on main `a2fe80ed` 2026-11-28 (see §1); the catalog survey is `docs/architecture/survey/application/6593-strategy-catalog-survey.md`.
- Parent epic: #6273 (onboard the hunt onto the one engine, all stages, real code). Plan issue: #6725. Slices: five pilot slices under #6273 (see §3).
- Governing rule (user, 2026-11-28): ALL API/MCP endpoints must not be in a DO — the DO is the host for the agent code only.

## 0. The decision this plan needs first

None — the user authorized this plan and its pilot on 2026-11-28 ("do this now"). The decisions in §0b are already made and baked in; the open decisions in §11 are recorded as open and are NOT decided by this plan.

## 0b. Decisions baked in (user, 2026-11-28 — verbatim in substance)

1. **The hunt PILOTS the new API stack now** — it does not wait for #1024 Phase 2. ADR 0034 sequences Hono after the #1024 Phase 2 adapter design, so the pilot carries that sequencing: the adapter design lands with the hunt pilot or the pilot proceeds without it.
2. **Scalar: just enable Scalar for the hunt's new API; NO work on Swagger UI** — Swagger stays as-is, untouched by this work.
3. **Pattern registry home: ALIGN with the CIO's Investment Program #6593.** D1 is the system of record (ADR 0040). The formula registry amendment (owner-approved 2026-11-26): every formula is one versioned rule definition in D1 with a stable id; computation stays in code; the catalog owns the definition (id, kind, parameters, data requirements, output contract); a parameter change is a NEW version, history is never mutated, bounds are enforced (rejected, never clamped silently); every result records rule_id + rule_version + parameter values + data provenance; parameter-change approval is by the human investment authority — the CEO — via draft → active. The hunt is P1 consumer #5 ("opportunity-hunt (its thresholds move with it)"). Screen vs hunt are NOT combined — one evaluation engine, two jobs (screener = query, hunt = monitor); after P1 the hunt stops re-running evaluation itself and consumes screener/copilot output. **The hunt plan's externalization phase is the hunt's P1 migration under #6593, NOT a new registry** — it lives in #6605 step 5, linked, not re-filed.
4. **A schedule MAY carry a universe — via SupraTik.** The schedule fires into SupraFlo carrying the universe (and catalog-id selection) as run inputs. This resolves #6711's open question.
5. **R2 onboarding DEFERRED — later.** The API pilot proceeds now.
6. **Parity constraint: the hunt must work the same way in the initial phase** — same triggers, same bars, nasdaq100 universe, same strategies/levels, 07:00 cadence, same report, same panel, entries-only scheduled run — while everything else is sorted behind it (Hono route, zod schema, Scalar, one service + one bar loader, one run record, logging, catalog wiring values-preserving). The pilot is a strangler, not a rewrite. Acceptance is replay parity: same bars in, same setups out, pinned and compared.
7. **DO direction: DO is just for the agent only** — everything else stays outside of DO. The API/MCP must run outside the DO; the hunt must not run in a DO. This OVERTURNS the earlier "sync stays inline in the DO" framing.
8. **The Worker must serve the MCP server.**
9. **Extract everything out of DO storage into D1.** This goes further than the #5852 ruling (D1 default, DO only as named exception; 81 DO-storage uses enumerated as 44 movable and 37 exception; mas_async_jobs classified EXCEPTION for its lock-step producer writes, D1 agent_async_jobs as the projection) — the exception category itself goes: the 37 exceptions are re-examined and the mas_async_jobs lock-step write problem gets a real solution, not an exception. Gates still stand: ADR 0020 R9 revision (owner approval) + separate build authorization per slice.
10. **Governing rule: ALL API/MCP endpoints must not be in a DO** — the DO is the host for the agent code only. This covers every /api/* route and both MCP endpoints (/mcp and /mcp/scanner), all DO-hosted today.

## 1. What exists today (verified live 2026-11-28 on main `a2fe80ed`)

- One pure-core implementation: `runOpportunityHunt` + `executeOpportunityHunt` (`src/services/opportunityHunt.ts`, issue #3652), operation `search.opportunity_hunt`. Two production consumers: the API route `POST /api/opportunity-hunt/run` (sync, inline in the OrchestratorAgent DO) and the scheduled goal `opportunity-hunt` (cron `0 7 * * *`, budget 1000¢, inline in the ScheduledAgent tick, entries-only, one summary ledger row).
- Bars are persisted daily bars for the nasdaq100 universe in D1 (`AGENT_DB`), stored data only — never live quotes/fetches; missing/stale fails loud (`opportunity_hunt_no_bars` / `opportunity_hunt_store_unbound`). Finding nothing is a completed hunt.
- Evaluator `evaluateLatestPatternSignal` (`src/services/patternSignals.ts`, 158 lines) is the SINGLE implementation of the sandbox strategy rules; shared with the Stock Copilot. 4 ids but 2 rules: sma_crossover has its own SMA rule (fast 5 / slow 20); rsi_reversal / mean_reversion / breakout share ONE mean-reversion rule (warm-up 14 bars, dip > 1.5% enter, +3% exit). NO RSI is computed anywhere despite the name. Long-only, one position. Rules + levels are code literals (`patternSignals.ts`, `src/config/opportunityHuntLevels.ts`).
- API runs are stored/logged NOWHERE: the route file has zero logging calls, the service has zero logging calls, and no run record is written. An API run is invisible after the response. The scheduled run writes one ledger row only (`recordGoalRun("success", {descriptor: hunt.summary})`, system "scheduled-agent-goal", operation `search.opportunity_hunt`).
- Report PDF = R2 bytes (REPORTS_BUCKET "iros") + canonical `mas_reports` row (body = full result, best-effort write), built by #6403 (PR #6456 merged, §15 posted, issue CLOSED 2026-11-28). No single place queries past hunt results with setups.
- No MCP hunt command exists (zero "opportunity" hits in `src/mcps`). The bar loader exists twice (route `loadHuntCloses` vs an inline closure in `huntOpportunities`); holdings loading exists only on the API path.
- New API stack DECIDED but NOT landed (ADR 0034, #5343): Hono 4.13.19 (single API layer), chanfana 3.4.0 (OpenAPI via fromHono), @hono/zod-validator 0.9.1, jose 6.2.17, Zod ^4.1.8 single schema source. NONE installed. Live stack: hand-rolled router + hand-written spec — `GET /openapi.json` (OpenAPI 3.0.3), `GET /api/docs` Swagger UI, routes in `src/server/routes/core.ts` (148 routes), no /v1, error shape `{ok:false, code, error}`. Hunt routes are NOT in the catalog/spec at all. Scalar is ABSENT repo-wide.
- MCP today is DO-hosted twice over: the main `/mcp` endpoint forwards into the caller's own OrchestratorAgent DO (which runs the full tool registry inside their instance), and `/mcp/scanner` is served by OptionsScannerMCP — the ONE McpAgent class in the repo (a paid x402 options-scanner, $0.05 USDC/call, NOT a PortThink agent, mostly a thin forwarder to the orchestrator). McpAgent is the SDK's MCP-protocol host, not a business agent: it does not reason, chat, or orchestrate.
- Worker `ai-search-agent` (`src/server.ts`) holds the `AGENT_DB` D1 binding, so the Hono API layer in the Worker can execute the hunt service directly (D1 bars + pure evaluator + D1 run record + R2 report bytes, no DO in the path). Today the Worker only strips `/api` and forwards to the OrchestratorAgent DO because the route lives in DO code.

## 2. Building-block → host map (this phase)

| Building block | Host | Note |
|---|---|---|
| API layer (Hono/chanfana/zod, Scalar) | Worker | The single API layer (ADR 0034); zod is the single schema source; Scalar for the hunt's new API only |
| MCP server (hunt tools: run, status, list) | Worker | Streamable HTTP; tools call the same API service; no McpAgent DO; stateless sessions |
| Hunt service (one service, one bar loader, pure evaluator) | Worker | Sync, inline in the route handler; reads D1 bars, writes the D1 run record |
| Agent (OrchestratorAgent loop/orchestration, ScheduledAgent goals/tick) | DO | Agent code only; no endpoints, no storage |
| D1 (`AGENT_DB`) | D1 | Bars, run ledger, strategy catalog (system of record), report rows, async-job rows, schedule stores |
| R2 (`iros` bucket) | R2 | Report PDF bytes |
| Panel (Equity Hub opportunity-hunt sub-tab) | Browser | Unchanged (parity); calls the Worker API instead of the DO route |

## 3. Phases (each a sub-issue of #6273, unless noted)

- **Slice 1 — Hono route + zod schema (Worker API layer for the hunt).** The hunt's routes move into the Hono app in the Worker: `POST /api/opportunity-hunt/run` (zod-validated, IAAA-authorized, sync inline) + the report routes (`POST /api/opportunity-hunt/report`, `GET /api/opportunity-hunt/report.pdf`). The DO route is retired in place (deprecated, not deleted). The route shapes the hunt as a catalog job definition (feed → evaluate → generate → deliver) and routes sync vs async — the dispatch seam — so R2 onboarding later is a switch, not a rewrite. The report endpoints write R2 bytes + a D1 canonical row (per the extraction directive); the `mas_reports` DO-SQLite write is retired in place.
- **Slice 2 — Enable Scalar for the hunt's new API.** Scalar served by the Hono app for the hunt's routes only. NO work on Swagger UI — it stays as-is, untouched.
- **Slice 3 — One hunt service + one bar loader.** The duplicated bar loader collapses to one (the route's `loadHuntCloses` survives; the inline closure in `huntOpportunities` goes); one service serves the API path, the scheduled path, and the MCP tools. Holdings loading (today API-only) is named: entries-only scheduled runs stay entries-only in this phase (parity).
- **Slice 4 — One run record + logging for every hunt run.** Every run — API or scheduled — writes one run record to the one ledger (D1) and emits structured logging (OTEL where the platform logs). The API run stops being invisible. Acceptance is replay parity (see §9).
- **Slice 5 — Worker-served MCP tools for the hunt.** MCP tools (run the hunt, get run status/result, list runs) served by the Worker over Streamable HTTP, calling the same API service with the same zod schemas. No McpAgent DO. This is the hunt's first MCP surface (none exists today).
- **Catalog home — #6605 step 5 under #6593 (linked, NOT re-filed).** The hunt's P1 migration — its per-strategy thresholds move from `src/config/opportunityHuntLevels.ts` into catalog config, values-preserving, resolved at runtime through the CatalogService port and recorded on the run — is step 5 of the 13-step P1 sequence in #6605. It depends on P0 #6604 (stock catalog in D1 + CatalogService) landing first. The pilot performs that step; no separate catalog slice is filed.
- **Later phase — Supra stack enablement (NOT this phase).** SupraFlo executes the async + scheduled hunt runs (the hunt becomes a catalog job definition run by JobPipelineControl in R2); SupraTik fires the 07:00 schedule into it (carrying universe + catalog-id selection as run inputs); SupraQue carries signals into it. The engine onboarding itself is #6405 (filed only; copilot/MCP first, then autopilot, then re-point schedule+API). SupraTik ownership is an open decision (no issue mentions SupraTik; offered separately, not filed here).

## 4. Benefits delivered

- The hunt's API leaves the DO, satisfying the governing rule for the pilot capability — the first API/MCP surface out of the DO, proving the Worker-served pattern the rest of the API follows.
- Every hunt run becomes findable: one ledger row + structured logs where today an API run vanishes after the response and a scheduled run leaves one summary line.
- One service, one loader, one record: the duplicated bar loader and the two consumers converge on a single execution path, so a fix lands once.
- Strategy rules become data, not code literals: thresholds resolve through the catalog (values-preserving in this phase), so a threshold change is a versioned catalog change approved by the CEO — not a code deploy — and every result records the rule id + version that produced it.
- MCP clients gain the hunt for the first time, through the same service the panel and the API use — one behaviour, three doors.

## 5. Risks eliminated

- **Invisible runs.** An API run that fails, hangs, or returns a wrong result leaves no trace today; with one run record + logging, every run is auditable and the failure mode is visible.
- **Silent divergence.** Two bar loaders and two consumers (API vs scheduled) can drift; one service + one loader removes the drift surface.
- **Host death losing the run.** The DO-inline execution couples the run to the executor host's survival (the #6722 / #6715 stillborn pattern: a dispatch dying after claim with no run record); Worker-executed sync runs and D1-persisted records remove that coupling for the API path.
- **Unattributed results.** Code-literal thresholds mean a result cannot say which rule version produced it; catalog wiring records rule_id + rule_version + parameters + provenance on every run.
- **A second async system.** The dispatch seam (sync now, async via the job definition later) prevents the pilot from inventing a parallel async mechanism; async rides the existing delivery machinery / SupraFlo when it lands.

## 6. Resources optimized

- One bar loader instead of two (one code path to maintain, one cache behaviour).
- One service instead of two consumers with divergent holdings/scheduling behaviour.
- One run record (the existing D1 ledger) instead of a new hunt-specific store — no new table, no new projection.
- One API layer (Hono, per ADR 0034) instead of extending the hand-rolled router + hand-written spec with hunt routes that are absent from it today.
- One catalog (D1, #6593) instead of code literals per consumer — threshold changes stop being code deploys.
- No new MCP server class: the Worker-served endpoint reuses the API service instead of a second McpAgent DO (the repo already has exactly one McpAgent; the pilot adds zero).

## 7. User journey improvements

- Journey today: panel Run now runs the hunt inline in the OrchestratorAgent DO and returns the result in memory, stored/logged nowhere; the 07:00 scheduled run leaves one summary ledger row; there is no MCP way to run the hunt.
- Journey after the pilot: the same panel button, the same result, the same 07:00 run — executed in the Worker, with one run record per run, structured logging, Scalar docs for the new API, and MCP tools that call the same service. No new navigation or panel control.
- What the user sees/does differently: nothing in the panel; runs become findable and attributable (run record + rule ids) where today they vanish; an MCP client can run the hunt for the first time.

## 8. Compliance with architecture

- ADD.md; 15-factor; AOP (Externalized Configuration — thresholds move to the catalog; Transaction Management — one run record per run); one engine, one scheduler, one ledger, one code base, one of everything (the pilot removes a parallel loader and a parallel invisible execution path, it adds none).
- Ports/adapters only (hexagonal, core ports-only): the hunt service is reached through ports (D1 feed dataset adapter, CatalogService port, ledger port); the Worker is the host, not a new core dependency. Think* primitives via ports/adapters only — no direct Cloudflare calls in core.
- D1 is the default store (ADR 0040 + the extraction directive); DO storage holds nothing for the hunt after the pilot.
- No hard-coding: thresholds, levels, and the Scalar/routing configuration are externalized; no new code literals for behaviour.

## 9. Compliance with the security model (IAAA)

- IAAA authorization on the new routes, same as today (session or API key; the route does not invent a new auth surface).
- MCP tools inherit the API's authorization (the Worker endpoint authenticates before dispatching, as `/mcp` does today); no credential asserts identity (the #180 lesson: the caller-asserted `x-user-id` header selects nothing).
- No new credential surface: the hunt reads stored bars (D1) and, for exits, broker-neutral holdings via the existing broker reads — no new secret, no new token store.

## 10. Parity constraint + replay-parity acceptance

- The hunt's observable contract is FROZEN in the initial phase: same triggers (panel button, 07:00 goal), same persisted nasdaq100 bars, same strategies/levels, same 07:00 cadence, same report, same panel, same entries-only scheduled run. The host changes; the contract does not.
- Acceptance is replay parity: the same bars in produce the same setups out. Method: pin a recorded run (bars snapshot + result) before the move; replay it through the Worker service; compare setups per symbol/strategy, scanned/skipped counts, and asOf — identical, or the slice does not land. Pin tests accompany each behaviour change (TDD: pin tests in the same PR).
- The scheduled run stays entries-only in this phase; holdings/exits stay API-path-only, as today.

## 11. Risks and open questions

- **(a) OPEN — the scheduled run's host in this phase.** Scheduler calls the Worker API (the scheduler becomes a caller, not an executor) vs moves with R2 (the scheduled run waits for SupraFlo onboarding). NOT decided by this plan; the pilot's sync API works either way, and the decision is needed before the scheduled path is re-pointed.
- **(b) OPEN — #6273 config home + delivery channels.** Where the hunt's configuration lives (proposed: per-tenant settings, same home as broker selection) and which delivery channels the hunt's report uses. NOT decided by this plan; the pilot keeps today's delivery (panel download + ledger) and adds no channel.
- **Dependency — P0 #6604.** The catalog-wiring step (#6605 step 5) is blocked by P0 (stock catalog in D1 + CatalogService); the pilot's Hono/route/service/logging slices are not blocked by it, but the catalog wiring cannot land before P0.
- **Dependency — ADR 0020 R9.** The D1 extraction gates still stand (ADR 0020 R9 revision with owner approval + separate build authorization per slice); the pilot's D1 moves (run record, report row) are per-slice and need their own build authorization like every slice here.
- **Sequencing — ADR 0034 vs #1024 Phase 2.** ADR 0034 sequences Hono after the #1024 Phase 2 adapter design; the pilot carries that sequencing (the adapter design lands with the hunt pilot or the pilot proceeds without it) — recorded, not resolved here.
- **Risk — the existing MCP servers stay DO-hosted in this phase.** Their move is a follow-up migration, not the pilot; the governing rule still requires it, so the pilot must not be read as the rule being satisfied platform-wide.

## 12. Rollback

- Each slice is one PR and independently revertible: the DO route is retired in place (deprecated, not deleted), so re-pointing the panel/client to the DO route restores the old path; the Hono route is additive until the DO route's retirement lands.
- Catalog wiring is values-preserving with the old literals retained as read-through until the last consumer migrates (#6605 rule); switching back is a config change, not a code revert.
- Replay parity pins are the rollback detector: a replay mismatch after any slice blocks that slice's landing.

## 13. Measurable success criteria

- **KPIs:** 100% of hunt runs (API + scheduled) write one D1 ledger row (today: API 0%, scheduled one summary line); 100% of hunt runs emit structured logs (today: 0); 100% of hunt results carry rule_id + rule_version (today: 0%); replay parity 100% identical setups on the pinned run (same bars in → same setups out).
- **Adoption:** the panel Run now and the 07:00 scheduled run both execute through the Worker service within one week of landing (measured by ledger rows by trigger); at least one MCP client run through the new tools in the first month.
- **Performance targets:** API run p95 within 10% of today's DO-inline p95 on the same bars (the move is a host change, not a slowdown); catalog read p95 < 100 ms (#6605 KPI); Scalar docs load for the hunt's routes with zero Swagger changes (Swagger untouched — verified by diff).
- **Definition of done per slice:** pin tests green on the rebased head; Tier 1 green; PR through the Merge Queue on green; §15 posted per slice with its own approval; no new DO storage, no new McpAgent, no Swagger change.

## 14. Executive roadmap (short / medium / long term)

- **Short term (this phase):** the five pilot slices — Worker API + Scalar + one service/loader + one run record/logging + Worker MCP — with replay parity as the gate. The hunt works the same way; everything behind it is sorted.
- **Medium term:** Supra stack enablement — SupraFlo executes the async + scheduled hunt runs (job definition in R2), SupraTik fires the 07:00 schedule (carrying universe + catalog-id selection), the scheduled path is re-pointed, and #6405 (J-stack port) lands; the existing /mcp and /mcp/scanner servers migrate out of their DOs.
- **Long term:** the hunt's P1 completion under #6593 (after P1 the hunt stops re-running evaluation itself and consumes screener/copilot output); #6711 any-universe (the schedule carries a universe via SupraTik; the panel gains the picker); the #6273 config home + delivery channels decisions land.

## 15. Platform entries

- Investment platform: `docs/supra/hubs/README.md`.
- Platform plan: `docs/architecture/domains/agentic/agents-workflows-schedules-queues-platforms-lifecycle.md`.
- Strategy catalog: plan `docs/plans/strategy-catalog-2026-11-26.md`, design `docs/architecture/solution/strategy-catalog.md`, ADR `docs/architecture/adr/data/0040-d1-system-of-record.md`.
- This plan's parent: #6273; plan issue #6725; slices under #6273 (see §3).

## 16. Operating rules carried forward

- Prioritize by business value, technical effort, risk reduction, user impact; reuse/enhance/consolidate; architectural gap analysis per change; no one-off changes; platform-wide only; one RCA per set of related changes; one engine, one scheduler, one ledger, one code base, one of everything; comply with ADD.md, 15-factor, AOP, OTEL, improving those standards where necessary.
- One issue = one branch = one PR; merge only through the Merge Queue on green, never over red; rebase locally before opening a PR; §15 posts and issue closures each need separate approval; no deletions (deprecate in place); workflow-file changes need a separate human merge.
- Before building, check whether the capability already exists on another surface (the run ledger, the engine, MCP) and close or rescope instead of duplicating.
- Fix failing PRs through the browser (GitHub.dev or GitHub.com) when possible.

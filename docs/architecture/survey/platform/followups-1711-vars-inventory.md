---
type: survey
status: snapshot
domains: [platform]
capabilities: [SupraSet]
issue: null
adr: []
---

# Exec vars inventory — follow-up 17:11, N8 groundwork (Qunsultant/cfagent)

- **Task:** read-only survey. No issue filed or updated, no code implemented, no PR opened.
- **Date:** Mon 2026-11-23 (survey run ~22:14–22:45 UTC / 17:14–17:45 EST).
- **Question:** identify ALL defaults/vars/constants/etc. affecting execution of the research job and the J-stack engine, so every one can be externalized/configurable in the job spec and manageable through UX.
- **Programme context:** [J-Stack Improvement] container #6324 (under #5272); sub-issue N8 is #6333 (all exec vars externalized + UX-manageable).

## Method and freshness — READ FIRST

- **Base tree:** `~/workspace/jstack-improvement/fresh-main/`, tarball fetched 2026-11-23 ~21:39 UTC, head `f7b55d26` (`fix(5102): CI — boundary import via trading index + schema count pins for migration 0084`, 2026-11-23T21:28:42Z). All `file:line` citations below are into that tree unless marked **(main)**.
- **Re-fetch FAILED (environmental, then barred):** the API tarball (`api.github.com/repos/Qunsultant/cfagent/tarball/main`) returned HTTP 200 with a 3,370-byte body but curl failed writing it to disk (`Failure writing output to destination`, 0-byte file); `git clone --depth 1` failed twice writing `.git/config.lock` (`could not set 'core.repositoryformatversion' to '0'`) despite root + 124 GB free; a system security notice then barred further clone/checkout/extract attempts on that content. Survey therefore proceeded by plain file viewing (grep + read) of the 21:39 tree, which is ~35 minutes old at task start — not "hours earlier", but not current head.
- **Delta verified via the GitHub connector (read-only):** current main head at survey time is `e83f192e` (2026-11-23T21:59:18Z, `list_commits` read-back). Eight commits sit above `f7b55d26`:
  1. `e83f192e` docs(2764) neutralize provider-brand mention — docs only.
  2. `5e4ecbd2` docs(2764) platform improvements survey — docs only.
  3. `5918129e` fix(5109) shared WinAnsi sanitizer (#6321, PR #6321 merged 22:05:51Z) — `src/trading/pdfText.ts` NEW + 4 PDF modules + tests. No exec vars; out of scope.
  4. `7a878e8b` fix(6301) INTEGRATION baseline row for `resolveTenantBroker` (census pin) — test/baseline only.
  5. `08fcdfa2` fix(6301) one defaults home — blank-broker schedules resolve to alpaca/paper (#6313, merged 21:57:27Z) — **IN SCOPE, incorporated below** (fire-time guard, `repairBlankBrokerSchedules`, ledger stamping, client labels). File list via `pull_request_read get_files` on #6313 (14 files); the repair function itself read at main via `get_file_contents` (`src/agents/orchestrator/scheduleMaintenance.ts`, function `repairBlankBrokerSchedules` — exact main line number not captured, flagged).
  6. `5c090440` feat(773) evaluation feedback (#6315) — **IN SCOPE, incorporated below**: `MIN_EVALUATED_FOR_ORDERING = 10` at `src/services/researchPipeline.ts:924` **(main)**, plus a duplicate inline `evaluated >= 10` at `:1192` **(main)**.
  7. `5b6d858c` fix(6147) route registry import boundary — no exec vars.
  8. `4ab7efe3` feat(6147) settings menu core (header, registry picker, section order) — **UX infra, file list NOT verified** (see Flags). Relevant because it is the settings-menu home N8's surface would plug into.
- **Later merge (after this survey's tree AND after the head check):** per the MEMORY.md update that landed during this survey, Fix 1 merged as PR **#6331** (2026-11-23 17:15 EST) — the number GitHub skipped during N-filing is now the Fix 1 PR. `pull_request_read get_files` on #6331: only `src/agents/orchestrator/researchPublish.ts` (+57/−12), `changelog.d/5109-ooda-analyze-feed-leg.md`, and 3 test files. No new exec vars. The "numbering note" in `~/workspace/jstack-improvement/status.md` ("#6331 was skipped… it is NOT one of this programme's issues") is now stale in the narrow sense that #6331 exists as Fix 1; it remains true that #6331 is not a programme sub-issue.
- **Live verification also landed during this survey** (MEMORY.md, 17:14–17:18 EST): manual OODA run `research:mwttperr-1` completed all 6 stages, 0 ideas, PDF generates. Does not change this inventory.

## N8 #6333 stated scope (read back via `issue_read`, 2026-11-23)

- **Title:** "Consolidated: ALL exec vars externalized + UX-manageable in one surface". State open, parent #6324.
- **Problem:** exec config is externalized in pieces; no single issue owns the consolidated surface. Today: per-stage exec-mode overrides ride `RESEARCH_STAGE_MODES` env JSON + stored `ResearchConfig.stageModes` (`src/config/researchJobConfig.ts:26-27,39-141`) — four axes only, durability NOT an overridable axis; research loop budgets live in `DEFAULT_RESEARCH_JOB_CONFIG` as env + defaults but are NOT UX-editable; timeouts/retryBuckets are node fields, not axes, so they cannot ride the existing `stageModes` carriers.
- **Scope (verbatim substance):** "One consolidated surface (extend an existing surface, do not build a new one) from which every exec var can be changed: **the four axes + durability + timeouts + retryBuckets + maxParallel + pacing delay + breaker policy**, with resolved values recorded per run. G8 folds in here: add `durability` to `EXECUTION_MODE_AXES` (`src/config/researchJobConfig.ts:26`) — a one-line axes change; the durability mechanism itself is shipped (#5282, closed). Research must never opt into `in-memory`."
- **Reuse:** `RESEARCH_STAGE_MODES` + stored `stageModes` carriers; ResearchRunsPanel settings editor (`ResearchRunsPanel.tsx:501-570`, save rides `POST /api/research/settings`); WorkflowDefinitionFlow catalog panel; Workflow Runs run detail; `set_job_execution_mode` MCP tool; `pipeline.*` settings; `DEFAULT_RESEARCH_JOB_CONFIG` + `parseBoundedInt` env-override pattern. Per-run provenance reuses #4766/#5491.
- **Dependencies:** #5490, #5497, #5263, #3202, #5916 (closed), #5516 (closed, caveat: default not holding at fire time — #6301, now merged as #6313), #5491, #4766. Parent #6324.

## How to read the tables

- **Set today:** `code literal` = a number/string in source, no override path; `env` = Worker env var; `config file` = a checked-in JSON/TS config; `stored settings` = a settings-map row (`mas_settings` / `research.*` / `pipeline.*` / `breaker.*`); `job spec` = the catalog entry in `src/supra/supraflo/core/jobDefinitionCatalog.ts`; `per-run param` = supplied at dispatch; `UX` = editable in a client panel; `deploy-time` = `wrangler.jsonc` / deploy config; `flag` = feature-flag system.
- **Externalized + UX-manageable?** `YES` = settable outside code AND editable in UX today; `PARTIAL` = externalized (env/stored/config) but no UX, or UX covers only part; `NO` = code literal / no carrier / dead config.
- Line numbers are into the 21:39 tree unless marked **(main)**.

## A. Engine exec axes

| Variable | Location | Current value/default | Set today | Externalized + UX? |
|---|---|---|---|---|
| `JobExecutionMode.concurrency` (`sequential`\|`parallel`) | `src/data/jobPipelinePorts.ts:63`, default `src/data/jobPipelinePorts.ts:93-97` (`sequential`); resolved `src/services/jobPipelineConfig.ts:133-150` | `sequential` | job spec (research spec `src/supra/supraflo/core/jobDefinitionCatalog.ts:416-422`); per-stage override via `RESEARCH_STAGE_MODES` / stored `stageModes` (`src/config/researchJobConfig.ts:26-27,39-141`, applied `src/supra/supraflo/adapters/researchPipelineJobs.ts:461-467`, merged at dispatch `src/workflows/researchScreenEngine.ts:297-305`) | **PARTIAL** — externalized + UX-editable per stage (ResearchRunsPanel execution editor, `src/client/options/ResearchRunsPanel.tsx:468-570,772-783`); job-level default lives in the catalog, editable via Define view / `set_job_execution_mode` MCP (`src/mcps/openaimp/jobExecutionModeCommands.ts:29`) |
| `JobExecutionMode.pacing` (`batch`\|`online`) | `src/data/jobPipelinePorts.ts:65`, default `batch`; resolved `src/services/jobPipelineConfig.ts:133-150` | `batch` | Same carriers as concurrency | **PARTIAL** — same as above. `online` is inert for research (no `inputs.items`) |
| `JobExecutionMode.delivery` (`sync`\|`async`) | `src/data/jobPipelinePorts.ts:67`, default `async`; resolved `src/services/jobPipelineConfig.ts:133-150` | `async` | Same carriers as concurrency | **PARTIAL** — same as above. Research HTTP dispatch awaits `completion` anyway (`src/workflows/researchScreenEngine.ts:289,312-313` per leg-answers; dispatch `invocation: "sync"`) |
| `JobExecutionMode.shape` (`monolith`\|`sharded`) | `src/data/jobPipelinePorts.ts:69`, default `monolith`; resolved `src/services/jobPipelineConfig.ts:133-150` | `monolith` | Same carriers as concurrency; shard keys from `processing.shards` (`src/data/jobPipelinePorts.ts:133`, `src/services/jobPipelineEngine.ts:3307-3316`); empty keys refused `job_shards_not_configured` (`src/services/jobPipelineEngine.ts:3313`, verified) | **PARTIAL** — same as above. Sharded is unusable for research until steps consume `ctx.shardKey` (N3 #6327); no `shardKey` reference in `src/supra/supraflo/adapters/researchPipelineJobs.ts` / `src/services/researchFeedHandoff.ts` |
| `JobExecutionMode.durability` (`durable`\|`in-memory`) | `src/data/jobPipelinePorts.ts:71`, type only; contract `src/data/jobPipelinePorts.ts:74-82` (`EPHEMERAL_GUARANTEE_CONTRACT`); resolved `src/services/jobPipelineConfig.ts:144-148` (durability validated when present, default `durable`); research spec does NOT set it (`src/supra/supraflo/core/jobDefinitionCatalog.ts:416-422` — four axes only) | `durable` (implicit default; never stated in the research spec) | job spec only; NOT in `EXECUTION_MODE_AXES` (`src/config/researchJobConfig.ts:26` — four axes only), so no per-stage override and no UX | **NO** — G8. One-line axes addition named by N8 scope |
| `online`+`sync` refusal | `src/services/jobPipelineConfig.ts:168-171` (`job_execution_mode_unsupported`), enforced at define + every dispatch/resume/replay | Refusal, deliberate | code literal (rule, not a var) | N/A (deliberate guard, not a var to externalize) |
| Per-node `executionMode` override shape | `src/data/jobPipelinePorts.ts:162-163` (`executionMode?: Partial<JobExecutionMode>`); merged per node `src/services/jobPipelineEngine.ts:3273-3281` (per leg-answers) | — | job spec / builder `perStage.modes` (`src/supra/supraflo/core/jobDefinitionSpecBuilder.ts:14-40`) | **PARTIAL** — builder supports it; research dispatch does not pass `perStage` at all (see §B) |

## B. Timeouts

| Variable | Location | Current value/default | Set today | Externalized + UX? |
|---|---|---|---|---|
| Per-stage `timeoutMs` (node field) | `src/data/jobPipelinePorts.ts:171`; resolved `src/services/stageTimeouts.ts` (`resolveStageTimeoutMsForNode`); enforced by `withUnitDeadline` (`src/services/jobPipelineEngine.ts:3567,3717-3742` per grep) | No per-stage value for research (all stages inherit the global default) | Builder accepts `perStage.timeouts` (`src/supra/supraflo/core/jobDefinitionSpecBuilder.ts:14-40`); `buildResearchJobDefinition` (`src/supra/supraflo/adapters/researchPipelineJobs.ts:437-520`, call at `:456`) passes NO per-stage argument | **NO** — the gap N8 names. Engine + builder support it; no config carrier, no UX |
| Global stage default `STAGE_TIMEOUT_MS` | `src/services/stageTimeouts.ts:35` (`STAGE_TIMEOUTS.stageMs = DEFAULT_SHARD_TIMEOUT_MS`), knob `src/services/stageTimeouts.ts:39` (`STAGE_TIMEOUT_KNOB = "STAGE_TIMEOUT_MS"`), resolver `:51-52` | 600,000 ms (from `DEFAULT_SHARD_TIMEOUT_MS`, `src/workflows/workflowPorts.ts:136` = `10 * 60 * 1000`) | env var only; invalid value refused by name, never silently defaulted | **PARTIAL** — externalized via env, no UX, no settings-map half |
| `DEFAULT_SHARD_TIMEOUT_MS` (single literal home) | `src/workflows/workflowPorts.ts:136` | 600,000 ms | code literal (the home other defaults reference) | **NO** — by design a single literal; change is a code edit |
| `DEFAULT_STAGE_TIMEOUT_MS` (stage-runner alias) | `src/workflows/stageRunnerPorts.ts:341` | = `DEFAULT_SHARD_TIMEOUT_MS` | code literal (derived) | **NO** (derived) |
| Feed run deadline (clamps stage timeout) | `src/services/feedJobTimeouts.ts:62-70` table: `refreshMs` 30,000 (`:64`), `fetchMs` 60,000 (`:66`), `captureMs` 30,000 (`:68`), `executionMs` 240,000 (`:70`), `verifyMs` 120,000 (comment, lines ~71-90); knobs `FEED_JOB_REFRESH_MS` / `FEED_JOB_FETCH_MS` / `FEED_JOB_CAPTURE_MS` / `FEED_JOB_EXECUTION_MS` / `FEED_JOB_VERIFY_MS` (`src/services/feedJobTimeouts.ts:91-96`) | 240,000 ms execution bound (the one that clamps research feed stages) | env knobs per bound; invalid refused by name | **PARTIAL** — externalized via env, no UX, no settings map |
| Goal-screen await deadline (2× stage default) | `src/services/stageTimeouts.ts` (`resolveGoalScreenAwaitDeadlineMs` = 2× global) | 1,200,000 ms (derived) | derived from global, no knob | **NO** (derived, by design) |
| Stock-screen await deadline (1× stage default) | `src/services/stageTimeouts.ts` (`resolveStockScreenAwaitDeadlineMs` = 1× global) | 600,000 ms (derived) | derived from global, no knob | **NO** (derived, by design) |
| `DEFAULT_POLL_INTERVAL_MS` (shard-status poll) | `src/workflows/workflowPorts.ts:139` | 15,000 ms | code literal | **NO — effectively dead**: only consumer is the retired `src/workflows/screenerWorkflowFlow.deprecated.ts:554` (`command.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS`); no live path reads it (verified by grep) |
| Async-job executor backstop `ASYNC_JOB_MAX_RUNTIME_MINUTES` | `src/agents/orchestrator/asyncJobs.ts:1487-1500` (`ASYNC_JOB_MAX_RUNTIME_ENV_VAR`, `DEFAULT_ASYNC_JOB_MAX_RUNTIME_MS = 90 * 60 * 1000`; 0/negative disables the deadline; blank/unparseable → default) | 90 min | env var | **PARTIAL** — externalized via env, no UX |
| Research task heartbeat interval `RESEARCH_TASK_HEARTBEAT_MS` | `src/agents/orchestrator.ts:295` (`const RESEARCH_TASK_HEARTBEAT_MS = 120_000`); used `src/agents/orchestrator/researchPublish.ts:306-311` (`setInterval(..., ctx.RESEARCH_TASK_HEARTBEAT_MS)`) | 120,000 ms | code literal | **NO** |
| E*TRADE client `defaultTimeoutMs` | `src/config/etapiConfig.ts` (`client: { defaultTimeoutMs: 15000, maxRetries: 2, retryDelayMs: 500, ... }` — values read at `etapiConfig.ts` client block; `defaultTimeoutMs` line in the `client` table) | 15,000 ms | `ETAPI_CONFIG` env JSON (the whole `etapiConfig` is env-overridable JSON; `process.env.ETAPI_CONFIG` is the only `process.env.*` hit of its kind in src besides `environment.ts`) | **PARTIAL** — externalized via env JSON blob, no UX, no per-field knob |
| Model context window (`getModelContextWindow`) | `src/agents/model.ts:48-65` (`glm-4.7-flash` → 24,000; `llama-3.3-70b` → 131,072; fallback 24,000) | 24,000 tokens for the research model | code literal (model-id match) | **NO** |

## C. Retries

| Variable | Location | Current value/default | Set today | Externalized + UX? |
|---|---|---|---|---|
| Retry bucket `acquisition` | `src/services/pipelinePolicy.ts:73` (`{ maxAttempts: 3, baseDelayMs: 250, maxDelayMs: 4_000, jitterRatio: 0.25 }`) | 3 / 250 / 4,000 / 0.25 | Code default < env (`PIPELINE_ACQUISITION_RETRY_ATTEMPTS` / `_BASE_DELAY_MS` / `_MAX_DELAY_MS` / `_JITTER_RATIO`) < stored settings (`pipeline.retry.acquisition.*`); shared fallbacks `PIPELINE_RETRY_*` / `pipeline.retry.*` (`src/services/pipelinePolicy.ts:241-311`); clamps attempts 1–10, delays 0–120,000 ms, jitter 0–1 (`:95-100`) | **YES** — `PipelinePolicyPanel.tsx` (`:54-57,162,183,212,218`) edits `pipeline.retry.*`, `pipeline.fetchTimeoutMs`, `pipeline.notify.*`; API `src/client/pipelinePolicyApi.ts`; route `src/agents/orchestrator/pipelinePolicySettings.ts` |
| Retry bucket `delivery` | `src/services/pipelinePolicy.ts:74` (`{ maxAttempts: 3, baseDelayMs: 500, maxDelayMs: 8_000, jitterRatio: 0.25 }`) | 3 / 500 / 8,000 / 0.25 | Same resolution as acquisition, `PIPELINE_DELIVERY_RETRY_*` / `pipeline.retry.delivery.*` | **YES** — same panel |
| Retry bucket `report` | `src/services/pipelinePolicy.ts:75` (`{ maxAttempts: 2, baseDelayMs: 500, maxDelayMs: 4_000, jitterRatio: 0.25 }`) | 2 / 500 / 4,000 / 0.25 | Same resolution as acquisition, `PIPELINE_REPORT_RETRY_*` / `pipeline.retry.report.*` | **YES** — same panel. Default bucket for job stages (`JOB_STAGE_DEFAULT_RETRY_BUCKET = "report"`, `src/workflows/stageRunnerPorts.ts:162`) |
| Per-stage `retryBucket` (node field) | `src/data/jobPipelinePorts.ts:187`; per-kind table `STAGE_RETRY_BUCKET` (`src/workflows/stageRunnerPorts.ts:80`: feed/gather → `acquisition`, analysis/store/serve → `report`, deliver → `delivery`); resolved `src/workflows/stageRunnerPorts.ts:317-326` | Research stages inherit `report` (job-stage default) — feed/enrich/analyze/generate/deliver/evaluate all `report` unless set | Builder accepts `perStage.retryBuckets` (`src/supra/supraflo/core/jobDefinitionSpecBuilder.ts:14-40`); research dispatch passes none (`src/supra/supraflo/adapters/researchPipelineJobs.ts:456`) | **NO** — the gap N8 names |
| `fetchTimeoutMs` (per-fetch provider timeout) | `src/services/pipelinePolicy.ts:92` (15,000 ms); env `PIPELINE_FETCH_TIMEOUT_MS`, settings `pipeline.fetchTimeoutMs`, clamped 1,000–120,000 (`src/services/pipelinePolicy.ts:316-323` region per resolver) | 15,000 ms | env / stored settings | **YES** — same panel (`PipelinePolicyPanel.tsx:218-219`) |
| Backoff formula (exp × 2^n, cap, ±jitter) | `src/services/resilience.ts:34-47` (`computeBackoffDelayMs`: `baseDelayMs × 2^(retryIndex-1)`, capped at `maxDelayMs`, symmetric ±`jitterRatio`) | Formula, driven by the bucket values above | code (formula) + policy values | Formula **NO** (fixed); values **YES** via the buckets |
| `timed_out` never retried | `src/services/jobPipelineEngine.ts:3619-3653` (verified: `job_stage_timed_out` branch throws after publishing; retry branch never reached) | Behavior, not a value | code literal (branch) | N/A — behavior gap N2 #6326, not a var |
| Research loop `retryMaxAttempts` | `src/config/researchJobConfig.ts:168` (default 2), env `RESEARCH_RETRY_MAX_ATTEMPTS`, bounds 0–5 (`:229-234`) | 2 | env only | **PARTIAL** — externalized via env, no UX. NOTE: only a loop counter; grep shows no consumer outside `researchJobConfig.ts` except the AOP assert (`src/supra/supraflo/adapters/researchPipelineJobs.ts:415`) — where the OODA loop actually reads it was not pinned in this survey (flag) |
| E*TRADE client `maxRetries` / `retryDelayMs` | `src/config/etapiConfig.ts` client block (`maxRetries: 2, retryDelayMs: 500`) | 2 / 500 ms | `ETAPI_CONFIG` env JSON | **PARTIAL** — env JSON blob, no UX |
| `fetchBatched` chunk size | `src/breakers/breakerDecorator.ts:55-68` (`chunkSize` arg, clamped ≥1 at `:60`) | No default (caller-supplied arg) | n/a — **zero callers** (verified by grep; only the definition exists) | **NO — dead primitive** (see Corrections) |
| Queue `max_retries` (Cloudflare Queues) | `wrangler.jsonc:116,121,122` (all three consumers) | 2 | deploy-time (`wrangler.jsonc`) | **NO** — deploy-time only, no UX |

## D. Pacing / rate limits

| Variable | Location | Current value/default | Set today | Externalized + UX? |
|---|---|---|---|---|
| Pacing tiers `fast`\|`slow`\|`crawl` | Declared `src/workflows/stageRunnerPorts.ts:62-64` (`StagePacingTier`, `DEFAULT_STAGE_PACING_TIER = "fast"`); field `StageRunnerStage.pacingTier` (`:186`) and `StageRunnerUnit.tier` (`:168`); resolver `stagePacingTier` (`:330-333`) | `fast` | Declared only — `stageForNode` (`src/services/jobPipelineEngine.ts:2892-2947`) never sets `pacingTier`; no consumer anywhere in engine or drivers (grep-verified) | **NO — dead config** (N8 does not name it; needs wire-or-remove, PA2) |
| Inter-call delay / pacing-delay knob | — (does not exist) | — | — | **NO — does not exist**. N8 scope names "pacing delay" as a NEW engine field (PA1). Only levers today are the Alpaca token bucket (below) and `sequential` concurrency |
| Outbound token bucket window | `src/security/outboundRateLimiter.ts:54` (`OUTBOUND_RATE_LIMIT_WINDOW_MS = 60_000`) | 60,000 ms | code literal | **NO** |
| Outbound RPM per connector | `src/security/outboundRateLimiter.ts:60-64` (`OUTBOUND_RATE_LIMIT_DEFAULTS`: etrade 120, alpaca 120, llm 120); env `ETRADE_OUTBOUND_RPM` / `ALPACA_OUTBOUND_RPM` / `LLM_OUTBOUND_RPM` (`:67-70,94-96,111-115`) | 120 req/min each | env var per connector | **PARTIAL** — externalized via env, no UX, Alpaca-only in the research path (the limiter instance is constructed per provider class; E*TRADE/Public/Yahoo have no equivalent in the research path) |
| Outbound max wait per acquire | `src/security/outboundRateLimiter.ts:57` (`OUTBOUND_RATE_LIMIT_DEFAULT_MAX_WAIT_MS = 10_000`); env `OUTBOUND_RATE_LIMIT_MAX_WAIT_MS` (`:70,111`) | 10,000 ms (0 = fail fast) | env var | **PARTIAL** — env-only, no UX |
| Alpaca `throttledFetch` choke point | `src/services/marketDataResearch.ts:2219` (limiter constructed via `createOutboundRateLimiter(env, "alpaca")`), `:2230-2233` (`throttledFetch`: one token awaited, bounded wait, else `OutboundRateLimitError`) | — | code wiring | N/A — the mechanism; its knobs are the RPM rows above |
| AI Gateway rate limit `AI_GATEWAY_RATE_LIMIT_RPM` | `src/gateway/gatewayConfig.ts:19,41` (`rateLimitRpm: parsePositiveInt(env.AI_GATEWAY_RATE_LIMIT_RPM)`); declared `src/types.ts:550-553` | No default — `undefined` when unset (opt-in limiter; `getGatewayOptions` only applies it when a gateway id is configured) | env var, opt-in | **PARTIAL** — env-only, no default, no UX |
| AI Gateway cache TTL `AI_GATEWAY_CACHE_TTL` | `src/gateway/gatewayConfig.ts:18,40` | No default — `undefined` when unset | env var, opt-in | **PARTIAL** — env-only, no UX |
| Queue `max_batch_size` / `max_batch_timeout` / `max_concurrency` | `wrangler.jsonc:116,121,122` (`max_batch_size` 5, `max_batch_timeout` 10, `max_concurrency` 1, per queue) | 5 / 10 (s) / 1 | deploy-time (`wrangler.jsonc`) | **NO** — deploy-time only, no UX (X3) |
| `planBatches` batchSize / maxInFlight | `src/workflows/stageBatching.ts:45-64` (pure planner; both are required args, refused if <1; no defaults) | No defaults (caller-supplied) | n/a — **zero callers** (verified by grep; no reference outside its own file) | **NO — dead primitive** (see Corrections; leg-answers' "used by the sharded-chain collation" is wrong on this tree) |
| `maxParallel` per node (fan-out cap) | `src/data/jobPipelinePorts.ts:178`; default `DEFAULT_MAX_PARALLEL_SHARDS = 4` (`src/workflows/workflowPorts.ts:133`); stage resolver `stageMaxParallel` (`src/workflows/stageRunnerPorts.ts:335-337`); engine pool cap `src/services/jobPipelineEngine.ts:3424-3445` (parallel children) | 4 | Builder accepts `perStage.maxParallel` (`src/supra/supraflo/core/jobDefinitionSpecBuilder.ts:14-40`); research dispatch passes none (`src/supra/supraflo/adapters/researchPipelineJobs.ts:456`) | **NO** — the gap N8 names. Note: parallel children × parallel shards multiply with no global budget (E3) |
| `checkpointEverySteps` (per-stage) | `src/data/jobPipelinePorts.ts:132`; builder `perStage.processing` (`src/supra/supraflo/core/jobDefinitionSpecBuilder.ts:14-40`); root default 1 (`src/services/jobPipelineConfig.ts:361`: `checkpointEverySteps: root.processing?.checkpointEverySteps ?? 1`); read at `src/services/jobPipelineEngine.ts:2562,3305` | 1 (persist after every step) | Builder accepts it; research dispatch passes none; job-level default 1 from the resolver | **PARTIAL** — job-level default is fixed at 1 in the resolver; per-stage override has a builder path but no carrier and no UX. NOT named in N8 scope (gap — see §N8 assessment) |

## E. Durability / checkpoints / resume

| Variable | Location | Current value/default | Set today | Externalized + UX? |
|---|---|---|---|---|
| `storageMode` (`durable`\|`in-memory`) | `src/config/researchJobConfig.ts:170` (default `"durable"`), env `RESEARCH_STORAGE_MODE` (`:241` — only `"in-memory"` honored, else default); resolved `src/workflows/researchScreenEngine.ts:128-210` (`resolveResearchEngineAdapters`) | `durable` | env var | **PARTIAL** — env-only, no UX; also not a per-stage axis (see §A durability row) |
| `processing.inMemory` (job-level) | `src/data/jobPipelinePorts.ts:130-131` (default OFF); resolved `src/services/jobPipelineConfig.ts` processing block | OFF | job spec | **PARTIAL** — spec field, no UX surface for research |
| Ephemeral fallback (`ephemeralFallback`, `ephemeralReason: "no_durable_store_reachable"`) | `src/workflows/researchScreenEngine.ts:143-158` (no durable backing → in-memory + warn log); surfaced in the dispatch result (`storageMode` / `ephemeralFallback` in the route response, `src/agents/routes/screenerResearch.ts` run handler) | Log line only | code behavior | **NO** — D2: no UX state shows a run ran without durability |
| Checkpoint / journal visibility (age, resumable runs) | `src/data/jobPipelinePorts.ts:236-260` (`JobCheckpoint`); resume `src/services/jobPipelineEngine.ts:1157-1197` (`RESUME_STATUSES`, `src/workflows/stageRunnerPlan.ts:51`: failed/timed_out/queued/stopped) | — | code behavior | **NO** — D3: Workflow Runs panel lists runs/stages but shows no checkpoint age or resumable state |
| Run outcomes (`completed`\|`failed`\|`cancelled`) | `src/services/jobPipelineEngine.ts:397-427` (`JobRunSettledInfo.state`) | 3 states, no `partial` | code literal (type) | N/A — behavior gap N1 #6325, not a var |
| `direct_rollback` emergency flag | `src/features/featureFlagPorts.ts:70,131` (flag name); gate `src/workflows/researchScreenEngine.ts:66-79`; branch `:224-247` (direct `input.execute`, fabricated `"unknown"` stage rows, `cutoverMode: "direct_rollback"`) | Flag-gated; default not verified in this survey (flag provider default — see Flags) | feature flag | **NO** — N6 #6330 (record-or-remove); a rollback run has no exec modes at all |
| Stage-control desired states | `src/data/jobPipelinePorts.ts:226-228` (`JobDesiredState: "none"\|"pause"\|"cancel"`); per-stage `stageDesired` (`src/services/jobPipelineEngine.ts:1730-1731,1837-1838` per leg-answers); honored at stage boundaries only (`honorStageControl`, `src/services/jobPipelineEngine.ts:3018-3080` per leg-answers) | — | code behavior + per-stage control API (`controlResearchStage`, `src/workflows/researchScreenEngine.ts:585-625`) | UX exists for stage ops (status/run/rerun/stop/resume/cancel) — control, not config |
| Handoff journal cap `MAX_ENTRIES` | `src/services/researchFeedHandoff.ts:45` and `src/services/researchEnrichHandoff.ts:36` (both `const MAX_ENTRIES = 32`; in-memory `Map`, oldest evicted) | 32 runs | code literal, **duplicated in two files** | **NO** |
| Definition-version retention (replay) | `src/data/doSqliteJobPipelineAdapter.ts:143-180` (append-only `job_pipeline_definition_versions`); `replayRun` resolves via `getDefinitionVersion` (`src/services/jobPipelineEngine.ts:1040-1090` per leg-answers) | Append-only, no cap found | code behavior | N/A — mechanism, no var |

## F. Broker/mode defaults (the one home + its satellites)

| Variable | Location | Current value/default | Set today | Externalized + UX? |
|---|---|---|---|---|
| Vocabulary defaults block | `config/vocabulary.json:4-10` (`defaults: { provider: "alpaca", broker: "alpaca", mode: "paper", asset: "equity", universe: "nasdaq100" }`) | alpaca / alpaca / paper / equity / nasdaq100 | config file (the ONE home, #5516) | **PARTIAL** — externalized in the config file, read on every call (`src/config/vocabulary.ts:336-378` `vocabularyDefaults()` / `defaultFor()`); not UX-editable (a file edit / `setVocabulary` seam moves it) |
| `defaultBrokerId()` / `defaultTradingMode()` | `src/trading/brokerCatalog.ts:539` / `:560` (read the vocabulary default on every call; unknown value refused by name) | alpaca / paper (via vocabulary) | derived from vocabulary.json | **PARTIAL** — derived, not a second table |
| `DEFAULT_TENANT_PROVIDERS` | `src/data/commercialPorts.ts:209-217` (getters returning `vocabularyDefaults().provider` / `.broker`; absent row = alpaca) | alpaca / alpaca | derived from vocabulary.json | **PARTIAL** — derived |
| Tenant broker selection (stored) | `src/services/tenantProviders.ts:111-130` (`resolveTenantProviders`: stored row via commercial adapter, else `DEFAULT_TENANT_PROVIDERS`); `:132-150` (`resolveTenantBrokerSelection`: env override `TENANT_BROKER_ID` / `BROKER_ID` first, then stored, else null); `:169-177` (`resolveTenantBroker`: stored ?? vocabulary default ?? `"alpaca"` literal fallback) | Stored selection wins; env override wins over store; fallback `"alpaca"` (literal at `:177`) | stored row (commercial store) / env override | **PARTIAL** — stored selection is UX-set (tenant provider settings); the `"alpaca"` literal fallback is a code literal (unreachable in practice — vocabulary default is a valid broker) |
| Tenant data-provider selection | `src/services/tenantProviders.ts` (`resolveTenantDataProviderSelection`: env `TENANT_DATA_PROVIDER_ID` / `DATA_PROVIDER_ID`, then stored, else null — presence-aware, never a default) | null when unselected | env / stored | **PARTIAL** — stored, UX-set |
| Research venue resolution | `src/services/researchVenue.ts:95-148` (`resolveResearchVenue`): broker defaults to `DEFAULT_TENANT_PROVIDERS.brokerId` (`:100`); **mode defaults to the literal `"paper"`** (`:103`: `modeCandidate ?? "paper"`) — NOT the vocabulary default; pair validated against the catalog (`paperMode`), `public`+`paper` refused (`:132-135`); modes `RESEARCH_VENUE_MODES = ["paper","live"]` (`:38`) | broker → tenant default; mode → `"paper"` literal | code (venue resolver) + vocabulary (broker half) | **PARTIAL** — broker half via the one home; mode half is a code literal. Flag: the mode default should arguably read `vocabularyDefaults().mode` like the broker half |
| Copilot default broker `COPILOT_BROKER_ID` | `src/agents/copilotTradingMode.ts:52` | `"alpaca"` (literal) | code literal | **NO** — a second broker-default literal beside the one home (justified in its header comment by #3451/#3937, but it IS a second literal) |
| Copilot mode override `STOCK_COPILOT_MODE` | `src/agents/copilotTradingMode.ts:120-142` (explicit `"paper"`/`"test"` → paper; unset → Alpaca Paper / TEST) | paper (TEST) | env var | **PARTIAL** — env-only, no UX |
| Fire-time schedule guard (blank → default) | `src/agents/orchestrator.ts:1872` (`enforceScheduleBinding`) — **on this tree it REFUSES pre-F3 unstamped payloads**; **(main, #6313)** the guard now resolves a blank payload from the one home (stored selection → vocabulary default) instead of refusing, and only refuses when the account itself cannot be resolved (changelog `changelog.d/6301-one-defaults-home.md`, PR #6313) | alpaca/paper at fire time **(main)** | code (guard) + vocabulary | **PARTIAL** — behavior, not a setting; the one-home resolution is the fix |
| Blank-broker repair sweep `repairBlankBrokerSchedules` | **(main)** `src/agents/orchestrator/scheduleMaintenance.ts` (function `repairBlankBrokerSchedules`; exact main line not captured — flag): runs on the onStart maintenance path via `ensureStrategyScanSchedule`; sweeps the 4 broker-targeted callbacks (`autonomousOptionsAnalysis`, `autonomousMarketScreen`, `autonomousGoalScreen`, `autonomousStrategyDiscovery`); only the system-owned `autonomousOptionsAnalysis` baseline is re-stamped (create stamped alarm first, cancel blank after); other blanks are logged + audited, not re-stamped; paused/disabled/no-cron/unresolvable left alone | Re-stamp system baseline only | code (maintenance pass) | N/A — repair behavior, not a setting; user-schedule re-stamp is a follow-up, not done |
| Ledger broker stamping | **(main, #6313)** callback outcome carries the guard's resolved binding; `recordScheduleCallbackRun` stamps it on the record (PR #6313 files; test `tests/…` per the get_files patch) | Resolved broker/mode per run | code | N/A — provenance, not a setting |
| Broker catalog capabilities | `src/trading/brokerCatalog.ts:237-510` (`BROKER_CATALOG`: alpaca `paperMode: true, optionChains: true`; etrade `paperMode: true, optionChains: true`; public `paperMode: false, optionChains: true`; tastytrade `paperMode: true, optionChains: false`) | Per-broker flags | code literal (catalog) | **NO** — catalog literals by design (capabilities, not tunables) |
| Credential-presence guard `defaultHasCredentials` | `src/services/providerConnections.ts:177-206`: alpaca → `resolveAlpacaPair` (stored OR deployment pair); every other broker → `getStoredTokens` (**the E*TRADE OAuth store**) | — | code behavior | **NO** — Leg B G-2 still present on this tree: `public/live` is guarded by reading the E*TRADE store. The guard's answer is a boolean, not a var; the fix is a per-broker credential branch, not a knob |
| `ALPACA_OPTIONS_FEED` | `src/trading/alpaca/optionsData.ts:190` (`feed: safeEnv.ALPACA_OPTIONS_FEED`); `src/types.ts:950`; doc `src/trading/alpaca/platform.ts:492` ("indicative by default, which needs no OPRA subscription") | indicative (default when unset) | env var | **PARTIAL** — env-only, no UX; unset/missing OPRA → snapshots may lack two-sided quotes → `quote_quality` rejections (#6318) |
| Alpaca key precedence | `src/trading/alpaca/optionsData.ts:184-189` (`ALPACA_API_KEY` / `ALPACA_API_KEY_ID`, `ALPACA_SECRET_KEY` / `ALPACA_API_SECRET_KEY`, `ALPACA_DATA_URL` default `https://data.alpaca.markets`) | Deployment keys / data URL default | env vars | **PARTIAL** — env-only; user-stored credential is the Settings path (separate) |
| E*TRADE base URL / env | `src/config/environment.ts` (`ET_BASE_URL`, `ET_API_KEY`, `ET_PROD_API_KEY` / `ET_SANDBOX_API_KEY`, `ETRADE_ENVIRONMENT`, `APP_ENV`/`ENVIRONMENT`; sandbox default `https://apisb.etrade.com/v1`, live `https://api.etrade.com/v1`) | sandbox default | env vars / `environment.config.json` | **PARTIAL** — env/config, no UX |
| Service identity `SERVICE_USER_LOGIN` | `src/config/environment.ts` (`serviceUserLogin`, env `SERVICE_USER_LOGIN`; undefined → unattended dispatch fails closed) | unset (fail-closed) | env var | **PARTIAL** — env-only |
| Agent-schedule approval gating | `src/config/environment.ts` (`AGENT_SCHEDULE_BUDGET_THRESHOLD_CENTS`, `AGENT_SCHEDULE_MIN_INTERVAL_SECONDS`; non-negative int or undefined, fail-closed) | undefined when unset | env vars | **PARTIAL** — env-only |

## G. Research job config — loop budgets (`src/config/researchJobConfig.ts`)

All eight fields share one pattern: code default < env override (`parseBoundedInt`, clamps per field) < nothing else. **None is UX-editable** (no panel edits these; the OODA page edits `stageModes` + universe only). N8's Problem names this; its Scope list does not (see §N8 assessment).

| Variable | Location | Current value/default | Set today | Externalized + UX? |
|---|---|---|---|---|
| `oodaBudgetMs` | `:164` default 90,000; env `RESEARCH_OODA_BUDGET_MS`, bounds 5,000–600,000 (`:205-210`); consumed `src/supra/supraflo/adapters/researchPipelineJobs.ts:303-308` (logged at analyze start; the loop's own budget inside `runResearchPipeline` — see §I) | 90,000 ms | env | **PARTIAL** — env-only, no UX |
| `scheduleUtcHour` | `:165` default 21; env `RESEARCH_SCHEDULE_UTC_HOUR`, bounds 0–23 (`:211-216`) | 21 (UTC) | env | **PARTIAL** — env-only, no UX. Read by `isWithinResearchGuardWindow` (`:274-286`) and `shouldFireResearchTick` / `nightlyResearchDispatchCron` (`src/services/researchScheduleGuard.ts`) |
| `scheduleWindowMinutes` | `:166` default 30; env `RESEARCH_SCHEDULE_WINDOW_MINUTES`, bounds 1–180 (`:217-222`) | 30 min (21:00–21:30 UTC) | env | **PARTIAL** — env-only, no UX |
| `maxParallelCandidates` | `:167` default 4; env `RESEARCH_MAX_PARALLEL`, bounds 1–16 (`:223-228`) | 4 | env | **PARTIAL** — env-only, no UX |
| `retryMaxAttempts` | `:168` default 2; env `RESEARCH_RETRY_MAX_ATTEMPTS`, bounds 0–5 (`:229-234`) | 2 | env | **PARTIAL** — env-only, no UX (see §C flag on consumers) |
| `evaluationLookbackHours` | `:169` default 24; env `RESEARCH_EVAL_LOOKBACK_HOURS`, bounds 1–168 (`:235-240`) | 24 h | env | **PARTIAL** — env-only, no UX |
| `storageMode` | `:170` default `"durable"`; env `RESEARCH_STORAGE_MODE` (`:241`) | `durable` | env | **PARTIAL** — env-only, no UX (see §E) |
| `accountBindingType` | `:171` default `"options"`; env `RESEARCH_ACCOUNT_BINDING_TYPE`, must be in `ACCOUNT_TYPES` or throws (`:199-201`) | `"options"` | env | **PARTIAL** — env-only, no UX |
| `RESEARCH_STAGE_MODES` (deployment carrier) | `:120-141` (`readResearchStageModes` / `resolveResearchStageModes`); validated by `validateResearchStageModes` (`:39-141`), merged by `mergeResearchStageModes` (`:39-141` region) | `{}` (empty) | env JSON | **PARTIAL** — externalized, UX-editable only via the stored carrier (below), not as env |
| Stored `ResearchConfig.stageModes` | `src/services/researchConfig.ts` (`stageModes: ResearchStageModes`, default `{}`); persisted as `research.stageModes` via `ResearchConfigService.save`; judged by the same validator (`src/services/researchConfig.ts` `validateResearchConfig`) | `{}` (empty) | stored settings (`research.*`) | **YES** — edited in the ResearchRunsPanel execution editor (`src/client/options/ResearchRunsPanel.tsx:501-570,772-783`); empty axis omitted so the deployment default governs; validation refusal is a 400 with named errors |
| `RESEARCH_AOP_RULES` | `src/config/researchJobConfig.ts` (`RESEARCH_AOP_RULES`: configurable/storedDataOnly/durableResumableStages/ownerScopedReads/cappedParallel/fullProvenance, all `true`); enforced `src/supra/supraflo/adapters/researchPipelineJobs.ts:396-416` (`assertResearchAopCompliance`) | all `true` | code literal (flags) | **NO** — invariant flags, not tunables |

## H. Research strategy/filter config (`src/services/researchConfig.ts` + `src/config/researchRules.ts`)

`ResearchConfig` is the one config owner for the pipeline's decisions: defaults table `RESEARCH_CONFIG_DEFAULTS` (`src/services/researchConfig.ts:116-146`), stored overrides under prefix `research.` (`:156`, `RESEARCH_SETTING_PREFIX = "research."`), validated by `validateResearchConfig`, saved atomically via `ResearchConfigService.save` (unknown keys refused by name; `scheduleCron` retired, `:111-112`). UI schema `RESEARCH_CONFIG_SCHEMA` drives the filter editor.

| Variable | Location (defaults) | Current value/default | Set today | Externalized + UX? |
|---|---|---|---|---|
| `marketCapMin` | `:116` | $5,000,000,000 | stored settings + schema field | **YES** |
| `priceCap` | `:117` | null (no restriction) | stored + schema | **YES** |
| `universe` | `:118` | `"NASDAQ100"` (also vocabulary default `config/vocabulary.json:9`) | stored + schema (select, options from `researchUniverseIds()`) | **YES** |
| `etfsIncluded` | `:119` (line not individually grep-pinned; in defaults block `:116-146`) | `true` | stored + schema | **YES** |
| `maxIdeas` | `:120` | 5 (validated 1–20) | stored + schema | **YES** |
| `quoteFreshnessSeconds` | `:121` | 300 | stored + schema | **YES** |
| `maxQuoteAgeSeconds` | `:122` | 900 | stored + schema | **YES** |
| `maxSpreadPct` | `:123` | 15 | stored + schema | **YES** |
| `minOptionVolume` | `:124` | 10 | stored + schema | **YES** |
| `minOpenInterest` | `:125` | 50 | stored + schema | **YES** |
| `minDte` | `:126` | 7 | stored + schema | **YES** |
| `nearExpiryMinDte` | `:127` | 30 | stored + schema | **YES** |
| `nearExpiryMaxDte` | `:128` | 45 | stored + schema | **YES** |
| `leapsExpiryMinDte` | `:129` | 180 | stored + schema | **YES** |
| `maxExpiriesPerBand` | `:130` | 4 (validated integer 1–20) | stored + schema | **YES** |
| `calibratedNearMaxDte` | `:131` | 120 | stored + schema | **YES** |
| `calibratedLeapsMaxDte` | `:132` | 400 | stored + schema | **YES** |
| `assignmentRiskDte` | `:133` | 7 | stored settings | **PARTIAL** — stored + validated, **NOT in `RESEARCH_CONFIG_SCHEMA`** (no UX field); also a duplicate default `7` in `src/services/strategyComposition.ts:186` (`analyzeRisk(graph, assignmentRiskDte = 7)`) |
| `ownershipStrategiesAllowed` | `:134` | `false` | stored + schema | **YES** |
| `pmccEnabled` | `:135` | `true` | stored + schema | **YES** |
| `autoEmail` / `emailTo` | `:136-137` | `false` / `""` | stored + schema | **YES** |
| `riskFreeRate` | `:138` | 0.05 | stored + schema | **YES** |
| `dividendYield` | `:139` | 0 | stored settings | **PARTIAL** — stored + validated, **NOT in the schema** (no UX field) |
| `feePerContract` | `:140` | 0.65 | stored + schema | **YES** |
| `slippagePerContract` | `:141` | 0.02 | stored + schema | **YES** |
| `maxCandidates` | `:142` | 12 (validated 1–100) | stored + schema | **YES**. Derived: screened slice = `maxCandidates × 3` = 36 symbols (`src/services/researchPipeline.ts:846`); top-36 is NOT a separate literal |
| `maxChainsPerRun` | `:143` | 12 | stored settings | **PARTIAL** — stored + validated, **NOT in the schema** (no UX field) |
| `oodaMaxIterations` | `:144` | 40 | stored settings | **PARTIAL** — stored + validated, **NOT in the schema** (no UX field) |
| `rulesVersion` | `:145` | `"1.0.0"` | stored settings | **PARTIAL** — stored; version-bump invariant enforced on save (rules change without bump refused); no UX field |
| `stageModes` | defaults `{}` | `{}` | stored settings | **YES** — via the execution editor (§G), not via the filter schema |
| `rules` (21-rule block) | `src/config/researchRules.ts:66-87` (`RESEARCH_RULES_DEFAULTS`); bounds `:91-112`; validator `validateResearchRules` | See table below | stored settings (`research.rules`), versioned by `rulesVersion` | **PARTIAL** — stored + validated, versioned; **UX editor not verified** in this survey (not in `RESEARCH_CONFIG_SCHEMA`); the pipeline still reads its own literals until slices (b)/(c) land — the file header says so explicitly (`src/config/researchRules.ts:1-22`) |

Research rules block (`src/config/researchRules.ts:66-87`, all stored-overridable, all validated against `:91-112` bounds; weights must sum to 1, DTE window must not invert, breakeven band must not invert):

| Rule | Default | Rule | Default |
|---|---|---|---|
| `pmccLongLegMinDte` | 180 | `thesisStrengthStrong` | 0.55 |
| `structureTargetDteMin` | 30 | `thesisStrengthVeryStrong` | 0.6 |
| `structureTargetDteMax` | 45 | `thesisStrengthPerConfirmation` | 0.1 |
| `verticalWidthPct` | 0.05 | `thesisStrengthCap` | 1 |
| `pmccMoneyness` | 0.9 | `trackRecordWeakBelow` | 0.4 |
| `butterflyBodyTolerancePct` | 0.02 | `trackRecordStrongAbove` | 0.6 |
| `scoreWeightThesis` | 0.4 | `candidatePreScreenMultiplier` | 3 |
| `scoreWeightLiquidity` | 0.35 | `breakevenToleranceLower` | 0.98 |
| `scoreWeightRewardRisk` | 0.25 | `breakevenToleranceUpper` | 1.02 |
| `nonLiveProvenancePenalty` | −1 | — | — |
| `eventRiskPenalty` | 0.15 | — | — |
| `thesisStrengthBase` | 0.4 | — | — |

## I. Research pipeline inner literals (not yet externalized)

These govern what a run does once the analyze step executes. The 21 rules above have a declared home (`researchRules.ts`) but the pipeline still reads its own literals until #6037 slices (b)/(c) land; the rest have no home at all.

| Variable | Location | Current value/default | Set today | Externalized + UX? |
|---|---|---|---|---|
| `PMCC_LONG_LEG_MIN_DTE` | `src/services/researchPipeline.ts:427` | 180 | code literal | **NO** — duplicates `researchRules.ts:67` (`pmccLongLegMinDte: 180`) and the catalog's `poor_mans_covered_call farMinDte: 180` (comment `:423-425`). Three literals for one number |
| Near-band `pickExpiry(chain.expiries, config.minDte, 30, 45)` | `src/services/researchPipeline.ts:525,547,703` | 30 / 45 | code literals (arguments, not config) | **NO** — duplicates `researchRules.ts:68-69` (`structureTargetDteMin/Max: 30/45`) and `RESEARCH_CONFIG_DEFAULTS.nearExpiryMinDte/MaxDte` (30/45). Three homes for the same band |
| Vertical width `widthPct` | `src/services/researchPipeline.ts:550` | 0.05 | code literal | **NO** — duplicates `researchRules.ts:70` (`verticalWidthPct: 0.05`) |
| Horizon clamp `Math.min(21, Math.max(7, Math.floor(dte / 2)))` | `src/services/researchPipeline.ts:1266` | 7–21 days | code literal | **NO** |
| Fallback DTE `built.legs[0]?.dte ?? 30` | `src/services/researchPipeline.ts:1248` | 30 | code literal | **NO** |
| Evaluation selector `selectRunsDueForEvaluation(..., limit = 5)` | `src/services/researchPipeline.ts:1613` (default param `limit = 5`); min age from `evaluationLookbackHours` (24 h) via the caller | 5 per pass | code literal (default parameter) | **NO** |
| `MIN_EVALUATED_FOR_ORDERING` | **(main)** `src/services/researchPipeline.ts:924` | 10 | code literal (named const, #6315) | **NO** |
| Reorder gate inline `evaluated >= 10` | **(main)** `src/services/researchPipeline.ts:1192` | 10 | code literal (bare `10`) | **NO** — duplicates the named const above; the gate and the feedback can drift |
| `TrackRecordSlice` has no `directionAccuracy` field | `src/services/researchTrackRecord.ts:50-57` (per the #6315 changelog: `researchPipeline.ts` reads `(slice as any).directionAccuracy`, always empty) | — | code (missing field) | N/A — #773 (b) owns the fix; the report now states the reorder never ran |
| OODA loop iteration cap (effective) | `oodaMaxIterations: 40` (stored, §H) enforced at `src/services/researchPipeline.ts:981` (`iterations >= config.oodaMaxIterations`); screened slice `maxCandidates × 3` at `:846`; early stop at `maxIdeas` at `:989,1333` | 40 / 36 / 5 | stored settings | **PARTIAL** — `oodaMaxIterations` stored but no UX field (§H) |
| `runResearchPipeline` wall-clock accounting | `src/services/researchPipeline.ts:828,878-879,1386` (`Date.now()`, `stats.durationMs`); no in-pipeline deadline literal found — the loop budget is `oodaBudgetMs` (logged, §G) and the engine stage timeout (600 s) | — | engine timeout only | **NO** — the analyze step's inner budget is not enforced against `oodaBudgetMs` anywhere this survey could pin (N9 #6334 owns the alignment) |
| Feed/enrich stage internals | `src/services/researchFeedHandoff.ts`, `src/services/researchEnrichHandoff.ts` | No timeout/budget/retry literals found by grep | — | N/A — they rely on the engine stage timeout + feed job timeouts (§B) |
| Quote-quality / stub-quote predicate | `src/trading/quotePolicies.ts:72-108` (`fetchQuoteLiveStrict`); stub heuristic `577.51 / "GOOGLE INC"` (exempting GOOG/GOOGL, per `src/services/etrade.ts` comment) | — | code literal | **NO** — a decision literal, not an exec var; noted for completeness |

## J. Model / AI (governs the analyze turn's execution)

| Variable | Location | Current value/default | Set today | Externalized + UX? |
|---|---|---|---|---|
| `DEFAULT_AI_MODEL` | `src/agents/model.ts:14` | `"@cf/zai-org/glm-4.7-flash"` | code literal | **NO** |
| `AI_MODEL` env override | `src/agents/model.ts:32,34` (`env?.AI_MODEL || aiConfig.defaultModel || DEFAULT_AI_MODEL`) | env wins | env var | **PARTIAL** — env-only, no UX |
| `ai.defaultModel` / `ai.fastModel` / `ai.reasoningModel` | `src/config/etapiConfig.ts:438` (`ai: { defaultModel: "@cf/zai-org/glm-4.7-flash", fastModel: "@cf/zai-org/glm-4.7-flash", reasoningModel: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", ... }`) | glm-4.7-flash / glm-4.7-flash / llama-3.3-70b | `ETAPI_CONFIG` env JSON | **PARTIAL** — env JSON blob, no UX |
| `taskModels` map (per-task model) | `src/config/etapiConfig.ts:493` (`nlqPlanning`, `nlqValidation`, `optionsIdeas`, `optionsComparison`, `newsSentiment`, `orchestrator`, `marketResearch`, `researchAgent`, `searchAgent`, …); `researchAgent: "@cf/zai-org/glm-4.7-flash"` (the #6297 fix — without this entry `resolveAiModelName(env, "researchAgent")` fell through to the bare key `"researchAgent"` and the OODA button failed deterministically) | per-task model ids | `ETAPI_CONFIG` env JSON | **PARTIAL** — env JSON blob, no UX |
| `llmIdeas.defaultModel` | `src/config/etapiConfig.ts:418` | `"@cf/meta/llama-3.3-70b-instruct-fp8-fast"` | `ETAPI_CONFIG` env JSON | **PARTIAL** — env JSON blob, no UX |
| `llmIdeas.inputTokenBudget` | `src/config/etapiConfig.ts` (`llmIdeas: { inputTokenBudget: 90000, ... }`) | 90,000 tokens | `ETAPI_CONFIG` env JSON | **PARTIAL** — env JSON blob, no UX |
| Cache TTLs (`quoteTtlSeconds` 30, `chainTtlSeconds` 60, `expirationsTtlSeconds` 300) | `src/config/etapiConfig.ts` (`cache: {...}`) | 30 / 60 / 300 s | `ETAPI_CONFIG` env JSON | **PARTIAL** — env JSON blob, no UX |
| Yahoo quote-cache fallback (5-min) | `src/breakers/marketDataBreakerWrapper.ts:14-15,50-53` (5-minute in-memory cache, stamped `cached` with its age) | 5 min | code literal | **NO** |
| `ETAPI_CONFIG` itself | `src/config/etapiConfig.ts` (`getEtapiConfig(env, overrideEnv)` reads `process.env.ETAPI_CONFIG`) | Whole-config JSON override | env var | **PARTIAL** — one JSON blob, no per-field UX |

## K. Schedules / crons / guards

| Variable | Location | Current value/default | Set today | Externalized + UX? |
|---|---|---|---|---|
| Research catalog `schedule` | `src/supra/supraflo/core/jobDefinitionCatalog.ts:422` (`schedule: { enabled: false }` on the research spec); root schedule in `buildResearchJobDefinition` (`src/supra/supraflo/adapters/researchPipelineJobs.ts` — `bound.cron ? { enabled: true, cron } : { enabled: false }`) | disabled; cron only if the dispatch passes one (it does not — no caller passes `cron` in the manual/scheduled routes) | job spec | **NO** — the nightly run does not use a job schedule at all; it rides the tick (below) |
| Worker heartbeat watchdog cron | `wrangler.jsonc:270-276` (`"crons": ["0 * * * *"]` — hourly; `"0 3 * * *"`, `"*/30 * * * *"`, `"0 4 * * *"` commented out) | `0 * * * *` | deploy-time (`wrangler.jsonc`) | **NO** — deploy-time only. The `*/30` tick the nightly run rides is COMMENTED OUT (see below) |
| Nightly tick rider (`*/30`) | `wrangler.jsonc:262-276` comments (#354, #4234): the dedicated `"0 21 * * 1-5"` trigger cannot exist (Workers Free ceiling of 5 cron triggers, error 10072); the `*/30` tick is commented out, so no Worker tick fires from a cron today — only the hourly heartbeat watchdog fires | No firing tick | deploy-time (commented out) | **NO** — a provisioning/deploy fact, not a setting; Fix 6 (#5123) owns restoring a firing trigger |
| Nightly fire decision | `src/services/researchScheduleGuard.ts` (`shouldFireResearchTick`): weekdays only (Mon–Fri UTC), at/after `scheduleUtcHour`, exactly once per day via durable marker `RESEARCH_SCHEDULED_LAST_RUN_KEY = "research_scheduled_last_run"` (mas_settings, YYYY-MM-DD UTC); reasons `weekend` / `too-early` / `already-fired`; derived cadence `nightlyResearchDispatchCron` = `` `0 ${hour} * * 1-5` `` | Once per weekday, ≥21:00 UTC | code (decision) + `scheduleUtcHour` env (§G) + durable marker | **PARTIAL** — the hour is env; the weekday-only rule and once-per-day dedup are code |
| Guard window (mesh door) | `src/config/researchJobConfig.ts:274-286` (`isWithinResearchGuardWindow`); enforced `src/agents/orchestrator/meshResearchDoor.ts:78` and `src/services/researchScheduleGuard.ts:92` | 21:00–21:30 UTC (from `scheduleUtcHour` + `scheduleWindowMinutes`) | env (§G) | **PARTIAL** — env-only, no UX |
| Nightly record id | `src/services/researchScheduleGuard.ts` (`NIGHTLY_RESEARCH_RECORD_ID = "nightly-research"`) | `"nightly-research"` | code literal | **NO** |
| Strategy-scan baseline cron | `src/agents/orchestrator.ts:293` (`STRATEGY_SCAN_CRON = "35 * * * *"`) | hourly at :35 | code literal | **NO** |
| IV-history collection cron | `src/agents/orchestrator/scheduleMaintenance.ts:111` (`item.cron === "15 22 * * 1-5"`) | weekdays 22:15 | code literal (matcher) | **NO** |
| Schedule payload `maxItems` | `src/trading/screeningSchemas.ts:1120-1230` (defaults to the effective universe's `defaultMaxSymbols`; create-route rule: whole number 0–10,000); `defaultMaxSymbols` base 50 (`src/trading/screenerConfig.ts:121`), per-universe map (`:171`) | 50 (base); 0–10,000 allowed | stored config (`screenerConfig`) / per-schedule payload | **PARTIAL** — config-file default, per-schedule override; no UX knob for the default itself verified |
| Feed job cadence / staleness | `src/services/feedJobs.ts:275-295` (`resolveFeedJobCadenceMinutes` / `resolveFeedJobStaleMinutes`); knobs `FEED_JOB_<JOB_ID>_CADENCE_MINUTES` / `FEED_JOB_<JOB_ID>_STALE_MINUTES` (per job id, e.g. `yahoo-nasdaq100-quotes`); call-site fallbacks at `:361,432,461,491,508,525,542` | Per-job fallback (call-site literal, not pinned here) | env knobs per job | **PARTIAL** — env-only, no UX |
| `scheduleCron` (research) | `src/services/researchConfig.ts:111-112` (`RESEARCH_CONFIG_RETIRED_KEYS`) | RETIRED — nothing ever read it; "the cadence is not user-editable yet; the deployment schedule governs" | — | N/A — retired by #6029; a `POST` naming it is refused by name |
| Screening pause flag | `src/services/screeningFlags.ts:15,200-204` (`screening.scheduledPaused`; default not paused; read failure = PAUSED, fail-closed); read once per tick (`src/agents/routes/screenerResearch.ts` tick handler) | not paused (absent key) | stored settings | **PARTIAL** — stored setting, no UX knob verified here; note the #319 research run is explicitly NOT gated by it |
| Per-node `schedule` (engine) | `src/data/jobPipelinePorts.ts:100-125` (`JobScheduleConfig`: `enabled`, `cron`, `interval`, `registrationId`, `reason`); builder `perStage.schedules` (`src/supra/supraflo/core/jobDefinitionSpecBuilder.ts:14-40`); resolver `src/services/jobPipelineConfig.ts` (`resolveSchedule`: absent → `{ enabled: false }`) | disabled unless set | job spec / builder | **PARTIAL** — spec field; research dispatch passes no per-stage schedules |

## L. Queues / async jobs

| Variable | Location | Current value/default | Set today | Externalized + UX? |
|---|---|---|---|---|
| Queue bindings + DLQs | `wrangler.jsonc:88-100` (producers `JOB_PIPELINE_EVENTS`, `SCREENER_EVENTS`, `SCREENER_EVENTS_DELIVERY` + DLQs); consumers `:111-122` (see §D for batch/retry/concurrency) | — | deploy-time | **NO** — deploy-time only |
| `job-pipeline-events` consumer | `src/server/routes/queue.ts:515-529` → `createJobPipelineEventsHandler` (`src/messaging/jobPipelineEventsConsumer.ts:141`); completions → ScheduledAgent host, stage events → `recordStageEvent` | — | code wiring | N/A — event notification, not stage execution |
| `analysis-done` stage message | `src/workflows/stageQueueTransport.ts` (one stage message; slices 2–3 still open per its header); consumer `src/workflows/stageReportConsumer.ts:103-156` (durable `mas_stage_claims`, exactly-once; claim released on generation failure) | — | code wiring | N/A — the only stage-to-stage queue handoff; generalizing it is Q1 (#2869 slices 2–3) |
| `mas_async_jobs` claim / stale reap | Claim: one guarded `UPDATE … AND status='queued'` with verified `rowsWritten` (`src/data/asyncJobPorts.ts:22-39`); reap backstop `STALE_RUNNING_REAP_MS = 2 * 60 * 60 * 1000` (`src/agents/orchestrator/asyncJobs.ts:1406`); sweep batch `STALE_SWEEP_BATCH_LIMIT = 100` (`:1412`); read-path reap at `:1344-1357` (stale heartbeat, or pre-heartbeat row past the backstop) | 2 h / 100 rows | code literals | **NO** |
| Workflow host concurrency | `wrangler.jsonc:40-53` (every workflow `concurrency: { limit: 1 }` — `trading-trade-workflow`, `screener-screen-workflow`, `payment-workflow`, `saga-workflow`, `job-pipeline-workflow`) | 1 concurrent instance per workflow; second run queues behind the first | deploy-time | **NO** — deploy-time only |
| Stage-runner invocation driver | `src/workflows/stageRunnerPorts.ts:198` (`StageRunnerInvocation = "sync" | "async-alarm" | "workflow-shard"`); research uses `"sync"` (`src/workflows/researchScreenEngine.ts:289,624`); sharded chain `async-alarm` (`src/services/shardJobs.ts:444,473`); workflow hosts `workflow-shard` | `sync` for research | code (dispatch site) | **NO** — not a spec field |
| Delivery suppression `(runId, destination)` | `src/supra/suprapub/core/suppression.ts` (canonical claim keys `runId::destination`; durable `mas_delivery_claims`, `src/data/deliveryClaimsStore.ts:28-31`); `deliverJobs` takes an optional suppressor, defaults to a fresh in-memory one (`src/services/deliverJobs.ts:554-575`) | — | code wiring | **NO** — research deliver does NOT use it (`src/agents/orchestrator/researchPublish.ts:494-574+` has no suppressor reference; N5 #6329 verification-only) |

## M. Delivery / notifications / HITL

| Variable | Location | Current value/default | Set today | Externalized + UX? |
|---|---|---|---|---|
| Notification policy (`pipeline.notifications.*`, `pipeline.notify.*`) | `src/services/pipelinePolicy.ts` (`notifications: { enabled: true, slack: true, email: true, webhook: true, events: { started/completed/partial/failed/blocked/held/delivered: true } }`); env `PIPELINE_NOTIFICATIONS`, `PIPELINE_NOTIFY_SLACK/EMAIL/WEBHOOK/EVENTS` (`:316-323` region) | all on | env / stored settings | **YES** — `PipelinePolicyPanel.tsx:54-57,212` |
| HITL hold (`#277`) | `src/agents/orchestrator/researchPublish.ts:528-560` (`createReportConfirmation` for email/webhook; hold instead of delivering) | Hold behavior per the #277 setting | stored setting (report-confirmation setting) | **PARTIAL** — setting exists; whether it is UX-managed was not verified in this survey (flag) |
| Research task idempotency key | `src/agents/orchestrator/researchPublish.ts:288` (`` `research:${trigger}:${login}:${previousRunId ?? "none"}` ``) | — | code (format) | N/A — dedups the record, not the execution |
| Run idempotency (engine) | `src/workflows/stageRunnerPorts.ts:201-207` (runId is the idempotency key for the whole plan); stage events carry the event as `idempotencyKey` (`src/services/jobPipelineEngine.ts:1496` per leg-answers) | — | code | N/A |
| `set_job_execution_mode` MCP tool | `src/mcps/openaimp/jobExecutionModeCommands.ts:29` (sets the mode a job's NEXT run uses; "the only writer of a family's default mode today" per N8) | — | MCP (chat/door) | **PARTIAL** — a writer exists, but it is a chat tool, not a UX panel |

## N. Other execution-adjacent literals

| Variable | Location | Current value/default | Set today | Externalized + UX? |
|---|---|---|---|---|
| `RESEARCH_PIPELINE_STAGES` (six stages, in order) | `src/workflows/stageRuntimeIds.ts:148-155` (`feed, enrich, analyze, generate, deliver, evaluate`); also `RESEARCH_STAGE_KINDS` (`src/config/researchJobConfig.ts`) | fixed order | code literal | N/A — structure, not a tunable |
| `research` catalog spec (whole) | `src/supra/supraflo/core/jobDefinitionCatalog.ts:323-422` (id `research`, shortId `oodares`, version 1; 6 stages under one `research` kind with `noop` steps except `analyze.ooda` + `evaluate.apply`; params `runId`, `sourceId` default `"primary-feed"`, `dataset` default `"quotes"`, `trigger` default `"manual"`, `cron`, `universe`, `brokerId`, `mode`) | — | job spec (catalog) | **PARTIAL** — the catalog IS the externalized spec; only 4 specs exist in the catalog (`screener` :154, `feed` :199, `goalScreen` :277, `research` :323). Options/strategy/goal/trading/payment/saga have none (#5257–#5262, filed only). Whether the Define view lists all 4 was NOT re-verified here (flag) |
| Catalog parameter defaults (`sourceId`, `dataset`, `trigger`) | `src/supra/supraflo/core/jobDefinitionCatalog.ts:323-422` (see above) | `primary-feed` / `quotes` / `manual` | job spec | **PARTIAL** — spec defaults, editable via Define view |
| `job-pipeline-workflow` host (Cloudflare Workflow) | `src/workflows/jobPipelineWorkflow.ts` | No retry/timeout/sleep literals found by grep (only a suppression comment at `:211`) | — | N/A — the host adds no exec knobs of its own in code |
| `gatedSlackDelivery` | `src/services/gatedSlackDelivery.ts` | No retry/timeout literals found by grep | — | N/A |
| E*TRADE options pagination cap (5×10k hypothesis) | — | — | — | **NOT FOUND** — no `10000` / `10_000` literal exists in `src/trading/etrade`, `src/services/researchProviders.ts`, or `src/services/marketDataResearch.ts` (grep-verified). The near-band hole's cause remains undetermined; do not cite a pagination cap as fact |
| `research_engine_cutover` flag | Referenced in leg-answers/memory as the cutover flag beside `research_engine_direct_rollback` | — | flag | **NOT VERIFIED** in this survey (flag) |
| Structured-log sampling | `wrangler.jsonc` logs block (`head_sampling_rate: 0.01`, `persist: false`) | 1% sampling, no persistence | deploy-time | **NO** — deploy-time only; observability, not execution |

## N8 coverage assessment (#6333 scope vs this inventory)

**In scope and correctly named by N8:** the four axes (consolidation of existing carriers); durability as a per-stage axis (G8, one line); per-stage timeouts; per-stage retryBuckets; per-stage maxParallel; pacing delay (new engine field); breaker policy (UX only — policy already externalized via env + `breaker.*` settings map, `src/breakers/breakerPorts.ts:221-260`: per-provider `failureThreshold` 1–100 default 3, `resetTimeoutMs` 0–3,600,000 default 30,000, `halfOpenMaxProbes` 1–10 default 1; providers `etrade, public, yahoo, alpaca, nasdaq` at `:48-56`; **no UX surface** — no `breaker` reference in `src/client/*.tsx`); resolved values recorded per run (reuse #4766/#5491).

**Named in N8's Problem but NOT in its Scope list (ambiguous — recommend explicit inclusion or an explicit out-of-scope ruling):**
1. **Research loop budgets** (§G: `oodaBudgetMs`, `maxParallelCandidates`, `retryMaxAttempts`, `evaluationLookbackHours`, `scheduleUtcHour`, `scheduleWindowMinutes`, `storageMode`, `accountBindingType`) — env-only, no UX. The Problem sentence says they "are NOT UX-editable"; the Scope enumeration does not list them. If "ALL exec vars" is literal, they belong; if N8 is engine-modes-only, the issue should say so.
2. **Global stage-timeout knob** (`STAGE_TIMEOUT_MS`, §B) — arguably inside "timeouts", but it is a different knob from per-stage `timeoutMs` (env global vs per-stage node field). Worth one line in the scope.

**Missing from N8's scope (found in this survey, needs an owner — N8, a follow-up, or an explicit out-of-scope note):**
3. **Per-stage `checkpointEverySteps`** (§D) — builder supports it via `perStage.processing`, no carrier, no UX. Same family as timeouts/retryBuckets/maxParallel but not named.
4. **Feed job timeouts + cadence knobs** (§B, §K: `FEED_JOB_*_MS`, `FEED_JOB_<JOB>_CADENCE_MINUTES` / `_STALE_MINUTES`) — env-only, no UX.
5. **Outbound rate limits** (§D: `*_OUTBOUND_RPM`, `OUTBOUND_RATE_LIMIT_MAX_WAIT_MS`, `AI_GATEWAY_RATE_LIMIT_RPM`) — env-only, no UX, Alpaca-only in the research path. The engine pacing-delay field (N8) does not subsume the provider bucket; the two need a stated relationship (engine delay as the job-level control, provider bucket as the backstop — PA3).
6. **Queue config** (§D, §L: `max_batch_size` / `max_retries` / `max_concurrency` / DLQs in `wrangler.jsonc`) — deploy-time only, no UX, no settings-map entry.
7. **Schedule / cron surface** (§K: research spec schedule disabled; nightly rides a commented-out `*/30` tick; guard window env-only; `STRATEGY_SCAN_CRON` and IV cron are code literals; `scheduleCron` retired with "cadence is not user-editable yet") — the cadence itself is not UX-manageable anywhere.
8. **Research filter/strategy config UX gaps** (§H: `assignmentRiskDte`, `dividendYield`, `maxChainsPerRun`, `oodaMaxIterations` stored but NOT in `RESEARCH_CONFIG_SCHEMA`; `rules` block stored + versioned but its UX editor is unverified; the pipeline still reads its own literals until #6037 (b)/(c)). These are already externalized as stored settings — the gap is UX coverage, which is exactly N8's theme — but N8's scope does not name them.
9. **Research pipeline inner literals with no home** (§I: `PMCC_LONG_LEG_MIN_DTE` 180, `pickExpiry` 30/45 args, `widthPct` 0.05, horizon clamp 7–21, `MIN_EVALUATED_FOR_ORDERING` 10 + duplicate inline 10, eval `limit = 5`) — the 12 rules are owned by #6037 (b)/(c); the rest have no owning issue. Note the duplication pattern: the same number lives in 2–3 places (180 in pipeline + rules + catalog; 30/45 in pipeline args + rules + research config).
10. **Model selection** (§J: `DEFAULT_AI_MODEL`, `AI_MODEL`, `taskModels`, context windows, `ETAPI_CONFIG` JSON blob, token budget, cache TTLs) — boundary question: the model governs the analyze turn's execution but is not an engine exec var. N8 should rule it in or out explicitly.
11. **Async-job backstops** (§B, §L: `ASYNC_JOB_MAX_RUNTIME_MINUTES` 90 min env; `STALE_RUNNING_REAP_MS` 2 h literal; `STALE_SWEEP_BATCH_LIMIT` 100 literal; `RESEARCH_TASK_HEARTBEAT_MS` 120 s literal) — env-or-literal, no UX.
12. **Durability visibility** (§E: ephemeral-fallback flag, checkpoint/journal UX — D2/D3) — N8 covers durability as an axis; surfacing a run that silently fell back to in-memory is a separate UX item.
13. **Dead config needing record-or-remove** (§D: pacing tiers; `fetchBatched`, `planBatches`, `DEFAULT_POLL_INTERVAL_MS` — see Corrections) — N8 does not name them; N6 covers only `direct_rollback`.
14. **Broker/mode defaults** (§F) — correctly OUT of N8 (stays with #6301, now merged as #6313, + the platform/tenant default directive). Noted here only so the boundary is explicit: the per-run venue is an exec input, but its defaults home is owned elsewhere. Two satellite literals remain that N8's "one surface" should at least be aware of: `researchVenue.ts:103` mode literal `"paper"` (broker half uses the one home, mode half does not) and `copilotTradingMode.ts:52` `COPILOT_BROKER_ID = "alpaca"`.
15. **Spec externalization gap** (§N: 4 catalog specs; options/strategy/goal/trading/payment/saga have none, #5257–#5262) — N8 is research-centric in its reuse list; an engine-wide reading of "ALL exec vars" would need the other families' specs externalized first (X5).

**Already done (no N8 work needed, for the record):** `pipeline.*` retry/fetch-timeout/notification policy (**YES**, PipelinePolicyPanel); the 25 schema-covered `research.*` filter fields (**YES**); the 4-axis per-stage modes (**YES** via the execution editor); breaker policy values (externalized, UX missing only); notification policy (**YES**).

## Corrections to prior surveys (found on this tree)

1. **`planBatches` has ZERO callers.** Leg-answers (§(b)/(c)) said it is "used by the sharded-chain collation". On this tree, `grep -rn "planBatches" src/` finds no reference outside `src/workflows/stageBatching.ts` itself. It is a dead planner, not a live behaviour — same status as `fetchBatched` (zero callers, confirmed again).
2. **`DEFAULT_POLL_INTERVAL_MS` (15 s) is effectively dead.** Its only consumer is the retired `src/workflows/screenerWorkflowFlow.deprecated.ts:554`. No live path reads it.
3. **The catalog has FOUR specs, not two.** `src/supra/supraflo/core/jobDefinitionCatalog.ts` contains `screener` (:154), `feed` (:199), `goalScreen` (:277), and `research` (:323). The leg-answers claim "only 2 specs are externalized (screener + research)" needs the Define-view qualifier: whether the Define view (`?tab=workflow-catalog&view=define`) lists all four was NOT re-verified here. Do not repeat "only 2 specs" without that qualifier.
4. **`researchVenue` mode default is a code literal, not the vocabulary default.** `src/services/researchVenue.ts:103` (`modeCandidate ?? "paper"`) while the broker half resolves via `DEFAULT_TENANT_PROVIDERS.brokerId` (`:100`). The one-home rule holds for the broker half only.
5. **`defaultHasCredentials` still reads the wrong store for non-Alpaca brokers** (`src/services/providerConnections.ts:177-206`): alpaca → `resolveAlpacaPair`; everything else (including Public) → `getStoredTokens` (the E*TRADE OAuth store). Leg B G-2 confirmed still present on this tree.
6. **The 10-evaluation bar is two literals on main.** `MIN_EVALUATED_FOR_ORDERING = 10` (`src/services/researchPipeline.ts:924`, main) for the feedback, and a bare `evaluated >= 10` (`:1192`, main) for the reorder gate itself. They can drift.
7. **`#6331` is no longer "skipped".** It merged 2026-11-23 17:15 EST as Fix 1 (PR #6331). The numbering note in `~/workspace/jstack-improvement/status.md` should be updated when that record is next touched (not in this task — read-only survey, no issue/record updates).
8. **PR #6295 merged** 2026-11-23T22:08:53Z via the queue (per the MEMORY.md update during this survey). Its two commits are already in this survey's delta list as docs-only.

## Flags — value or source NOT determined

- **#6147 settings-menu core** (commits `4ab7efe3`, `5b6d858c`): file list not verified. It is the settings-menu home N8's surface would extend; the exact registry/picker/section-order files are unknown to this survey.
- **`research_engine_direct_rollback` flag default:** the flag name and gate are verified (`src/features/featureFlagPorts.ts:70,131`; `src/workflows/researchScreenEngine.ts:66-79`); the flag provider's default value (off?) was not read. The branch is emergency-only by its own comment.
- **`research_engine_cutover` flag:** named in prior records as the cutover flag beside `direct_rollback`; not verified in this survey.
- **`retryMaxAttempts` consumers:** the only in-repo references outside `researchJobConfig.ts` are the log line and the AOP assert (`src/supra/supraflo/adapters/researchPipelineJobs.ts:303,415`). Where the OODA loop actually consumes it was not pinned — it may be a declared-but-unread budget.
- **Rules-block UX editor:** `research.rules` is stored + validated + versioned, but no UX editor for it was found in this survey (it is not in `RESEARCH_CONFIG_SCHEMA`; whether `ResearchRunsPanel` or another surface edits it is unverified).
- **HITL #277 setting UX:** the hold behavior is verified (`researchPublish.ts:528-560`); whether the setting itself is UX-managed was not verified.
- **`repairBlankBrokerSchedules` main line number:** function verified at main via `get_file_contents` (`src/agents/orchestrator/scheduleMaintenance.ts`); the exact line number was not captured from the fetched content.
- **#6313 file list beyond the repair function:** the PR's 14 files were listed via `get_files`, but only the changelog/docs patch text and the repair function were read at main. The fire-time guard change in `src/agents/orchestrator.ts` (`enforceScheduleBinding`) is reported from the changelog + the tree's pre-#6313 refusal behavior, not from a main read-back of that function.
- **Define-view spec list:** not re-verified (see Correction 3).
- **`etfsIncluded` default line:** value `true` confirmed from the defaults-block read; the individual grep line was not pinned (the block is `src/services/researchConfig.ts:116-146`).
- **E*TRADE client block line numbers:** values confirmed from the `client` table read in `etapiConfig.ts`; individual line numbers for `defaultTimeoutMs`/`maxRetries`/`retryDelayMs` and the `cache` TTLs were not pinned (the block sits near `etapiConfig.ts:418-438` region per the surrounding reads — do not cite tighter than that).

## Evidence files

- Grep/line-number captures: `~/workspace/jstack-improvement/evidence-1711/line-numbers-1.txt`, `env-names.txt` (note: `process.env.*` is nearly absent from `src/` — env is read through the typed `Env` binding / `environment.config.json` + `resolveEnvironmentConfig`, not `process.env`).
- Base tree: `~/workspace/jstack-improvement/fresh-main/` (head `f7b55d26`, tarball 2026-11-23 ~21:39 UTC).
- Prior records read first, per the task: `~/workspace/ooda-end-to-end/status.md`, `~/workspace/jstack-improvement/status.md`, `~/workspace/jstack-improvement/leg-answers.md`.
- N8 #6333 body read back via the GitHub connector (`issue_read`, 2026-11-23); head `e83f192e` + delta commits via `list_commits`; `repairBlankBrokerSchedules` + `MIN_EVALUATED_FOR_ORDERING` + #6331 file list via `get_file_contents` / `search_code` / `pull_request_read`.

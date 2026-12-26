---
type: survey
status: snapshot
domains: [data, agentic]
capabilities: [SupraKno]
issue: null
adr: [data/0022]
---

# Two databases: ResearchAgent vs OrchestratorAgent

Survey date: Mon 2026-11-23 ~18:58 EST. Main head verified via authenticated
`list_commits`: `a5b12e28` (feat(6037) slice (b), committed 2026-11-23T23:47:58Z).
Survey tree `~/workspace/ooda-followups/cfagent-main3` predates only that commit,
whose file list (verified via `get_commit`) is 3 files — `changelog.d/6037-structure-rules.md`,
`src/services/researchPipeline.ts`, `tests/ooda_rules_structure_6037.test.ts` — none of
them cited below. All file:line citations are against that tree.

## The correction to the premise

The orchestration survey's phrase "the shared orchestrator DO SQLite" is imprecise.
There is **no single platform-wide orchestrator database**. Both agents are
**per-login Durable Object instances**, each with **its own isolated SQLite
database** (`this.ctx.storage.sql` — the Cloudflare Agents SDK DO storage handle;
ADR 0022: "SQLite sits with its compute: read-your-writes, no network hop";
`docs/architecture/domains/data/data-model.md:469`: "settings are per-instance
(per-login DO)"). What concurrent runs share is **per login**, not per platform.
The one genuinely shared orchestrator instance is `shared_orchestrator` — and the
OODA dispatch path does **not** run on it (see §2).

## 1. ResearchAgent — what it is

- **Class:** `export class ResearchAgent extends PortThink`
  (`src/agents/research-agent.ts:205`). Role: the read-only options research agent.
  It runs the OODA pipeline (`runResearch`), goal/scenario discovery
  (`runDiscovery`), and — per the comment at `research-agent.ts:271-276` — the
  tenant instance is "the one owner of config, history, track record and account
  bindings". Its system prompt (`:246`): "You are the read-only options research
  agent… must never place, preview, or submit trades."
- **Instantiation / scoping:** never constructed directly by callers. Addressed
  through the actor gateway stub from the orchestrator:
  `OrchestratorAgent.getResearchAgent(userLogin)` (`src/agents/orchestrator.ts:959-975`,
  comment: "ResearchAgent stub (issue #319) — one agent owns options research.
  Per-tenant instance id: research:<userLogin>.") returns
  `actorGateway.stub<ResearchAgent>(env.RESEARCH_AGENT, \`research:${login}\`)`.
  Fail-closed: a missing, blank, or `"default"` login resolves NO stub (`:966-970`).
  Wrangler binding: `{ "name": "RESEARCH_AGENT", "class_name": "ResearchAgent" }`
  (`wrangler.jsonc:139`).
- **Its database:** that one named DO instance's own SQLite, reached as
  `this.ctx.storage.sql`. Two layers inside it:
  - **Key-value keys in `ctx.storage`:** `research:latest` (`LATEST_KEY`,
    `research-agent.ts:127`) — the single "latest report" pointer;
    `research:history` (`HISTORY_KEY`, `:130`, capped at `MAX_HISTORY = 20`,
    `:131`); PDF keys `research:pdf:<file>` + `research:pdf:latest` (`:128-129`).
  - **SQL tables** via `createResearchStorePorts(this.ctx.storage.sql)`
    (`research-agent.ts:316-320`), DDL in `src/data/doCatalogue.ts`, adapters in
    `src/data/doSqliteResearchStoreAdapter.ts`:
    `RESEARCH_AGENT_TABLES = ["research_settings", "research_runs",
    "research_evaluations"]` (`research-agent.ts:1504-1508`; a fourth table,
    `research_task_store`, also lives there — adapter `:63`).
    - `research_runs`: one row per run — `run_id, trigger, user_login,
      created_at, rules_version, status, ideas_count, report_json` (the full
      report JSON; adapter `:115-132`).
    - `research_evaluations`: one row per evaluation — `id, run_id,
      evaluated_at, evaluation_json` (adapter `:161-176`).
    - `research_settings`: the agent's config key/value store (adapter `:27-55`).
- **What concurrent runs share through it — the precise interleaving:**
  `persistRun` (`research-agent.ts:1469-1495`) does three writes:
  1. `ctx.storage.put(LATEST_KEY, report)` (`:1471`) — a single-key overwrite,
     **last writer wins**. `getLatest()` (`:946-951`) reads exactly that one key,
     so it returns whichever run persisted last.
  2. History is **read-modify-write** (`:1472-1484`: `getHistory()` → `unshift`
     → `put(HISTORY_KEY, history.slice(0, MAX_HISTORY))`) — two concurrent
     persists can drop an entry.
  3. `researchPorts().runs.replaceRun({...})` (`:1486-1495`) — `research_runs`
     rows are keyed by `run_id` (DELETE+INSERT per run_id, adapter `:119-132`),
     so rows never clobber each other; `listReportJsonValues` orders by
     `created_at DESC` (adapter `:137`).
  - **Boundary:** two runs of the SAME login share this one database (same
    `research:<login>` DO instance). Two DIFFERENT logins do NOT share it —
    separate DO instances, separate SQLite files.

## 2. OrchestratorAgent — what it is

- **Class:** `export class OrchestratorAgent extends PortThink`
  (`src/agents/orchestrator.ts:297`). Role: the chat/turn + mesh/schedule host.
  It owns the chat turn, the agent-mesh doors, scheduled callbacks, the draft
  trade ledger, the research publish path (`runResearchAndPublish`), and the
  stage runtimes (feed/enrich call the tenant `research:<login>` stub;
  analyze/generate/deliver go through `runResearchAndPublish`).
- **Instantiation / scoping:** ALSO per-login — "Per-login instances: server.ts
  resolves ORCHESTRATOR_AGENT.idFromName(userLogin)" (`src/agents/registry.ts:392`);
  "the verified session login names the instance (idFromName(userLogin)) — the
  instance name IS the session login" (`registry.ts:572`). HTTP routes forward
  to it via `actorGateway.dispatch(env.ORCHESTRATOR_AGENT, userLogin, ...)`
  (`src/server/routes/core.ts:246`). Wrangler binding:
  `{ "name": "ORCHESTRATOR_AGENT", "class_name": "OrchestratorAgent" }`
  (`wrangler.jsonc:127`).
  - **Plus one genuinely shared instance:** `SHARED_ORCHESTRATOR_INSTANCE =
    "shared_orchestrator"` (`src/security/serviceIdentity.ts:60`; legacy
    `"default_trader"`, `:76`). The five A2A role surfaces (orchestrator, search,
    tasks, memory, nlq) all resolve to it (`src/a2a/resolution.ts:70-74`), as do
    scheduled-agent doors (`src/agents/scheduled-agent.ts:540`) and governance
    seeding (`src/server/routes/auth.ts:717`). **The OODA dispatch path does not
    run on it** — the manual route and the scheduled tick run inside the
    per-login instance (route forwarded by login; tick acts under the service
    identity login, `src/agents/routes/screenerResearch.ts:811-830`).
- **Its database:** that instance's own DO SQLite via `this.ctx.storage.sql`.
  `ensureTables()` (`orchestrator.ts:2424-2426`) calls
  `ensureOrchestratorTables(this.ctx.storage.sql)`
  (`src/agents/orchestrator/tableSchema.ts`), which ensures: `mas_messages`,
  `mas_async_jobs` (via `ensureAsyncJobTables`), the run-registry tables (2
  tables + alias reverse-lookup index), `mas_events`, `mas_memory`,
  `mas_settings`, `confirmations` (HITL report confirmations), `autopilot`
  state, screener `presets`, policy `verdicts`, `mas_referrals`, `mas_ads`,
  `mas_watchlists` (+ retention indexes). `getOrm()` (`orchestrator.ts:2613-2621`)
  wraps the same handle in a `DatabaseORM`.
  - **The research engine job's stores live here too:** the dispatch route passes
    `sql: resolveResearchSql()` — i.e. `ctx.getOrm()` (`screenerResearch.ts:624-627,
    663`) — into `dispatchResearchEngineRun`, so the engine's job-instance store
    and run recorder write into the **per-login orchestrator SQLite**
    (`src/workflows/researchScreenEngine.ts:159-186`), with a best-effort D1
    mirror (`AGENT_DB`) when bound ("D1 mirror is best-effort when only DO
    SQLite tables exist", `:183-185`).
- **What concurrent runs share through it:** two runs of the SAME login share
  this one SQLite — including `mas_async_jobs` (the `job_already_running` gate
  reads it) and the engine job-instance rows. Two DIFFERENT logins do NOT share
  it. Shared across logins are only: the D1 `AGENT_DB` mirror, the
  `shared_orchestrator` instance (A2A/scheduled/governance paths only, not the
  research dispatch), the SessionStore `kv` instance (below), and platform
  resources (Alpaca token bucket 120 req/min, LLM rate limits).

## 3. Not these — the other stores in the path (one line each)

- **SessionStore DO** (`src/security/sessionStore.ts:167`, `export class
  SessionStore extends DurableObject<Env>`, binding `SESSION_STORE`,
  `wrangler.jsonc:141`): a separate plain Durable Object (not an Agent) with its
  own SQLite holding the `kv_store` table plus the append-only
  `iaaa_audit_events` audit table (`src/data/doSessionStoreAdapter.ts:47,58`);
  the shared instance is `idFromName("kv")` (`src/server/routes/kvWipe.ts:6`).
  Session/KV data, not run state.
- **Engine checkpoint store:** `StageCheckpointStore` over one job's instance
  record (`src/data/jobPipelineStageCheckpoint.ts:27-57`) — the checkpoint lives
  as `stage_checkpoint_json` on the instance row in the instance store (the
  per-login orchestrator SQLite above), not a separate database.
- **D1 `AGENT_DB`** (`wrangler.jsonc:61`, database `agentdb`): the shared
  Cloudflare D1 database — the job-run-record mirror
  (`D1JobRunRecordStore`, `src/data/d1JobRunRecordAdapter.ts:44`) and
  fleet-global rows (e.g. `quote_source_setting` is "fleet-global by design",
  `data-model.md:469`). Deployment-level; engine rows carry no login.
- **`mas_reports`:** the canonical report rows — a DO-SQLite table in the shared
  `mas_*` catalogue (`schema.do.mas_reports.create_table`,
  `src/data/doCatalogue.ts:691-693`), written via the canonical-report store
  ports (`src/data/createCanonicalReportStorePorts.ts:39-42`); the tenant-level
  read surface is the D1 `agent_reports` projection ("DO mas_reports was
  rejected: per-login-instance storage with no per-subscriber handle in the
  run-due route context", `src/services/digestContentProvider.ts:14-17`).
- **`mas_async_jobs`:** the async-job queue (claim protocol) — ensured in the
  OrchestratorAgent's own DO SQLite via `ensureAsyncJobTables`
  (`tableSchema.ts`); it is a job queue, not a stage queue.

## 4. Who shares what — the matrix

| Interaction | ResearchAgent SQLite (`research:<login>`) | OrchestratorAgent SQLite (per-login instance) |
|---|---|---|
| Two runs, same login | SHARED — same DO; `research:latest` last-writer-wins, history read-modify-write can drop an entry, `research_runs` rows keyed by run_id don't clobber | SHARED — same DO; `mas_async_jobs` gate + engine job-instance rows |
| Two logins, one tenant | NOT shared — separate `research:<login>` DOs | NOT shared — separate per-login DOs |
| Two tenants | NOT shared | NOT shared |
| What IS shared across logins/tenants | — | D1 `AGENT_DB` mirror; `shared_orchestrator` instance (A2A/scheduled/governance only); SessionStore `kv` instance; platform resources (Alpaca token bucket, LLM limits) |

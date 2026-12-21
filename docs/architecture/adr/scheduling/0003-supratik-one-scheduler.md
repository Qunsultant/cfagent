# SupraTik ADR 0003 — APPROVED as-is

- Formerly: ADR 0042 (flat numbering before 2026-12-20 categorization; now scheduling 0003, see ../README.md old-to-new mapping)

**Status:** Accepted. APPROVED as-is by the owner 2026-11-28. The approval decides the target state and authorizes phase 1 (the OrchestratorAgent as-is move); it does NOT decide D1, D4, or D6. D1 was decided separately by the owner 2026-11-28 (Option A — reuse the formula-registry parameter schema); D4 and D6 remain open. Filed as ADR 0042 via #6888 (docs-promotion PR), landing with the dev work per the owner's 2026-11-28 direction (not filed standalone — it rides with the implementation, same as the P0 plan); phase 1 merged as #6754 on 2026-11-29.
**Program:** Qunsultant/cfagent #3121 — "Consolidate scheduled implementations and schedule surfaces into one scheduler and one surface family, losslessly" (open, 53 sub-issues, 6 closed, **47 open** as of 2026-11-27).
**Sources:** `docs/architecture/enterprise/supralab.md` (read live 2026-11-27); jobs inventory and blind-spot sweeps (read live on `main` 2026-11-27); #3121 sub-issues (verified live 2026-11-27 via get_sub_issues pages 1–2); owner directions given in the main chat 2026-11-27; verification sweep on the D1 store, the OrchestratorAgent inventory, and ScheduledAgent's foundation (read live on `main` 2026-11-27). Claims marked `[UNVERIFIED]` are not asserted — they are checks for the filing/build step, not facts.
**ADR number:** 0042 (verified as the next free number on `main` at filing; ADR 0041 latest).

## Changes in this revision (owner, 2026-11-27)

1. **No data migration from DO to D1.** The capability moves as-is; data stays where it is. D1 is the only store new scheduling data lands in.
2. **No callback migration in phase 1.** Callbacks stay callbacks; only the host changes.
3. **OrchestratorAgent is just the orchestrator** — no responsibility of its own; whatever it needs is provided by other agents. Phase 1 is all scheduling capability out of OrchestratorAgent and into ScheduledAgent, as-is. Other changes (blind spots, etc.) are discussed after.
4. **D1 data is never joined with DO data** — all data in D1, single-store reads only. The merged-read pattern is out.
5. **Worker cron stays an open item** for later discussion; not moved in phase 1.
6. **All jobs are goals, discussed per-job as progress is made** — kept under open items, not decided up front.
7. **CORRECTION — the D1 schedule store already exists** (verification sweep, 2026-11-27): the draft's original build step 1 ("build the D1 schedule store") was wrong. The store is D1 today (#6503, NO-COPY owner direction 2026-11-25); the DO store is dead. The gaps are everything *around* the store, not the store itself — see § Context.
8. **No KV — just D1** (owner, 2026-11-27). KV is not used as a store anywhere in the target state.
9. **No KV, no DO — just D1** (owner, 2026-11-27). Strengthens item 8: no DO at all for scheduling data, not just no KV.
10. **No migration of data, no joining of D1 with DO** (owner, 2026-11-27, restated as a hard requirement).
11. **Schedules move from config files into D1** (owner, 2026-11-27). Config files are not the home for schedules; D1 is.
12. **Seeding is on demand; no DML/DDL in code** (owner, 2026-11-27). All data externalized as per the data layer.
13. **Reuse before writing any code; remove the DO↔D1 joints; deprecate the DO→D1 data-migration jobs** (owner, 2026-11-27). Most of this is already built.
14. **Keep in DO only what cannot be moved — and it must be justified as an exception** (owner, 2026-11-27). Every DO remnant needs a named justification; nothing stays in DO by default.
15. **Renaming ScheduledAgent to SupraTik — open item** (owner, 2026-11-27). Callers must not change; how big the rename is depends on the call-site count — a verification sweep is counting them.
16. **AOP and OTEL compliance, and the operating guidelines, apply to the scheduling work** (owner, 2026-11-27). The full guideline set — ranking by business value / effort / risk reduction / user impact, reuse-first platform-wide changes, one RCA per related set, one of everything, doc placement and plan contents, security-first, sub-second performance — is in force for SupraTik, with AOP and OTEL compliance called out explicitly.
17. **CORRECTION 2026-11-27 (verification sweep): the run ledger already moved to D1 (#6101, 2026-11-26).** The draft's "one physical ledger is OrchestratorAgent DO SQLite" was stale — the DO adapter is a frozen stub, `D1JobRunRecordStore` is the one writer, the DO table is frozen pre-cutover history (DROP in #6627). The sweep also named the three concrete lists the owner asked for: config-file schedules, DO↔D1 joints, and DO→D1 migration jobs (see § Verified inventory). Side finding: migration 0093 is reported taken by the #6101 cutover — the P0 draft's "next free migration is 0093" is stale and must be re-confirmed at build time.
18. **Owner's answers to the decision list (2026-11-27):** no history carried over (consistent with no data migration); SupraFlo runs the five direct executions; per-job goals conversion confirmed YES; Worker cron later; rename later, lowest priority; no history, get rid of everything legacy (by deprecation, not deletion); Investment Program decisions later. Two new open decisions added: D7 (seeding on demand vs onStart ensure) and D8 (catalogue in D1 or stays a file).
21. **Deprecate code, not delete code** (owner, 2026-11-27). Legacy code is deprecated, never deleted. (The frozen DO table drop, #6627, is a data cleanup already filed — not a code deletion.)
22. **NLQ is lowest priority** (owner, 2026-11-28). The NLQ arming re-point (phase 1 item 5) moves last.
23. **Seeding through UX, one click, all seeding** (owner, 2026-11-28). If seeds need to be re-enabled for any reason, one click in the UX re-seeds everything. (Whether today's Seed-all button already covers all seeds — goals, system duties, catalogue — is unverified; the requirement stands regardless.)
19. **D7 decided (owner, 2026-11-27): the onStart ensure counts as seeding — leave it.** `reconcileSystemScheduleRecords` writing missing system-duty rows at onStart through the store port is data-layer seeding, not DML in code.
20. **D8 decided (owner, 2026-11-27): one catalogue — in D1.** One of everything: the D1 unified store is the one catalogue; the catalogue file and the code-literal specs cease to be definition sources.

## Verified inventory — config-file schedules, joints, migration jobs (sweep 2026-11-27)

**Config-file schedules (move into D1):**
- `config/builtin-scheduled-goals.json` — the 9 built-in goals (7 enabled, 2 disabled). One reader: `src/config/builtinScheduledGoals.ts`; `GET /api/schedule/builtin-goals` serves from here; the seed rule seeds D1 goal rows from config. Whether the seed runs at onStart or only on demand (Seed-all button) is unverified.
- `config/job-catalogue.json` — 38 jobs; the same 9 goal crons carry `defaultCron` identical to the goals file — **the 9 goal crons live in two config files** (duplication to remove in the move). 7 system jobs carry `defaultIntervalSeconds: 2592000` (monthly). `ticker-push` carries no cadence field — its interval is the code literal `TICKER_PUSH_INTERVAL_SECONDS = 5`. Open design point: the catalogue file stays the human-editable definition source unless the owner also wants the catalogue itself in D1.
- `systemScheduleSeedSpecs` (`unifiedScheduleManagement.ts:1090-1104`) — code literals, not config: the same 6 system specs (token-renewal, retention, nightly-research, two sweeps, watchdog), duplicating the catalogue's 7 interval jobs minus iv-history-collection. `reconcileSystemScheduleRecords` runs DML (`store.save`) at Orchestrator onStart — **owner question: does an onStart ensure through the store port count as data-layer seeding, or as DML in code?** It runs at onStart, not on demand.
- `wrangler.jsonc` triggers: 1 active hourly heartbeat; 3 commented out. Deployment config, not D1 rows; Worker cron stays an open item.
- Not exhaustively checked: other `config/*.json` files; code-literal cadences from #3121's body (e.g. `STRATEGY_SCAN_CRON = "35 * * * *"`) not re-verified.

**DO↔D1 joints (each with the exception lens):**
- J1 Ledger — mostly closed by #6101; remains: stale `unifiedLedger.ts` header + sync `recordLedgerRun` path. Frozen DO table is pre-cutover history until #6627 DROP — no retention exception (owner, 2026-11-27: no history).
- J2 `postLedgerRun` stub — transport, not a store; one production caller (ScheduledAgent). Is deprecated once ScheduledAgent writes D1 directly. Moves; no exception.
- J3 `mergeLedgerRuns` (server + client) — code, not a store; is deprecated with the D1 read. Moves; no exception. Whether the view is already D1-only is unverified.
- J4 `chainScheduleProjection` — **the one live DO→D1 data copier.** DO-keyed synthesized record → D1 `agent_synthesized_schedules` + chain rows; "the durable object is authoritative; this module only mirrors DO state." Deprecating it means the pending synthesized store becomes the D1 table. The DO-authoritative ordering is a design choice, not a technical constraint. Moves; no exception.
- J5 `unifiedSchedulesSync` — dead DO sync surface (factory + 3 test files, no production consumer). Deprecation; no exception.
- J6 `removedBuiltinGoals` KV — legacy-read-only; guards pre-cutover removals with no D1 row. Can move (write D1 tombstones, deprecate the KV read). Until then, candidate exception — needs owner sign-off on the tombstone write.
- J7 Goal in-flight guard marker — candidate exception: transient runtime state, not a record. Needs explicit owner justification.
- J8 SDK alarm substrate (`cf_agents_jobs`) — candidate exception, strongest technical case: the alarm is the runtime firing mechanism, not scheduling data; no D1 equivalent exists for "wake this DO at this time." Still needs the owner's explicit sign-off.
- J9 `agent_synthesized_schedules` — same as J4. Moves; no exception.
- J10 `mas_async_jobs` — execution record, not scheduling state; out of scope for the move. Not a scheduling joint.

**Jobs that migrate data DO→D1 (deprecation candidates):**
- M1 `chainScheduleProjection.projectTransition` — **LIVE, deprecation candidate #1.** Deprecate by making the D1 table the store, then deprecating the projection call + module.
- M2 `reconcileChainSchedules` (ScheduledAgent method + admin-gated `POST /api/chains/reconcile`) — **LIVE, operator-invoked, candidate #2.** Same store change as M1; then the route + method are deprecated.
- M3 #6099 projector — already deleted. Record as done; the precedent for retiring a DO→D1 mover.
- M4 `migrateLegacyScreenSchedules` — likely dead (no live caller found, one search only). Liveness not proven — do not deprecate on this evidence alone.
- M5 Goals seed (config→D1) — not a mover; excluded. This is the wanted pattern.
- M6 `reconcileSystemScheduleRecords` — not a mover (source is code spec, not DO rows); excluded. Its DML-at-onStart shape was the owner question — decided D7 (counts as seeding, leave it).
- M7 Retention drain on frozen DO `job_run_records` — reads frozen rows for expiry/deletion, does not copy to D1. Location/behavior unverified. Candidate exception until #6627 drops the table.
- M8 Backfill jobs — no dedicated backfill search completed; none found among searched surfaces. Do not assert absence.

**Blocked reads (not retried):** `createChainSchedulePorts.ts` (which transitions call `projectTransition`), `scheduleCallbackRunRecords.ts` (what store `recordScheduleCallbackRun` takes — the ledger-split wiring question stays unverified), `trading.ts` `readMergedLedgerRuns` (what `GET /api/ledger/runs` merges now). Approvals expired/timed out mid-sweep; items depending on them are marked unverified, not guessed.

## Decisions already made (owner, 2026-11-27 — stated, not re-opened)

1. **ScheduledAgent owns the scheduling capability (SupraTik) across the platform (SupraHub).**
2. **All scheduling data in D1, nothing in DO.** This extends ADR 0040 (D1 is the system of record for all durable application data; DO holds runtime state only) to scheduling state specifically — schedule/goal rows, run records, and the ledger.
3. **ScheduledAgent relies on services / APIs / MCPs and implements no domain logic.** It is a thin dispatcher.
4. **All jobs are scheduled and managed from one place only.** One scheduler, one surface family (the #3121 target).
5. **All jobs are goals — nothing as callbacks.** This supersedes the earlier recorded practical rule ("goals by default for new user-visible work; callbacks only for bespoke payloads or internal machinery"). Per-job discussion happens as progress is made; the conversion itself is phased (see § Build order).
6. **All jobs run on SupraFlo (workflow runtime host residency, R2).** SupraFlo is the only executor; the owner's R2 directive (2026-11-27) already stands: build residency for one host first — the workflow runtime (R2) — fully end-to-end to parity; R1/DO is low priority and no capability counts as done on R1 evidence. Feed jobs already run on workflow residency since #4171 (PR #6702).
7. **No data migration from DO to D1.** The move is capability-as-is, not a data move.
8. **No callback migration in phase 1.** Phase 1 changes the host, not the mechanism.
9. **OrchestratorAgent is just the orchestrator.** It holds no responsibility of its own; whatever it needs is provided by other agents.
10. **D1 data is never joined with DO data.** Single-store reads from D1 only.
11. **No KV — just D1.** KV is not used as a store anywhere in the target state; the pending approvals store and the pending synthesized-schedule store are D1 tables, not KV.
12. **No KV, no DO — just D1.** No DO at all for scheduling data.
13. **No migration of data, no joining of D1 with DO.**
14. **Schedules live in D1, not in config files.** Config-file schedules move into D1.
15. **Seeding is on demand; no DML/DDL in code.** All data externalized as per the data layer.
16. **Reuse first; remove the DO↔D1 joints; deprecate all jobs that migrate data from DO to D1.**
17. **Keep in DO only what cannot be moved — each such case justified as an exception.** Nothing stays in DO by default.
18. **AOP and OTEL compliant.** The scheduling work complies with AOP and OTEL and with the operating guidelines (ranking, reuse-first, one of everything, doc placement, plan contents, security-first, sub-second performance — see § Compliance).
19. **No history is carried over; get rid of everything legacy.** (Owner, 2026-11-27.) The frozen DO history is dropped (#6627), not retained; all legacy code is deprecated, not deleted.
20. **The onStart ensure counts as seeding — leave it.** (Owner, 2026-11-27.) `reconcileSystemScheduleRecords` writing missing system-duty rows at onStart through the store port is data-layer seeding, not DML in code.
21. **One catalogue, in D1.** (Owner, 2026-11-27.) One of everything: the D1 unified store is the one catalogue; `config/job-catalogue.json` and the `systemScheduleSeedSpecs` code literals cease to be definition sources. The 9-goal and 6-duty duplications are removed in the move.
22. **Deprecate code, not delete code.** (Owner, 2026-11-27.) Legacy code is deprecated, never deleted.
23. **NLQ is lowest priority.** (Owner, 2026-11-28.) The NLQ arming re-point moves last in phase 1.
24. **Seeding through UX, one click, all seeding.** (Owner, 2026-11-28.) If seeds need to be re-enabled for any reason, one click in the UX re-seeds everything.

**Naming (from supralab.md, read live 2026-11-27):** SupraLab = the company; SupraHub = the platform, thirteen capabilities; SupraTik = scheduling ("a dispatcher/door; executes nothing"); SupraFlo = workflow execution, the only executor; SupraQue = queues/events; SupraLin = run ledger / audit / lineage. Directed edges: SupraTik → dispatch → SupraFlo; SupraLin observes all.

## Context — the current state this decision changes (verified 2026-11-27)

- **The D1 schedule store already exists and is the live source of truth.** `src/data/d1UnifiedScheduleAdapter.ts` (header, #6503): "The one unified schedule store lives in D1 ONLY… schedule data is in D1 and nowhere else — not in Durable Object SQLite." Drizzle over `env.AGENT_DB`, table `unifiedSchedules` (`src/data/drizzleSchema.ts:118`), DDL in `src/data/schemaComponent/d1Catalogue.ts:3772`, migration 0092, mirroring the DO table column-for-column. `createD1UnifiedSchedulePorts` builds the D1 adapter from a bound `AGENT_DB` and THROWS when the binding is absent — "There is no DO fallback, ever… the DO factory below is retained but unused after the cutover… the DO tables are never read or written, no rows are copied — D1 starts empty (NO-COPY owner direction 2026-11-25)." Both agents build D1 ports (`scheduled-agent.ts:566`, `orchestrator.ts:1503` and `:3729`, `routes/schedules.ts:1185`, `ticker-agent.ts:303`, `scheduledTasksCopilot.ts:540`, `scheduledTasksObserve.ts:154`, `scheduledTasksPipeline.ts:1102`). The DO factory has no live call site (2-file search).
- **The gaps are around the store, not the store itself** (per row-kind):
  - **Run records — CORRECTION 2026-11-27: the ledger already moved to D1 (#6101, 2026-11-26).** The earlier sweep's "one physical ledger is OrchestratorAgent DO SQLite" is stale: `doSqliteJobRunRecordAdapter.ts` is a frozen stub ("no implementation, no callers, no exports"), `createJobRunRecordPorts.ts` states "the ledger lives in D1 now" with `D1JobRunRecordStore` as "the one run-record writer", the DO `job_run_records` table is frozen pre-cutover history (DROP filed as #6627), and the ScheduledAgent KV `"jobRunRecords"` key is retired (step 9, no migration of its contents). What remains is stale code/docs (`unifiedLedger.ts` header still claims DO SQLite as the one physical store; the sync `recordLedgerRun` has no production store implementation left) and one unverified read: whether `GET /api/ledger/runs` now reads D1 only (the `trading.ts` read was blocked). #4124's status against the cutover is itself unverified — do not claim it closed.
  - **Synthesized schedules (pending)** live under a DO key in ScheduledAgent's `ctx.storage` (`scheduled-agent.ts:3769-3792`); D1 holds only the projection table `agent_synthesized_schedules` (`drizzleSchema.ts:53-87`), written via `chainScheduleProjection`.
  - **Pending approvals** live in DO KV on ScheduledAgent (`scheduled-agent.ts:4353, 4385, 4421`) — and the orchestrator keeps its own pending approvals in its own DO. Two hosts, two lists.
  - **Pipeline Think task rows** exist nowhere (blind spot, verified 2026-11-27). Copilot + observe ARE seeded into D1; pipeline Think tasks are declared by ScheduledAgent but never seeded as rows.
  - **Feed-job schedules** are D1 definition config but not unified-store rows — a visibility gap, not a data gap.
  - **Async-job rows (`mas_async_jobs`)** live in OrchestratorAgent DO SQLite — an execution record, not scheduling state; out of scheduling scope for phase 1.
  - **Goal in-flight guard** is a transient `goalFiring:` marker in DO — runtime state, which ADR 0040 permits in DO; likely not a gap.
  - **Dead DO tables/code** (`unified_schedules` DO table, `"goals"` KV key, the retained-but-unused DO factory) are a hygiene gap, deliberately retained (gate i: no file deletion); cleanup is deprecation, later.
- **The runs view — was the one surface joining D1 and DO data; now unverified whether it still does.** The ledger store moved to D1 under #6101, so the view may already be D1-only — the read that would confirm it (`GET /api/ledger/runs` merge in `trading.ts`) was blocked. Under the no-join rule the target is unchanged: a single-store D1 read, no merged DO+D1 read. Every other surface is single-store already (list, goals, queue dump, flags — all D1; feed-job surface — D1).
- **Tension to name:** the D1 ledger started empty under #6101 (NO-COPY, same as #6503) and the pre-cutover DO rows stay frozen in DO, unread, until #6627 drops the table. If history is wanted, that is a data migration and needs an explicit exception to the phase-1 rule.
- **The catalogue holds 38 jobs = 21 goals + 5 callbacks + 12 other.** The 9 built-in goals are instances inside the 21 (7 enabled, 2 disabled — `index-refresh-holdings`, `daily-social-post` — #6643).
- **Two invocation mechanisms today.** Goals fire by operation dispatch — budget-checked via PaymentsAgent, with an execution mode, provenance, and `schedule.goal.*` audit events. Callbacks fire by direct dispatch of a named method with a bespoke parameter payload — no budget check, no mode. The callback allow-list holds 6 names; 5 callbacks are counted in the 38, the 6th (`runResearchSchedule`) is the stored `nightly-research` duty counted in Other.
- **Blind spots (Think blind spot is partial, not total — corrected 2026-11-27):** copilot (30 min) and observe (1 hr) are seeded into the unified store and copilot firings write run records; still blind are pipeline Think tasks (never seeded, no row), observe firings (KV occurrence ledger + audit only, no run record), and pipeline firings (written to D1 `job_run_records`; whether the runs view now reads the D1 ledger is unverified — the `trading.ts` read was blocked). Also blind: pending synthesized schedules (approval exists only as a ScheduledAgent method — no route, MCP tool, or UI), pending agent-schedule approvals (chat only), raw DO alarms (by design), Worker cron triggers/firings (only 1 active — the hourly heartbeat; the other three are commented out), feed-job runs (the feed pipeline writes zero run records), and the N definition-spec jobs behind the one `runPipelineJobSchedule` callback row.
- **Hard-coded cadences:** #3121's own body records roughly 30 hard-coded schedule values across 5 mechanisms (wrangler cron literals, tick riders + guards, pipeline job-definition literals such as `cadenceMinutes: 60`, agent baseline crons, client `setInterval` sites restating server cadences in copy).
- **Doc drift:** `scheduleCallbacks.ts` still says 3–4 creatable callbacks (live: 6); `scheduleSystems.ts` still describes two stores; the pipeline header claims D1-only run-ledger reads while the live merged read has no D1 half.

## Decision

SupraTik is ScheduledAgent, and the target state is:

- **Owner:** ScheduledAgent owns scheduling across SupraHub — one scheduler, one surface family. OrchestratorAgent is just the orchestrator; it holds no scheduling responsibility.
- **State:** all schedule/goal state, run records, and ledger reads live in D1 only. Nothing durable in DO. D1 data is never joined with DO data — single-store reads from D1 only. Only what *cannot* be moved stays in DO, and each such case must be justified as an exception. (Runtime alarms may still fire from the SDK substrate; durable state does not live there.)
- **Shape:** every scheduled job is a goal — a `ScheduledGoal` carrying an operation from `OPERATION_CATALOG`, a budget, and an execution mode. There is no callback mechanism in the target state: no callback allow-list, no callback create route, no direct method dispatch on firing. Phase 1 keeps callbacks as callbacks and changes only the host; the conversion is per-job, discussed as progress is made.
- **Execution:** every goal firing dispatches into SupraFlo R2 (workflow runtime residency). SupraFlo is the only executor.
- **Dispatcher:** ScheduledAgent is thin — tick, due-check, budget-check (via the PaymentsAgent service call), dispatch, and schedule-state writes only. It implements no domain logic and calls domain work only through services / APIs / MCPs or SupraFlo job definitions.

## Why this is written first (before any code moves)

The five directions collide on three open decisions, and code started before they are settled gets worked against the old target and produces rework across #3121's 47 open issues. The ADR settles the target; the decisions below are the work the ADR must resolve (see § Open decisions — none of them is decided by this draft). Phase 1 is deliberately narrow — the OrchestratorAgent as-is move — so the target is settled before the wider changes are discussed.

## Open decisions — NOT decided by this draft (to be discussed, as with the P0 open decisions)

- **D1 — DECIDED (owner, 2026-11-28): Option A — reuse the formula-registry parameter schema.** Goal operations carry bespoke payloads as typed, bounded, versioned parameters in D1 (parameters as data, bounds, version — the same reuse the P0 plan applies to strategy rules); a parameter change creates a new version. Filed as #6743, 2026-11-28 (sub-issue of #3121). Proof-case order and who approves a parameter change / version promotion are still open. The nearest existing operation, `trading.screen_options`, is **not verified** to produce the same E*TRADE options report as the `autonomousOptionsAnalysis` callback — that equivalence must be verified, not assumed.
- **D2 — The ledger and the pending stores (the store itself already exists; the ledger store already moved).** The D1 schedule store needs no build step. The run-ledger store moved to D1 under #6101 (2026-11-26) — what remains is deprecating the stale DO paths (`unifiedLedger.ts` header and sync `recordLedgerRun`, the `postLedgerRun` stub once ScheduledAgent writes D1 directly) and confirming the runs view reads D1 only (unverified — the `trading.ts` read was blocked; #4124's status against the cutover is unverified). The pending synthesized-schedule store (DO key today; D1 holds only a projection) and the pending approvals store (two DO KV lists today) are still to close. Each closes as a single-store D1 read/write, no joins — and no KV, no DO: the pending stores become D1 tables, and the joints (the merged runs-view read, the DO-fed projection) are removed, not bridged. The history question is DECIDED (owner, 2026-11-27): no history is carried over, and everything legacy goes — the frozen DO table is dropped (#6627), no retention exception.
- **D3 — What does "thin dispatcher" mean for the five things ScheduledAgent executes directly today?** Answered (owner, 2026-11-27): SupraFlo runs them — each gets a SupraFlo job definition that calls the domain service instead; ScheduledAgent only dispatches. The remaining work is defining the five jobs: `resource.*`, `index.*`, `chain.execute`, `pipeline:social-daily`, `autopilot.evaluate`. (Note: `social.publish` already goes via the social executor, not direct execution.)
- **D4 — Worker cron.** Open item for later discussion; not moved in phase 1. Deferred to later by the owner, 2026-11-27. (Live: 1 active hourly heartbeat; the other three triggers are commented out in `wrangler.jsonc`.)
- **D5 — Goals, per job.** Confirmed YES (owner, 2026-11-27): all jobs become goals, each discussed as progress is made and kept under open items — the 38 jobs are not converted by this ADR. Phase 1 keeps callbacks as callbacks.
- **D6 — Rename ScheduledAgent to SupraTik with no change for callers.** Open item (owner, 2026-11-27). Counted live 2026-11-27 (commit 14a92e01): **19 production files invoke it** (20 counting the door module itself); the name appears in **369 files** repo-wide. The caller-facing surface is small — the typed door `getScheduledAgentDoor` (6 call sites, 5 files), 12 transitive callers via the `*ViaDoor` wrappers (never name the door), and 5 direct-binding sites (3 files, `env.SCHEDULED_AGENT`). **Alias route: a 2-file change** — rename the class in `scheduled-agent.ts`, keep `export { SupraTik as ScheduledAgent }` in the entrypoint, leave `wrangler.jsonc` `class_name` as `"ScheduledAgent"`: zero caller files change, no migration. **Full rename without aliases: ~369 files + a new DO migration tag.** Middle path per the G0 precedent (SearchAgent → OrchestratorAgent, #2326/#2330/#2523/#2570): rename the class + `class_name` (one migration tag), keep the binding name and the door name, retire the alias later — callers still unchanged. Deferred to later — lowest priority (owner, 2026-11-27). Unverified: whether the export alias satisfies wrangler's entrypoint check at deploy time; whether a single `renamed_classes` migration suffices (G0 needed two deploys only because of a colliding v9 namespace, which ScheduledAgent does not have).
- **D7 — DECIDED (owner, 2026-11-27): the onStart ensure counts as seeding — leave it.** `reconcileSystemScheduleRecords` writing missing system-duty rows into D1 at Orchestrator onStart through the store port is data-layer seeding, not DML in code. No change.
- **D8 — DECIDED (owner, 2026-11-27): one catalogue — in D1.** One of everything: the D1 unified store is the one catalogue; the catalogue file and the code-literal specs cease to be definition sources. The 9-goal and 6-duty duplications are removed in the move.

## Consequences (stated explicitly, so the ADR settles them rather than leaving them silent)

- **Config-file schedules move into D1.** The built-in goal seeds and any other schedule definitions living in config files move into the D1 store; seeding happens on demand, with no DML/DDL in code — all externalized as per the data layer.
- **Joints removed; migration jobs deprecated.** Every DO↔D1 joint (merged reads, DO-fed projections, sync stubs) is removed, not bridged. All jobs that migrate data from DO to D1 are deprecated — the exact list is a verification step (which jobs copy/sync data from DO to D1), not assumed here. Reuse first: most of this is already built; no new code before reusing what exists.
- **The 12 "other" internal jobs become goal operations too** under "all jobs are goals" — token renewal, retention, sweeps, watchdog, IV collection, ticker push, and friends need system operations with appropriate budgets, not a silent exemption. Their verdicts are already filed per-cron under #4234 / #4237–#4242; the ADR does not re-decide those verdicts, it changes their mechanism. Conversion is per-job (D5), not in phase 1.
- **Think tasks fold in the same way:** copilot and observe are already seeded as unified-store rows, so they are nearly goals already; pipeline Think tasks need seeding, which closes the last piece of the blind spot (a later discussion, not phase 1).
- **Pending synthesized schedules and pending approvals gain a surface** as part of "one place only" — approval needs a route / MCP path and a schedules-tab surface, not a method only and chat only (a later discussion, not phase 1).
- **The runs view's merged read** — the ledger store moved to D1 under #6101, so the remaining work is deprecating the stale DO paths and confirming the runs view reads D1 only (unverified — the `trading.ts` read was blocked). #5852 still decides the ledger store question as filed; #4124's status against the cutover is unverified. The target is one ledger, one runs view, with feed jobs and observe firings writing run records — a later discussion, not phase 1.
- **#3121 re-triage:** some of the 47 open issues are now the plan (#5880 one catalogue, #5852 one ledger), some change meaning (the callback-related ones, the R1 ones), and some may be obsolete. The re-triage is a defined step after phase 1 (§ Build order, step 2), not assumed here.

## Compliance (requirements on this work)

- **AOP** — `docs/architecture/code/14-cross-cutting-aspects.md`: exception handling, coded messages, logging, externalized configuration, security, transaction management. The moved code keeps its aspects; nothing is re-implemented inline.
- **OTEL** — `docs/technology/tech-stack.md` (ADR 0034 D4): observability is part of the move, not an afterthought; the SupraLin edge (run ledger / audit / lineage) observes the moved capability.
- **Doc placement** — design at `docs/architecture/design/` (multi-agent, everything externalized, configurable, manageable through UX/Chat with full lifecycle); plans at `docs/plans/` (executive-ready roadmap grouping improvements into short-, medium-, and long-term initiatives); architecture changes as ADRs in `docs/architecture/adr/` (this document); surveys/research in `docs/architecture/survey/`; code per `docs/agents/gitops.md`, `docs/architecture/standards/standards.md` (GoF, SOLID, GRASP, 15-factor, AOP, OTEL), full stack (UX, Chat, service layer, API layer, MCP layer, data layer), and `docs/architecture/code/`.
- **Plan contents** — the plan that follows this ADR must include (1) benefits delivered, (2) risks eliminated, (3) resources optimized, (4) user-journey (lifecycle) improvements, (5) measurable success criteria: KPIs, adoption metrics, performance targets per enhancement.
- **Ranking and mapping** — platform improvements ranked by business value, technical effort, risk reduction, and user impact; each optimization mapped through reuse/enhancement/consolidation to the existing workflows, efficiencies, or outcomes it unlocks for end users; architectural gap analysis per change (systemic bottlenecks, scalability, maintainability, platform maturity).
- **No one-off changes** — every change is platform-wide and reuses/optimizes/enhances/consolidates existing code/issues before writing new code/issues; one RCA for a set of related changes; one engine, one scheduler, one ledger, one code base, one of everything; reuse first before writing new code.
- **Standards** — comply with ADD.md, 15-factor, AOP, OTEL, and improve those standards where necessary; comply with industry standards and best practices (design by contract, design thinking, systems thinking); tech-stack compliance is libraries-first before custom code (`docs/technology`); architectural-layer compliance (platform-first, agentic-first, workflow-first, UX-first, ADD.md, multi-tenant); design compliance (components, services, API, MCP, UX, chat).
- **Security first** — IAAA, RBAC, TBAC. TBAC does not exist in the repo today (recorded gap, same as in the strategy-catalog plan) — the move does not claim TBAC compliance it does not have.
- **Performance** — efficient sub-second response in both sync and async modes.
- **Operational excellence** — anomalies discovered/resolved to ensure consistency across the platform (the blind-spot findings, the ledger gap, the two unfireable goals are the current anomaly set).
- **Platform records** — the investment platform entry in `docs/agentic-org/platforms.md` and the platform-plan in `docs/architecture/agentic/agents-workflows-schedules-queues-platforms-lifecycle.md` are part of this work's filing scope.
- **Failing PRs** — fixed through the browser (preferably GitHub.dev or GitHub.com) when possible/applicable.

## Build order (after this ADR is approved)

**Phase 1 — OrchestratorAgent as-is move into ScheduledAgent.** No data moves, no callback conversion, no mechanism change. The capability moves; the host changes. In foundation order (each item is code that exists in the orchestrator and must move, not anything to invent):

1. **The `/api/schedules` route family mounted on ScheduledAgent.** (`src/agents/routes/schedules.ts`, 4,103 lines.) Without it, every moved row is unmanageable (no list/trigger/pause/delete surface). First foundation item.
2. **The alarm port + callback dispatch bound to ScheduledAgent.** `makeScheduleAlarmsPort` + `makeRunScheduleCallback` + the callback method table (`scheduledCallbacks.ts`, `scheduledTasks.ts`). ScheduledAgent has `scheduleEvery` and the executor but NOT the alarm→named-method dispatch with run recording. Without it, moved alarms cannot fire.
3. **The onStart reconcile + watchdog.** The six system rows (token-renewal, retention, nightly-research, two sweeps, watchdog) keep their arming only if ScheduledAgent's `onStart` runs the reconcile (`reconcileSystemScheduleRecords`, `unifiedScheduleManagement.ts:1147`) + watchdog sweep (`scheduleWatchdog.ts`). Its `onStart` already arms the heartbeat — the same pattern, extended.
4. **The Think declarations for observe + copilot.** Two declaration modules (`scheduledTasksObserve.ts`, `scheduledTasksCopilot.ts`) alongside the pipeline declarations ScheduledAgent already has (`scheduled-agent.ts:1201`). Only the declaration + seeding moves — the cycle/observe execution (`runStockCopilotCycle`, etc.) is domain logic in services and does NOT move.
5. **The NLQ arming adapter re-pointed — lowest priority, moves last in phase 1 (owner, 2026-11-28).** The port interface is unchanged; only the host binding moves (`agentScheduleExecutor.ts`, `nlqPorts.ts`). The goal-op RPC calls become direct method calls (the door is no longer needed for goals).
6. **The async-job follow-up minting.** (`asyncJobs.ts` — minting + sweep arming.) ScheduledAgent has no async-job surface today. The `mas_async_jobs` record store stays DO in phase 1 — only the arming moves.
7. **Schedule maintenance as-is** (`scheduleMaintenance.ts`). Flag: `migrateLegacyScreenSchedules` may be dead one-way history post-#6503 — verify before moving. [UNVERIFIED]

**Wiring decision inside phase 1 (flagged, not a blocker):** `recordScheduleCallbackRun` currently writes to the orchestrator's `ctx.storage.sql` (DO SQLite). If the callback methods move as-is and the wrapper is handed ScheduledAgent's `ctx.storage.sql`, callback run rows land in a *second* DO table and the one physical ledger splits. The as-is-preserving alternative is to route moved callback run records through `postLedgerRun` — the stub channel ScheduledAgent already uses for goal runs — so they keep landing in the one physical ledger. [UNVERIFIED: which table the wrapper writes — `job_run_records` or a separate callback-runs table.]

**Step 2 — Re-triage the 47 open issues under #3121** against the approved target (see § #3121 restatement below).

**Subsequent moves (after the OrchestratorAgent move):** TickerAgent pushTicks arming (the tick fan-out itself stays — it is not scheduling); pipeline Think task seeding; feed-job unified-store rows; the D1 synthesized-schedule and approvals stores; the D1 run-ledger read (#4124 / #5852). Each as its own discussion.

**Then, in order:** goals-only conversion per job (D1, D5) — operations with parameters, migrate the live callback rows (the two market screens are the proof cases), deprecate the allow-list and the create route; R2 dispatch for all goal firings (feed-jobs-on-workflow-residency precedent, #4171); thin the dispatcher (D3).

## #3121 restatement (target, for the epic body — 47 open, grouped, as verified 2026-11-27)

Target: one scheduler (ScheduledAgent / SupraTik), one store (D1 `unified_schedules` behind the ScheduleStore port), one catalogue, one engine (SupraFlo R2), one surface family, one ledger — losslessly. All jobs are goals; all firings dispatch to SupraFlo; ScheduledAgent implements no domain logic. Phase 1 moves the OrchestratorAgent capability as-is; no data migration, no callback migration.

Open issues (47), grouped as presented to the owner 2026-11-27:

- **Ledger and runs:** #3312, #3313, #3314, #4259, #5852.
- **Migrating duties into the single schedule:** #4234, #4236, #4237, #4238, #4239, #4240, #4242, #4306.
- **Catalogue and configuration:** #4235, #4253, #5880, #5895.
- **Surface family:** #3361, #3427, #4110, #4260, #4432.
- **List hygiene and safety:** #5878, #5879, #5889, #5890, #5891, #5893, #5894, #6014, #6016, #6017, #6018.
- **UX polish and small bugs:** #5896, #6648, #6649, #6650, #6651, #6652, #6653, #6654, #6655, #6656, #6657, #6658, #6672, #6673.
- **Closed already (6):** #4241, #4262, #4411, #5881, #6157, #6503.

## Non-goals

- No change to the Investment Program #6593 scope in this ADR (P0 stock catalog, approved as-is 2026-11-27, rides with the dev work; its filing is deferred by owner direction). Whether #3744 / #3745 (independent StockCopilotAgent; remove copilot from the orchestrator) belong in #6593 remains a separate open question — not decided here.
- No production cutover plan: this is dev work for now, as with P0.
- No new universe list, no new job catalogue: reuse the existing catalogue (`config/job-catalogue.json`) and the existing standard index/universe list.
- No silent exemption for internal machinery: if a job cannot be a goal operation, the ADR must say so explicitly with a reason — it does not do so for any job today.
- No DO→D1 data migration in phase 1; no callback migration in phase 1; Worker cron not moved in phase 1; no ledger history carry-over without an explicit exception.

## What approval of this draft would / would not decide

Approval would decide the target state (owner, D1-only with no cross-store joins, goals-only, SupraFlo-only, thin dispatcher) and authorize phase 1 (the OrchestratorAgent as-is move in the foundation order above). It would **not** decide D1, D4, or D6 — those are discussed at the phase that owns them, exactly as the P0 approval left its D1–D8 decisions open. (D2's history question, D3's "who runs it", D7, and D8 are already answered; D5 is confirmed.) It would not file anything to GitHub by itself, and it would not move, close, or re-triage any #3121 issue — the re-triage is step 2 after phase 1.

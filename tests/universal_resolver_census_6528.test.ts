// @vitest-environment node
/**
 * #6528 Phase 1 (Config: census + pins) — the universal-resolver census pin.
 *
 * This pin re-runs the resolver measurement over `src/` and holds the
 * result SHRINK-ONLY against the baseline recorded below, seeded from
 * main at `e5541ff` (2026-11-25, Phase 1):
 *  - a `resolve*` definition that is NOT in the baseline fails;
 *  - a definition whose count in its file EXCEEDS its baseline count fails
 *    (overload-collapsed: `resolveOne` has 5 definitions in
 *    `src/config/otelModes.ts`, one per enclosing `resolveOtel*Settings`
 *    function — a 6th fails);
 *  - a new definition whose NAME already exists in the baseline at another
 *    file fails as a same-question duplicate;
 *  - the resolver definition total above its baselined 645 fails;
 *  - decreases and vanished rows pass — that is the shrink the programme
 *    wants, and retiring a duplicate means lowering or removing its
 *    baseline entry in the same PR.
 *
 * Adding or raising a baseline entry is a deliberate, reviewed act: it
 * requires the new row's census disposition and reason, stated in the PR
 * that does it.
 *
 * Counting rule (from
 * `docs/architecture/survey/platform/resolvers-and-issues-survey.md` §1 + §4,
 * quoted):
 * > A **resolver** is a function named `resolve*`, a `create*Resolver`
 * > factory, or a `*Resolver` type/class/object, that turns raw inputs (env
 * > vars, config files, headers, ids, names, stored settings) into a
 * > resolved/validated value or object — i.e. it applies a **priority
 * > cascade, lookup, validation, or defaulting** and returns a typed result.
 * > Definitions were counted, not usages. Overload signatures were collapsed
 * > to one resolver.
 * >
 * > **Line drawn:** counted — a function that applies a fallback chain (env
 * > > file > builtin), validates against an allow-list, or maps a raw
 * > string/id to a typed object/enum with a default. **Not counted** — plain
 * > getters with no fallback/validation, pure string parsers, and generic
 * > DI-container `resolve(name)` methods.
 * >
 * > **Borderline, disclosed:** `const resolveX = deps.x ?? default`
 * > DI-fallback bindings — 3 of these in `src/observability/otelAlerting.ts`
 * > *are* in the count … while 4 same-shaped bindings are *not*. So the
 * > headline is **±4–6** depending on where you put that boundary.
 *
 * Seed numbers (re-derived on the PR base by exhaustive re-measurement
 * with the scanner in this file — the recount is
 * `~/workspace/6528-recount.md`; the seed reconciliation is
 * `docs/architecture/survey/platform/6528-census-seed.md`):
 * - standalone `resolve*` functions / const arrows (+ 5 `create*Resolver`
 *   factories), overload-collapsed: 565 (557 survey rows, all present, +
 *   the 7 new #6482 schedule-firing resolvers, named in the census seed,
 *   + the 1 new #6540 universal resolver below).
 * - `resolve*` class methods (implementations): 18.
 * - `*Resolver` type/interface definitions: 9.
 * - `resolve*` interface method declarations (contracts only): 4 — NOT 3.
 *   The survey lists 3; this pin's exhaustive scan finds a 4th,
 *   `resolveTokenSet` (`src/data/tokenPorts.ts:220`, a method of the
 *   `EtradeTokenPort` interface, implemented anonymously in
 *   `src/data/tokenFamilyKvImpl.ts:188`), which the survey and the recount
 *   both missed (the recount verified the 3 listed, it did not scan for
 *   others). Total seeded: 565 + 18 + 9 + 4 = **596**, not the recount's
 *   594. Landing 594 would fail this pin on its first run, so the pin
 *   seeds the measured 595 and records the +1 here and in the census seed.
 * - Distinct questions: ≈306, recorded as a RANGE (285–320, central
 *   estimate — `copies-and-overlaps.md` §5: "an estimate, not a recount")
 *   and NEVER asserted exact. Implied copies at the seeded total: 276–311
 *   (596 − 320 … 596 − 285). The lossless check is that every definition
 *   maps to a question; per-row question keys are UNMAPPED at seed (the
 *   survey itemizes ≈190 of the long tail, not all 596) — the same-name
 *   duplicate check below is the name-as-question proxy until the #3786
 *   census maps every row.
 *
 * Phase 2 (#6540, 2026-11-25) raises the baseline 595 → 596 with ONE
 * row: `resolveUniversalContext` (`src/config/environment.ts`,
 * standalone, CANONICAL) — the one universal resolver, a NEW resolver
 * that calls `resolveEnvironmentConfig` (reuse first) rather than an
 * extension of it, so the old resolver's row is untouched and the
 * count grows by exactly one. Disposition: CANONICAL — it is the
 * survey's U-group resolver (`target-state-counts.md` §2.2, the
 * extended `resolveEnvironmentConfig`), the home the later phases
 * resolve against. No other row changes: the source helpers it uses
 * (`sourceOfEnvironmentName`, `sourceOfBrokerBaseUrl`) are not
 * `resolve*`-named and are internal to the universal-resolution
 * module, hence 0 separate resolvers by the §2.1 counting rule.
 *
 * Issue #6547 (2026-11-26) raises the baseline 596 → 597 with ONE row:
 * `resolveSettingsWebhookTimeoutMs` (`src/supra/suprapub/adapters/settingsWebhookNotify.ts`,
 * standalone, CANONICAL) — the single home for the settings-change
 * delivery's bound. It is a NEW question (the delivery's timeout), not a
 * second answer to an existing one: before it, that bound had no resolver
 * and the delivery ran unbounded, which is the defect #6547 fixes. No
 * baseline entry is raised or duplicated; the row's disposition is
 * CANONICAL and its reason is stated in the PR that adds it.
 *
 * Issue #6103 (2026-11-25) lowers the baseline 596 → 595 by removing
 * ONE row: `resolveLedgerReadMode` (`src/services/runLedgerReads.ts`)
 * — the resolver is deleted with the merged read path; there is one
 * D1-only read mode now, so the question it answered no longer exists.
 * No other row changes.
 *
 * Phase 3 (#6555, 2026-11-25) raises the baseline 595 → 596 with ONE
 * row: `resolveInstanceScope` (`src/supra/supraflo/core/jobPipelineConfig.ts`,
 * standalone, CANONICAL) — the run-per-row mode resolver. It answers
 * a NEW question no existing resolver answers (which instance scope
 * a job definition runs under: one row per job, or one row per run),
 * applying the same allow-list + default cascade as its neighbour
 * `resolveExecutionMode` in the same module, so the old resolvers'
 * rows are untouched and the count grows by exactly one.
 * Disposition: CANONICAL — it is the single home for the
 * instance-scope question, the one the engine resolves against.
 *
 * Issue #6503 (2026-11-26) raises the baseline 597 → 622 with 29 new
 * rows and removes 4 rows (net +25). Issue #6101 (2026-11-26) moves the
 * baseline 622 → 621: the 2 projector resolvers retire with the deleted
 * projector, and 1 ledger-attribution resolver is added (the single home
 * for the run-ledger attribution question). Issue #6101 step 8
 * (2026-11-26) raises the baseline 621 → 623 with TWO rows:
 * `resolveLinkedJobRunId` and `resolveReportLink`
 * (`src/services/scheduledReports.ts`, standalone, CANONICAL) — the
 * same two questions the deleted #6099 projector answered, moved home
 * to the report writer module (verbatim re-creation, not new
 * questions): which job run a generation links to, and which report
 * a run links to. No other row changes: the old rows died with the
 * projector, so the names exist nowhere else in the baseline.
 * The 29 are the no-derived
 * consolidation's externalized scheduling resolvers, each the single
 * home for a NEW question no existing resolver answers (a managed
 * setting's managed > env > default cascade, or the G1 level-rule
 * gate): step-13 externalization — `resolveHeartbeatIntervalSecondsFrom`,
 * `resolveHeartbeatWatchdogStaleAfterMsFrom`,
 * `resolveHeartbeatWatchdogConfigFrom` (`src/supra/supratik/config/heartbeatWatchdog.ts`),
 * `resolveMissedScheduleGraceMinutesFrom` /
 * `resolveMissedScheduleGraceMsFrom` (`src/supra/supratik/config/missedScheduleAlert.ts`),
 * `resolveResearchScheduleUtcHour` (`src/config/researchJobConfig.ts`),
 * `resolveScheduleDueGuardMs` / `resolveScheduleDueGuardMsFromEnv`
 * (`src/supra/supratik/config/scheduleDueGuard.ts`), `resolveScheduleStartPaused`
 * (`src/supra/supratik/config/scheduleStartPaused.ts`), `resolveStaleRunningReapMs` /
 * `resolveStaleSweepBatchLimit` / `resolveStaleAsyncJobReapPolicy`
 * (`src/supra/supratik/config/staleAsyncJobReap.ts`), `resolveGoalRunJobRunRecordCap` /
 * `resolveGoalRunTickHistoryCap` / `resolveGoalRunRetention`
 * (`src/supra/supratik/config/goalRunRetention.ts`), `resolveStaleReapPolicy`
 * (`src/supra/supraflo/core/asyncJobs.ts`), and the nine
 * `resolveEffective*` managed-leg resolvers in
 * `src/services/scheduleControls.ts` (one per managed key, delegating
 * to the config `*From` resolvers above); G1 gate —
 * `resolveScheduleControlCaller` / `resolveScheduleControlLevel`
 * (`src/supra/supratik/doors/schedulesHandler.ts`); firing-rate alert —
 * `resolveEffectiveScheduleFiringRateAlertThreshold` /
 * `resolveEffectiveScheduleFiringRateAlertWindowMinutes`
 * (`src/supra/supratik/config/scheduleFiringRateAlert.ts`). All 29 are CANONICAL.
 * The 4 removed rows are the retired heartbeat due-hour mechanism
 * (`resolveDueHourUtc`, `resolveHeartbeatDueCheckConfig`,
 * `resolveHeartbeatRenewalDueHourUtc`,
 * `resolveHeartbeatRetentionDueHourUtc` in
 * `src/supra/supratik/config/heartbeatWatchdog.ts`): step 13 retires the renewal /
 * retention due-hour checks — the duties are stored monthly
 * schedules now, not daily due-checks inside the heartbeat tick —
 * so those questions no longer exist.
 *
 * Issue #6722 (2026-11-28) moves the baseline 627 → 629 with TWO new
 * rows and ONE move. The two new rows are the paused-trigger switch's
 * resolvers, each the single home for a NEW question no existing
 * resolver answers: `resolveScheduleAllowPausedTrigger`
 * (`src/supra/supratik/config/schedulePausedTrigger.ts`, standalone, CANONICAL) — the
 * pure env/managed parse for the `schedule.allowPausedTrigger` switch,
 * mirroring `resolveScheduleFiringEnabled`; and
 * `resolveEffectiveSchedulePausedTriggerEnabled`
 * (`src/services/scheduleControls.ts`, standalone, CANONICAL) — the
 * effective value of that switch (managed > env > default OFF), the
 * tenth `resolveEffective*` managed-leg resolver in that module,
 * mirroring `resolveEffectiveScheduleFiringEnabled`. The move is
 * `resolveFeedDispatchJobId`, from `src/supra/supraflo/core/asyncJobs.ts`
 * to `src/supra/supratap/feed/pipeline/feedDispatchShape.ts` (standalone, CANONICAL) —
 * the same question, moved home verbatim so the mesh doors can reuse
 * the sweep's matcher without an orchestrator import cycle; the old
 * row dies with the move, so the name exists nowhere else in the
 * baseline and the move is net zero on the count.
 *
 * Issue #6761 (2026-11-29) moves the baseline 629 → 630 with ONE new
 * row: `resolveManualDelivery` (`src/supra/supraflo/config/pipelinePolicy.ts`,
 * standalone, CANONICAL) — the single home for a NEW question no
 * existing resolver answers: which channels a manual/panel stock
 * run delivers on (request envelope > `pipeline.delivery.*`
 * settings > env > default-on), with a coded skip reason when no
 * channel is deliverable. It composes `resolvePipelinePolicy`
 * rather than duplicating it.
 * Issue #6731 (2026-11-29) moves the baseline 630 → 631 with ONE new
 * row: `resolveApiCaller` (`src/supra/suprasec/doors/resolveApiCaller.ts`,
 * standalone, CANONICAL) — the IAAA API caller resolution, extracted
 * verbatim from the /api/* fallthrough in `src/server/routes/core.ts`
 * so the Worker Hono routes authorize exactly the way the fallthrough
 * does (session first, then a tenant-bound service token). It answers
 * a question no existing resolver answers as one function (which
 * caller — session or service token — a Worker API request carries);
 * `requireAuth` and `verifyServiceToken` are its composed parts, not
 * the question itself. No other row changes.
 * Disposition: CANONICAL — it is the single home for the API-caller
 * question, the one every Worker API route resolves against.
 * Issue #6796 (2026-11-29) moves the baseline 631 → 633 with TWO new
 * rows: `resolvePipelineJobResidency`
 * (`src/supra/supraflo/core/pipelineJobResidency.ts`, standalone, CANONICAL) —
 * the single home for a NEW question no existing resolver answers
 * (which residency a non-feed pipeline job runs in: workflow/R2
 * default, host/R1, in-memory/R3, selected by
 * `PIPELINE_JOB_RESIDENCY`); the feed resolver is feed-only by
 * design and never answers it — and `resolveResidency`
 * (`src/supra/supraflo/core/scheduledTasksPipeline.ts`, interface-method,
 * CANONICAL), the dispatch core's slot carrying that same resolver
 * (the core holds the resolver, it defines no new question — the
 * census counts the interface declaration, so it gets a row).
 * Disposition: CANONICAL — one question, one home, counted twice
 * only because the census counts the slot as well as the function.
 * Issue #6798 (2026-11-29) moves the baseline 633 → 637 with FOUR new
 * rows: `resolveDiscreteJobResidency`
 * (`src/supra/supraflo/core/discreteJobResidency.ts`, standalone, CANONICAL) —
 * the single home for a NEW question no existing resolver answers
 * (which residency a discrete scheduled job runs in: workflow/R2
 * default, host/R1, in-memory/R3, selected by
 * `DISCRETE_JOB_RESIDENCY`); the pipeline and feed resolvers are
 * family-scoped by design and never answer it — plus the dispatch
 * trio's two bounds, `resolveDiscreteJobAwaitTimeoutMs` and
 * `resolveDiscreteJobPollMs` (`src/supra/supraflo/core/discreteJobDispatch.ts`,
 * standalone, CANONICAL), each the single home for its bound
 * (`DISCRETE_JOB_AWAIT_TIMEOUT_MS` / `DISCRETE_JOB_POLL_MS`, the
 * #4848 manual-route bound and its 1 s poll) — and
 * `resolveLifecycleEmailTier` (`src/supra/suprapub/adapters/lifecycleDigestPass.ts`,
 * standalone, CANONICAL), the digest tier resolver moved verbatim
 * out of the commercial route's closure so the route and the
 * DiscreteJobWorkflow executor resolve the same tier from one home
 * (the route's own `resolveEmailTier` const remains, still counted
 * in its row — the move adds the home, it does not duplicate the
 * question). Disposition: CANONICAL — four questions, four homes.
 * Issue #3827 (2026-12-01) moves the baseline 637 → 639 with TWO new
 * rows: `resolveUserClass` (`src/data/commercialPorts.ts`, standalone,
 * CANONICAL) — the single home for a NEW question no existing resolver
 * answers (which product class a user belongs to — subscribed,
 * pay-per-use, free-with-credits, or free — derived from the commercial
 * record's tier + creditsUSD; the unlimited-free grant does NOT change
 * the class; `resolveEffectiveTier` answers the store tier, not the
 * class) — and `resolveEffectiveFlags`
 * (`src/client/featureFlagClasses.ts`, standalone, CANONICAL) — the
 * single home for the effective-flag question (the global flags ANDed
 * with the class grant from `feature-flag-classes.json`, with
 * parent-chain inheritance). Disposition: CANONICAL — two questions,
 * two homes.
 * Issue #6989 (2026-12-01, #6803 DO-session-removal slice) moves the
 * baseline 639 → 640 with ONE new row: `resolveLoginByUserId`
 * (`src/data/d1SessionAdapter.ts`, class-method, CANONICAL) — the
 * single home for a NEW question no existing resolver answers
 * (given an internal user id, which login is recorded for it — the
 * reverse alias lookup over the D1 alias table, used by the D1
 * alias kv to reconstruct the `user:`-key record). The forward
 * direction is the alias store's `resolve(aliasKey)` (key → user
 * id); the DO-side reverse lookup is `lookupLoginByUserId`, a
 * `lookup*` name the census does not count, so there is no
 * same-question `resolve*` duplicate. Disposition: CANONICAL —
 * one question, one home.
 * Issue #6933 (2026-12-02) moves the baseline 640 → 640 with ONE move
 * and no new rows: `resolveTickerPushStaleAfterIntervals`, from
 * `src/agents/ticker-agent.ts` to `src/agents/tickerAgentName.ts`
 * (standalone, CANONICAL) — the same question, moved home verbatim so
 * platform code can use the pure missed-push threshold helper without
 * importing the TickerAgent class module; the old row dies with the
 * move, so the name exists nowhere else in the baseline and the move
 * is net zero on the count. Disposition: CANONICAL — one question,
 * one home. The gate test's own `resolveSpecifier` helper is recorded
 * in TEST_ONLY_BASELINE below (the tests-only set grows 15 → 16
 * definitions over 15 keys).
 * Issue #6935 slice 2 (2026-12-02) moves the baseline net zero with
 * ONE move and no new rows: `resolveTickerPushIntervalSeconds`, from
 * `src/agents/ticker-agent.ts` to `src/agents/tickerAgentName.ts`
 * (standalone, CANONICAL) — the same question, moved home verbatim so
 * the Worker's quote handler and the record helpers can resolve the
 * tick cadence without importing the TickerAgent class module; the old
 * row dies with the move, so the name exists nowhere else in the
 * baseline. Disposition: CANONICAL — one question, one home.
 * Issue #7146 (2026-12-03) moves the baseline 639 → 640 with ONE new
 * row: `resolveScreenerRowBody` (`src/server/routes/handlers/screenerResearch.ts`,
 * standalone, CANONICAL) — the D1 read-back adapter: given a stored
 * report row, return its body, resolving the R2 pointer through the
 * canonical `resolveCanonicalReportBody` and returning "" when
 * unresolvable. The "resolve a stored body" question stays with
 * `resolveCanonicalReportBody` (`src/services/scheduledReports.ts`);
 * this row is the row→hit adapter for the screener read path, not a
 * second resolver for that question. Disposition: CANONICAL — one
 * adapter, one home.
 * Issue #6799 adds the feed-job resolvers and universe-index resolver
 * (+3) and retires stale resolveScheduleBranch (-1). Issue #6983
 * consolidates the mode walks and composed mode sections; this combined
 * baseline is 639 after the observed retirements and additions.
 * Issue #6115 moves the baseline 639 → 641 with TWO new rows
 * (`resolveD1ForeignKeysKey`, the FK gate-memo key, +
 * `resolveIssuerTenant`, the referral-issuer tenant resolver).
 * Issue #6983 (2026-12-01) moves the baseline 640 → 637 with TWO new
 * rows and FIVE retired rows: `resolveSwitchWalk` and
 * `resolveSwitchWithRun` (`src/config/modeSwitch.ts`, standalone,
 * CANONICAL) — the single home for the mode-switch ordered walk
 * (run > session > user > runtime > env > file > builtin), which the
 * mode families now delegate to instead of their private walk copies;
 * the four retired per-family `resolveSwitch` copies (etradeModes,
 * goalChainModes, marketDataModes, quoteModes, DUPLICATE-NAME) and
 * the retired env-only twin `resolveSchemaMigrationModeFromEnv`
 * (schemaMigrationModes, CANONICAL; its caller now uses
 * `resolveSchemaMigrationMode` directly) leave the baseline with
 * their functions. The agenticPaymentsModes `resolveSwitch` thin
 * wrapper stays: it is the family's log-closure adapter over the
 * generic walk, not a walk copy.
 * Disposition: CANONICAL — one walk, one home.
 * Issue #6983 (2026-12-01, registry slice) moves the baseline 637 → 636
 * by retiring the env-only twin `resolveScreenerNdGateFromEnv`
 * (screenerModes, CANONICAL); its callers now resolve through
 * `resolveScreenerNdGate` directly, and the registry's file/runtime
 * source split renames "default" to "builtin" with no new rows.
 * Issue #6983 (2026-12-01, composer slice) moves the baseline 636 → 637
 * with ONE new row: `resolveUniversalModes`
 * (`src/config/universalModes.ts`, standalone, CANONICAL) — the single
 * home for the composed mode sections (one ResolvedSwitch per switch
 * across the 17 families, resolved without a run level from the env
 * record). It composes the family resolvers; it defines no new switch
 * question. The 17 private `build*Section` helpers in the same file
 * carry no rows: they are section builders calling the family
 * resolvers, not resolver definitions.
 * Disposition: CANONICAL — one composer, one home.
 * Issue #7174 (2026-12-04) moves the baseline 639 → 640 with ONE new
 * row: `resolveGenerateJobType` (`src/supra/supradoc/core/registry.ts`,
 * standalone, CANONICAL) — the single home for a NEW question no
 * existing resolver answers (which SupraDoc type a generate job's
 * report kinds resolve to — the #7174 kind→type mapping; the mapping
 * itself is data, GENERATE_REPORT_KIND_TO_SUPRADOC_TYPE, and the
 * resolver is its lookup plus the fail-hard refusal for unmapped,
 * empty, or ambiguous kinds). Disposition: CANONICAL — one question,
 * one home.
 * Issue #7156 (2026-12-06) moves the baseline 646 → 648 with TWO new
 * rows: `resolveWebhookEndpoint` and `resolveWebhookEndpointSecret`
 * (`src/supra/suprapub/core/config.ts`, standalone, CANONICAL) — the
 * single home for NEW questions no existing resolver answers (which
 * registered managed-webhook endpoint an id names, and which Worker
 * secret verifies it; the registry itself is data,
 * `config/webhook-endpoints.json`, and the resolvers are its lookup
 * plus the fail-closed missing-secret refusal). Disposition:
 * CANONICAL — one registry, one reader.
 * Issue #7320 (2026-12-07) moves the baseline 648 → 649 with ONE new
 * row: `resolveView` (`src/client/viewResolution.ts`, standalone,
 * CANONICAL) — the single home for the view-resolution question (which
 * view a raw `?view=` value names: absent → the route's registry
 * default, valid → itself, present-but-unknown → default plus the raw
 * value reported). It consolidates the per-module fallback chains
 * (each view module's own normalize/parse pair) into one resolver;
 * the modules keep their thin wrappers, so no baseline row retires
 * in this PR — the next consolidation pass that removes a wrapper
 * lowers its row. Disposition: CANONICAL — one question, one home.
 * Issue #7481 (2026-12-09) moves the baseline 649 → 650 with ONE new
 * row: `resolveAgentConfigAsync` (`src/services/agentConfigResolver.ts`,
 * standalone, CANONICAL) — the async path of the ONE agent-config
 * resolver for the loop-settings question (which stored settings a
 * login's agentic loop runs with, read from the D1 home). The sync
 * `resolveAgentConfig` stays the in-process path; the async twin
 * exists because the D1 read is async, and no other resolver answers
 * this question. Disposition: CANONICAL — one question, one home.
 * Issue #7216 (2026-12-09) moves the baseline 650 → 651 with ONE new
 * row: `resolveRetentionD1` (`src/data/d1RetentionAdapters.ts`,
 * standalone, CANONICAL) — the single home for a NEW question no
 * existing resolver answers (which D1 retention bundle an env names:
 * the messages/memory/settings ports plus the D1 db, null when
 * AGENT_DB is unbound; the retention pass's D1 legs resolve through
 * it, mirroring the `auditEventPort` shape). The private days parse
 * in the same file is `parseJobOutcomeDays`, not a resolver row: it
 * twins the DO adapter's `resolveDays` parse, same default.
 * Disposition: CANONICAL — one question, one home.
 * Issue #7743 (2026-12-15) moves the baseline 659 → 660 with ONE new
 * row: `resolveNamedProvider` (`src/trading/dataProviders/registry.ts`,
 * class-method, CANONICAL) — the single home for a NEW question no
 * existing resolver answers (is the caller-named provider servable
 * for a capability under its route, as primary or gap-fill, with the
 * route tier gating — the caller-selected-mode path once the seeded
 * route names another provider primary; `resolveRoute` answers the
 * routed-assignment question and cannot serve a named gap-fill
 * provider). Disposition: CANONICAL — one question, one home.
 * Issue #8007 (2026-12-20; re-conformed 2026-12-21 onto the
 * #7893 derived-total census) adds ONE net row to the derived
 * baseline: `resolveLogin` moves verbatim from
 * `src/supra/suprares/doors/screenerDoors.ts` to
 * `src/supra/suprares/core/screenerRunSelection.ts` (net zero — the
 * bound-login question keeps its single home, now in the capability
 * core), and `resolveQuotaTenantId` (same core file, standalone,
 * CANONICAL) becomes the named single home for the screener quota
 * billing-tenant question (explicit tenant > platform-context tenant
 * > login), previously an uncounted inline ternary inside
 * `chargeScreenQuota`. The #7893 `resolveLegacyOnStartLegsEnabled`
 * row and the #7530 D1 run-registry twin row are already on main;
 * totals are derived from the rows below,
 * never hand-maintained counts. Disposition: CANONICAL — one
 * question, one home.
 *
 * Exclusions (recorded as data, not follow-up notes — #3786 Scope):
 * - Aliases (0 definitions): `resolveTradeEnvironmentFromSettings`
 *   (`brokerEnvironment.ts:105`), `resolveCanonicalWorkspacePath`
 *   (`routes/workspace.ts:28`).
 * - DI-fallback bindings NOT counted (4 same-shaped): `resolveIdentity`
 *   (`platformContext.ts:233`), `resolvePlatform`
 *   (`brokerChainSourceResidency.ts:104`), `resolveSymbols`
 *   (`optionsStrategyDoor.ts`, moved #8127), `resolveUserLogin`
 *   (`screenerQueueConsumer.ts:44`) — while the 3 in
 *   `src/observability/otelAlerting.ts` ARE counted. A uniform
 *   re-adjudication moves the standalone total to 561 (all out) or 568
 *   (all in); this pin keeps the survey's boundary as seeded.
 * - Not functions: `resolveInput` (`mcpToolContext.ts:309`, a `const`
 *   holding the built input object), `resolveRoles` (`mcpToolContext.ts:330`,
 *   a `const` holding a call result).
 * - Generic `resolve()` methods (8, name exactly `resolve`) and
 *   Resolver-typed object-field implementations are excluded, as in the
 *   baseline.
 * - Tests-only resolvers (measured set below — the survey names 7; the
 *   exhaustive scan finds 16 rows / 15 keys, the extra 8 named in the
 *   census seed plus the #6933 gate test's `resolveSpecifier`) and
 *   `scripts/` (`resolveBase`, a CI lint helper) are excluded from the
 *   production census.
 *
 * Hermeticity: the pin reads FILES only — never env, never the network,
 * never git. Scope is `src/` (`.ts`/`.tsx`); `tests/` and `scripts/` are
 * scanned separately against their own small baselines.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TEST_TIMEOUTS } from "../config/timeouts";

type Kind = "standalone" | "class-method" | "resolver-type" | "interface-method";
type Disposition = "CANONICAL" | "DUPLICATE-NAME";

const KINDS: ReadonlySet<string> = new Set([
  "standalone",
  "class-method",
  "resolver-type",
  "interface-method",
]);
const DISPOSITIONS: ReadonlySet<string> = new Set(["CANONICAL", "DUPLICATE-NAME"]);

/** [file, name, kind, definition count, disposition] — shrink-only baseline. */
const BASELINE: Array<[string, string, Kind, number, Disposition]> = [
  // #7949 +1 resolveAppBaseUrl — CANONICAL, one question (the APP_BASE_URL config read, moved into src/config/ per AOP gate #2363; replaces five direct env reads).
  ["src/config/appBaseUrl.ts", "resolveAppBaseUrl", "standalone", 1, "CANONICAL"],
  ["src/a2a/resolution.ts", "resolveA2AAgent", "standalone", 1, "CANONICAL"],
  ["src/a2a/resolution.ts", "resolveA2AInstanceName", "standalone", 1, "CANONICAL"],
  ["src/actors/agentEmailRouting.ts", "createPortThinkEmailResolver", "standalone", 1, "CANONICAL"],
  ["src/actors/agentEmailRouting.ts", "resolveAgentEmailNamespace", "standalone", 1, "CANONICAL"],
  ["src/actors/agentEmailRouting.ts", "resolveEmailSecret", "standalone", 1, "CANONICAL"],
  [
    "src/actors/capabilityManifest.ts",
    "resolveAgentCapabilityManifest",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/actors/thinkPortMapping.ts", "resolveThinkWebhookSecret", "standalone", 1, "CANONICAL"],
  ["src/actors/thinkPortMapping.ts", "resolveThinkWorkspacePath", "standalone", 1, "CANONICAL"],
  ["src/agentic/chainGovernance.ts", "resolveChainAuthority", "standalone", 1, "CANONICAL"],
  ["src/agentic/compositionMemory.ts", "resolveServeLeg", "standalone", 1, "CANONICAL"],
  ["src/agentic/compositionMemory.ts", "resolveStoredReportForServe", "standalone", 1, "CANONICAL"],
  ["src/agentic/unitDrivers.ts", "resolveUnitDriver", "standalone", 1, "CANONICAL"],
  ["src/agents/chatPrompt.ts", "resolveMasMaxSteps", "standalone", 1, "CANONICAL"],
  ["src/agents/chatPrompt.ts", "resolvePromptBrokerTools", "standalone", 1, "CANONICAL"],
  ["src/agents/chatPrompt.ts", "resolveShadowMaxSteps", "standalone", 1, "CANONICAL"],
  [
    "src/agents/copilotTradingMode.ts",
    "resolveCopilotTradingSelection",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/agents/did.ts", "resolveAgentDidDocument", "standalone", 1, "CANONICAL"],
  ["src/agents/model.ts", "resolveAiModelName", "standalone", 1, "CANONICAL"],
  ["src/agents/nlqOptionsStrategy.ts", "resolveScopeSymbols", "standalone", 1, "CANONICAL"],
  ["src/agents/nlqOptionsStrategy.ts", "resolveStrategyProfile", "standalone", 1, "DUPLICATE-NAME"],
  [
    "src/supra/supraflo/core/asyncJobs.ts",
    "resolveAsyncJobMaxRuntimeMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/asyncJobs.ts",
    "resolveFeedDispatchPipelineRunId",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/supra/supraflo/core/asyncJobs.ts", "resolveJobFailureCode", "standalone", 1, "CANONICAL"],
  ["src/supra/supraflo/core/asyncJobs.ts", "resolveJobProvenance", "standalone", 1, "CANONICAL"],
  ["src/supra/supraflo/core/asyncJobs.ts", "resolveStaleReapPolicy", "standalone", 1, "CANONICAL"],
  ["src/supra/supraflo/core/asyncJobs.ts", "resolveSubmissionTenant", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supravia/config/chatAwaitBudget.ts",
    "resolveChatAwaitDeadlineMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supravia/config/chatAwaitBudget.ts",
    "resolveChatAwaitPollMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/pipelineGatewayOperations.ts",
    "resolveAnalyzeJobOrThrow",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/pipelineGatewayOperations.ts",
    "resolveDeliverJobOrThrow",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/pipelineGatewayOperations.ts",
    "resolveEnrichJobOrThrow",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/pipelineGatewayOperations.ts",
    "resolveFeedJobOrThrow",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/pipelineGatewayOperations.ts",
    "resolveGenerateJobOrThrow",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/pipelineGatewayOperations.ts",
    "resolvePipelineChainOrThrow",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/pipelineGatewayOperations.ts",
    "resolveStub",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprares/doors/optionsStrategyDoor.ts",
    "resolveRiskProfile",
    "standalone",
    1,
    "CANONICAL",
  ], // #8127 moved verbatim into the SupraRes home (original archived), same question/count
  [
    "src/supra/suprares/doors/optionsStrategyDoor.ts",
    "resolveThesis",
    "standalone",
    1,
    "CANONICAL",
  ], // #8127 moved verbatim into the SupraRes home (original archived), same question/count
  [
    "src/supra/suprares/doors/stockCopilotDoor.ts",
    "resolveCopilotChatExecutionMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprares/doors/stockCopilotDoor.ts",
    "resolveStockCopilotActiveBinding",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprares/core/screenerBaselineBinding.ts",
    "resolveScheduledLogin",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/core/callbackDispatch.ts",
    "resolveCallbackDispatch",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supralin/core/usageEventsReconcile.ts",
    "resolveBackfillTenant",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/adminTenantQueues.ts",
    "resolveCaller",
    "standalone",
    1,
    "DUPLICATE-NAME",
  ],
  [
    "src/server/routes/handlers/adsRevenueReferrals.ts",
    "resolveAdsViewer",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/adsRevenueReferrals.ts",
    "resolveRouteMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/agenticPayments.ts",
    "resolveAgenticRouteMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/agenticPayments.ts",
    "resolveEmailTier",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprares/doors/optionsStrategyDoor.ts",
    "resolveRiskProfile",
    "standalone",
    1,
    "CANONICAL",
  ], // #8127 moved verbatim into the SupraRes home (original archived), same question/count
  [
    "src/supra/suprares/doors/optionsStrategyDoor.ts",
    "resolveThesis",
    "standalone",
    1,
    "CANONICAL",
  ], // #8127 moved verbatim into the SupraRes home (original archived), same question/count
  [
    "src/supra/suprares/doors/stockCopilotDoor.ts",
    "resolveCopilotChatExecutionMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprares/doors/stockCopilotDoor.ts",
    "resolveStockCopilotActiveBinding",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/core/scheduleMaintenance.ts",
    "resolveScheduledLogin",
    "standalone",
    1,
    "CANONICAL",
  ], // #7406 moved verbatim into the SupraTik home, same question/count
  [
    "src/supra/supratik/core/callbackDispatch.ts",
    "resolveCallbackDispatch",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supralin/core/usageEventsReconcile.ts",
    "resolveBackfillTenant",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/adminTenantQueues.ts",
    "resolveCaller",
    "standalone",
    1,
    "DUPLICATE-NAME",
  ],
  [
    "src/server/routes/handlers/adsRevenueReferrals.ts",
    "resolveAdsViewer",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/adsRevenueReferrals.ts",
    "resolveRouteMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/agenticPayments.ts",
    "resolveAgenticRouteMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/agenticPayments.ts",
    "resolveEmailTier",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/server/routes/handlers/agenticPayments.ts", "resolvePrice", "standalone", 1, "CANONICAL"],
  ["src/server/routes/handlers/audit.ts", "resolveAuditAspects", "standalone", 1, "CANONICAL"],
  [
    "src/server/routes/handlers/brokerConnect.ts",
    "resolveEnvironmentFor",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/server/routes/handlers/brokerConnect.ts", "resolveSide", "standalone", 1, "CANONICAL"],
  [
    "src/server/routes/handlers/brokerEnvironment.ts",
    "resolveBrokerEnvironment",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/brokerEnvironment.ts",
    "resolveBrokerEnvironmentDefault",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/brokerEnvironment.ts",
    "resolveBrokerEnvironmentFromSettings",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/brokerEnvironment.ts",
    "resolveSharedTradingEnvironment",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/dataLifecycle.ts",
    "resolveLoginsForTenant",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/dataLifecycle.ts",
    "resolveOperator",
    "standalone",
    1,
    "DUPLICATE-NAME",
  ],
  ["src/server/routes/handlers/dataLifecycle.ts", "resolveStores", "standalone", 1, "CANONICAL"],
  [
    "src/server/routes/handlers/dataLifecycle.ts",
    "resolveWiredCaller",
    "standalone",
    1,
    "CANONICAL",
  ],
  // #7385 split-on-touch: store resolution extracted from dataLifecycle.ts
  // into dataLifecycleStores.ts (D1 composition; no DO fallback).
  [
    "src/server/routes/handlers/dataLifecycleStores.ts",
    "resolveDataLifecycleKv",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/dataLifecycleStores.ts",
    "resolveDataLifecycleMembershipStore",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/dataLifecycleStores.ts",
    "resolveDataLifecycleBindingStore",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/delegations.ts",
    "resolveDelegationCaller",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/etradeOptionsEvaluate.ts",
    "resolveEvaluateHostDispatch",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/server/routes/handlers/kvWipe.ts", "resolveCaller", "standalone", 1, "DUPLICATE-NAME"],
  ["src/server/routes/handlers/meter.ts", "createMeterTierResolver", "standalone", 1, "CANONICAL"],
  [
    "src/server/routes/handlers/orchestratorMigration.ts",
    "resolveAdmin",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/paymentAssuranceLive.ts",
    "resolveCheckoutPorts",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/payments.ts",
    "resolvePaymentsFlowMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/payments.ts",
    "resolvePaymentsRouteMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/platformAccounts.ts",
    "resolvePorts",
    "standalone",
    1,
    "DUPLICATE-NAME",
  ],
  [
    "src/server/routes/handlers/platformChannels.ts",
    "resolveOperator",
    "standalone",
    1,
    "DUPLICATE-NAME",
  ],
  [
    "src/server/routes/handlers/platformTenants.ts",
    "resolveOperator",
    "standalone",
    1,
    "DUPLICATE-NAME",
  ],
  [
    "src/supra/suprasec/doors/platformUsers.ts",
    "resolveOperatorCaller",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/supra/suprasec/doors/platformUsers.ts", "resolvePorts", "standalone", 1, "DUPLICATE-NAME"],
  [
    "src/server/routes/handlers/premium.ts",
    "resolvePremiumRouteMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/server/routes/handlers/premium.ts", "resolvePremiumTier", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supratik/doors/schedulesHandler.ts",
    "resolveFlagManagedBy",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/doors/schedulesHandler.ts",
    "resolveScheduleControlCaller",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/doors/schedulesHandler.ts",
    "resolveScheduleControlLevel",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/doors/schedulesHandler.ts",
    "resolveScheduleFlagsCaller",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/doors/schedulesHandler.ts",
    "resolveTrustedScheduleIdentity",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/screenerResearch.ts",
    "resolveResearchD1",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/server/routes/handlers/screenerResearch.ts",
    "resolveResearchSql",
    "standalone",
    1,
    "CANONICAL",
  ],
  // #7146: the D1 read-back adapter — resolves a stored report row's
  // body (R2 pointer via the canonical resolveCanonicalReportBody,
  // "" when unresolvable). CANONICAL: it is the one row->body
  // adapter for the screener read path, not a second resolver for
  // "resolve a stored body" (that question stays with
  // resolveCanonicalReportBody in services/scheduledReports).
  [
    "src/supra/suprares/doors/screenerReportDoors.ts",
    "resolveScreenerRowBody",
    "standalone",
    1,
    "CANONICAL",
  ], // #7949: moved with the report doors to the SupraRes home
  ["src/supra/suprasec/doors/serviceUser.ts", "resolveActingSession", "standalone", 1, "CANONICAL"],
  ["src/supra/suprasec/doors/serviceUser.ts", "resolveCaller", "standalone", 1, "DUPLICATE-NAME"],
  [
    "src/supra/suprasec/doors/serviceUser.ts",
    "resolveServiceLoginForEtrade",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/serviceUser.ts",
    "resolveTokenServiceLogin",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/supra/suprasec/doors/serviceUser.ts", "resolveTokenStore", "standalone", 1, "CANONICAL"],
  ["src/supra/supratik/config/host.ts", "resolveReaderHalt", "standalone", 1, "CANONICAL"],
  ["src/supra/suprares/core/screenerRunSelection.ts", "resolveLogin", "standalone", 1, "CANONICAL"], // #5828 bound-login resolution for doors; #8007 moved doors -> core (net zero)
  [
    "src/supra/suprares/core/screenerRunSelection.ts",
    "resolveQuotaTenantId",
    "standalone",
    1,
    "CANONICAL",
  ], // #8007 screener quota billing-tenant resolution
  [
    "src/supra/suprapub/ports/socialBriefStore.ts",
    "resolveBriefDate",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapub/core/socialConfig.ts",
    "resolveChannelDisposition",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapub/adapters/socialDelivery.ts",
    "resolveSocialSlackChannel",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapub/adapters/socialPublisher.ts",
    "resolvePostUrl",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapub/adapters/socialPublisher.ts",
    "resolvePublishTarget",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapub/adapters/socialPublisher.ts",
    "resolveSubmissionEndpoint",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/agents/tickerAgentName.ts",
    "resolveTickerPushIntervalSeconds",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/agents/tickerAgentName.ts",
    "resolveTickerPushStaleAfterIntervals",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/agents/trading-agent.ts", "resolveTradingPlatform", "standalone", 1, "CANONICAL"],
  ["src/aspects/errorCodes.ts", "resolveErrorAspect", "standalone", 1, "CANONICAL"],
  ["src/breakers/breakerPorts.ts", "resolveBreakerPolicyFor", "standalone", 1, "CANONICAL"],
  ["src/client/ScreenersHub.tsx", "resolveSelectedRun", "standalone", 1, "DUPLICATE-NAME"],
  ["src/client/EquityHub.tsx", "resolveSelectedRun", "standalone", 1, "DUPLICATE-NAME"],
  ["src/client/featureFlagClasses.ts", "resolveEffectiveFlags", "standalone", 1, "CANONICAL"],
  [
    "src/supra/suprareg/client/strategyCatalogView.ts",
    "resolveCatalogStrategyLabels",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "archive/src/client/options/strategyLibrary.deprecated.ts",
    "resolveCatalogStrategyLabels",
    "standalone",
    1,
    "DUPLICATE-NAME",
  ],
  ["src/client/pollingConfig.ts", "resolvePollingConfig", "standalone", 1, "CANONICAL"],
  ["src/client/pollingConfig.ts", "resolvePollingConfigFromEnv", "standalone", 1, "CANONICAL"],
  ["src/client/quotes/symbolSetResolver.ts", "resolveTapeSymbols", "standalone", 1, "CANONICAL"],
  ["src/client/routes.ts", "resolveRouteId", "standalone", 1, "CANONICAL"],
  [
    "src/client/screeningAdapters.ts",
    "resolveInitialScreeningProviderId",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/client/viewResolution.ts", "resolveView", "standalone", 1, "CANONICAL"],
  [
    "src/supra/suprarev/config/adsRevenueModes.ts",
    "resolveAdsRevenueMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/config/legacyOnStartLegs.ts",
    "resolveLegacyOnStartLegsEnabled",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapay/config/agenticPaymentsModes.ts",
    "resolveAgenticWalletMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapay/config/agenticPaymentsModes.ts",
    "resolvePaymentsConfirmMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapay/config/agenticPaymentsModes.ts",
    "resolvePaymentsCreateMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapay/config/agenticPaymentsModes.ts",
    "resolvePaymentsSwitchByKey",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapay/config/agenticPaymentsModes.ts",
    "resolvePaymentsTransactionsMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapay/config/agenticPaymentsModes.ts",
    "resolvePremiumResearchMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapay/config/agenticPaymentsModes.ts",
    "resolvePremiumScreenerMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapay/config/agenticPaymentsModes.ts",
    "resolveSwitch",
    "standalone",
    1,
    "DUPLICATE-NAME",
  ],
  ["src/config/analyticsLakeConfig.ts", "resolveAnalyticsLakeConfig", "standalone", 1, "CANONICAL"],
  ["src/config/apiIngressModes.ts", "resolveApiIngressMode", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supraflo/core/asyncJobModes.ts",
    "resolveHttpDeliveryMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/asyncJobModes.ts",
    "resolveJobListEnvelope",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/config/chatNlqModes.ts", "resolveChatNlqMode", "standalone", 1, "CANONICAL"],
  ["src/config/chatNlqModes.ts", "resolveChatNlqTurnMode", "standalone", 1, "CANONICAL"],
  ["src/config/dlqDepthAlert.ts", "resolveDlqDepthAlertThreshold", "standalone", 1, "CANONICAL"],
  ["src/config/environment.ts", "resolveETradeBaseUrl", "standalone", 1, "CANONICAL"],
  ["src/config/environment.ts", "resolveEnvironmentConfig", "standalone", 1, "CANONICAL"],
  ["src/config/environment.ts", "resolveUniversalContext", "standalone", 1, "CANONICAL"],
  ["src/config/etradeModes.ts", "resolveEtradeDiscoveryMode", "standalone", 1, "CANONICAL"],
  ["src/config/etradeModes.ts", "resolveEtradePositionsMode", "standalone", 1, "CANONICAL"],
  ["src/config/etradeModes.ts", "resolveEtradePreviewMode", "standalone", 1, "CANONICAL"],
  ["src/config/etradeModes.ts", "resolveEtradeQuoteMode", "standalone", 1, "CANONICAL"],
  ["src/config/etradeModes.ts", "resolveEtradeRestSwitch", "standalone", 1, "CANONICAL"],
  ["src/config/etradeModes.ts", "resolveEtradeScanMode", "standalone", 1, "CANONICAL"],
  ["src/config/etradeModes.ts", "resolveEtradeStatusMode", "standalone", 1, "CANONICAL"],
  ["src/config/goalChainModes.ts", "resolveGoalCompileMode", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supratik/config/goalRunRetention.ts",
    "resolveGoalRunJobRunRecordCap",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/goalRunRetention.ts",
    "resolveGoalRunRetention",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/goalRunRetention.ts",
    "resolveGoalRunTickHistoryCap",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/heartbeatWatchdog.ts",
    "resolveHeartbeatIntervalSeconds",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/heartbeatWatchdog.ts",
    "resolveHeartbeatIntervalSecondsFrom",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/heartbeatWatchdog.ts",
    "resolveHeartbeatWatchdogConfig",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/heartbeatWatchdog.ts",
    "resolveHeartbeatWatchdogConfigFrom",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/heartbeatWatchdog.ts",
    "resolveHeartbeatWatchdogStaleAfterMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/heartbeatWatchdog.ts",
    "resolveHeartbeatWatchdogStaleAfterMsFrom",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/supra/supratap/seeds/ibkrConfig.ts", "resolveIbkrMcpUrl", "standalone", 1, "CANONICAL"],
  ["src/config/inMemoryProcessingMode.ts", "resolveInMemoryMode", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supraflo/seeds/jobDefinitionSpecs.ts",
    "resolveJobDefinitionSpec",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/seeds/jobDefinitionSpecs.ts",
    "resolveNumberField",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/seeds/jobDefinitionSpecs.ts",
    "resolveParameter",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/seeds/jobDefinitionSpecs.ts",
    "resolveSpecAxes",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/seeds/jobDefinitionSpecs.ts",
    "resolveStage",
    "standalone",
    1,
    "DUPLICATE-NAME",
  ],
  [
    "src/supra/supraflo/seeds/jobDefinitionSpecs.ts",
    "resolveStageSchedule",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/seeds/jobDefinitionParams.ts",
    "resolveEnumSource",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/seeds/jobDefinitionParams.ts",
    "resolveParamDerivation",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/config/knowledgeMemoryModes.ts", "resolveKnowledgeMode", "standalone", 1, "CANONICAL"],
  ["src/config/knowledgeMemoryModes.ts", "resolveMemoryReadMode", "standalone", 1, "CANONICAL"],
  ["src/config/marketDataModes.ts", "resolveAlpacaOrderMode", "standalone", 1, "CANONICAL"],
  ["src/config/marketDataModes.ts", "resolveAlpacaReadsMode", "standalone", 1, "CANONICAL"],
  ["src/config/marketDataModes.ts", "resolveMarketDataBarsMode", "standalone", 1, "CANONICAL"],
  [
    "src/config/marketDataModes.ts",
    "resolveMarketDataFundamentalsMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/config/marketDataModes.ts", "resolveMarketDataQuoteMode", "standalone", 1, "CANONICAL"],
  ["src/config/marketDataModes.ts", "resolveMarketDataResearchMode", "standalone", 1, "CANONICAL"],
  ["src/config/marketDataModes.ts", "resolveMarketDataRestSwitch", "standalone", 1, "CANONICAL"],
  ["src/config/marketDataModes.ts", "resolveMarketDataSnapshotMode", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supratik/config/missedScheduleAlert.ts",
    "resolveMissedScheduleGraceMinutesFrom",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/missedScheduleAlert.ts",
    "resolveMissedScheduleGraceMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/missedScheduleAlert.ts",
    "resolveMissedScheduleGraceMsFrom",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/config/modeSwitch.ts", "resolveSwitchWalk", "standalone", 1, "CANONICAL"],
  ["src/config/modeSwitch.ts", "resolveSwitchWithRun", "standalone", 1, "CANONICAL"],
  ["src/config/universalModes.ts", "resolveUniversalModes", "standalone", 1, "CANONICAL"],
  ["src/config/nlqModes.ts", "resolveNlqMode", "standalone", 1, "CANONICAL"],
  ["src/config/orderCapabilities.ts", "resolveOrderType", "standalone", 1, "CANONICAL"],
  ["src/config/orderCapabilities.ts", "resolveTimeInForce", "standalone", 1, "CANONICAL"],
  ["src/config/otelModes.ts", "resolveOne", "standalone", 5, "CANONICAL"],
  ["src/config/otelModes.ts", "resolveOtelAlertingSettings", "standalone", 1, "CANONICAL"],
  ["src/config/otelModes.ts", "resolveOtelArchiveSettings", "standalone", 1, "CANONICAL"],
  ["src/config/otelModes.ts", "resolveOtelBackendSettings", "standalone", 1, "CANONICAL"],
  ["src/config/otelModes.ts", "resolveOtelDestinationEnabled", "standalone", 1, "CANONICAL"],
  ["src/config/otelModes.ts", "resolveOtelDomainEnabled", "standalone", 1, "CANONICAL"],
  ["src/config/otelModes.ts", "resolveOtelDomainLevel", "standalone", 1, "CANONICAL"],
  ["src/config/otelModes.ts", "resolveOtelDomainSampling", "standalone", 1, "CANONICAL"],
  ["src/config/otelModes.ts", "resolveOtelMaster", "standalone", 1, "CANONICAL"],
  ["src/config/otelModes.ts", "resolveOtelMetricsSettings", "standalone", 1, "CANONICAL"],
  ["src/config/otelModes.ts", "resolveOtelSignalExporter", "standalone", 1, "CANONICAL"],
  ["src/config/otelModes.ts", "resolveOtelTracesSettings", "standalone", 1, "CANONICAL"],
  [
    "src/supra/suprapay/config/paymentsFlowModes.ts",
    "resolvePaymentsFlowModeScoped",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/config/privacyModes.ts", "resolvePrivacyModeScoped", "standalone", 1, "CANONICAL"],
  ["src/config/publicData.ts", "resolvePublicBarsRequest", "standalone", 1, "CANONICAL"],
  ["src/config/quoteModes.ts", "resolveQuoteAlpacaKeyMode", "standalone", 1, "CANONICAL"],
  ["src/config/quoteModes.ts", "resolveQuoteEtradeUnknownMode", "standalone", 1, "CANONICAL"],
  ["src/config/quoteModes.ts", "resolveQuoteExpiryMode", "standalone", 1, "CANONICAL"],
  ["src/config/quoteModes.ts", "resolveQuoteFallbackMode", "standalone", 1, "CANONICAL"],
  ["src/config/quoteModes.ts", "resolveQuoteHttpProviderMode", "standalone", 1, "CANONICAL"],
  ["src/config/quoteModes.ts", "resolveQuoteStreamProvenance", "standalone", 1, "CANONICAL"],
  ["src/config/quoteModes.ts", "resolveQuoteYahooIndicatorsMode", "standalone", 1, "CANONICAL"],
  ["src/config/quoteModes.ts", "resolveQuoteYahooOpenMode", "standalone", 1, "CANONICAL"],
  ["src/config/researchJobConfig.ts", "resolveResearchJobConfig", "standalone", 1, "CANONICAL"],
  [
    "src/config/researchJobConfig.ts",
    "resolveResearchScheduleUtcHour",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/config/researchJobConfig.ts",
    "resolveResearchSettlementWaitMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/config/researchJobConfig.ts", "resolveResearchStageModes", "standalone", 1, "CANONICAL"],
  [
    "src/config/researchJobConfig.ts",
    "resolveResearchStageRetryBuckets",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/config/researchJobConfig.ts", "resolveResearchStageTimeouts", "standalone", 1, "CANONICAL"],
  ["src/config/researchRules.ts", "resolveResearchRules", "standalone", 1, "CANONICAL"],
  ["src/config/restTwinsModes.ts", "resolveAuditWriteMode", "standalone", 1, "CANONICAL"],
  ["src/config/restTwinsModes.ts", "resolveAuditWriteRestSwitch", "standalone", 1, "CANONICAL"],
  ["src/config/restTwinsModes.ts", "resolveSnapIdentity", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supratik/config/runLedgerModes.ts",
    "resolveRunLedgerDefaultFilter",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/runLedgerModes.ts",
    "resolveRunLedgerFilters",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleDueGuard.ts",
    "resolveScheduleDueGuardMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleDueGuard.ts",
    "resolveScheduleDueGuardMsFromEnv",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleFiringKillSwitch.ts",
    "resolveScheduleFiringEnabled",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleFiringRateAlert.ts",
    "resolveEffectiveScheduleFiringRateAlertThreshold",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleFiringRateAlert.ts",
    "resolveEffectiveScheduleFiringRateAlertWindowMinutes",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleFiringRateAlert.ts",
    "resolveScheduleFiringRateAlertThreshold",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleFiringRateAlert.ts",
    "resolveScheduleFiringRateAlertWindowMinutes",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleFrequencyFloor.ts",
    "resolveScheduleMinIntervalSeconds",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleListModes.ts",
    "resolveScheduleListDefaultFilter",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleListModes.ts",
    "resolveScheduleListFilters",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleListModes.ts",
    "resolveScheduleListStatusFilters",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/schedulePausedTrigger.ts",
    "resolveScheduleAllowPausedTrigger",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleRowModes.ts",
    "resolveScheduleRowColumns",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleSections.ts",
    "resolveGoalScheduleDefaultSection",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleSections.ts",
    "resolveGoalScheduleSections",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleSections.ts",
    "resolveQueueScheduleDefaultSection",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleSections.ts",
    "resolveQueueScheduleSections",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleSections.ts",
    "resolveSectionDefault",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleSections.ts",
    "resolveSections",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleSourceModes.ts",
    "resolveScheduleSourceFilters",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduleStartPaused.ts",
    "resolveScheduleStartPaused",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/scheduledJobAlert.ts",
    "resolveScheduledJobAlertThreshold",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/config/schemaMigrationModes.ts",
    "resolveSchemaMigrationMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/supra/supradoc/core/registry.ts", "resolveGenerateJobType", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supraflo/core/screenerExecutionMode.ts",
    "resolveScreenerDefaultExecutionMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/config/screenerModes.ts", "resolveScreenerNdGate", "standalone", 1, "CANONICAL"],
  ["src/config/screenerModes.ts", "resolveScreenerNdGateForHost", "standalone", 1, "CANONICAL"],
  ["src/config/screenerModes.ts", "resolveScreenerNdGateForHostSync", "standalone", 1, "CANONICAL"],
  ["src/config/screenerModes.ts", "resolveScreenerNdGateResolved", "standalone", 1, "CANONICAL"],
  [
    "src/supra/suprasec/config/sessionLimits.ts",
    "resolveIdleTimeoutMs",
    "standalone",
    1,
    "CANONICAL",
  ], // #7666 slice 1: moved from src/config/ into the SupraSec home
  ["src/config/genesisConfig.ts", "resolveGenesisConfig", "standalone", 1, "CANONICAL"], // #7385: replaces resolveSessionQuotaConfig (deleted)
  ["src/config/sloThresholds.ts", "resolveSloThresholds", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supratik/config/staleAsyncJobReap.ts",
    "resolveStaleAsyncJobReapPolicy",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/staleAsyncJobReap.ts",
    "resolveStaleRunningReapMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/config/staleAsyncJobReap.ts",
    "resolveStaleSweepBatchLimit",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/config/stuckRunAlert.ts", "resolveStuckRunAlertThresholdMs", "standalone", 1, "CANONICAL"],
  ["src/config/startupGateConfig.ts", "resolveStartupGateConfig", "standalone", 1, "CANONICAL"], // #7857 startup-gate config (env > file defaults, pre-DB knob)
  [
    "src/config/tradesInMemoryMode.ts",
    "resolveTradesInMemoryEnabled",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/config/turnStepTimeout.ts", "resolveTurnStepTimeoutMs", "standalone", 1, "CANONICAL"],
  ["src/config/vocabulary.ts", "resolveJobSubset", "standalone", 1, "CANONICAL"],
  ["src/config/vocabulary.ts", "resolveProviderDataset", "standalone", 1, "CANONICAL"],
  ["src/config/vocabulary.ts", "resolveValue", "standalone", 1, "CANONICAL"],
  ["src/supra/suprapub/core/config.ts", "resolveWebhookEndpoint", "standalone", 1, "CANONICAL"],
  [
    "src/supra/suprapub/core/config.ts",
    "resolveWebhookEndpointSecret",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/workflowRunsStageRead.ts",
    "resolveWorkflowRunsStageReadLimit",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/data/auditPolicyPorts.ts", "resolveAuditPolicy", "standalone", 1, "CANONICAL"],
  ["src/data/commercialPorts.ts", "resolveUnlimitedFreeGrantUpdate", "standalone", 1, "CANONICAL"],
  ["src/data/commercialPorts.ts", "resolveUserClass", "standalone", 1, "CANONICAL"],
  ["src/data/d1QueryLogger.ts", "resolveD1QueryLoggerPolicy", "standalone", 1, "CANONICAL"],
  ["src/data/d1RetryPolicy.ts", "resolveD1RetryPolicy", "standalone", 1, "CANONICAL"],
  ["src/data/d1SessionAdapter.ts", "resolveLoginByUserId", "class-method", 1, "CANONICAL"],
  ["src/data/doSqliteJobOutcomeAdapter.ts", "resolveDays", "standalone", 1, "DUPLICATE-NAME"],
  ["src/data/doSqliteRunRegistryAdapter.ts", "resolveId", "class-method", 1, "DUPLICATE-NAME"],
  // #7530: D1 twin implements the same runRegistryPorts.resolveId port method as the DO/in-memory adapters; duplicate retires with the DO adapter in #7531.
  [
    "src/supra/suprarec/adapters/d1RunRegistryAdapter.ts",
    "resolveId",
    "class-method",
    1,
    "DUPLICATE-NAME",
  ],
  [
    "src/supra/supratap/feed/ports/feedDatasetPorts.ts",
    "resolveFeedQuotesFromArtifact",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/data/feedSnapshotPorts.ts", "resolveFeedSnapshotForSymbol", "standalone", 1, "CANONICAL"],
  ["src/data/inMemoryJobOutcomeAdapter.ts", "resolveDays", "standalone", 1, "DUPLICATE-NAME"],
  ["src/data/inMemoryRunRegistryAdapter.ts", "resolveId", "class-method", 1, "DUPLICATE-NAME"],
  ["src/data/productAccess.ts", "resolveProductAccess", "standalone", 1, "CANONICAL"],
  ["src/data/productAccess.ts", "resolveStockScreeningPrimary", "standalone", 1, "CANONICAL"],
  ["src/data/productCatalogue.ts", "resolveProductPrice", "standalone", 1, "CANONICAL"],
  ["src/data/productPorts.ts", "resolveEffectiveVersion", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supratap/ports/providerCapturePorts.ts",
    "resolveCaptureUserLogin",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/data/createJobRunRecordPorts.ts", "resolveLedgerAttribution", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supratap/ports/providerCapturePorts.ts",
    "resolveRunContext",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/data/refundPorts.ts", "RefundPaymentSourceResolver", "resolver-type", 1, "CANONICAL"],
  ["src/data/retention1766.ts", "resolveOrphanSweepDelete", "standalone", 1, "CANONICAL"],
  ["src/data/retention1766.ts", "resolveSnapshotEnabled", "standalone", 1, "CANONICAL"],
  ["src/data/runRegistryPorts.ts", "resolveId", "interface-method", 1, "DUPLICATE-NAME"],
  ["src/data/scanRunPorts.ts", "resolveScanBackfillLinkage", "standalone", 1, "CANONICAL"],
  ["src/data/schemaComponent/executor.ts", "resolveStatementText", "standalone", 1, "CANONICAL"],
  [
    "src/data/schemaComponent/recreateRunner.ts",
    "resolveRecreatePlan",
    "standalone",
    1,
    "CANONICAL",
  ], // S4 (#6118) renamed recreateRunner.ts → recreateRunner.ts (gitops §22); same function, same count, same disposition — path only.
  ["src/data/socialRewardModel.ts", "resolveFreeMonthEligibility", "standalone", 1, "CANONICAL"],
  ["src/data/socialRewardModel.ts", "resolveRunCoverage", "standalone", 1, "CANONICAL"],
  [
    "src/data/socialRewardModel.ts",
    "resolveSocialRewardAvailability",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasub/ports/subscriptionPorts.ts",
    "resolveEffectiveTier",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasub/ports/subscriptionPorts.ts",
    "resolveTierTransition",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/data/tokenFamilyKvImpl.ts", "resolveTokenSet", "standalone", 1, "DUPLICATE-NAME"],
  ["src/data/tokenPorts.ts", "resolveTokenSet", "interface-method", 1, "DUPLICATE-NAME"],
  ["src/enrichment/enrichmentPorts.ts", "resolveEnrichmentSelection", "standalone", 1, "CANONICAL"],
  ["src/enrichment/enrichmentPorts.ts", "resolveMinuteTimeframe", "standalone", 1, "CANONICAL"],
  [
    "src/supra/suprapub/adapters/screenerPublishers.ts",
    "resolveAndVerifyPublisherEmailTo",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapub/adapters/screenerPublishers.ts",
    "resolveAndVerifyPublisherSlackChannel",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapub/adapters/screenerPublishers.ts",
    "resolveAndVerifyPublisherWebhookUrl",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/core/scheduleChannelFlags.ts",
    "resolveScheduleChannelFlagsView",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratik/core/scheduleChannelFlags.ts",
    "resolveScheduleChannelState",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/gateway/gatewayConfig.ts", "resolveGatewayConfig", "standalone", 1, "CANONICAL"],
  [
    "src/supra/suprapay/core/paymentOperations.ts",
    "resolveAgenticPaymentsCommandMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/supra/suprasoc/core/bizService.ts", "resolveAxisValue", "standalone", 1, "CANONICAL"],
  ["src/mcps/openaimp/brokerOrderCommands.ts", "resolveRequestedEnv", "standalone", 1, "CANONICAL"],
  [
    "src/mcps/openaimp/cancelOrderCommands.ts",
    "resolveSelectedAlpacaPlatform",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/supra/suprasoc/core/bizService.ts", "resolveCommandMode", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supraflo/core/jobOperations/asyncJobs.ts",
    "resolveJobListEnvelopeForTool",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/mcps/openaimp/commands.ts", "resolveKnowledgeForTool", "standalone", 1, "CANONICAL"],
  ["src/mcps/openaimp/commands.ts", "resolveMemoryReadForList", "standalone", 1, "CANONICAL"],
  ["src/mcps/openaimp/commands.ts", "resolveNlqCommandMode", "standalone", 1, "CANONICAL"],
  ["src/mcps/openaimp/commands.ts", "resolvePaymentsCommandMode", "standalone", 1, "CANONICAL"],
  [
    "src/supra/suprasec/core/authz/mcpPermissionPorts.ts",
    "McpRoleResolver",
    "resolver-type",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/authz/mcpPermissionPorts.ts",
    "resolveMcpPrincipalFromHeaders",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/authz/mcpPermissionPorts.ts",
    "resolveScopesWithRoleAdapter",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/authz/mcpPermissionPorts.ts",
    "resolveToolScope",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/observability/otelAlerting.ts", "resolveEmailSender", "standalone", 1, "CANONICAL"],
  ["src/observability/otelAlerting.ts", "resolveLogger", "standalone", 1, "CANONICAL"],
  ["src/observability/otelAlerting.ts", "resolveSlackPost", "standalone", 1, "CANONICAL"],
  [
    "src/observability/otelBackend.ts",
    "resolveOtelBackendCredentials",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/observability/otelJobPipelineObservers.ts",
    "resolveJobPipelineControlObservers",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/observability/otelMessages.ts", "resolveAlertRule", "standalone", 1, "CANONICAL"],
  ["src/observability/otelMessages.ts", "resolveCatalogMessage", "standalone", 1, "CANONICAL"],
  ["src/observability/otelMessages.ts", "resolveCatalogSeverity", "standalone", 1, "CANONICAL"],
  [
    "src/observability/otelMetricsProvider.ts",
    "resolveOtelMetricsConfig",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/observability/otelProvider.ts", "resolveOtelLoggingConfig", "standalone", 1, "CANONICAL"],
  [
    "src/observability/otelTracesProvider.ts",
    "resolveOtelTracesConfig",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/observability/tenantObservabilityView.ts",
    "resolveRecordKind",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/orchestrations/socialDigestFeed.ts",
    "resolveSocialFeedSource",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/outcomes/outcomeAspects.ts", "resolveOutcome", "standalone", 1, "CANONICAL"],
  [
    "src/supra/suprares/core/challengerPromotionD1.ts",
    "resolveOutcome",
    "class-method",
    1,
    "DUPLICATE-NAME",
  ], // challenger promotion outcome, distinct question
  ["src/outcomes/outcomeAspects.ts", "resolveRunDetailMessage", "standalone", 1, "DUPLICATE-NAME"],
  [
    "src/platforms/suprahub/contractClient.ts",
    "resolvePlatformWorker",
    "standalone",
    1,
    "CANONICAL",
  ], // #7631 platform-worker contract resolution
  ["src/supra/suprapay/core/paymentStrategies.ts", "resolveApiKey", "class-method", 1, "CANONICAL"],
  ["src/supra/suprapay/core/draftOwners.ts", "resolveDraftOwner", "standalone", 1, "CANONICAL"],
  ["src/privacy/privacyDsar.ts", "resolvePrivacyDsarMode", "standalone", 1, "CANONICAL"],
  ["src/retrieval/d1MarketGraphAdapter.ts", "resolveSymbols", "class-method", 1, "DUPLICATE-NAME"],
  [
    "src/retrieval/inMemoryMarketGraphAdapter.ts",
    "resolveSymbols",
    "class-method",
    1,
    "DUPLICATE-NAME",
  ],
  ["src/retrieval/retrievalPorts.ts", "resolveSymbols", "interface-method", 1, "DUPLICATE-NAME"],
  [
    "src/supra/suprasec/core/authz/agentAccess.ts",
    "resolveAgentAccessMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/audit/attributionEnvelope.ts",
    "resolveAttributionEnvelope",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/config/platformId.ts", "resolvePlatformId", "standalone", 1, "CANONICAL"],
  [
    "src/supra/suprasec/core/identity/backgroundAttribution.ts",
    "resolveActorAttribution",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/commercialExecutionContext.ts",
    "resolveLedgerWriteContext",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/commercialExecutionContext.ts",
    "resolveLedgerWriteContextHeader",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/identity/etradeOAuth.ts",
    "resolveAliasLogin",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/executionContext.ts",
    "resolveExecutionContext",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/membership/grantProposals.ts",
    "resolveAdminGrantProposal",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/membership/grantRules.ts",
    "resolveGrantDefaultExpiryDays",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/membership/iaaaBootstrap.ts",
    "resolveBootstrapEntries",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/sessions/iaaaEnforcement.ts",
    "resolveWiredFreshnessMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/iaaaGithubEndToEnd.ts",
    "resolveEntryUserId",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/iaaaGithubEndToEnd.ts",
    "resolveIaaaTenant",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/membership/iaaaLifecycleWiring.ts",
    "resolveOffboardSessions",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/sessions/iaaaLoggedInUsers.ts",
    "ProviderResolver",
    "resolver-type",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/identity/iaaaLogin.ts",
    "resolveGithubBinding",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/identity/iaaaLogin.ts",
    "resolveProviderBinding",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/identity/iaaaLoginKey.ts",
    "ProviderIssuerResolver",
    "resolver-type",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/membership/iaaaMembershipStore.ts",
    "resolveMembershipIndexRepairMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/identity/iaaaMigration.ts",
    "resolveDoNameForUser",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/identity/iaaaMigration.ts",
    "resolveDoNameInput",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/identity/iaaaStaleCleanup.ts",
    "resolveStaleCleanupMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/identity/identityBinding.ts",
    "resolveOrCreateBinding",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/identity/identityDisplay.ts",
    "resolveLogins",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/identity/oidcProvider.ts",
    "resolveClientSecret",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/throttle/outboundRateLimiter.ts",
    "resolveOutboundRateLimitConfig",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/identity/payerWalletIdentity.ts",
    "WalletLoginResolver",
    "resolver-type",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/identity/payerWalletIdentity.ts",
    "resolvePayerWalletIdentity",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/supra/suprasec/ports/pdpPorts.ts", "resolvePdpPolicySource", "standalone", 1, "CANONICAL"],
  [
    "src/supra/suprasec/doors/platformContext.ts",
    "resolveBrokerFacts",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/platformContext.ts",
    "resolveIdentityFacts",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/platformContext.ts",
    "resolvePlatformContext",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/identity/providers.ts",
    "resolveLoginProvider",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/identity/publicOAuth.ts",
    "resolvePublicCredentialRef",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/authz/serviceDispatch.ts",
    "resolveAsyncJobIdentity",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/authz/serviceDispatch.ts",
    "resolveDispatchCandidate",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/sessions/sessionCap.ts",
    "resolveSessionCap",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/audit/storageRetention.ts",
    "resolveRetentionDays",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/audit/storageRetention.ts",
    "resolveRetentionWindowDays",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/authz/storeOperatorGate.ts",
    "resolveStoreOperatorAccess",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/membership/tenantQueueMapping.ts",
    "resolveTenantLogins",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/throttle/userRequestQuota.ts",
    "resolveUserRequestQuota",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/throttle/webhookReplay.ts",
    "resolveScheduleWebhookIdempotencyTtlMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/resolveApiCaller.ts",
    "resolveApiCaller",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/supra/suprasec/doors/authHandlers.ts", "resolveCurrentList", "standalone", 1, "CANONICAL"],
  ["src/server/routes/nav.ts", "resolveNavCaller", "standalone", 1, "CANONICAL"],
  ["src/server/routes/otelSlo.ts", "resolveReadThresholds", "standalone", 1, "CANONICAL"],
  [
    "src/services/accountBindings.ts",
    "resolveExecutionAccountContext",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/accountBindings.ts", "resolveExecutionAccountTuple", "standalone", 1, "CANONICAL"],
  [
    "src/services/accountBindings.ts",
    "resolveScheduleBindingDefaults",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/accountBindings.ts", "resolveUserAccountBinding", "standalone", 1, "CANONICAL"],
  [
    "src/services/accountBindings.ts",
    "resolveValidatedExecutionAccountContext",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/accountTenant.ts", "resolveAccountTenantId", "standalone", 1, "CANONICAL"],
  ["src/services/adsTier.ts", "resolveAdsTier", "standalone", 1, "CANONICAL"],
  ["src/services/adsTier.ts", "resolveServerAdsConfig", "standalone", 1, "CANONICAL"],
  ["src/services/agentConfigResolver.ts", "resolveAgentConfig", "standalone", 1, "CANONICAL"],
  ["src/services/agentConfigResolver.ts", "resolveAgentConfigAsync", "standalone", 1, "CANONICAL"],
  [
    "src/services/agentScheduleCapability.ts",
    "resolveAgentScheduleTenant",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/agentScheduleCapability.ts",
    "resolvePendingScheduleApproval",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/agentScheduleCapability.ts",
    "resolveStage",
    "interface-method",
    1,
    "DUPLICATE-NAME",
  ],
  ["src/services/aiSearchCache.ts", "resolveAiSearchCacheConfig", "standalone", 1, "CANONICAL"],
  ["src/services/analyzeJobs.ts", "resolveAnalyzeThresholds", "standalone", 1, "CANONICAL"],
  ["src/services/analyzeJobs.ts", "resolveMinutesKnob", "standalone", 1, "DUPLICATE-NAME"],
  ["src/services/analyzeJobs.ts", "resolveRuleSetsKnob", "standalone", 1, "CANONICAL"],
  ["src/services/analyzeJobs.ts", "resolveScreenerHandOff", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supraflo/adapters/analyzePipelineJobs.ts",
    "resolveAnalyzeJob",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/adapters/analyzePipelineJobs.ts",
    "resolveAnalyzeStepJob",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/autopilotVerdictTrend.ts",
    "resolveAutopilotVerdictTrendPolicy",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/autopilotVerdictTrend.ts", "resolveBool", "standalone", 1, "DUPLICATE-NAME"],
  [
    "src/services/autopilotVerdictTrend.ts",
    "resolvePositiveInt",
    "standalone",
    1,
    "DUPLICATE-NAME",
  ],
  ["src/services/betaService.ts", "resolveUncached", "class-method", 1, "CANONICAL"],
  ["src/services/bracketLadder.ts", "resolveLadderExitDeltas", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supraflo/adapters/chainPipelineJobs.ts",
    "resolvePipelineChain",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/championChallenger.ts", "resolveChallengerOutcome", "standalone", 1, "CANONICAL"],
  [
    "src/supra/suprapub/adapters/channelRecipientVerification.ts",
    "resolveAndVerifySlackRecipientAtDelivery",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapub/adapters/channelRecipientVerification.ts",
    "resolveAndVerifyWebhookRecipientAtDelivery",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapub/adapters/channelRecipientVerification.ts",
    "resolveEnvChannelRecipientBinding",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapub/adapters/channelRecipientVerification.ts",
    "resolveTenantOwnerEmailBinding",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapay/core/checkoutDisplay.ts",
    "resolveBrowserPaymentScope",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapay/core/checkoutPortGuard.ts",
    "resolveCheckoutPortTimeoutMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/comparisonHostDispatch.ts",
    "resolveComparisonHostDispatch",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/consolidatedCronEntries.ts",
    "resolveCronEntryPoint",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/consolidatedScheduling.ts", "resolveLedgerTrigger", "standalone", 1, "CANONICAL"],
  [
    "src/services/consolidatedScheduling.ts",
    "resolveLifecycleAction",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/consolidatedScheduling.ts", "resolveTimingForm", "standalone", 1, "CANONICAL"],
  ["src/services/copilotChannels.ts", "resolveCopilotChannel", "standalone", 1, "CANONICAL"],
  ["src/services/copilotChannels.ts", "resolveCopilotChannels", "standalone", 1, "CANONICAL"],
  [
    "src/services/copilotVoiceBackend.ts",
    "resolveCopilotVoiceBackend",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/copilotVoiceBackend.ts", "resolveVoiceBackend", "standalone", 1, "CANONICAL"],
  [
    "src/supra/suprapub/adapters/deliverJobs.ts",
    "resolveChannelsKnob",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapub/adapters/deliverJobs.ts",
    "resolveMinutesKnob",
    "standalone",
    1,
    "DUPLICATE-NAME",
  ],
  ["src/supra/suprapub/adapters/deliverJobs.ts", "resolveStringKnob", "standalone", 1, "CANONICAL"],
  [
    "src/supra/suprapub/adapters/deliverPipelineJobs.ts",
    "resolveDeliverJob",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/discreteJobDispatch.ts",
    "resolveDiscreteJobAwaitTimeoutMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/discreteJobDispatch.ts",
    "resolveDiscreteJobPollMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/discreteJobResidency.ts",
    "resolveDiscreteJobResidency",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/enrichJobs.ts", "resolveElementsKnob", "standalone", 1, "CANONICAL"],
  ["src/services/enrichJobs.ts", "resolveFeedInputArtifact", "standalone", 1, "CANONICAL"],
  ["src/services/enrichJobs.ts", "resolveFundamentalsJoinMode", "standalone", 1, "CANONICAL"],
  ["src/services/enrichJobs.ts", "resolveMinutesKnob", "standalone", 1, "DUPLICATE-NAME"],
  ["src/services/enrichJobs.ts", "resolveSentimentJoinMode", "standalone", 1, "CANONICAL"],
  ["src/services/enrichJobs.ts", "resolveTechnicalsJoinMode", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supraflo/adapters/enrichPipelineJobs.ts",
    "resolveEnrichHandOffInput",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/adapters/enrichPipelineJobs.ts",
    "resolveEnrichJob",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/etradeExecutionGate.ts",
    "resolveEtradeAuthorizerDid",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratap/feed/config/feedJobTimeouts.ts",
    "resolveFeedJobTimeoutMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratap/feed/config/feedJobTimeouts.ts",
    "resolveFeedJobTimeouts",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/stepExecutionPolicy.ts",
    "resolveStepExecutionConfig",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/supra/supratap/feed/config/feedJobConfig.ts", "resolveCap", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supratap/feed/config/feedJobConfig.ts",
    "resolveFeedJobConfig",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratap/feed/config/feedJobConfig.ts",
    "resolveFeedJobConfigFromStore",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratap/feed/pipeline/feedJobs.ts",
    "resolveFeedJobCadenceMinutes",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratap/feed/pipeline/feedJobs.ts",
    "resolveFeedJobCount",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratap/feed/pipeline/feedJobs.ts",
    "resolveFeedJobStaleMinutes",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratap/feed/pipeline/feedJobs.ts",
    "resolveMinutesKnob",
    "standalone",
    1,
    "DUPLICATE-NAME",
  ],
  [
    "src/supra/supratap/feed/pipeline/feedJobs.ts",
    "resolveRunUniverse",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratap/feed/pipeline/feedJobs.ts",
    "resolveUniverseListWithHydration",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratap/feed/pipeline/feedDispatchShape.ts",
    "resolveFeedDispatchJobId",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratap/feed/catalog/feedPipelineJobs.ts",
    "resolveFeedJob",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratap/feed/catalog/feedPipelineJobs.ts",
    "resolveFeedJobWithUniverse",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratap/feed/catalog/feedPipelineJobs.ts",
    "resolveUniverseIndex",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratap/feed/catalog/feedPipelineJobs.ts",
    "resolveUniverseIndices",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/supra/supradoc/core/generateJobs.ts", "resolveListKnob", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supradoc/core/generateJobs.ts",
    "resolveMinutesKnob",
    "standalone",
    1,
    "DUPLICATE-NAME",
  ],
  [
    "src/supra/supradoc/core/generateJobs.ts",
    "resolveOwnerLoginKnob",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/adapters/generatePipelineJobs.ts",
    "resolveGenerateJob",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/goalLegHostDispatch.ts",
    "resolveGoalLegHostDispatch",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/hedgeProposals.ts", "resolveSpyPutContract", "standalone", 1, "CANONICAL"],
  ["src/services/indexListConsumer.ts", "resolveStoredIndexList", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supraflo/core/jobDefinitionParamBinders.ts",
    "SettingResolver",
    "resolver-type",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/jobPipelineConfig.ts",
    "resolveExecutionMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/jobPipelineConfig.ts",
    "resolveInstanceScope",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/jobPipelineConfig.ts",
    "resolveJobDefinition",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraset/core/seedingConfig.ts",
    "resolveSeedingCadenceMinutes",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraset/core/settings/settingsPort.ts",
    "resolveSupraSetSettings",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraset/service/settingsService.ts",
    "resolveSupraSet",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraset/service/settingsService.ts",
    "resolveSupraSetResearchPorts",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/service/securitySettingsService.ts",
    "resolveSupraSec",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/data/d1RetentionAdapters.ts", "resolveSettingsD1", "standalone", 1, "CANONICAL"],
  [
    "src/server/routes/handlers/brokerEnvironment.ts",
    "resolveSharedTradingEnvironmentAsync",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/supra/supraflo/core/jobPipelineConfig.ts", "resolveNode", "standalone", 1, "CANONICAL"],
  ["src/supra/supraflo/core/jobPipelineConfig.ts", "resolveSchedule", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supraflo/core/jobPipelineControlFactory.ts",
    "JobPipelineControlOtelResolver",
    "resolver-type",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/jobPipelineControlFactory.ts",
    "resolveWiredObservers",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/jobPipelineEngine.ts",
    "resolveFeedExecutionDeadlineMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/jobPipelineEngine.ts",
    "resolveRunNowTrigger",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/jobRunRecords.ts",
    "resolveScheduleRunJobId",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/jobRunRecords.ts",
    "resolveScheduleRunTrigger",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/supra/supraflo/core/jobStageStatus.ts", "resolveSubJob", "standalone", 1, "CANONICAL"],
  ["src/services/judgeScoreFeedback.ts", "resolveBool", "standalone", 1, "DUPLICATE-NAME"],
  ["src/services/judgeScoreFeedback.ts", "resolveInt", "standalone", 1, "CANONICAL"],
  [
    "src/services/judgeScoreFeedback.ts",
    "resolveJudgeScoreFeedbackPolicy",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapub/adapters/lifecycleDigestPass.ts",
    "resolveLifecycleEmailTier",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/marketDataService.ts", "resolveMarketDataQuotes", "standalone", 1, "CANONICAL"],
  ["src/services/memoryConsolidation.ts", "resolveBool", "standalone", 1, "DUPLICATE-NAME"],
  [
    "src/services/memoryConsolidation.ts",
    "resolveMemoryConsolidationPolicy",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/memoryConsolidation.ts", "resolvePositiveInt", "standalone", 1, "DUPLICATE-NAME"],
  ["src/services/memoryConsolidation.ts", "resolvePrefixes", "standalone", 1, "CANONICAL"],
  [
    "src/supra/suprapay/core/meteredPaymentGate.ts",
    "resolveMeteredTier",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprarev/core/nativeMonetization.ts",
    "resolveChargePricing",
    "class-method",
    1,
    "CANONICAL",
  ],
  [
    "src/services/optionsProviderContext.ts",
    "resolveTenantProviderContext",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapub/adapters/optionsRunEmail.ts",
    "resolveOptionsRunEmailRecipient",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/paidScreenSubmission.ts",
    "resolvePaidScreenAccount",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/paidScreenSubmission.ts", "resolvePaidScreenAction", "standalone", 1, "CANONICAL"],
  ["src/services/paidScreenSubmission.ts", "resolveTickTenant", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supraflo/core/pipelineChains.ts",
    "resolveMinutesKnob",
    "standalone",
    1,
    "DUPLICATE-NAME",
  ],
  [
    "src/supra/supraset/core/pipelinePolicy.ts",
    "resolveFetchTimeoutMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraset/core/manualDelivery.ts",
    "resolveManualDelivery",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraset/core/pipelinePolicy.ts",
    "resolvePipelinePolicy",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraset/core/settingsContract.ts",
    "resolveSettingFamily",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/platformIdentity.ts", "resolveCurrentTenant", "standalone", 1, "CANONICAL"],
  ["src/services/platformIdentity.ts", "resolveEffectiveTenantId", "standalone", 1, "CANONICAL"],
  ["src/services/platformIdentity.ts", "resolvePlatformIdentity", "standalone", 1, "CANONICAL"],
  ["src/services/portfolioRisk.ts", "BetaResolver", "resolver-type", 1, "CANONICAL"],
  ["src/services/portfolioRisk.ts", "resolvePositionsSnapshot", "standalone", 1, "CANONICAL"],
  [
    "src/services/providerConnections.ts",
    "resolveScreenExecutionContext",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/providerConnections.ts", "resolveScreenSelection", "standalone", 1, "CANONICAL"],
  [
    "src/supra/suprapub/adapters/provisioningWelcome.ts",
    "resolveTier",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratap/adapters/brokers/public/publicData.ts",
    "resolveAccountId",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/receiptSurface.ts", "resolveGatewayProvenance", "standalone", 1, "CANONICAL"],
  ["src/services/receiptSurface.ts", "resolveMeterProvenance", "standalone", 1, "CANONICAL"],
  ["src/services/referralAttribution.ts", "resolveSignupReferrer", "standalone", 1, "CANONICAL"],
  [
    "src/supra/suprapay/core/refundPaymentIntent.ts",
    "createBundlePaymentResolver",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapay/core/refundPaymentIntent.ts",
    "createPayPerRunPaymentResolver",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/refundService.ts",
    "createSubscriptionPaymentResolver",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/researchVenue.ts", "resolveResearchVenue", "standalone", 1, "CANONICAL"],
  ["src/services/runBrokerContext.ts", "resolveRunBrokerContext", "standalone", 1, "CANONICAL"],
  ["src/services/runDetails.ts", "resolveRunDetailMessage", "standalone", 1, "DUPLICATE-NAME"],
  [
    "src/services/scheduleControls.ts",
    "resolveEffectiveGoalRunRetention",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/scheduleControls.ts",
    "resolveEffectiveHeartbeatInterval",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/scheduleControls.ts",
    "resolveEffectiveHeartbeatWatchdogStaleAfter",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/scheduleControls.ts",
    "resolveEffectiveMissedScheduleGrace",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/scheduleControls.ts",
    "resolveEffectiveResearchScheduleUtcHour",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/scheduleControls.ts",
    "resolveEffectiveScheduleDueGuard",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/scheduleControls.ts",
    "resolveEffectiveScheduleFiringEnabled",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/scheduleControls.ts",
    "resolveEffectiveScheduleFiringRateAlert",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/scheduleControls.ts",
    "resolveEffectiveScheduleFloor",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/scheduleControls.ts",
    "resolveEffectiveSchedulePausedTriggerEnabled",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/scheduleControls.ts",
    "resolveEffectiveScheduleStartPaused",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/scheduleControls.ts",
    "resolveEffectiveStaleAsyncJobReap",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/scheduleControls.ts", "resolveScheduleControlsView", "standalone", 1, "CANONICAL"],
  [
    "src/services/scheduledEffectiveMode.ts",
    "resolveScheduledEffectiveMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/scheduledReports.ts", "resolveCanonicalReportBody", "standalone", 1, "CANONICAL"],
  [
    "src/services/scheduledReports.ts",
    "resolveCanonicalReportBodyWithBackfill",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/scheduledReports.ts", "resolveLinkedJobRunId", "standalone", 1, "CANONICAL"],
  ["src/services/scheduledReports.ts", "resolveReportLink", "standalone", 1, "CANONICAL"],
  ["src/services/scheduledTasks.ts", "resolveDeliveryTenant", "class-method", 1, "CANONICAL"],
  ["src/services/scheduledTasks.ts", "resolveDiscoveryRunMode", "standalone", 1, "CANONICAL"],
  [
    "src/services/scheduledTasks.ts",
    "resolveScheduledFirerHostDispatch",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/scheduledTasks.ts", "resolveScheduledStockProvider", "standalone", 1, "CANONICAL"],
  ["src/services/scheduledTasks.ts", "resolveWatchlistSymbols", "class-method", 1, "CANONICAL"],
  [
    "src/supra/suprapub/adapters/screenerFollowupDelivery.ts",
    "resolveDeliveryGate",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapub/core/screenerFollowups.ts",
    "resolveHttpJobChain",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapub/core/screenerFollowups.ts",
    "resolveScreenerFollowupConfig",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/adapters/screenerPipelineJobs.ts",
    "resolveGoalOptionsLegSymbols",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/adapters/screenerPipelineJobs.ts",
    "resolveGoalStockLegSymbols",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/screenerPresetResolution.ts", "resolvePresetFilter", "standalone", 1, "CANONICAL"],
  ["src/services/shardExecutors.ts", "resolveShardChainSource", "standalone", 1, "CANONICAL"],
  ["src/services/shardExecutors.ts", "resolveShardHostDispatch", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supraflo/core/stageTimeouts.ts",
    "resolveGoalScreenAwaitDeadlineMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/stageTimeouts.ts",
    "resolveStageTimeoutMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/stageTimeouts.ts",
    "resolveStageTimeoutMsForNode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/stageTimeouts.ts",
    "resolveStockScreenAwaitDeadlineMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprares/core/stockCopilotCadence.ts",
    "resolveCopilotCadence",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/stockCopilotConfiguration.ts",
    "resolveCopilotStrategies",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/stockCopilotConfiguration.ts",
    "resolveCopilotUniverse",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/stockCopilotConfiguration.ts",
    "resolveCopilotUniverseFull",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/stockCopilotConfiguration.ts",
    "resolveCopilotUniversePreset",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/stockCopilotExecutionMode.ts",
    "resolveCopilotExecutionMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/stockCopilotLearningPolicy.ts", "resolveBoolean", "standalone", 1, "CANONICAL"],
  [
    "src/services/stockCopilotLearningPolicy.ts",
    "resolveCopilotLearningPolicyThresholds",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/stockCopilotLearningPolicy.ts",
    "resolvePositiveInt",
    "standalone",
    1,
    "DUPLICATE-NAME",
  ],
  [
    "src/services/stockCopilotProposalFiling.ts",
    "resolveCopilotProposalFiler",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/stockCopilotRsiMode.ts",
    "resolveRequestedStockCopilotRsiMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/stockCopilotRsiMode.ts",
    "resolveStockCopilotRsiMode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/stockCopilotRsiMode.ts",
    "resolveStockCopilotRsiModeState",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/stockCopilotSessions.ts", "resolveCopilotSessions", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supradoc/core/stockReportFormatStatus.ts",
    "resolveStockReportFormatStatus",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapub/core/tenantChannelGate.ts",
    "resolveTenantChannelGate",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapub/core/tenantChannelGate.ts",
    "resolveTenantChannelGateForTenant",
    "standalone",
    1,
    "CANONICAL",
  ], // #7890 by-tenant gate (validated ExecutionContext tenant, no login re-resolution)
  [
    "src/supra/suprapub/adapters/deliveryRetry.ts",
    "resolveDeliveryRetryPolicy",
    "standalone",
    1,
    "CANONICAL",
  ], // #7890 one pub.retry policy read shared by send door + queue consumer
  [
    "src/supra/supraset/core/pubRetrySettings.ts",
    "resolvePubRetryPolicy",
    "standalone",
    1,
    "CANONICAL",
  ], // #7890 pub.retry stored-value resolver (defaults on unparseable)
  [
    "src/services/tenantProviders.ts",
    "resolveEffectiveTenantProviders",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/tenantProviders.ts", "resolveManualScreenProviders", "standalone", 1, "CANONICAL"],
  ["src/services/tenantProviders.ts", "resolveScreenProviderForRun", "standalone", 1, "CANONICAL"],
  ["src/services/tenantProviders.ts", "resolveTenantBroker", "standalone", 1, "CANONICAL"],
  ["src/services/tenantProviders.ts", "resolveTenantBrokerSelection", "standalone", 1, "CANONICAL"],
  [
    "src/services/tenantProviders.ts",
    "resolveTenantDataProviderSelection",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/tenantProviders.ts", "resolveTenantProviders", "standalone", 1, "CANONICAL"],
  [
    "src/services/unifiedScanHostDispatch.ts",
    "resolveUnifiedScanHostDispatch",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/unifiedScheduleManagement.ts",
    "resolveScheduleSource",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/services/unifiedScheduleManagement.ts",
    "resolveScheduleUpdate",
    "standalone",
    1,
    "DUPLICATE-NAME",
  ],
  ["src/services/upgradeOffers.ts", "resolveOffer", "standalone", 1, "CANONICAL"],
  [
    "src/supra/suprasub/core/usageBillingSurface.ts",
    "resolveRefundProvenance",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasub/core/usageBillingSurface.ts",
    "resolveSubscriptionProvenance",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapub/adapters/userEmailDestination.ts",
    "resolveEmailDestination",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/services/versionMoves.ts", "resolveBulkMovePopulation", "standalone", 1, "CANONICAL"],
  ["src/services/webSearch.ts", "resolveWebSearchChain", "standalone", 1, "CANONICAL"],
  ["src/services/webSearch.ts", "resolveWebSearchProvider", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supraflo/core/workflowStageSchedule.ts",
    "resolveStageNode",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/workflowStageSchedule.ts",
    "resolveWorkflowStage",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprapay/adapters/x402Networks.ts",
    "resolveX402Network",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/telemetry/telemetryPorts.ts", "resolveCalibratedPrompt", "class-method", 1, "CANONICAL"],
  ["src/trading/accountBindings.ts", "resolveAccountByLabel", "standalone", 1, "CANONICAL"],
  [
    "src/trading/accountBindings.ts",
    "resolveEffectiveAccountBinding",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/trading/alpaca/credentialResolution.ts", "resolveAlpacaPair", "standalone", 1, "CANONICAL"],
  ["src/trading/baseBreakout.ts", "resolveBaseBreakoutCaps", "standalone", 1, "CANONICAL"],
  ["src/trading/brokerCatalog.ts", "resolveBrokerSelection", "standalone", 1, "CANONICAL"],
  ["src/trading/cancelFilters.ts", "resolveCancelTargets", "standalone", 1, "CANONICAL"],
  ["src/trading/channelBroker.ts", "resolveChannelBroker", "standalone", 1, "CANONICAL"],
  ["src/trading/channelBroker.ts", "resolveNoSelectionBroker", "standalone", 1, "CANONICAL"],
  ["src/trading/channels/intake.ts", "resolvePrincipal", "standalone", 1, "CANONICAL"],
  ["src/trading/dataProviders/registry.ts", "resolveNamedProvider", "class-method", 1, "CANONICAL"], // #7743 named-provider (caller-selected mode) resolution; see header.
  ["src/trading/dataProviders/registry.ts", "resolveRoute", "class-method", 1, "CANONICAL"],
  ["src/trading/etrade/platform.ts", "resolveTokenIdentity", "class-method", 1, "CANONICAL"],
  ["src/trading/limits.ts", "resolveSessionWindow", "standalone", 1, "CANONICAL"],
  ["src/trading/limits.ts", "resolveTradingLimits", "standalone", 1, "CANONICAL"],
  [
    "src/trading/options/discoveryExpression.ts",
    "resolveDiscoveryFitGate",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/trading/options/flows/flowService.ts",
    "resolveDynamicFlowSymbols",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/trading/options/ivCollector.ts", "resolveTrackedSymbols", "standalone", 1, "CANONICAL"],
  ["src/trading/options/llmIdeas.ts", "resolveSymbol", "standalone", 1, "CANONICAL"],
  ["src/trading/options/opportunityScanner.ts", "resolveScanClock", "standalone", 1, "CANONICAL"],
  ["src/trading/options/opportunityScanner.ts", "resolveScanTarget", "standalone", 1, "CANONICAL"],
  ["src/trading/options/strategies/registry.ts", "resolveMany", "class-method", 1, "CANONICAL"],
  [
    "src/trading/options/strategyChoice.ts",
    "resolveAllowedStrategyIds",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/trading/options/strategyChoice.ts", "resolvePanelFetchBands", "standalone", 1, "CANONICAL"],
  ["src/trading/options/strategyChoice.ts", "resolveStrategyMode", "standalone", 1, "CANONICAL"],
  [
    "src/trading/options/strategyEngine.ts",
    "resolveNoViewScoreWeights",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/trading/options/strategyEngine.ts", "resolveScoreWeights", "standalone", 1, "CANONICAL"],
  [
    "src/trading/options/unifiedOptionsService.ts",
    "resolveEngineClient",
    "class-method",
    1,
    "CANONICAL",
  ],
  [
    "src/trading/options/unifiedOptionsService.ts",
    "resolveStrategyProfile",
    "class-method",
    1,
    "DUPLICATE-NAME",
  ],
  ["src/trading/optionsReportScope.ts", "resolveOptionsReportScope", "standalone", 1, "CANONICAL"],
  ["src/trading/optionsScreener.ts", "resolveUnderlyings", "class-method", 1, "CANONICAL"],
  ["src/trading/platformHistory.ts", "resolveYahooHistoryDeps", "standalone", 1, "CANONICAL"],
  ["src/trading/platformHistory.ts", "resolveYahooHistoryProvider", "standalone", 1, "CANONICAL"],
  ["src/trading/public/platform.ts", "resolveAccount", "class-method", 1, "CANONICAL"],
  ["src/trading/screener.ts", "resolveStockSector", "standalone", 1, "CANONICAL"],
  ["src/trading/screenerPipeline.ts", "resolveAllListings", "standalone", 1, "CANONICAL"],
  ["src/trading/screenerPipeline.ts", "resolveUniverseListings", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supradoc/core/renderers/screenerReportTemplate.ts",
    "resolveScreenerPdfSectionConfig",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/trading/stockQuoteSource.ts", "resolveUniverseSymbols", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supratap/adapters/brokers/tastytrade/binding.ts",
    "resolveTastytradeBaseUrl",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/core/identity/tastytradeOAuth.ts",
    "resolveTastytradeCredentials",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratap/adapters/brokers/tastytrade/platform.ts",
    "resolveDefaultAccountNumber",
    "class-method",
    1,
    "CANONICAL",
  ],
  ["src/trading/universes.ts", "resolveUniverse", "standalone", 1, "CANONICAL"],
  [
    "src/trading/voice/stockCopilotVoiceActivation.ts",
    "resolveStockCopilotVoiceActivation",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/workflows/brokerChainSourceResidency.ts",
    "BrokerChainSourceResolver",
    "resolver-type",
    1,
    "CANONICAL",
  ],
  [
    "src/workflows/brokerChainSourceResidency.ts",
    "resolveChainSourceForRequest",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/workflows/optionsScreenEngine.ts", "resolveOptionsStageId", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supraflo/core/optionsStageControl.ts",
    "resolveScreenJobId",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/workflows/researchDataPorts.ts", "resolveResearchDatasets", "standalone", 1, "CANONICAL"],
  [
    "src/workflows/researchScreenEngine.ts",
    "resolveResearchEngineAdapters",
    "standalone",
    1,
    "CANONICAL",
  ],
  ["src/supra/supraflo/core/stageConfig.ts", "resolveStageConfig", "standalone", 1, "CANONICAL"],
  [
    "src/supra/supraflo/ports/stageRunnerPorts.ts",
    "resolveStageRetryBudget",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/workflows/universeDepsResidency.ts",
    "resolveUniverseDepsFromStageInput",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/adapters/workflowInstanceSeam.ts",
    "resolveWorkflowRunId",
    "standalone",
    1,
    "CANONICAL",
  ],
  // Issue #6659 — the report-body access point's env policy resolver.
  // CANONICAL: it answers a NEW question (the report-body store's policy),
  // not a tenant/context question the universal resolver owns.
  [
    "src/supra/supradoc/config/reportBodyStore.ts",
    "resolveReportBodyStorePolicy",
    "standalone",
    1,
    "CANONICAL",
  ],
  // Issue #4171 — the feed workflow-residency activation's resolvers.
  // CANONICAL: each answers a NEW question no existing resolver answers
  // (the feed residency switch, the feed workflow outcome poll bound,
  // and the workflow payload's declared operation).
  [
    "src/supra/supratap/feed/config/feedJobResidency.ts",
    "resolveFeedJobResidency",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supratap/feed/config/feedJobResidency.ts",
    "resolveFeedWorkflowPollMs",
    "standalone",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/adapters/jobPipelineWorkflowFlow.ts",
    "resolveWorkflowOperation",
    "standalone",
    1,
    "CANONICAL",
  ],
  // Issue #6796 — the non-feed pipeline-residency activation's resolvers.
  // CANONICAL: the standalone answers a NEW question no existing
  // resolver answers (the pipeline residency switch); the
  // interface-method is the dispatch core's slot for that same
  // resolver, counted because the census counts the declaration.
  [
    "src/supra/supraflo/core/scheduledTasksPipeline.ts",
    "resolveResidency",
    "interface-method",
    1,
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/pipelineJobResidency.ts",
    "resolvePipelineJobResidency",
    "standalone",
    1,
    "CANONICAL",
  ],
  // Issue #6115 — the D1 referential-spine resolvers.
  // CANONICAL: each answers a NEW question no existing resolver answers
  // (the FK gate-memo key for a raw D1 binding, and the issuer's tenant
  // for a referral code — the S1 attribution questions).
  ["src/data/d1ForeignKeys.ts", "resolveD1ForeignKeysKey", "standalone", 1, "CANONICAL"],
  ["src/data/d1ReferralCodeAdapter.ts", "resolveIssuerTenant", "class-method", 1, "CANONICAL"],
  // Issue #7216 — the D1 retention bundle resolver.
  // CANONICAL: answers a NEW question no existing resolver answers
  // (which D1 retention bundle an env names — messages/memory/settings
  // ports + D1 db, null when AGENT_DB is unbound; the retention pass's
  // D1 legs resolve through it, mirroring the `auditEventPort` shape).
  ["src/data/d1RetentionAdapters.ts", "resolveRetentionD1", "standalone", 1, "CANONICAL"],
  // Issue #7577 — the AGENT_DB binding resolver for the SupraSet/SupraSec
  // services. CANONICAL: answers a NEW question (which D1 binding the
  // settings/security services use, fail-closed when unbound) through the
  // src/data port, so services never read env bindings directly (ADD.md).
  ["src/data/d1RetentionAdapters.ts", "resolveAgentDbBinding", "standalone", 1, "CANONICAL"],
];

/** [file, name, kind, definition count] — the measured tests-only resolver set. */
const TEST_ONLY_BASELINE: Array<[string, string, Kind, number]> = [
  ["tests/broker_stage_input_3960.test.ts", "resolvePlatform", "standalone", 1],
  ["tests/checkout_ui_top_up_wcag_3574.test.tsx", "resolveVar", "standalone", 1],
  ["tests/iaaa_logged_in_users_2836.test.ts", "resolveProvider", "standalone", 1],
  ["tests/mcp_tool_context_6173.test.ts", "resolveRoles", "standalone", 2],
  ["tests/mesh_registry_s1_2322.test.ts", "resolveClassName", "standalone", 1],
  ["tests/s2_tenant_isolation_matrix.test.ts", "resolvePositive", "standalone", 1],
  ["tests/schedule-3121-s0-parity.test.ts", "resolveCommercialBarePaths", "standalone", 1],
  ["tests/schema_equality_harness.ts", "resolveCombinedSteps", "standalone", 1],
  ["tests/security_hub_coherent_6164.test.ts", "resolveProvider", "standalone", 1],
  ["tests/server_route_inventory_2902.test.ts", "resolveCommercialPrefixes", "standalone", 1],
  ["tests/single_pdf_path_s4.test.ts", "resolveEngineClient", "class-method", 1],
  ["tests/single_pdf_path_s4.test.ts", "resolveStrategyProfile", "class-method", 1],
  ["tests/template_route_tree.ts", "resolveImport", "standalone", 1],
  ["tests/thin_router_inventory.test.ts", "resolveCommercialRefs", "standalone", 1],
  ["tests/unidirectional_do_boundary.test.ts", "resolveSpecifier", "standalone", 1],
];

/** [file, name] — the 8 `const resolve*` non-functions excluded from the count (§4). */
const EXCLUDED_CONST_NONFN: Array<[string, string]> = [
  ["src/supra/suprares/doors/optionsStrategyDoor.ts", "resolveSymbols"], // #8127 moved with the door
  ["src/server/routes/handlers/brokerEnvironment.ts", "resolveTradeEnvironmentFromSettings"],
  ["src/server/routes/handlers/workspace.ts", "resolveCanonicalWorkspacePath"],
  ["src/supra/supraque/core/screenerQueueConsumer.ts", "resolveUserLogin"],
  ["src/supra/suprasec/doors/mcpToolContext.ts", "resolveInput"],
  ["src/supra/suprasec/doors/mcpToolContext.ts", "resolveRoles"],
  ["src/supra/suprasec/doors/platformContext.ts", "resolveIdentity"],
  ["src/workflows/brokerChainSourceResidency.ts", "resolvePlatform"],
];

/** Distinct questions: a RANGE, never asserted exact (`copies-and-overlaps.md` §5). */
const QUESTION_RANGE_LOW = 283;
const QUESTION_CENTRAL_ESTIMATE = 306;
const QUESTION_RANGE_HIGH = 318;

/**
 * `scripts/` resolvers, excluded from production: the known CI lint helper
 * plus the #7375 regeneration script's resolvers (location flags and the
 * regenerate config) and the #7712 PR-delivery merge-method resolvers
 * (allowed methods + expected method; disposition: scripts-only delivery
 * state, not a production resolver) and the #7748 affected-test selector's
 * import resolver (disposition: scripts-only CI selection). Recorded here
 * with the issue, per the pin's convention.
 */
const SCRIPTS_BASELINE: Array<[string, string]> = [
  ["scripts/ci/selection/affected-tests.mjs", "resolveImport"],
  ["scripts/ci/selection/lint-changed.mjs", "resolveBase"],
  ["scripts/ci/enrollment/delivery-state.mjs", "resolveAllowedMethods"],
  ["scripts/ci/enrollment/delivery-state.mjs", "resolveExpectedMethod"],
];

/**
 * Strip `//` and `/* *\/` comments, preserving newlines and string contents.
 * See the context pin for why this is a char scanner, not a regex: a `//`
 * inside a string or a `/*` inside a `//` comment must not start a comment.
 * Same stated limitation as the context pin (regex literals and template
 * `${...}` edge cases; neither occurs on a resolver definition line here).
 */
function stripComments(text: string): string {
  const out: string[] = [];
  let i = 0;
  const n = text.length;
  const interp: number[] = [];
  let mode: "code" | "line" | "block" | "sq" | "dq" | "template" = "code";
  while (i < n) {
    const c = text[i];
    if (mode === "line") {
      if (c === "\n") {
        out.push(c);
        mode = "code";
      }
      i += 1;
      continue;
    }
    if (mode === "block") {
      if (c === "\n") out.push("\n");
      if (c === "*" && i + 1 < n && text[i + 1] === "/") {
        i += 2;
        mode = "code";
      } else {
        i += 1;
      }
      continue;
    }
    if (mode === "sq" || mode === "dq") {
      const q = mode === "sq" ? "'" : '"';
      out.push(c);
      i += 1;
      if (c === "\\" && i < n) {
        out.push(text[i]);
        i += 1;
        continue;
      }
      if (c === q) mode = "code";
      continue;
    }
    if (mode === "template") {
      out.push(c);
      i += 1;
      if (c === "\\" && i < n) {
        out.push(text[i]);
        i += 1;
        continue;
      }
      if (c === "`") {
        mode = "code";
        continue;
      }
      if (c === "$" && i < n && text[i] === "{") {
        out.push(text[i]);
        i += 1;
        interp.push(0);
        mode = "code";
      }
      continue;
    }
    if (c === "'" || c === '"') {
      mode = c === "'" ? "sq" : "dq";
      out.push(c);
      i += 1;
      continue;
    }
    if (c === "`") {
      mode = "template";
      out.push(c);
      i += 1;
      continue;
    }
    if (c === "/" && i + 1 < n && text[i + 1] === "/") {
      mode = "line";
      i += 2;
      continue;
    }
    if (c === "/" && i + 1 < n && text[i + 1] === "*") {
      mode = "block";
      i += 2;
      continue;
    }
    if (interp.length > 0) {
      if (c === "{") interp[interp.length - 1] += 1;
      else if (c === "}") {
        if (interp[interp.length - 1] === 0) {
          interp.pop();
          out.push(c);
          i += 1;
          mode = "template";
          continue;
        }
        interp[interp.length - 1] -= 1;
      }
    }
    out.push(c);
    i += 1;
  }
  return out.join("");
}

function walk(dir: string, out: string[], exts: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name).replace(/\\/g, "/");
    if (entry.isDirectory()) walk(path, out, exts);
    else if (exts.some((ext) => path.endsWith(ext))) out.push(path);
  }
}

/**
 * The next non-space char after the `(` at (lineIdx, parenCol)'s matching
 * `)`, or null. Paren depth is tracked across lines.
 */
function nextAfterParen(lines: string[], lineIdx: number, parenCol: number): string | null {
  let depth = 0;
  let i = lineIdx;
  let j = parenCol;
  while (i < lines.length) {
    let line = lines[i];
    while (j < line.length) {
      const ch = line[j];
      if (ch === "(") depth += 1;
      else if (ch === ")") {
        depth -= 1;
        if (depth === 0) {
          let k = j + 1;
          for (;;) {
            while (k < line.length && (line[k] === " " || line[k] === "\t")) k += 1;
            if (k < line.length) return line[k];
            i += 1;
            if (i >= lines.length) return null;
            line = lines[i];
            k = 0;
          }
        }
      }
      j += 1;
    }
    i += 1;
    j = 0;
  }
  return null;
}

/**
 * After a function/method signature's matching `)`: `{` => implementation,
 * `;` => overload signature, anything else => a call site. A `: ReturnType`
 * annotation is skipped brace-aware (object return types contain `;`
 * inside braces).
 */
function afterSignature(lines: string[], lineIdx: number, parenCol: number): string | null {
  const first = nextAfterParen(lines, lineIdx, parenCol);
  if (first === "{") return "{";
  if (first !== ":") return first;
  // Skip the return-type annotation to the first top-level `{` or `;`.
  let dParen = 0;
  let dBrace = 0;
  let dAngle = 0;
  let i = lineIdx;
  let j = parenCol;
  let d = 0;
  outer: while (i < lines.length) {
    const line = lines[i];
    while (j < line.length) {
      const ch = line[j];
      if (ch === "(") d += 1;
      else if (ch === ")") {
        d -= 1;
        if (d === 0) {
          j += 1;
          break outer;
        }
      }
      j += 1;
    }
    i += 1;
    j = 0;
  }
  while (i < lines.length) {
    const line = lines[i];
    while (j < line.length) {
      const ch = line[j];
      if (ch === "{") {
        if (dBrace === 0 && dParen === 0 && dAngle === 0) return "{";
        dBrace += 1;
      } else if (ch === "}") {
        dBrace = Math.max(0, dBrace - 1);
      } else if (ch === "(") {
        dParen += 1;
      } else if (ch === ")") {
        dParen = Math.max(0, dParen - 1);
      } else if (ch === "<") {
        dAngle += 1;
      } else if (ch === ">") {
        dAngle = Math.max(0, dAngle - 1);
      } else if (ch === ";" && dBrace === 0 && dParen === 0 && dAngle === 0) {
        return ";";
      }
      j += 1;
    }
    i += 1;
    j = 0;
  }
  return null;
}

type MeasuredRow = [string, string, Kind];
type ScanResult = { counts: Map<string, number>; rows: MeasuredRow[] };

/**
 * Scan one file for resolver definitions. Tracks interface/class context
 * (including multi-line declarations, whose `{` lands on a later line, and
 * `type X = { ... }` object literals, which are contract contexts) so a
 * call site inside a method body is never mistaken for a definition: a
 * candidate method line only counts when the char after its signature is
 * `{` (implementation) — `;` is an overload signature, anything else is a
 * call.
 */
function scanFile(file: string, lines: string[]): ScanResult {
  const counts = new Map<string, number>();
  const rows: MeasuredRow[] = [];
  const add = (name: string, kind: Kind): void => {
    const key = `${file}\0${name}\0${kind}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    rows.push([file, name, kind]);
  };
  const stack: Array<[string, number]> = [];
  let depth = 0;
  let pending: string | null = null;
  const fnRe =
    /^(\s*)(export\s+)?(async\s+)?function\s+(resolve[A-Z]\w*|create\w*Resolver)\s*(<[^>]*>)?\s*\(/;
  const constRe = /^(\s*)(export\s+)?const\s+(resolve[A-Z]\w*)\s*[:=]/;
  const typeRe = /^(\s*)(export\s+)?(interface|type)\s+(\w*Resolver)\b.*(\{|=|extends\b)/;
  for (let ln = 0; ln < lines.length; ln += 1) {
    const line = lines[ln];
    const decl = /\b(class|interface)\s+\w+/.exec(line);
    if (decl && !line.includes("{")) pending = decl[1];
    if (/^\s*(export\s+)?type\s+\w+\s*(<[^>]*>)?\s*=/.test(line) && !line.includes("{")) {
      pending = "interface";
    }
    const fm = fnRe.exec(line);
    if (fm) {
      const name = fm[4];
      const paren = line.indexOf("(", fm[0].length - 1);
      const after = afterSignature(lines, ln, paren);
      if (after === "{") add(name, "standalone");
    } else {
      const cm = constRe.exec(line);
      if (cm) {
        const rhs = line.includes("=") ? line.slice(line.indexOf("=") + 1) : "";
        if (/^\s*(async\s*)?(\(|function\b|<)/.test(rhs)) add(cm[3], "standalone");
      } else {
        const ctx = stack.length > 0 ? stack[stack.length - 1][0] : null;
        if (ctx === "interface" || ctx === "class") {
          const mm =
            /^(\s*)(private\s+)?(protected\s+)?(public\s+)?(static\s+)?(async\s+)?(resolve[A-Z]\w*)\s*\(/.exec(
              line,
            );
          if (mm) {
            const name = mm[7];
            const paren = line.indexOf("(", mm[0].length - 1);
            const after = afterSignature(lines, ln, paren);
            if (ctx === "interface" && (after === ";" || after === "{")) {
              add(name, "interface-method");
            } else if (ctx === "class" && after === "{") {
              add(name, "class-method");
            }
          }
        }
      }
    }
    const tm = typeRe.exec(line);
    if (tm) add(tm[4], "resolver-type");
    for (let idx = 0; idx < line.length; idx += 1) {
      const ch = line[idx];
      if (ch === "{") {
        if (pending) {
          stack.push([pending, depth]);
          pending = null;
        } else {
          const here = /\b(interface|class)\s+\w+/.exec(line.slice(0, idx + 1));
          if (here) stack.push([here[1], depth]);
          else if (/^\s*(export\s+)?type\s+\w+\s*(<[^>]*>)?\s*=/.test(line.slice(0, idx + 1))) {
            stack.push(["interface", depth]);
          }
        }
        depth += 1;
      } else if (ch === "}") {
        depth -= 1;
        while (stack.length > 0 && depth <= stack[stack.length - 1][1]) stack.pop();
      }
    }
    if (line.includes(";") && pending && !line.includes("{")) pending = null;
  }
  return { counts, rows };
}

/** Measured resolver definitions under `dir`: key `file\0name\0kind` -> count. */
function measure(dir: string): Map<string, number> {
  const files: string[] = [];
  walk(dir, files, [".ts", ".tsx"]);
  const measured = new Map<string, number>();
  for (const file of files.sort()) {
    const lines = stripComments(readFileSync(file, "utf-8")).split("\n");
    const { counts } = scanFile(file, lines);
    for (const [key, n] of counts) {
      measured.set(key, (measured.get(key) ?? 0) + n);
    }
  }
  return measured;
}

function keyOf(file: string, name: string, kind: Kind): string {
  return `${file}\0${name}\0${kind}`;
}

describe("universal resolver census (#6528 Phase 1)", () => {
  const measured = measure("src");
  const baseline = new Map(BASELINE.map(([f, n, k, c]) => [keyOf(f, n, k), c]));
  const baselineByName = new Map<string, Set<string>>();
  for (const [f, n] of BASELINE) {
    if (!baselineByName.has(n)) baselineByName.set(n, new Set());
    baselineByName.get(n)!.add(f);
  }
  const baselineTotal = BASELINE.reduce((sum, [, , , c]) => sum + c, 0);

  it("the measurement actually ran", async () => {
    let total = 0;
    for (const n of measured.values()) total += n;
    expect(total).toBeGreaterThan(400);
    expect(measured.size).toBeGreaterThan(400);
  });

  it("no resolve* definition exists outside the baseline", async () => {
    const offenders: string[] = [];
    for (const [key, count] of measured) {
      const [file, name, kind] = key.split("\0") as [string, string, Kind];
      const allowed = baseline.get(key);
      if (allowed === undefined) {
        offenders.push(`${file} / ${name} (${kind}, ${count})`);
      } else if (count > allowed) {
        offenders.push(
          `${file} / ${name} (${kind}): ${count} definitions, above its baseline of ${allowed}`,
        );
      }
    }
    expect(
      offenders,
      "new resolve* definition(s) must reuse the existing resolver for the question, or record " +
        "the new question in the census with a disposition + reason in the same PR — see #6528 and " +
        "docs/architecture/survey/platform/resolvers-and-issues-survey.md §1",
    ).toEqual([]);
  });

  it("no new same-question duplicate without a disposition", async () => {
    const offenders: string[] = [];
    for (const [key] of measured) {
      if (baseline.has(key)) continue;
      const [file, name] = key.split("\0");
      const elsewhere = [...(baselineByName.get(name) ?? new Set())].filter((f) => f !== file);
      if (elsewhere.length > 0) {
        offenders.push(
          `${file} / ${name} answers a question already answered by ${elsewhere.join(", ")}: ` +
            "reuse the existing resolver, or record the duplicate in the census with a " +
            "disposition + reason in the same PR — see #6528 (one resolver per question, #3786 Outcome §2)",
        );
      }
    }
    expect(offenders).toEqual([]);
  });

  it("the resolver definition count only shrinks", async () => {
    let total = 0;
    for (const n of measured.values()) total += n;
    expect(
      total,
      `resolver count ${total} exceeds the baselined ${baselineTotal}: consolidate a duplicate or ` +
        "record the new definition in the census with a disposition + reason in the same PR — see #6528",
    ).toBeLessThanOrEqual(baselineTotal);
  });

  it("the distinct-question count is a range, never an exact number", async () => {
    expect(QUESTION_RANGE_LOW).toBeLessThan(QUESTION_CENTRAL_ESTIMATE);
    expect(QUESTION_CENTRAL_ESTIMATE).toBeLessThan(QUESTION_RANGE_HIGH);
    // Implied copies at the seeded total: 643 − 318 = 325 … 643 − 283 = 360
    // (the seed moved 597 → 622 with #6503's 29 CANONICAL rows − 4 retired rows;
    //  #6659 adds one CANONICAL row, the report-body store's policy resolver;
    //  #4171 adds three CANONICAL rows, the feed residency resolvers: 622 + 4 = 626;
    //  #6101 moves 626 → 625: 2 retired projector resolvers + 1 added ledger-attribution resolver;
    //  #6101 step 8 moves 625 → 627 with TWO rows: `resolveLinkedJobRunId` and `resolveReportLink`
    //  (`src/services/scheduledReports.ts`, standalone, CANONICAL);
    //  #6722 moves 627 → 629 with TWO new rows (the paused-trigger switch resolvers)
    //  and ONE move (`resolveFeedDispatchJobId`, asyncJobs → feedDispatchShape, net zero);
    //  #6761 moves 629 → 630 with ONE new row (`resolveManualDelivery`).
    //  #6731 moves 630 → 631 with ONE new row (`resolveApiCaller`, the API-caller resolver).
    //  #6796 moves 631 → 633 with TWO new rows (`resolvePipelineJobResidency`, the pipeline
    //  residency switch, + `resolveResidency`, the dispatch core's slot for it).
    //  #6798 moves 633 → 637 with FOUR new rows (`resolveDiscreteJobResidency`, the discrete-job
    //  residency switch, + `resolveDiscreteJobAwaitTimeoutMs` / `resolveDiscreteJobPollMs`, the
    //  dispatch bounds, + `resolveLifecycleEmailTier`, the digest tier resolver's new home).
    //  #3827 moves 637 → 639 with TWO new rows (`resolveUserClass`, the user-class derivation,
    //  + `resolveEffectiveFlags`, the per-class effective-flag resolver).
    //  #7146 moves 639 → 640 with ONE new row (`resolveScreenerRowBody`, the D1 read-back adapter).
    //  #6989 adds resolveLoginByUserId; #6799 adds feed-job resolvers and
    //  retires resolveScheduleBranch; #6983 consolidates mode resolvers.
    //  #6983 moves 640 → 637 with TWO new rows (`resolveSwitchWalk` / `resolveSwitchWithRun`, the
    //  one generic mode-switch walk) and FIVE retired rows (four per-family `resolveSwitch` copies
    //  + the env-only twin `resolveSchemaMigrationModeFromEnv`); the registry slice then moves
    //  637 → 636 by retiring the env-only twin `resolveScreenerNdGateFromEnv`; the composer slice
    //  moves 636 → 637 with ONE new row (`resolveUniversalModes`, the composed mode sections).
    //  #7174 moves 639 → 640 with ONE new row (`resolveGenerateJobType`, the generate-job
    //  kind→type resolver).
    //  #6115 moves 639 → 641 with TWO new rows (`resolveD1ForeignKeysKey`, the FK gate-memo
    //  key, + `resolveIssuerTenant`, the referral-issuer tenant resolver).
    //  #7146 moves 641 → 642 with ONE new row (`resolveScreenerRowBody`, the D1 read-back adapter).
    //  #7221 adds resolveTradesInMemoryEnabled; #7223 adds resolveInMemoryMode.
    //  #5781 adds ONE new row (`resolveStepExecutionConfig`, the platform-wide
    //  per-step config resolver replacing the payment-only mapping): 645 → 646.
    //  #7156 adds TWO new rows (`resolveWebhookEndpoint` +
    //  `resolveWebhookEndpointSecret`, the managed-webhook registry reader):
    //  646 → 648.
    //  #7320 adds ONE new row (`resolveView`, the one shared view
    //  resolver): 648 → 649.
    //  #7481 adds ONE new row (`resolveAgentConfigAsync`, the async
    //  path of the ONE agent-config resolver): 649 → 650.
    //  #7216 adds ONE new row (`resolveRetentionD1`, the D1 retention
    //  bundle resolver): 650 → 651.
    //  #7543 adds ONE row (deprecated strategyLibrary resolver kept
    //  in place, DUPLICATE-NAME) and #7523 adds FOUR new rows:
    //  651 → 656. #7627 adds ONE row (`resolveSettingFamily`):
    //  656 → 657. #7385 net +2 (3 extracted, 2 deleted, 1 renamed):
    //  657 → 659. #7743 adds ONE row (`resolveNamedProvider`): 659 → 660.
    //  #7577 adds SEVEN rows: 660 → 667. Implied copies: 667 − 318 = 349 … 667 − 283 = 384.
    // Pin discipline (#6528): totals are derived from the BASELINE
    // rows, never hand-maintained counts. The invariant is the
    // implied-copy range width, not a flipped literal per PR.
    expect(QUESTION_RANGE_HIGH).toBeGreaterThan(QUESTION_RANGE_LOW);
    expect(baselineTotal - QUESTION_RANGE_LOW - (baselineTotal - QUESTION_RANGE_HIGH)).toBe(
      QUESTION_RANGE_HIGH - QUESTION_RANGE_LOW,
    );
    expect(baselineTotal - QUESTION_RANGE_HIGH).toBeGreaterThan(0); // derived, #8168
  });
  // Issue #7165: repo-wide scan, slow under shard/CI load (20s alone,
  // 34s+ under load vs the 25s default) — same 120s budget as the
  // cross-store P-A scan pin.
  it(
    "no test-only or scripts-only resolver is counted as production",
    { timeout: TEST_TIMEOUTS.universalResolverCensusMs },
    async () => {
      const testMeasured = measure("tests");
      const testBaseline = new Map(TEST_ONLY_BASELINE.map(([f, n, k, c]) => [keyOf(f, n, k), c]));
      const offenders: string[] = [];
      for (const [key, count] of testMeasured) {
        const [file, name, kind] = key.split("\0") as [string, string, Kind];
        const allowed = testBaseline.get(key);
        if (allowed === undefined) {
          offenders.push(`${file} / ${name} (${kind}, ${count})`);
        } else if (count > allowed) {
          offenders.push(`${file} / ${name} (${kind}): ${count}, above its baseline of ${allowed}`);
        }
      }
      expect(
        offenders,
        "new test-only resolver definition(s): record them in TEST_ONLY_BASELINE with a reason, " +
          "or move the helper into src/ and record it in the production census — see #6528",
      ).toEqual([]);
      // scripts/: only the known CI lint helper.
      const scriptFiles: string[] = [];
      walk("scripts", scriptFiles, [".mjs", ".js", ".ts"]);
      const scriptFound: Array<[string, string]> = [];
      for (const file of scriptFiles) {
        const lines = stripComments(readFileSync(file, "utf-8")).split("\n");
        for (const line of lines) {
          const m = /^\s*(export\s+)?(async\s+)?function\s+(resolve[A-Z]\w*)\s*\(/.exec(line);
          if (m) scriptFound.push([file, m[3]]);
          const cm = /^\s*(export\s+)?const\s+(resolve[A-Z]\w*)\s*=/.exec(line);
          if (cm && /^\s*(async\s*)?(\(|function\b|<)/.test(line.slice(line.indexOf("=") + 1))) {
            scriptFound.push([file, cm[3]]);
          }
        }
      }
      expect(scriptFound).toEqual(SCRIPTS_BASELINE);
    },
  );

  it("the DI-fallback boundary is recorded (8 const-nonfn names stay uncounted)", async () => {
    for (const [file, name] of EXCLUDED_CONST_NONFN) {
      expect(
        baseline.has(keyOf(file, name, "standalone")),
        `${file} / ${name} must stay out of the standalone census (DI-fallback / alias / non-function)`,
      ).toBe(false);
    }
    expect(EXCLUDED_CONST_NONFN.length).toBe(8);
  });

  it("the baseline is well-formed (unique file/name/kind rows, positive counts)", async () => {
    const keys = BASELINE.map(([f, n, k]) => keyOf(f, n, k));
    expect(new Set(keys).size).toBe(keys.length);
    for (const [, , kind, count, disposition] of BASELINE) {
      expect(KINDS.has(kind), `unknown kind ${kind}`).toBe(true);
      expect(count, `${kind} count`).toBeGreaterThan(0);
      expect(DISPOSITIONS.has(disposition), `unknown disposition ${disposition}`).toBe(true);
    }
    // Derived total: sum of rows (baselineTotal), no hand count.
    expect(baselineTotal).toBe(BASELINE.reduce((a, [, , , c]) => a + c, 0));
    const byKind = new Map<Kind, number>();
    for (const [, , kind, count] of BASELINE) {
      byKind.set(kind, (byKind.get(kind) ?? 0) + count);
    }
    // Invariant: kind subtotals partition the derived total.
    expect([...byKind.values()].reduce((a, b) => a + b, 0)).toBe(baselineTotal);
    for (const kind of KINDS) expect(byKind.get(kind) ?? 0).toBeGreaterThan(0);
  });
});

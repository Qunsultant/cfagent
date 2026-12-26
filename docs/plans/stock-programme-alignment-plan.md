# Stock Programme — Alignment Plan (added 2026-11-02, per user audit)

This plan records gaps honestly found in the user audit, and adds them to the programme.
It does NOT claim any gap is already closed. Each item becomes a tracked slice/sub-issue
of parent #2764, with its own branch/PR, green gate, and merge-queue merge.

## 1. Options programme #2621 — looked at, partially reused, not yet most reused
- Looked at: yes, read directly. Agent #cfo-qunso, runtime unification slice, Journey 1 only
  (manual strategy panel, single symbol). Runtime: ThinkWorkflows, Schedules/Cron, Queues,
  one stage runner, mas_async_jobs checkpoints, pipelinePolicy retry budgets,
  breakerDecorator, outcomeCatalog.json single resolver, one recorder, one delivery bridge.
  It forbids a second recorder/catalog/port layer/unit store and a generic AOP framework,
  and deletes/merges no product.
- Reused so far (Slices 1-2): pipelinePolicy-adjacent parsing, outcome/delivery fields
  carried in the spec, no second recorder/catalog/port layer created. NOT yet reused:
  stage runner, mas_async_jobs checkpoints, Queues/Workflows execution, one recorder,
  one delivery bridge as the execution path — Slice 1 spec and Slice 2 broker are
  REST-only foundations, not yet the shared runtime execution path.
- Plan: Slice 3-7 must each name the #2621 runtime surface it reuses, with a reuse
  audit table (surface / reused-as-is / adapted / not-applicable + reason). Any
  surface not reused must be justified, not silently duplicated. Coordinate shared
  surfaces (ScreenersHub nav, iv-history, scanner naming, report/delivery parity)
  with #2621, do not change its domain unilaterally.

## 2. AOP enablement — partially aligned, not fully aligned
- Existing join points reused: pipelinePolicy, breakerDecorator, outcomeAspects/
  outcomeCatalog, observability/aspects, transactionAspect.
- NOT yet done: aspects implemented once and applied across ALL stock paths for
  logging, auth/scoping, paid-run, retry, failure classification, partial-result
  marking, delivery, provenance. Slices 1-2 add no new aspect; they only avoid
  a generic framework.
- Plan: AOP slice (after broker/planner): one aspect per concern, wired at the
  broker/planner join points, verified on at least REST, NLQ, mesh, scheduled,
  and sharded paths, with pins per aspect. No generic AOP framework.

## 3. Reusable for all stock screening capability, today and future
- Intended design: one StockScreenRunSpec, one ScreenExecutionBroker, one planner,
  one DAG, one canonical state model, pattern registry/application, patterns +
  presets tabs, 20 UXs (18 existing + 2 new, incl. all 7 research subtabs).
- NOT yet done: only 2 REST routes normalized (Slice 1) and REST async-or-sync
  brokered (Slice 2, stacked). Chat mesh, NLQ, scheduled monolithic, scheduled
  sharded, goal-screen (see §4), research subtabs, and future patterns/presets
  are not yet on the canonical path.
- Plan: capability inventory slice — map every stock screening capability
  (entry, engine, provider, persistence, delivery, report) to canonical spec/
  broker/planner or to a named future extension point, with no capability left
  on a private path. Future capabilities must be addable as pattern, preset,
  provider, stage, or aspect — not as a new parallel pipeline.

## 4. Goal-screen capability — NOT currently supported, now ADDED to plan
- Previous scope: goal screening was excluded from #2764/#2766 (out by domain).
  That exclusion is superseded by this plan, per user instruction 2026-11-02.
- Existing goal surfaces to inventory: src/client/GoalScreenPanel.tsx,
  src/services/goalDrivenScreen.ts, goalScreenWorkflowSubmission.ts,
  goalScreenDispatch.ts, goalScreenReports.ts, Goal & Scenario Engine in
  docs/architecture/domains/application/screener.md.
- Plan: goal-screen sub-issue of #2764 — goal criteria translated to
  StockScreenRunSpec + pattern/preset references, run through broker/planner/
  DAG, with goal-specific reporting preserved, lossless, no order placement
  without explicit confirmation. Goal-screen must not become a second screener.

## 5. standards.md + architecture + design patterns/principles/best practices — partially followed
- Followed so far: docs/architecture/standards/standards.md (TOGAF/C4, ITIL,
  COBIT, Zero Trust/OWASP), docs/architecture/foundations/technology/tech-standards.md (applicability),
  docs/architecture/ADD.md (SOLID/GRASP/GoF anchor #488),
  docs/operations/gitops.md, docs/agents/ux-architecture.md,
  docs/compliance/anti-drift.md, src/patterns/*, TDD/pins in same PR,
  thin routers, UI primitives, token-only styling.
- NOT yet fully evidenced: per-slice traceability (standard → requirement →
  ADR → implementation → test → evidence → owner, per tech-standards),
  C4 diagrams for the new broker/planner, ADRs for major shifts (MADR format),
  WCAG 2.2 AA for new tabs, OpenTelemetry/W3C trace context, SLSA/SBOM,
  OWASP ASVS / NIST SSDF / NIST AI RMF mapping for the new paths.
- Plan: standards-compliance slice per phase — a compliance matrix in each
  PR body, ADRs where a shift is major, and a final programme compliance
  report. No unsupported compliance/certification claims.

## 6. 15-factor — CORRECTION to earlier note, now in plan
- Earlier note (from docs/architecture/ADD.md alone) said 15-factor was
  awaiting its owner's definition and NOT defined. That container is
  inconsistent with other repo material, corrected here:
  docs/architecture/domains/application/screener.md and
  tests/fifteen_factor_and_usability.test.ts DO define 15 factors:
  1 One Codebase, 2 Explicit Dependencies, 3 Config in Environment,
  4 Backing Services as Attached Resources, 5 Build/Release/Run Separation,
  6 Stateless Processes, 7 Port & Protocol Binding, 8 Concurrency & Scale Out,
  9 Disposability, 10 Dev/Prod Parity, 11 Logs as Event Streams,
  12 Admin as One-Off Tasks, 13 API-First Design, 14 Telemetry &
  Observability, 15 Authentication & Authorization.
- NOT yet aligned: new stock code (spec, broker, future planner/tabs) has
  not been audited factor-by-factor; the existing test only asserts a
  self-declared COMPLIANT matrix, which is not evidence for new code.
- Plan: 15-factor audit slice — for each factor, evidence for the new
  stock code (config, backing services, statelessness, port binding,
  concurrency, disposability, parity, logs, admin tasks, API-first,
  telemetry, auth), gaps fixed or explicitly recorded, and ADD.md
  inconsistency noted (container vs screener.md/test) for the owning lane
  to reconcile. Do not claim 15-factor compliance until that audit passes.

## 7. Report replay from persisted data — sub-issue #2863 (added 2026-11-02, after this plan was first saved)
- Answer to "can we do it now?": No — runs persist canonical results/artifacts,
  but there is no replay button, no replay endpoint, and no pin proving a replay
  uses zero live calls and produces a byte-identical report.
- Required: same report from any given day from all fetched/enriched persisted
  data — validated criteria, pinned pattern version, resolved preset, universe,
  quotes, enrichment, indicators/scores, full set + standouts, artifacts — no
  live re-fetch, no re-charge, provenance to the original run. Missing persisted
  stage = marked partial and failed loudly, never silently filled from live data.
- Replay button surfaces: Reports tab ReportsPanel per-row
  (`?tab=screeners&view=reports`); RunDetailView "Replay this report" (original
  runId/date, pinned pattern version, persisted-data marker); Research Report
  subtab (`?tab=research&view=report`). NOT in New Screen
  (`?tab=screeners&view=new-screen`) — that is a new live screen.
- Timing recorded in #2863 / #2764 comments: after Slices 1-2 and Slices 3-7 /
  delivery consolidation, before cleanup, before patterns/presets tabs.

## 8. Producer/consumer persisted stages + queue pub/sub + throttling/batching — sub-issue #2869 (added 2026-11-02, after this plan was first saved)
- NOT already fully in scope: unified report pipeline
  (`src/services/unifiedReportPipeline.ts`, #914 / C4 #1329) is generate →
  store → serve with canonical `mas_reports` and single PDF owner
  `ReportAssetAgent` (#680), but screening stages run largely in-process — no
  universal rule that every stage persists output, publishes a queue message,
  and the next stage consumes it.
- Required: every stage (acquire, fetch, enrich, indicators/scores, filters,
  rank/grade, standouts, persist, shapeReport, deliver, plus planner/broker)
  takes persisted output + queue message (runId, stageId, artifact keys,
  provenance) as input, persists its output, then publishes an
  exactly-once-effect message (`runId+stageId`, delivery suppression by
  `(runId, destination)`). Report generation specifically: as soon as analysis
  is done, a message is queued and subscribed to by the report generator, which
  generates from persisted DB data only — never in-memory-only results, never a
  live re-fetch or re-rank inside report generation.
- Large volumes: throttled (rate/pacing tier, provider limits,
  `breakerDecorator`), batched (bounded batch size, shard pattern, checkpoint
  per batch in `mas_async_jobs`), completed fully — every batch accounted for,
  partial batches marked partial, missing batches retried to completion or
  failed loudly with a missing-batch manifest. Never silently truncated, never
  reported complete when batches are missing.
- Reuse, not a second system: Cloudflare Queues / Workflows / `mas_async_jobs`
  from #2621, one message catalog (`outcomeCatalog`), one recorder, one
  delivery bridge, `pipelinePolicy` retry budgets, DLQ / poison-message
  handling. Options chains are the large-volume example only; the options
  screening product itself remains #2621.
- #2869 is the prerequisite for replay #2863, and lands before cleanup.

## Order added to programme (after Slice 1 merges, Slice 2 retargets)
1. Options-reuse audit table in Slices 3-7 (no new slice, a gate in each)
2. AOP slice (aspects once, all paths)
3. Capability inventory + future extension points (before patterns/presets tabs)
4. Goal-screen sub-issue (before cleanup, so cleanup does not delete its path)
5. Standards-compliance matrix per PR + final report
6. 15-factor audit slice (before cleanup, so gaps are not locked in)
7. Producer/consumer stages #2869 (after Slices 1-2 and delivery, prerequisite
   for replay, before cleanup)
8. Report replay #2863 (after Slices 3-7 / delivery and #2869, before cleanup
   and before patterns/presets tabs — see reconciliation note below)
Then: patterns tab, presets tab, research subtabs, cleanup last, Pareto #2773,
FINRA/SEC #2772 — all as sub-issues of #2764.

### Reconciliation note (not a new decision — flag for the coordinator)
The #2863 timing ("after Slices 3-7 and delivery, before patterns/presets")
and the earlier programme order ("Slices 3-7, then patterns, presets,
research, cleanup") only reconcile if #2869 and #2863 both land between Slice 7
delivery and the patterns tab, and before cleanup. If #2869 is instead built
inside Slices 3-7, that still satisfies the prerequisite, but the coordinator
should confirm which placement it used rather than assuming both readings.

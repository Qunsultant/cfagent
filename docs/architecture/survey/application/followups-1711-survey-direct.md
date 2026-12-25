---
type: survey
status: snapshot
domains: [application]
capabilities: []
issue: null
adr: []
---

# Direct-call prerequisites survey — what happens when feed/enrich did NOT run

Task: read-only survey on fresh main. Do NOT file/update any issue, do NOT implement code.
Date: Mon 2026-11-23. Programme container #6324; N12 is #6337 (cross-family direct-caller survey).

## Fresh-main method (and one environment caveat)

- Main head verified via GitHub MCP `list_commits`: `e83f192e`, 2026-11-23T21:59:18Z
  ("docs(2764): neutralize provider-brand mention in platform-improvements survey").
- The sandbox blocked a fresh tarball/git fetch in this session: any process that
  performed network I/O got `Operation not permitted` on file writes (curl exit 23
  "Failed writing body", `git clone` failing on copying the template, python
  `urlretrieve` PermissionError) — while non-network writes (`echo >`, `cp`) worked.
  Worked around it by re-using the 21:28–21:39 UTC tree at
  `~/workspace/jstack-improvement/fresh-main/` and proving it current per file:
  per-path `list_commits` shows every traced file was last touched ≤21:10 UTC
  EXCEPT `src/services/researchPipeline.ts` (touched 21:33 by `5c090440`, feat(773)).
  That one file was re-verified line-by-line via MCP `get_file_contents` at head
  `e83f192e` (feed fallback :986, enrich :987, per-symbol fallback :1102-1108).
  Merges between the tree base and head (`5c090440`, #6301 `08fcdfa2`/`7a878e8b`,
  #6321 `5918129e` PDF, #6295 docs) touch none of the traced paths except
  `researchPipeline.ts`. All other line numbers below are therefore fresh-main
  line numbers; `researchPipeline.ts` numbers are the MCP-verified fresh ones.
- Fix 1 is NOT on main yet (PR #6331 pending per `~/workspace/ooda-end-to-end/fix1-status.md`);
  `feed_stage` is still at `researchPublish.ts:329` on fresh main.
- ADDENDUM (after this survey's trace, before delivery): main moved — new head
  `3f8a8deb` (22:08:17Z, "fix(5109): analyze leg executes the pipeline as engine
  step work") is the Fix 1 merge (#6331, confirmed via `list_commits`; MEMORY.md
  also records live verification 17:14–17:18 EST: manual run research:mwttperr-1,
  all 6 stages completed, 0 ideas / 14 rejected, PDF generates — but the ledger
  still lists the run as "skipped", broker "—", "no stages recorded"). Fix 1
  touches only the feed branch in `researchPublish.ts` (+ pin tests), so no other
  traced path in this survey is affected by it. Consequence for §8: the sequencing
  proviso is now satisfied — with Fix 1 live, turning on `requireStageInputs`
  converts silent re-fetch into the named error instead of into a deterministic
  failure. The ledger/stage-visibility disagreement the live run shows is
  consistent with this survey's findings (stage rows vs ledger are separate
  recorders) but was not itself traced here.
- Prepared Fix 1 work read: `~/workspace/ooda-end-to-end/work-fix1/` + `fix1-status.md`.
  Its branch (`work-fix1-fresh/.../researchPublish.ts:342-391`): feed branch calls
  `agent.runResearch({trigger, userLogin, runId?, brokerId?, mode?, feed, enrich?})`,
  sets `child = {status: "completed"}` + `legReport` when a report returns, and reads
  `legReport ?? (await agent.getLatest())`. It triggers on `effectiveSelection?.feed`
  only — feed present but enrich absent still goes through it, with enrich re-fetched
  inline per symbol by the pipeline (see §1).

## 1. The pipeline itself: direct calls self-heal inline, silently

`src/services/researchPipeline.ts` (fresh main, MCP-verified):

- :903 `runResearchPipeline(deps, config, opts)`; :986
  `const feed = opts.feed ?? (await runFeedStage(deps, config, { ...opts, runId }));`
  — feed NOT supplied → the pipeline re-runs the whole feed stage inline itself.
  Comment :984-985: "the feed stage output, or this pipeline's own fetch when the
  stage did not run (a direct caller, or a resumed run in another process)."
- :987 `const enrich = opts.enrich;` — no fallback at this line, but per symbol
  (:1102 `const enriched = enrich?.bySymbol[symbol]`) the else branch (:1105-1109)
  re-fetches `deps.provider.getTechnicals(symbol)` / `getCatalysts(symbol)` inline.
- So a direct `runResearch` WITHOUT feed/enrich neither fails nor proceeds with
  nothing: it silently re-executes both prerequisites inline, outside the engine
  (outside stage timeouts/retries/breaker/budgets, no stage artifacts, no resume,
  second fetch / second charge). This is the exact behaviour #6250 banned at the
  publish entry — but it survives INSIDE `runResearchPipeline`, unpinned.
- `runResearch` (`src/agents/research-agent.ts:730`) only threads feed/enrich through
  when present (:793-794 `...(req.feed ? {feed} : {})`, `...(req.enrich ? {enrich} : {})`);
  it never checks for their absence. `ResearchRunRequest` (:133-151) makes both
  optional. The provider also receives them (`buildProvider`, :620-621).

## 2. The publish entry: prerequisites present → deterministic failure

`src/agents/orchestrator/researchPublish.ts`:

- `selection` carries optional `feed`/`enrich` (:161-177); `effectiveSelection`
  preserves them (:253-267).
- :328-330: `if (effectiveSelection?.feed) { child = { status: "feed_stage" }; }`
  — no turn is dispatched, no `runResearch` is called.
- :348-349 guard: `child.status !== "completed"` → fail with
  `research_agent_turn_incomplete: Research agent finished with status feed_stage.`
  (plus task-ledger escalation). So today, when feed ran, analyze ALWAYS fails.
- :218/:235 contrast: the generate/deliver legs DO fail closed on missing input
  (`research_stage_report_missing`, `research_stage_publication_missing`).
  Analyze has no equivalent fail-closed on missing feed/enrich — only the
  feed-present failure above.
- The turn path (else branch, :332-347) passes trigger/userLogin/runId/brokerId/mode
  only — never feed/enrich. The tool it invokes, `run_options_research`
  (`research-agent.ts:254-262`), has no feed/enrich in its input schema either.
  So the turn path ALWAYS calls `runResearch` without prerequisites → §1 inline
  re-fetch. Net contract today in this residency: prerequisites present → fail;
  prerequisites absent → silently re-execute inline. Inverted.

## 3. The engine step: the fail-closed contract exists — but only in one residency

`src/supra/supraflo/adapters/researchPipelineJobs.ts`:

- Feed step :149-179, enrich step :181-210, analyze.ooda :265-324.
- Analyze reads feed/enrich from `ctx.input` (:283-293): `ctx.input.feed` (enrich
  output embeds its feed, `runEnrichStage` returns `{runId, asOf, feed, bySymbol}`,
  `researchPipeline.ts:827-845` fresh) or `ctx.input` itself when it has `.quotes`
  (feed output) / `.bySymbol` (enrich output).
- :294-298: `if (deps.requireStageInputs && (!feed || !enrich)) throw new Error(
  "research_stage_input_missing: the workflow-resident analyze stage requires the
  persisted feed and enrich outputs.")` — the fail-closed contract, named error,
  already written and pinned (`tests/research_workflow_stage_inputs_6093.test.ts`).
- `ResearchStepDeps.requireStageInputs?` (:83) is optional, default off.
- Feed/enrich steps return `{stage, runId, status: "not_configured"}` stubs when
  their dep is unwired (:161-167, :190-196) — with the guard off, analyze then
  proceeds on the stub and the pipeline re-fetches inline.
- Production deps `createWorkflowResearchStepDeps` (`src/supra/supraflo/adapters/researchWorkflowStageDeps.ts`):
  :63 `requireStageInputs: true`; :15-17 comment says a missing input "is a coded
  stage-input failure — never a silent re-fetch in the workflow residency";
  :83-96 `runOodaAnalysis` calls the orchestrator door's `runResearchAndPublish(stage:
  "analyze", feed, enrich)` and throws unless `success && report`.
  This is wired ONLY into the ThinkWorkflow residency
  (`src/workflows/jobPipelineWorkflow.ts:414`).
- The HTTP route residencies do NOT opt in: POST `/api/research/run` manual
  (`src/agents/routes/screenerResearch.ts:659-727`, researchDeps :670-705, no
  `requireStageInputs`) and `/research/scheduled-tick` (:864-915, researchDeps
  :872-907, no `requireStageInputs`). Their `execute` passes `runCtx.feed/enrich`
  through to `triggerManualResearch` / `triggerScheduledResearch`
  (`src/services/researchTriggers.ts:54-60`, `:69-78` — thin pass-throughs; the
  scheduled one publishes with NO selection at all when neither feed nor enrich
  is present, i.e. a full run with no stage).

## 4. The A2A door: a direct caller by the code's own words, no engine job

- `src/agents/researchA2aDispatch.ts:194-198`: `research.run` builds
  `req = {trigger, userLogin}` — no feed, no enrich, no runId, no brokerId/mode
  (only optional `configOverride`) — then `executor.runResearch(req)`.
- `src/agents/research-agent.ts:559-569`: `handleA2A` binds the executor to
  `runResearch: (req) => this.runResearch(req)` on the service identity's
  `research:<login>` instance. No engine job is created; no stage is recorded.
  `runResearch` → pipeline → §1 inline re-fetch of feed + per-symbol enrich.
- `research-agent.ts:674` comment: "Direct callers (runResearch itself, the A2A
  executor) already run on the tenant instance and are unchanged."

## 5. The direct_rollback flag: no prerequisites, no engine, fabricated rows

`src/workflows/researchScreenEngine.ts`:

- Gate :66-79 `isResearchEngineCutoverEnabled`: engine is the default; the direct
  branch exists solely behind `research_engine_direct_rollback`
  (`src/features/featureFlagPorts.ts:70,131`).
- Branch :221-247: `input.execute({runId, engineJobId})` — NO feed, NO enrich —
  and every stage's visibility is fabricated as `status: "unknown"` with the
  comment "Direct rollback has no durable per-stage checkpoint."
- In the route residencies this execute becomes a full publish with no selection
  → turn → §1 inline re-fetch. Emergency-only by design; tracked for
  record-or-remove by N6 #6330 (OPEN, verified) — the flag is NOT this survey's
  subject, but the rollback path is one more caller that runs analyze with no
  prerequisites and no failure.

## 6. Where feed/enrich outputs are persisted, and how analyze consumes them

- NOT in agent storage: `ResearchAgent.runFeedStage` (:633-646) and
  `runEnrichStage` (:649-...) compute and RETURN the output; no `ctx.storage.put`.
- They live only as engine step artifacts: `JobPipelineControl.execSteps`
  (`src/services/jobPipelineEngine.ts`) chains batch steps as `current = out`
  (:3917-3951 — each step's output is the next step's `ctx.input`, built at
  :3827 `input: stepInput`); each output is persisted by `writeArtifact`
  (:2830-2843, `deps.stores.artifacts.putArtifact(runId, key, value)`, keyed
  `<path>/step-N[/shard-...]`, or in-memory `ctx.memory` when the run is
  in-memory) and read back on resume by `readArtifact` (:2811-2818). The stage
  checkpoint ledger is persisted separately (`persistLedger`).
- The REPORT is persisted separately: `ResearchAgent.persistRun` (:1469-1484)
  writes `research:latest` (:127, :1471) + history (max 20) + the runs port;
  `getLatest()` (:946-948) reads `research:latest` on the tenant instance.
- Consequence: "persisted feed/enrich" means "in this engine run's artifact
  store". Any direct caller, and any resumed run in another process, has no
  access to them — which is exactly why the pipeline's comment names those two
  cases as the inline re-fetch case (§1).

## 7. Other direct-call sites found (same pattern)

- Stage-control re-run (`screenerResearch.ts:784-798`): `runOodaAnalysis` calls
  `triggerManualResearch` with runId/brokerId/mode only — no feed/enrich, no
  `stage: "analyze"` — a per-stage "rerun analyze" silently re-runs the
  prerequisites inline.
- MCP `run_research_job` (`src/mcps/openaimp/researchJobCommands.ts:120-135`,
  registered `src/mcps/openaimp/commands.ts:1970`): dispatches
  `dispatchResearchEngineRun` with NO `researchDeps` and a stub
  `execute: async () => ({dispatched: true, trigger, stages})`. Analyze.ooda
  then returns the stub as its "report" (0 ideas); feed/enrich steps return
  `not_configured`. The engine job completes, having done no research and
  raised no error. Asymmetry worth noting: stage control through the same
  command DOES fail closed — `executeResearchStageControl` throws
  `FAILURE_RESEARCH_DEPS_MISSING` without explicit researchDeps
  (`researchScreenEngine.ts:597-601`, and the default `runOodaAnalysis` stub
  throws in prod, :602-613; `createDefaultResearchStepDeps`,
  `researchPipelineJobs.ts:371-393`, throws the same in prod). The full-run
  dispatch has no equivalent guard. (Code-read finding; live MCP behaviour not
  probed.)
- Mesh door `runDeterministicResearchViaDoor` (`src/agents/orchestrator/meshResearchDoor.ts:105-110`):
  `execute` ignores `runCtx` and returns a deterministic stub — but it has NO
  production caller in `src/` (only tests), so dormant, not a live bypass.
- #6250 pins forbid the literal `agent.runResearch(` only inside the publish
  entry's dispatch section (`tests/research_agent_throw_fallback_1387.test.ts:60`;
  `tests/agent-fallback-observability.test.ts:55,95`). The pipeline's internal
  self-heal (§1) is unpinned.

## 8. Recommended contract: require the prerequisites inside the engine

Answer to the underlying point ("analyze is supposed to analyze"):

**Recommend: require the prerequisites — fail closed with the existing named
error — for every call inside the engine; keep inline re-fetch only as the
defined behaviour of the genuinely-direct entries (A2A door, agent turn), and
record it rather than leaving it silent.**

- Fail-closed is the contract the code already chose for the workflow residency
  (`requireStageInputs` + `research_stage_input_missing`, §3). What is missing
  is only wiring: set `requireStageInputs: true` in the route residencies'
  `researchDeps` (manual + scheduled tick) and in the stage-control re-run
  deps. No new mechanism, no new error, no new store. Fix 1 must land first
  (or with it): today the present-prerequisites case fails at the feed_stage
  guard, so turning the guard on without Fix 1 would convert silent re-fetch
  into a deterministic failure — the two land together, Fix 1 then the flag.
- "Run them inline first" is what the code does today and is the worst option
  for analyze: it preserves the #6250-banned bypass one layer down, keeps the
  inverted contract (prereqs present → fail, absent → silently work), runs the
  fetch outside the stage's timeout/retry/breaker/budget, and makes the run's
  stage ledger lie about what ran.
- "Proceed with a defined degraded behaviour" is only honest if the degradation
  is recorded. Today it is not: nothing marks that feed/enrich were re-fetched
  inline, and the report does not say so. The pipeline already has the honest
  pattern elsewhere (universe refusal → coded `dataRefusal`; history deps
  degrade to honestly-null). If degraded proceeding were ever chosen, it would
  need a recorded limitation + stage rows saying so — a bigger change than
  flipping the existing flag on.
- For the A2A door and the agent turn: they are direct entries by design (no
  engine job, no stage outputs to consume), so they cannot "require" engine
  prerequisites. Their defined behaviour stays inline re-fetch — but it should
  be named, not silent: the report/limits should record that feed/enrich were
  executed inline rather than consumed as engine stages.
- Separate items the contract decision should not swallow: the MCP
  `run_research_job` stub dispatch (fix it to wire real deps / fail closed, or
  remove the run path — it currently mints a no-op engine job); the
  `direct_rollback` flag (already N6 #6330).

## 9. Recommended issue home: NEW sub-issue under #6324 (not an N12 update)

- N12 #6337 (OPEN, parent #6324, verified by read-back) says in its own body:
  "Research is already answered (see above) — record it, do not re-survey it as
  an open question." This survey overturns that premise for research: the
  research direct-call contract is NOT settled — two contracts exist, the
  fail-closed one is off in the live route residencies, and silent inline
  re-fetch is the live behaviour everywhere else. Updating N12 would contradict
  its filed scope and bury a decision + small build inside a survey-only issue
  (its Reuse class is "survey … it does not build").
- The item is a decision + small build (turn on `requireStageInputs` in the
  route residencies; record the A2A/turn inline behaviour; fix/remove the MCP
  stub dispatch), not a survey — it fits the programme's pattern of one issue
  per decision/build (cf. N6, N7, N10 as their own issues).
- Distinct from N6 #6330 (direct_rollback record-or-remove): cross-reference
  it, do not merge into it — the contract question covers all engine
  residencies plus A2A/turn, not just the flag.
- Suggested title: "Analyze direct-call contract: require persisted feed/enrich
  in every engine residency (`research_stage_input_missing`), record the
  A2A/turn inline behaviour". Suggested content: §1-§8 above as evidence, the
  Fix-1-then-flag sequencing, and the MCP stub dispatch as a sub-item.
- N12 itself needs only a one-line correction (its "research is already
  answered" premise is overturned — pointer to the new issue); that is for the
  parent to decide when filing, not part of the new issue's work.

## Open / not verified here

- Live behaviour of the MCP `run_research_job` stub dispatch was not probed
  (code-read only: class body + registration).
- Whether the scheduled-agent host composition's `createDefaultResearchStepDeps()`
  stub interacts with the nightly path was not fully traced (out of scope for
  the direct-call question; the ThinkWorkflow residency at
  `jobPipelineWorkflow.ts:414` is the live fail-closed one).
- Fix 1 (PR #6331) merge state was not re-checked in this survey beyond the
  fix1-status.md record and the `feed_stage` line still present on fresh main.

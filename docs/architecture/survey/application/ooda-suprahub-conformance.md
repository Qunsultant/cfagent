---
type: survey
status: snapshot
domains: [application]
capabilities: [SupraAud, SupraBox, SupraCap, SupraExe, SupraExp, SupraFlo, SupraHub, SupraKno, SupraLin, SupraMkt, SupraPay, SupraPre, SupraPub, SupraQue, SupraRec, SupraReg, SupraRes, SupraRev, SupraSec, SupraSet, SupraSim, SupraSku, SupraSoc, SupraSub, SupraSyn, SupraTap, SupraTik, SupraVia, SupraWay, SupraWho]
issue: null
adr: []
---

# OODA research job — SupraHub conformance

Research only. No repo changes, no issues, no PRs, no pushes.

- **Surveyed tree:** fresh shallow clone of `Qunsultant/cfagent` main at
  `~/workspace/ooda-conformance-tree`, HEAD `0db6575` (2026-12-03 05:31:47 UTC).
- **Date of this report:** 2026-12-03.
- **Scope:** the OODA research pipeline under epic #5109 — the `research` /
  `oodares` job, six stages feed → enrich → analyze → generate → deliver →
  evaluate. Every claim below cites a file:line read on that tree. Where a
  claim could not be traced to a host or a code path, that is stated, not
  guessed.

## Headline answers

1. **Which SupraHub capabilities does the OODA research job conform to?**
   It **uses at runtime**: SupraRes, SupraFlo, SupraReg, SupraTik,
   SupraTap, SupraRec, SupraExp, SupraVia, and (partially) SupraSet,
   SupraPre, SupraLin, SupraKno, SupraSec. It **does not use at runtime**,
   despite a doc claiming the capability for it: SupraWho (the carrier is
   resolved at ingress and then discarded) and SupraPub (the research
   deliver leg is a bespoke implementation, not the one delivery path). It
   does not touch SupraQue, SupraBox, SupraSim, SupraAud, SupraCap,
   SupraExe, SupraPay, SupraSub, SupraRev, SupraSyn, SupraSoc, SupraMkt,
   SupraSku, or any named SupraWay. **Caveat first:** the capability
   inventory itself is inconsistent on fresh main — see Finding 0.
2. **Is the OODA research job defined as a job in the SupraFlo catalogue?**
   There is no separate "SupraFlo catalogue": the catalogue function is
   SupraReg's, and the job **is** defined in two of its three registries —
   `config/job-catalogue.json` (`nightly-research`) and
   `JOB_DEFINITION_SPECS` (`research` / `oodares`) — and the engine
   dispatch reads the spec. It is **not** in `workflowCatalog.ts`
   (0 hits for "research"): feed and research are chain shapes, not
   families. Two corrections to the brief's "known facts": the spec
   catalogue holds **four** keys on fresh main, not two (screener, feed,
   goalScreen, research).
3. **Does each and every line of the OODA research path run on SupraFlo R2?**
   **No.** No research stage body computes on R2 today. The dispatch has
   three branches and every one of them keeps stage compute off R2: the
   workflow (R2) branch exists but every research stage dep refuses by
   name until the research D1 rebind (#6892) lands, so a dispatched run
   fails at the first stage; the sync branch runs the engine and all six
   stage bodies in-process inside Durable Objects; the direct-rollback
   branch runs `runResearchAndPublish` directly in the DO. Per-stage
   re-run/resume/replay is sync-only by construction. The full non-R2
   enumeration is in §3.

## Finding 0 — the capability inventory disagrees with itself on fresh main

Before any per-capability verdict can be final, the denominator is
unsettled. Three different counts live in the docs on this tree:

| Source | Count | Evidence |
|---|---|---|
| `docs/supra/supralab.md` §1 naming hierarchy | **23** | "the twenty-three capabilities above" and "These twenty-three names are canonical" (`docs/supra/supralab.md`, §1, tree at lines 27–51) |
| `docs/supra/supralab.md` §2 layer matrix | **24 rows** | 24 `Supra*` rows counted in the §2 table, including SupraSku |
| `docs/supra/supraflo.md` header | **29** | "how the twenty-nine capabilities relate" (`docs/supra/supraflo.md:3-4`) |

- **SupraRes is absent from `docs/supra/supralab.md` entirely** — 0 hits
  for `SupraRes` in the file — even though `docs/supra/suprares.md`
  exists and claims OODA ("OODA research is job `research`/`oodares`",
  `docs/supra/suprares.md`, §2). SupraRes is therefore a capability with
  a doc and a job but no seat in the capability map.
- **SupraSku appears only in §2** (product-master row), not in the §1
  hierarchy — the 23-vs-24 gap is exactly SupraSku.
- The 29 figure (supraflo.md header; also the count reported on
  2026-12-02) does not match either supralab.md count on fresh main.
  **Do not repeat "29 capabilities" until the map is re-verified; the
  doc that owns the map says 23/24.**

The per-capability verdicts in §1 are therefore given against the
capability docs as they stand, with the inventory discrepancy flagged
rather than silently harmonized.

## 1. Which SupraHub capabilities does the OODA research job conform to?

Verdict key: **USED** = the research path invokes it at runtime.
**PARTIAL** = invoked at runtime for part of its contract, with a named
gap. **CLAIMED, NOT USED** = a doc claims the capability for this path
but the code path does not invoke it. **NOT USED** = no code path in the
research dispatch touches it.

### 1.1 USED at runtime

#### SupraRes — USED (defines the job)

- Doc claim: "SupraRes owns screening and research: every screen that
  selects symbols from a universe, every hypothesis and research artifact,
  and every discovery run that turns data into a candidate. Screens,
  goals, OODA, hunts, discovery, options scans, and stock scans are
  SupraRes work." (`docs/supra/suprares.md:11-16`). "SupraRes does not
  execute jobs. It defines what a screen looks for… SupraFlo executes
  the screen run; SupraTik decides when it fires"
  (`docs/supra/suprares.md:17-19`).
- Code: the job is defined as SupraRes work in
  `src/supra/supraflo/core/jobDefinitionCatalog.ts:352-371` (`research`, shortId
  `oodares`, "the six-stage nightly OODA options research pipeline:
  feed → enrich → analyze → generate → deliver → evaluate"), loaded by
  `buildResearchJobDefinition` (`src/supra/supraflo/adapters/researchPipelineJobs.ts:539`,
  `jobDefinitionSpec("research")` at :543) and executed as
  `research:<runId>` by `dispatchResearchEngineRun`
  (`src/workflows/researchScreenEngine.ts:325`).
- **But see §1.2/§3:** suprares.md §4 also claims "Stock/options
  screens, goal screen, OODA, opportunity hunt, and discovery run on R2
  (A3, #6798 merged and live)." That claim is **false for OODA stage
  bodies** on this tree — the R2 stage deps refuse (see §3.2).

#### SupraFlo — USED (the only executor; the engine is the dispatch)

- Doc claim: "SupraFlo is the **only executor**… SupraVia admits work…
  SupraWho carries the validated execution context… SupraTik decides
  when work fires… SupraQue carries signals; none of those executes."
  (`docs/supra/supraflo.md:33-44`). "Residency is where a run
  executes… R1 sync-host — ScheduledAgent Durable Object… R2 workflow —
  `JobPipelineWorkflow`… R3 in-memory — tests only."
  (`docs/supra/supraflo.md:62-78`). "R2 stays R2… anything started on R2
  computes on R2 and never wanders to a Durable Object."
  (`docs/supra/supraflo.md:82-88`).
- Code: every entry point funnels into `dispatchResearchEngineRun`
  (`src/workflows/researchScreenEngine.ts:325`), which builds the
  definition (`:441`) and runs it through `JobPipelineControl`
  (`src/services/jobPipelineEngine.ts`, via the ONE factory
  `createJobPipelineControl`, `src/services/jobPipelineControlFactory.ts:146`).
  `JobPipelineControl` is a plain host-agnostic engine class; the host
  is chosen by the dispatch branch, not by the engine.
- **Conformity gap (see §3):** the run does not satisfy the "R2 stays
  R2" rule — no stage body computes on R2, and the sync branch computes
  in DOs by design.

#### SupraReg — USED (the job is registered; the dispatch reads the registry)

- Doc claim: "SupraReg owns registry discipline: every
  platform-selectable thing has one registered identity, one validating
  reader, and one resolution path." (`docs/supra/suprareg.md:9-13`). "Registration is not execution. A
  registered job/step/capability still needs SupraFlo to run it,
  SupraTik to fire it, SupraSet to configure it, and SupraRec to
  record it." (`docs/supra/suprareg.md:24-27`).
- Code, three registries, all live for this job (detail in §2):
  `config/job-catalogue.json` (`nightly-research`, line 1);
  `src/supra/supraflo/core/jobDefinitionCatalog.ts:352` (`research` spec);
  `JobStepRegistry` via `registerResearchSteps(createBuiltinStepRegistry(), …)`
  (`src/workflows/researchScreenEngine.ts:568`, sync branch) and
  `createJobPipelineWorkflowDeps` (`src/workflows/jobPipelineWorkflow.ts:338`).
- Venue refusal by name is also SupraReg behavior in the path:
  `resolveResearchVenue` refuses a misspelt mode / unsupported
  broker × mode pair with a coded 400
  (`src/server/routes/handlers/screenerResearch.ts:736-751`).

#### SupraTik — USED (decides when the scheduled run fires)

- Doc claim: "SupraTik is temporal scheduling… It owns **when work
  starts** and nothing else… It is a dispatcher/door into SupraFlo — it
  executes nothing." (`docs/supra/supratik.md:14-17`).
- Code: the scheduled entry is `ScheduledAgent.runResearchSchedule`
  (`src/agents/scheduled-agent.ts:2038`) → `executeScheduleCallback`
  case `"runResearchSchedule"`
  (`src/agents/orchestrator.ts:697-707`) → `executeResearchScheduleRun`
  (`src/agents/orchestrator.ts:906`) → `dispatchResearchEngineRun`
  with `trigger: "scheduled"` (`src/agents/orchestrator.ts:963+`).
  The catalogue entry carries the cadence
  (`config/job-catalogue.json`, `nightly-research`,
  `defaultIntervalSeconds: 2592000`, created paused).
- Gap, stated in the docs not the code: the firing machinery is still
  DO-resident (ScheduledAgent DO + Orchestrator DO RPC); the control
  plane moving off the DO is part of the R2 parity programme
  (`docs/supra/supratik.md:55-60`; `docs/supra/supraflo-r2-parity.md`,
  "Remaining" item 2, "Scheduled goals are DO-resident").

#### SupraTap — USED (feed stage reads provider data through adapters and stored copies)

- Doc claim: "SupraTap owns market-data ingestion and normalization:
  providers, feeds, universes/index lists, and feature inputs… A read
  serves from that copy; a read never fetches."
  (`docs/supra/supratap.md:9-13`). "Universes are data, not queries…
  refreshed by the feed job's universe-hydration step."
  (`docs/supra/supratap.md:18-21`).
- Code: `ResearchAgent.runFeedStage`
  (`src/agents/research-agent.ts:633-647`) builds a provider via
  `buildProvider` (`:574`), which resolves Yahoo history deps and a
  Nasdaq universe route bundle ("a bundle failure degrades to
  undefined, and listings() then degrades to empty — never a direct
  fetch", `:585-602`) and constructs `PlatformResearchDataProvider`
  with a `chainFeed` dataset store (`createFeedDatasetAdapter`, `:617`).
  The enrich stage follows the same provider shape
  (`src/agents/research-agent.ts:656+`).
- Note the boundary: the research feed *stage* is not the R2 feed
  *job*. SupraTap's §3 boundary ("Feed pulls run as SupraFlo jobs
  (parameterized feed jobs, R2 by default)") describes the feed job,
  not this stage, which fetches through the provider adapter inside
  the ResearchAgent DO.

#### SupraRec — USED (D1 is the run ledger for this job)

- Doc claim: "SupraRec owns the platform's single run-ledger contract:
  what a run record is, what each stage must record about its own
  work, where those records live, how stored report bodies are linked…"
  (`docs/supra/suprarec.md:9-14`). "Since #6101 the production home is
  D1 (`job_run_records`); the same-named DO table is frozen pre-cutover
  history." (`docs/supra/suprarec.md:40-44`). "D1 is the one place for
  checkpoint/run/stage records. The R2 bucket holds report/format
  bodies only; D1 records point at those objects through minted refs."
  (`docs/supra/suprarec.md:76-84`).
- Code: both dispatch branches record to D1. The route passes
  `d1: resolveResearchD1()` (AGENT_DB)
  (`src/server/routes/handlers/screenerResearch.ts:729-730, 766`); the
  scheduled dispatch passes `d1: this.env.AGENT_DB`
  (`src/agents/orchestrator.ts:963+`); stage events go to D1
  `job_stage_events` via `createD1JobStageEventStore`
  (`src/workflows/researchScreenEngine.ts:560-563`); the workflow
  branch resolves D1 stores via `researchWorkflowResidency`
  (`src/supra/supraflo/adapters/researchWorkflowHost.ts:53-60`). The report body
  lands in R2 with the D1 row pointing at it (§1.1 SupraKno).
- Known gaps already tracked, not re-litigated here: #6369 (research
  bodies don't carry `body.stages`), #5769 (`mas_async_jobs` as a
  second ledger), #6276 (malformation defect).

#### SupraExp — USED (the OODA page is the manual entry surface)

- Doc claim: "Research — Stock + options screening; idea discovery;
  reading; reporting; AI Search. Surfaces: Screeners (stock +
  options), Research Hub, reports, AI Search."
  (`docs/supra/supraexp.md:55-57`). "SupraExp renders and gathers. It
  executes nothing (SupraFlo)…" (`docs/supra/supraexp.md:20-23`).
- Code: the OODA page triggers the manual door
  (`src/client/jobsApi.ts:320-326`, `triggerResearchRun()` posts
  `POST /api/research/run`); the page reads run stages
  (`GET /research/runs/:runId/stages`,
  `src/client/OodaResearchPage.tsx:7`) and per-stage control posts
  (`POST /research/runs/:runId/stages/:stageId`,
  `src/client/options/ResearchRunsPanel.tsx:49-50`).

#### SupraVia — USED (explicit doors; dispatch, not execution)

- Doc claim: "SupraVia owns ingress: the gates through which work,
  requests, and signals enter SupraHub. A request enters through a
  named door — an explicit Worker route, a mesh door, a chat/MCP/API
  door, a schedule door, or an event door… Doors dispatch, they do not
  execute." (`docs/supra/supravia.md:9-13, 26-28`).
- Code: the three named doors for this job are the explicit Worker
  route `POST /research/run`
  (`src/server/routes/handlers/screenerResearch.ts:732`), the MCP door
  (`src/mcps/openaimp/researchJobCommands.ts:141`, `dispatchResearchEngineRun`
  via `createWorkflowResearchDispatch`), and the schedule door
  (`ScheduledAgent.runResearchSchedule`,
  `src/agents/scheduled-agent.ts:2038`). The route is invoked from
  `routeRequest` (`src/agents/orchestrator/routeRequest.ts:830-844`).

### 1.2 PARTIAL — used for part of the contract, with a named gap

#### SupraSet — PARTIAL (config resolution happens; the stored half is DO-resident, not one store)

- Doc claim: "SupraSet owns configuration as a platform capability:
  one canonical [configuration]…" (`docs/supra/supraset.md:9-11`).
  "That is the target rule. It is not yet fully true on main:
  SupraFlo's configuration consolidation is programme #6899"
  (`docs/supra/supraset.md:15-17`).
- Code: the dispatch resolves stage modes and limits from two
  sources — deployment carriers (`resolveResearchStageModes`,
  `resolveResearchStageTimeouts`, `resolveResearchStageRetryBuckets`
  from `input.env`, `src/workflows/researchScreenEngine.ts:445-465`)
  and the owner's stored overrides (`storedStageModesFor`,
  `storedResearchLimitsFor`, `src/services/researchTriggers.ts:129-155`,
  read in both the manual route
  (`src/server/routes/handlers/screenerResearch.ts:757-761`) and the
  scheduled dispatch (`src/agents/orchestrator.ts:955-960`)).
- Gap: the stored half is read through `agent.getResearchConfig()`
  (`src/services/researchTriggers.ts:135, 165`), which is
  `this.configService().load()` on the ResearchAgent DO
  (`src/agents/research-agent.ts:534-536`) — per-login DO storage, not
  the one SupraSet store. That is the #6899 consolidation gap, in this
  path's own shape.

#### SupraPre — PARTIAL (the breaker guards the feed stage; the full risk engine is not this path)

- Doc claim: "SupraPre owns deterministic pre-execution and real-time
  risk: limits, circuit breakers, kill switches. Its product is the
  refusal, by name…" (`docs/supra/suprapre.md:9-12`). "Guards exist…
  the full deterministic risk engine is incomplete."
  (`docs/supra/suprapre.md:33-36`).
- Code: the feed stage's provider calls run behind the durable
  circuit breaker — `ETradeService` takes a breaker registry
  (`src/services/etrade.ts:84, 122-151`, `defaultBreakerRegistry()`
  from `src/breakers/createBreakerPorts.ts:14`) and wraps calls with
  `withBreaker` / `breakerFor("etrade")`
  (`src/services/etrade.ts:13, 646, 707`). This is the breaker whose
  hydration defect #6926 fixed (PR #6945).
- Gap: no other SupraPre mechanism (limits as versioned D1 records,
  kill switches) is invoked by the research dispatch; the doc's own
  "full deterministic risk engine is incomplete" stands.

#### SupraLin — PARTIAL (run-level trace exists; per-stage analyze trace does not; lineage is incomplete)

- Doc claim: "SupraLin owns lineage, observability, and audit trace
  over SupraRec records: the trace from decision to record. It
  observes and traces; it never executes and it does not own the run
  ledger." (`docs/supra/supralin.md:9-13`). "Audit, OTel, and trace
  over SupraRec records exist… End-to-end lineage is incomplete."
  (`docs/supra/supralin.md:29-32`).
- Code: the ONE factory wires "the OTel run-settled observers +
  journal… exactly once"
  (`src/services/jobPipelineControlFactory.ts:146-162`), and the OODA
  dispatch builds through it "so this run emits `job.run.settled`"
  (`src/workflows/researchScreenEngine.ts:544-547`). The MCP door
  audits `mcp.tool_called`
  (`src/mcps/openaimp/researchJobCommands.ts:150-158`).
- Gap: run-settled is the trace that exists; the analyze turn emits no
  spans (#5088, CISO lane, open), and the doc states end-to-end
  lineage is incomplete. SupraLin observes this run; it does not trace
  it end to end.

#### SupraKno — PARTIAL (the report is stored as a searchable record; the knowledge graph is not this path)

- Doc claim: "SupraKno owns institutional memory: reports, search,
  and stored knowledge. It is the searchable record — what the
  platform knows, retrievable by content and by selection, with
  provenance references…" (`docs/supra/suprakno.md:9-12`). "Reports
  and search are live… the unified knowledge graph is incomplete."
  (`docs/supra/suprakno.md:33-37`).
- Code: the generate leg stores the report via
  `generateAndStoreResearchReport`
  (`src/agents/orchestrator/researchPublish.ts:95-170`), whose
  canonical copy is stored "via the #308 seam on D1 `agent_reports`
  (#6101 step 8) — the table the Reports tab (#318) and AI Search
  read" (`:171-174`); PDF/XLSX/CSV artifacts are generated alongside
  (`:119-160`) with bodies in R2 per the SupraRec D1→R2 linkage.
- Gap: the stored report is a record with provenance; the unified
  knowledge graph the doc names as incomplete is not involved in this
  path.

#### SupraSec — PARTIAL (trust is decided at ingress; the decision does not travel into the run)

- Doc claim: "SupraSec owns security and trust: identity, access,
  membership, policy enforcement, and threat detection."
  (`docs/supra/suprasec.md:9-12`). "SecurityHub and IAAA are live…
  Threat detection and containment are incomplete."
  (`docs/supra/suprasec.md:25-28`).
- Code: the DO shell resolves the platform context once per request
  (`doRoutePlatformContext`, `src/agents/orchestrator/routeRequest.ts:196-198`),
  and that resolver calls `resolveExecutionContext` with the IAAA PDP
  as the roles authority
  (`src/security/platformContext.ts:17, 80, 408`). Sign-in gates the
  surface; the research route additionally refuses an unowned/blank
  login (`src/agents/orchestrator/researchPublish.ts:232-243`,
  `FAILURE_RESEARCH_OWNER_MISSING`,
  `src/workflows/researchScreenEngine.ts:333`).
- Gap: the resolved trust decision does not travel into the run — see
  SupraWho below. Threat detection (incomplete per the doc) plays no
  part in this path.

### 1.3 CLAIMED, NOT USED — a doc claims the capability for this path; the code path does not invoke it

#### SupraWho — CLAIMED, NOT USED (carrier resolved at ingress, discarded at the dispatch)

- Doc claim: "SupraWho owns the one execution-context carrier: the
  validated context that answers who is executing, by whom the work
  was initiated or delegated, whom the execution is for, and whose
  tenant/workspace/account scope it runs under. Every door, workflow,
  agent, tool, and ledger write that needs acting identity carries
  SupraWho's context; no surface invents its own identity tuple."
  (`docs/supra/suprawho.md:9-14`). "`resolveExecutionContext()` is the
  only constructor." (`docs/supra/suprawho.md:33-38`).
- Code, against the claim, in three places:
  1. The route handler receives the resolved context and discards it:
     `execution: ExecutionContext | undefined` then `void execution;`
     (`src/server/routes/handlers/screenerResearch.ts:320, 328`).
  2. The publish entry is called with the pair as `undefined`:
     `runResearchAndPublish(undefined, undefined, …)`
     (`src/agents/orchestrator.ts:1443`), and the function voids both
     (`src/agents/orchestrator/researchPublish.ts:220-221`) — as do
     `generateAndStoreResearchReport` (`:106-107`),
     `deliverResearchReport` (`:656-657`), and
     `sendResearchSummaryEmail` (`:872-873`).
  3. `dispatchResearchEngineRun` takes no execution context at all
     (`src/workflows/researchScreenEngine.ts:325-340`); the engine's
     `JobStepContext` carries run coordinates, not the SupraWho carrier.
- What the path actually carries instead: the legacy local carrier
  `ScreenerExecutionContext = { userLogin: string; environment?: TradingMode }`
  (`src/agents/orchestrator/scheduleMaintenance.ts:39`), via
  `getScreenerExecutionContext` (`:89-97`) wired into the route deps
  (`src/agents/orchestrator.ts:465, 655, 667`). SupraWho's own doc
  names it as legacy: "Legacy `ScreenerExecutionContext`
  (`{ userLogin, environment }`) still exists for schedule
  maintenance. It is a legacy local carrier to converge, not a second
  SupraWho contract." (`docs/supra/suprawho.md:76-79`). Convergence
  is #6998 / #6739, both open.
- Verdict: SupraWho is **not** conformed to by the research path at
  runtime. The ingress resolution (SupraSec, above) is real, but the
  carrier stops at the door.

#### SupraPub — CLAIMED, NOT USED (the research deliver leg is bespoke, not the one path)

- Doc claim: "SupraPub owns the one delivery/publishing path for run
  outputs: resolving whether a completed run output should be
  published, sending it through the configured channels, and recording
  the outcome as evidence." (`docs/supra/suprapub.md:9-13`). The path
  is `resolveManualDelivery` (`src/services/pipelinePolicy.ts`,
  precedence envelope > settings > env > default,
  `docs/supra/suprapub.md:31-35`) and the generic deliver step
  `deliver.apply` (`src/services/deliverPipelineJobs.ts`) with
  per-channel outcomes persisted through the delivery-dataset port and
  verified by a following `store.apply` stage (#6895)
  (`docs/supra/suprapub.md:61-85`).
- Code, against the claim: the research deliver stage is
  `deliverResearchReport`
  (`src/agents/orchestrator/researchPublish.ts:638-858`), which uses
  **none** of that path — no `resolveManualDelivery`, no
  `deliver.apply`, no delivery-dataset write (grep for
  `deliveryDataset|delivery.apply` in `researchPublish.ts`: no hits).
  Instead it sends Slack via `deliverGatedSlack` (`:720-750`), email
  via cfpay or `ETradeEmailTradingService` gated on the research
  config's `autoEmail`/`emailTo` (`:752-830`), and a webhook via
  `ETradeWebhookService` on `OUTBOUND_WEBHOOK_URL` (`:833-858`),
  with a HITL hold via `createReportConfirmation` (`:685-711`).
- The research spec itself confirms the bypass: its deliver step is
  `noop` (`src/supra/supraflo/core/jobDefinitionCatalog.ts:352-371` — all six
  children are `noop` except analyze `analyze.ooda` and evaluate
  `evaluate.apply`); delivery happens inside `runResearchAndPublish`,
  not in a `deliver.apply` stage. The bespoke leg does record named
  per-channel reasons (`:725-727, 808, 844`), which resembles
  SupraPub's named-skip discipline — but it is a second implementation
  of it, not the one path.
- Verdict: SupraPub is **not** conformed to by the research path at
  runtime. (The stock screener spec v4, by contrast, does use
  `deliver.apply` + deliver→store — `docs/supra/suprapub.md:79-85`.)

### 1.4 NOT USED

- **SupraQue — NOT USED.** "SupraQue owns event-driven transport:
  queues, events, and DLQs." (`docs/supra/supraque.md:9-13`). The
  research dispatch passes `publisher: null` in both the workflow
  define-control (`src/supra/supraflo/adapters/researchWorkflowHost.ts:112-120`)
  and the sync control
  (`src/workflows/researchScreenEngine.ts:547-552`), so no research
  run publishes stage events to `JOB_PIPELINE_EVENTS`. That queue
  belongs to the scheduled pipeline
  (`src/messaging/createJobPipelineMessaging.ts:12, 41`;
  `src/agents/scheduledTasksPipeline.ts:3356+`), not to this dispatch.
  No queue/emit call exists in `researchScreenEngine.ts` or
  `researchPublish.ts` (only `"queued"` status strings).
- **SupraBox — NOT USED.** "SupraBox owns isolated sandbox compute…
  **SupraBox is sandboxing, not research**." (`docs/supra/suprabox.md:9-14`).
  "Isolated sandbox compute is not a production path for research or
  evaluation runs today." (`docs/supra/suprabox.md:29-32`). No call in
  the research path touches `SandboxAgent` or `run_sandbox_command`.
- **SupraSim — NOT USED.** "SupraSim owns strategy evaluation and
  simulation before capital is risked." (`docs/supra/suprasim.md:9-13`).
  The research `evaluate` stage is run self-evaluation
  (`ResearchAgent.evaluateRun`,
  `src/agents/research-agent.ts:1249-1290`, which reads the run's own
  stored report and checks its ideas) — not a strategy simulation.
  No simulation is invoked anywhere in the dispatch.
- **SupraAud — NOT USED.** "SupraAud owns performance evaluation and
  alpha-decay auditing: live vs simulated, drift detection. It
  judges…" (`docs/supra/supraaud.md:9-11`). `evaluateRun` above is
  calibration of one run's ideas, not a live-vs-simulated verdict or
  alpha-decay audit. No SupraAud verdict is produced or consumed by
  this path.
- **SupraCap / SupraExe / SupraPay / SupraSub / SupraRev — NOT USED.**
  No orders are placed, no capital allocated, no payment charged, no
  subscription billed, no revenue reported anywhere in the research
  dispatch. (Doc roles: SupraCap "owns capital and position
  allocation"; SupraPay "owns the one payments path"; SupraSub "owns
  billing servicing"; SupraRev "owns revenue reporting".)
- **SupraSyn — NOT USED.** "SupraSyn owns tool and code synthesis."
  No synthesis happens in the research path; the capability survey
  found no implementation at all.
- **SupraSoc / SupraMkt — NOT USED.** Referral/social and marketing
  play no part in a research run.
- **SupraSku — NOT USED.** Product-master / product↔capability mapping
  (`docs/supra/supralab.md:119`). No code in the research path reads
  the product master.
- **SupraWay — NO NAMED WAY ATTACHED.** SupraWay "owns the catalogue
  of ways of working" — a catalogue, not an executor. The only mention
  of research in `docs/supra/supraway.md` is generic ("a research
  loop", :11). No named way (e.g. a scheduled/durable way) is attached
  to the research run in code or in docs; the run's dispatch mode,
  residency, and exec mode are carried as separate fields, never
  composed into a named way. This is an absence, not a violation — but
  it means the research job cannot today be said to run "the X way".
- **Code-level note:** none of the five core research-path files names
  any SupraHub capability at all (case-insensitive grep for `supra`
  across `src/workflows/researchScreenEngine.ts`,
  `src/agents/orchestrator/researchPublish.ts`,
  `src/supra/supraflo/adapters/researchPipelineJobs.ts`,
  `src/server/routes/handlers/screenerResearch.ts`,
  `src/agents/research-agent.ts`: no hits). Conformance for this job
  is a doc-level mapping today, not something the code asserts.

### 1.5 Capability tally (against the docs as they stand)

| Verdict | Capabilities |
|---|---|
| USED | SupraRes, SupraFlo, SupraReg, SupraTik, SupraTap, SupraRec, SupraExp, SupraVia (8) |
| PARTIAL | SupraSet, SupraPre, SupraLin, SupraKno, SupraSec (5) |
| CLAIMED, NOT USED | SupraWho, SupraPub (2) |
| NOT USED | SupraQue, SupraBox, SupraSim, SupraAud, SupraCap, SupraExe, SupraPay, SupraSub, SupraRev, SupraSyn, SupraSoc, SupraMkt, SupraSku, SupraWay (14) |

13 of 29 (or 13 of 23/24 — see Finding 0) capabilities are touched at
runtime in full or in part; 2 are claimed but bypassed; the rest are
not involved. The two bypasses (SupraWho, SupraPub) are the
conformance findings: each is a second implementation sitting beside
the one mechanism the doc names.

## 2. Is the OODA research job defined as a job in the SupraFlo catalogue?

**Short answer: yes, in the registries that constitute the catalogue —
but there is no separate "SupraFlo catalogue", and it is absent from
one of the three registries.**

### 2.1 What "the SupraFlo catalogue" is

SupraFlo's doc does not define a catalogue of its own. Its §3 says:
"Job specs live in `src/supra/supraflo/core/jobDefinitionCatalog.ts` (validated on
load, addressable by id + version) and are defined/stored through the
job-definition API into D1. Registered identities, catalogues,
vocabulary/pickers, and step registration are SupraReg's contract"
(`docs/supra/supraflo.md:111-116`). The catalogue function is
SupraReg's, in three places (`docs/supra/suprareg.md:31-110`):

1. `config/job-catalogue.json` — the one externalized list of
   schedulable jobs (read by `src/supra/supraflo/core/jobCatalogue.ts`).
2. `src/supra/supraflo/core/jobDefinitionCatalog.ts` — versioned `JobDefinitionSpec`
   records (stages, steps, parameters, execution mode).
3. `src/workflows/workflowCatalog.ts` — runnable workflow families and
   their stages, "a declaration surface over registered runtime facts,
   not a second engine" (`docs/supra/suprareg.md:105-110`).

### 2.2 Where the research job is defined

**Yes — `config/job-catalogue.json`, entry `nightly-research`** (the
file is a single line; the entry is in the `jobs` array):

```json
{"callback": "runResearchSchedule", "defaultIntervalSeconds": 2592000,
 "defaultTimeZone": "UTC", "id": "nightly-research", "issue": 4241,
 "kind": "system", "label": "Nightly options research",
 "note": "A real stored platform-level schedule (#6503): the
 options-research run through runResearchSchedule, which fires the one
 research path (runResearchAndPublish) whose six stage dependencies are
 wired (#6298 (#6029 (a))). Monthly interval (2,592,000s) by default,
 created paused, platform-admin only. The record id doubles as the
 ledger jobId.", "source": "internal-callback"}
```

Two drifts in that entry: the label says "Nightly options research"
while the spec (§2.3) says "Nightly OODA research"; and the note's
"fires the one research path (runResearchAndPublish)" is now only
half the story — since #6798/#6926 the scheduled firing dispatches
through `dispatchResearchEngineRun`, with `runResearchAndPublish` as
the `execute` leg (see §3.3).

**Yes — `src/supra/supraflo/core/jobDefinitionCatalog.ts:352`, spec `research`:**

```ts
research: {
  id: "research",
  shortId: "oodares",
  name: "Nightly OODA research",
  version: 1,
  description: "oodares — the six-stage nightly OODA options research
    pipeline: feed → enrich → analyze → generate → deliver → evaluate.",
  stages: [{ kind: "research", step: "noop", children: [
    { kind: "feed", step: "noop" },
    { kind: "enrich", step: "noop" },
    { kind: "analyze", step: "analyze.ooda" },
    { kind: "generate", step: "noop" },
    { kind: "deliver", step: "noop" },
    { kind: "evaluate", step: "evaluate.apply" },
  ]}],
  parameters: [ runId, sourceId ("primary-feed"), dataset ("quotes"),
    trigger ("manual" | "scheduled"), cron, universe, … ],
}
```

(`src/supra/supraflo/core/jobDefinitionCatalog.ts:352-420`.)

**And the dispatch reads it:** `buildResearchJobDefinition`
(`src/supra/supraflo/adapters/researchPipelineJobs.ts:539`) loads it via
`jobDefinitionSpec("research")` (`:543`; the loader refuses an unknown
id by name, `src/supra/supraflo/core/jobDefinitionCatalog.ts:890-894`), and
`dispatchResearchEngineRun` builds the definition from it
(`src/workflows/researchScreenEngine.ts:441-468`).

**No — `src/workflows/workflowCatalog.ts`:** grep for `research`
returns **0 hits**. The catalogue's families are stock, options,
trading, payment, saga, goal, strategy
(`docs/supra/suprareg.md`, workflow-catalogue table). Feed and
research are **chain shapes, not families** — that part of the brief's
known facts verifies. The research job therefore has no
workflow-catalogue family entry, which is also why the OODA page's
per-stage controls go through the engine dispatch rather than the
catalogue's control plane.

### 2.3 Correction to the brief's "known facts"

The brief said to verify, not assume, that "only two specs are
externalized in JOB_DEFINITION_SPECS (screener and research)". **That
is wrong on fresh main.** `JOB_DEFINITION_SPECS`
(`src/supra/supraflo/core/jobDefinitionCatalog.ts:160`) holds **four** keys:

| Key | Line | Name |
|---|---|---|
| `screener` | :161 | (stock screener spec) |
| `feed` | :220 | (feed spec) |
| `goalScreen` | :306 | (goal screen spec) |
| `research` | :352 | "Nightly OODA research" |

### 2.4 Ancillary registry facts

- The job-definition list API is `listJobDefinitionSpecs`
  (`src/server/routes/handlers/jobDefinitions.ts:237`).
- Catalogue→D1 seeding and UX stage editing are #6897 (open)
  (`docs/supra/suprareg.md:42-49`); file specs and D1-stored
  definitions "must not be described as one already-seeded editing
  surface."
- The run id itself is non-standard against SupraFlo's execution-tree
  convention: `researchEngineJobId`
  (`src/workflows/researchDataPorts.ts:23-28`) drops the `run:` type
  marker ("the platform's run ids carry the `run:` type marker; a
  job-instance id is `<kind>:<runBody>`, so the marker is dropped
  here") and uses the long-form kind `research:` instead of the ruled
  short kind `resrch` — tracked by #6441, open.

## 3. Does each and every line of the OODA research path run on SupraFlo R2?

**No. No research stage body computes on R2 today, on any entry
point.** The dispatch machinery to R2 exists; the stage execution on
R2 does not.

### 3.1 The dispatch, and its three branches

All entry points converge on one function,
`dispatchResearchEngineRun`
(`src/workflows/researchScreenEngine.ts:325`). It first refuses an
unowned/blank login (`:333-335`), resolves the job config, builds the
definition from the registered spec (`:441`), and then takes exactly
one of three branches:

**Branch 1 — direct rollback (cutover disabled).**
`src/workflows/researchScreenEngine.ts:341-365`: when
`isResearchEngineCutoverEnabled` is false, it calls
`input.execute({ runId, engineJobId })` directly and returns stage
visibility with every stage `status: "unknown"` ("Direct rollback has
no durable per-stage checkpoint"). Cutover is enabled by default:
`isResearchEngineCutoverEnabled` returns `true` when no flags are
passed, and the direct branch "exists solely behind the explicit
emergency flag (a declared-incident rollback)" —
`research_engine_direct_rollback`
(`src/workflows/researchScreenEngine.ts:121-135`).

**Branch 2 — workflow residency (R2).**
`src/workflows/researchScreenEngine.ts:472-542`: when
`!input.forceSync && researchWorkflowResidencyAvailable(input.durableEnv)`,
it calls `startResearchJobWorkflow` (which defines the job on the D1
residency and creates a managed `JOB_PIPELINE_WORKFLOW` instance,
`src/supra/supraflo/adapters/researchWorkflowHost.ts:103-160`) and then awaits
settlement. It returns `durableResidency: true` and a
`workflowInstanceId`. Residency is available when the env carries a
`JOB_PIPELINE_WORKFLOW` binding with a `create` function **and**
`AGENT_DB` (`researchWorkflowResidencyAvailable`,
`src/supra/supraflo/adapters/researchWorkflowHost.ts:43-50`). The binding is declared
in `wrangler.jsonc:65` (`JOB_PIPELINE_WORKFLOW`, class
`JobPipelineWorkflow`).

**Branch 3 — in-process sync fallback.**
`src/workflows/researchScreenEngine.ts:544-575`: otherwise it builds
the control through the ONE factory with `invocation: "sync"` and
runs `control.runJob(engineJobId, …)` in the caller's own invocation.
The comment is explicit: "the OTel run-settled observers ride the
control, so this run emits `job.run.settled`" (`:544-547`).

### 3.2 Why branch 2 cannot complete a research run today

The workflow host wires the workflow residency's deps through
`createJobPipelineWorkflowDeps`
(`src/workflows/jobPipelineWorkflow.ts:338`), which at `:492` wires
`createWorkflowResearchStepDeps(env)`. Those deps **refuse every
research stage by name** — `RESEARCH_STAGE_WORKFLOW_RESIDENCY_AGENT_BOUND`
— until the research D1 rebind (#6892) lands, because "stage bodies
are bound to the ResearchAgent DO's per-tenant state". This is stated
in the code itself, in the header of
`src/supra/supraflo/adapters/researchWorkflowHost.ts:1-17`:

> "Since #6699 those deps refuse by name in workflow residency until
> the research D1 rebind (#6892) lands — a dispatched run fails with
> RESEARCH_STAGE_WORKFLOW_RESIDENCY_AGENT_BOUND rather than calling
> the Orchestrator DO."

The same refusal covers the dispatch itself:
`createWorkflowResearchDispatch`
(`src/supra/supraflo/adapters/researchWorkflowStageDeps.ts`, used by the MCP door)
returns refusing deps plus an `execute` that throws the same refusal.
And the owner rule behind it: "A workflow step must not call an agent
unless the stage itself is agent-backed (owner rule 2026-11-27;
enforced registry-wide since #6699,
`tests/workflow_residency_no_agent_calls_6699.test.ts`)"
(`docs/supra/supraflo.md:45-49`).

So on branch 2, the run is *dispatched* to R2 and then **fails at the
first stage**. The R2 dispatch seam is landed; R2 stage execution is
not. This directly contradicts suprares.md §4's claim that OODA runs
on R2 ("A3, #6798 merged and live") — what #6798 landed was the
dispatch seam (the orchestrator comment at
`src/agents/orchestrator.ts:852-875` describes it as R2 "with the
JOB_PIPELINE_WORKFLOW and AGENT_DB bindings present"), not stage
bodies that can execute there. The parity programme doc lists the 14
discrete scheduled jobs including nightly OODA research under slice A3
(#6798) with the done test "Definition, dispatch, execution,
journal/checkpoints, lifecycle controls, records/ledger,
observability, UX/API/MCP surfaces, live proof — all on R2"
(`docs/supra/supraflo-r2-parity.md`, Slices table; Done test). That
done test is not met for research.

### 3.3 Per entry point

#### (a) OODA page — manual run, POST /research/run

`src/server/routes/handlers/screenerResearch.ts:732-800`: resolves the
venue (refusing by name, `:736-751`), resolves stored stage modes and
limits (`:757-761`), then calls `dispatchResearchEngineRun` with
`trigger: "manual"`, `durableEnv: deps.env` (the Orchestrator DO's env),
`researchDeps: createAgentResearchStepDeps({ getResearchAgent,
runResearchAndPublish })` (`:777-780`), and `execute` =
`triggerManualResearch(deps.runResearchAndPublish, …)` (`:781-796`).
The six stage bodies in `createAgentResearchStepDeps` are the DO-backed
ones: feed/enrich call ResearchAgent DO methods
(`src/agents/research-agent.ts:633, 656`); analyze/generate/deliver
call back into `runResearchAndPublish`, which dispatches the full run
as an SDK agent-tool run on the ResearchAgent — `executionPath:
"agent"`, `deps.runAgentTool(ResearchAgent, …)`
(`src/agents/orchestrator/researchPublish.ts:352-362, 411`).

- If branch 2 is taken: dispatched to R2, fails at the first stage
  (refusal above).
- If branch 3 is taken: engine + all six stage bodies run in the DOs.
- If branch 1 (emergency flag only): `runResearchAndPublish` runs
  directly in the DO, no engine, no checkpoints.

#### (b) Scheduled run — nightly-research

`ScheduledAgent.runResearchSchedule`
(`src/agents/scheduled-agent.ts:2038`) → `executeScheduleCallback`
case `"runResearchSchedule"` (`src/agents/orchestrator.ts:700-707`)
→ `executeResearchScheduleRun` (`:906`) → the **same**
`dispatchResearchEngineRun`, `trigger: "scheduled"`, same
`durableEnv: this.env`, same DO-backed `researchDeps`
(`createAgentResearchStepDeps`, `:963+`), `execute` =
`triggerScheduledResearch(publish, …)` where `publish` is the bound
`runResearchAndPublish` (`:925-950`). The orchestrator comment
(`:852-875`) records the #6798 design: "with the JOB_PIPELINE_WORKFLOW
and AGENT_DB bindings present the run executes as a `research:<runId>`
engine job on the workflow residency (R2, one durable step per
stage)"; "a deployment without the workflow bindings keeps the
in-process sync invocation (the engine's own fallback, not a second
path this slice owns)". The POST /research/scheduled-tick route is
retired (`src/agents/orchestrator.ts:994`).

Same verdict as (a): R2 branch fails at the first stage; sync branch
runs everything in DOs. The schedule firing itself (SupraTik) is
DO-resident in both cases.

#### (c) Chat / MCP door

`src/mcps/openaimp/researchJobCommands.ts:126-166`: the dispatch
target is `context.researchDispatch` if the host holds in-process
research handles, else `createWorkflowResearchDispatch(context.env, …)`
when the host has the `ORCHESTRATOR_AGENT` binding, else a refusal
("this host has no research dispatch target… the run was not
dispatched"). `createWorkflowResearchDispatch` returns the refusing
deps and a throwing `execute` — so the door's default target fails on
all three branches. A dispatch succeeds only when in-process handles
are present, in which case it runs the sync branch in the DOs. The
door audits `mcp.tool_called` (`:150-158`).

#### (d) Per-stage control — POST /research/runs/:runId/stages/:stageId

`src/server/routes/handlers/screenerResearch.ts:841-893` →
`executeResearchStageControl`
(`src/workflows/researchScreenEngine.ts:903`). This path has **no
workflow branch at all**: it builds the control through the ONE
factory with `invocation: "sync"` (`:938-950`, "the stage re-run
builds through the ONE factory, with the caller's env: a re-run that
executes emits `job.run.settled` like the dispatch") and runs
`runJob` / `runStage` / `rerunStage` / `replayStage` in-process
(`:1010-1044`). Its stage deps are again DO-backed
(`runOodaAnalysis` → `triggerManualResearch(runResearchAndPublish)`;
`runEvaluateStage` → `agent.evaluateRun`,
`screenerResearch.ts:855-881`). **Every per-stage re-run, resume, and
replay runs in the DO, never on R2, by construction.**

### 3.4 Enumeration: every path that does NOT run on R2

| # | Segment | Where | Why not R2 |
|---|---|---|---|
| 1 | Direct-rollback execute leg | `researchScreenEngine.ts:341-365` | `input.execute` runs `runResearchAndPublish` directly in the DO; no engine, no workflow, stage status `"unknown"` |
| 2 | Sync-branch engine | `researchScreenEngine.ts:544-575` | `createJobPipelineControl({…, invocation: "sync"})`; `control.runJob` executes in the caller's (DO) invocation |
| 3 | Feed stage body | `researchPipelineJobs.ts` via `createAgentResearchStepDeps`; `research-agent.ts:633` | `ResearchAgent.runFeedStage` — a DO method; provider fetch happens in the DO |
| 4 | Enrich stage body | `research-agent.ts:656` | `ResearchAgent.runEnrichStage` — a DO method |
| 5 | Analyze / generate / deliver legs | `researchPublish.ts:175-260, 352-411` | `runResearchAndPublish` dispatches via SDK `runAgentTool(ResearchAgent, …)`, `executionPath: "agent"` — compute in the ResearchAgent DO |
| 6 | Evaluate stage body | `research-agent.ts:1249` | `agent.evaluateRun` — a DO method |
| 7 | Report generation + storage | `researchPublish.ts:95-170` | `generateAndStoreResearchReport` runs in the DO; writes D1 `agent_reports` + R2 bodies from there |
| 8 | Delivery leg | `researchPublish.ts:638-858` | `deliverResearchReport` (Slack/email/webhook) runs in the DO |
| 9 | Per-stage run / rerun / resume / replay | `researchScreenEngine.ts:903-1055` | `executeResearchStageControl` is sync-only by construction (`invocation: "sync"`, no `durableEnv`) |
| 10 | MCP-door execute (in-process handles) | `researchJobCommands.ts:126-166` | Falls back to the sync branch in the DO; the default workflow target refuses |
| 11 | Scheduled firing itself | `scheduled-agent.ts:2038`; `orchestrator.ts:697-707, 906` | `ScheduledAgent` DO tick → Orchestrator DO RPC; the firing is DO-resident before any dispatch |
| 12 | Workflow-branch stage bodies | `researchWorkflowStageDeps.ts` (via `jobPipelineWorkflow.ts:492`) | Refuse by name (`RESEARCH_STAGE_WORKFLOW_RESIDENCY_AGENT_BOUND`) until #6892 — the R2 instance cannot execute them at all |

What **does** run on R2 for this job today: only the dispatch seam —
`startResearchJobWorkflow` defines the job on the D1 residency and
creates a `JobPipelineWorkflow` instance
(`researchWorkflowHost.ts:103-160`), and the instance's journal /
checkpoint writes land in D1. The instance then hits refusal #12. No
stage body, no report, no delivery computes on R2.

### 3.5 What cannot be traced to a host (stated, not guessed)

- **Which branch production actually takes.** The branch is decided at
  runtime by `researchWorkflowResidencyAvailable(durableEnv)`
  (`researchWorkflowHost.ts:43-50`): the `JOB_PIPELINE_WORKFLOW`
  binding (declared, `wrangler.jsonc:65`) plus `AGENT_DB`, as seen from
  the Orchestrator DO's env (`deps.env` / `this.env`). Whether a DO's
  env carries the workflow binding in production is a runtime property
  of the deployment, and no test pins it — the cutover test
  (`tests/research_engine_cutover_5237.test.ts`) contains no reference
  to `JOB_PIPELINE_WORKFLOW`, `researchWorkflowResidencyAvailable`, or
  `durableEnv`. Either way the answer to Q3 is the same (branch 2 fails
  at the first stage; branch 3 runs in DOs), but the live branch has
  not been established from code, and no production run's branch was
  verified in this pass — that needs the D1 ledger / workflow-instance
  records, not this read.
- **The feed job vs the research feed stage.** The parameterized feed
  job runs on R2 by default (#4171, PR #6702;
  `docs/supra/supraflo-r2-parity.md`, "Done"). The research job's own
  feed *stage* is a different thing (row 3 above) and does not ride
  the feed job. Whether the research feed stage could or should consume
  the R2 feed job's stored outputs is not answered by the code read.

## 4. Doc-vs-code contradictions found (headline list)

1. **Capability count:** supralab.md §1 says 23, §2 has 24 rows,
   supraflo.md's header says 29 (Finding 0). The "29 capabilities"
   figure from 2026-12-02 does not match fresh main's map.
2. **SupraRes missing from the map:** `suprares.md` exists and claims
   OODA, but `supralab.md` mentions SupraRes 0 times (Finding 0).
3. **"OODA runs on R2" is false for stage bodies:**
   `docs/supra/suprares.md` §4 ("A3, #6798 merged and live") vs
   `src/supra/supraflo/adapters/researchWorkflowStageDeps.ts` (every stage refuses
   in workflow residency until #6892) — see §3.2.
4. **SupraWho is claimed for every door/workflow/agent, but the
   research path voids the carrier** in the route, the publish entry,
   and every leg (§1.3).
5. **SupraPub is claimed as the one delivery path, but the research
   deliver leg is a second, bespoke implementation** (§1.3).
6. **"Only two specs externalized" is wrong:** `JOB_DEFINITION_SPECS`
   holds four keys on fresh main (§2.3).
7. **SupraTik's "dispatches the job to JobPipelineWorkflow — R2 is the
   default"** (`docs/supra/supratik.md:47-50`) describes the target;
   for research the R2 dispatch exists but the run cannot execute
   there (§3.2), and the firing machinery is DO-resident (§1.1).
8. **Job-catalogue label drift:** `nightly-research` is labeled
   "Nightly options research" while the spec is "Nightly OODA
   research" (§2.2).
9. **`ScreenerScreenWorkflow` binding remains** in `wrangler.jsonc`
   (line ~66) although supraflo.md §2 says it "was retired under this
   rule (#6836)"; no `src/**/*.ts` file references the class name.
   (Minor; noted, not investigated further.)

## 5. What this report does not cover

- No live/production verification: no browser run, no D1 ledger read,
  no workflow-instance read. The branch production takes (§3.5) and
  the live state of a research run are unverified here.
- No build order is proposed, per the task. The open items named in
  the evidence — #6892 (research D1 rebind, the gate for R2 stage
  execution), #6441 (run-id minting), #6897 (catalogue→D1 seeding),
  #6998/#6739 (ExecutionContext convergence), #6899 (config
  consolidation), #5088 (analyze spans), #6369 (ledger body shape) —
  are recorded as they appear in code/docs, not prioritized.
- The OODA page's read paths (stage list, run detail, ledger dialog)
  were traced only as far as their routes; the ledger read path's own
  SupraRec conformance (#6416's fix, live in v0.1.2250) was not
  re-verified in this pass.

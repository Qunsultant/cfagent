---
type: survey
status: snapshot
domains: [application]
capabilities: [SupraKno, SupraRes]
issue: null
adr: []
---

# RCA — Generate stage of OODA research run `research:mwu2akp6-1`

- **Scope:** generate stage only (stage 4 of 6). RCA only — no fixes, no GitHub writes, no filing.
- **Run:** `research:mwu2akp6-1`, manual, OODA page, 2026-11-23 9:14:59 PM EST. Banner: "Done — canonical report stored (research:mwu2akp6-1 · engine/durable · 6 stages)." Outcome: 0 qualified / 0 watchlist / 14 rejected.
- **Observed generate row (OODA page):** generate — 0ms — 0/1 units — result `research:mwu2akp6-1:generate`, status `completed`.
- **Fresh main surveyed:** `d9ba14d395a8071ba060f2a5dfcd1bbc701456c1` (tarball fetched 2026-11-24 ~02:51 UTC; head verified via authenticated `list_commits`, still `d9ba14d3` at read time). **Main has moved since the feed/enrich/analyze RCAs** (which were on `b525e049`, the #6374 merge commit): the one commit since is `docs(6414): invite other lanes to improve the collaboration model`. All file:line citations are against `d9ba14d3`; the generate-relevant code was re-read on this head.
- **Parent ruling:** fix stage by stage, RCA first, feed first, then enrich, then analyze, then generate; #6354 and the rest of the sequence stay parked.
- **Shared findings reused, not re-derived:** the feed RCA (`~/workspace/ooda-followups/rca-feed-stage.md`), enrich RCA (`rca-enrich-stage.md`), and analyze RCA (`rca-analyze-stage.md`) already map the ledger read path — the OODA page reads `readResearchStages` over the per-login orchestrator DO SQLite; the ledger dialog reads only `body.stages` from `mas_reports`, which research bodies don't carry by design (#6369); the engine-stage join reads the wrong database, ScheduledAgent SQLite vs per-login OrchestratorAgent SQLite — the same two-database mismatch as the replay 404 (#6398); `stagesFromEngineViews` drops the descriptor. The feed fix issue is now #6416 (new sub-issue under #5109, filed per the user's 2026-11-23 decision instead of extending #6369). This RCA cites those findings and focuses on what is generate-specific.
- **Headline finding (confirmed from generate's side, §1):** the analyze RCA's envelope-mismatch prediction is correct. Generate took `not_configured` because its input was the publish envelope, not the report — and the `usable` check was the *only* failing conjunct. The inline dispatch's `runOodaAnalysis` still returns the envelope raw on this head, and its `wiredDeps` wrapper only captures the outcome — it does not unwrap. Nothing in generate is unwired; nothing was skipped by scheduling. Generate did exactly what its guard told it to do with the wrong-shaped input.

## 1. What happened in generate during `research:mwu2akp6-1`

### 1.1 The input generate received — the envelope, traced exactly

The six stages are siblings under one `research` wrapper node (`src/supra/supraflo/core/jobDefinitionCatalog.ts:323-347`): root → `research` (`noop`) → `[feed, enrich, analyze, generate, deliver, evaluate]`. In the sequential branch the engine passes each sibling the previous sibling's composed output as its `input` (`src/services/jobPipelineEngine.ts:3484`: `current = await this.execNode(ctx, children[i], childPath(path, i), current)`), and each node persists its own composed output to `<keyPart(ownPath)>/stage-output` (`:3445`). Generate (`0/3`) therefore receives analyze's (`0/2`) composed output as `ctx.input`.

Analyze's composed output is the publish **envelope**, not the report. The analyze step handler treats `deps.runOodaAnalysis(...)` as returning the report (`src/supra/supraflo/adapters/researchPipelineJobs.ts:310-327`):

```ts
const report = await deps.runOodaAnalysis({ ... feed, enrich, deferPublication: true });
const ideaCount = Array.isArray((report as { ideas?: unknown[] }).ideas)
  ? (report as { ideas: unknown[] }).ideas.length : 0;
return { output: report, descriptor: `${researchArtifactKey(runId, "analyze")} (${ideaCount} ideas)` };
```

But `runOodaAnalysis` in the inline dispatch returns the envelope (`src/workflows/researchScreenEngine.ts:252-260`):

```ts
runOodaAnalysis: async (ctx) =>
  input.execute({ runId: ctx.runId, engineJobId, ...(ctx.feed ? { feed: ctx.feed } : {}),
    ...(ctx.enrich ? { enrich: ctx.enrich } : {}), ...(ctx.deferPublication ? { deferPublication: true } : {}), }),
```

`input.execute` is the route's `triggerManualResearch(ctx.runResearchAndPublish, …)` (`src/agents/routes/screenerResearch.ts:710-721`), and `runResearchAndPublish` returns `{ success, error?, reportId?, created?, emailed?, artifacts?, report?, taskId?, executionPath? }` (`src/agents/orchestrator/researchPublish.ts:161-…`). For `stage === "analyze"`, `reportId` is `null`, `created` `false`, `emailed` `false`, `artifacts` `undefined`, and `report` is the full `ResearchReport` — **inside** the envelope.

**The `wiredDeps` wrapper does not unwrap either.** `researchScreenEngine.ts:264-269` wraps `runOodaAnalysis` only to capture the outcome:

```ts
runOodaAnalysis: async (ctx) => {
  const result = await baseDeps.runOodaAnalysis(ctx);
  capturedOutcome = result as Record<string, unknown>;
  return result;
},
```

It returns `result` unchanged. There is no unwrap anywhere on the inline dispatch path on this head. (The `:666` `runOodaAnalysis` is the stage-control test-stub path, which throws `FAILURE_RESEARCH_DEPS_MISSING` outside tests — not the dispatch.)

So generate's `ctx.input` for this run was, exactly:

```ts
{ success: true, reportId: null, created: false, emailed: false,
  artifacts: undefined, report: <full ResearchReport>,
  taskId: <research task id>, executionPath: "agent" }
```

### 1.2 The `usable` check — the only failing conjunct

The generate handler (`src/supra/supraflo/adapters/researchPipelineJobs.ts:216-243`):

```ts
registry.register(RESEARCH_GENERATE_STEP, async (ctx) => {
  const params = (ctx.params ?? {}) as { runId?: string; userLogin?: string; trigger?: "manual" | "scheduled"; };
  const runId = params.runId || ctx.jobId.replace(/^research:/, "");
  const userLogin = params.userLogin || "";
  const report = ctx.input as ResearchReport | null;
  const usable = report && typeof report === "object" && Array.isArray((report as { ideas?: unknown }).ideas);
  if (!userLogin || !deps.runGenerateStage || !usable) {
    return {
      output: { stage: "generate", runId, status: "not_configured" },
      descriptor: researchArtifactKey(runId, "generate"),
    };
  }
  const publication = await deps.runGenerateStage({ runId, userLogin,
    trigger: params.trigger === "scheduled" ? "scheduled" : "manual",
    report: report as ResearchReport });
  return {
    output: { report, publication },
    descriptor: `${researchArtifactKey(runId, "generate")} (${(publication as { reportId?: string | null })?.reportId ?? "no report"})`,
  };
});
```

The guard has three conjuncts. For this run, exactly one failed:

- `!userLogin` — **false.** `userLogin` was present in the step params. This is the #6355 fix working: the four stages keep their spec-built params (`researchPipelineJobs.ts:515`, generate's child branch uses `params: { ...firstStepParams(child), runId }`), so `userLogin` survived into generate. Before #6355 this conjunct would have failed too — the guard would have fired for two reasons at once.
- `!deps.runGenerateStage` — **false.** The dep is wired on both entry points: the manual-run deps (`src/agents/routes/screenerResearch.ts:696-701`) and the scheduled-tick deps (`:900-906`), both `ctx.runResearchAndPublish("manual", input.userLogin, { runId, stage: "generate", report: input.report })`. Generate is wired; nothing was skipped by scheduling.
- `!usable` — **true, the sole cause.** `report` (the envelope) is truthy and `typeof "object"`, but `(report as { ideas }).ideas` is `undefined` — the envelope has no `ideas` array — so `Array.isArray(undefined)` is false and `usable` is false.

Generate therefore returned the no-op output `{ stage: "generate", runId, status: "not_configured" }` with the bare descriptor `research:mwu2akp6-1:generate` (the bare key from `researchArtifactKey`, `src/workflows/researchDataPorts.ts:31-33`: `` `${RESEARCH_JOB_ID_PREFIX}${runIdBody(runId)}:${stageId}` ``). It never called `deps.runGenerateStage`. No canonical body was written, no PDF was generated, no XLSX/CSV was generated, no report id was minted — by this stage, or by anything else in the run (§1.4).

### 1.3 What 0ms means in code terms

The 0ms is an early return, not a skip. The handler returned synchronously after the guard, with no awaits: the engine's duration is `Math.max(0, Date.parse(endedAt) - Date.parse(startedAt))` (`src/services/jobPipelineEngine.ts:843`), millisecond resolution — start and end stamps fell in the same millisecond. The step **did execute**: a unit exists, its status is `completed`, and a terminal row was written. A never-run stage would have no terminal row and the OODA read would render it `"pending"` (`readResearchStages` docs, `src/workflows/researchScreenEngine.ts:494-…`). Generate's row — `completed`, 0ms, bare descriptor — is the signature of "ran, did nothing," and the `stepStatus: "not_configured"` carried on the row (§2.3) is the machine-readable form of that signature. The distinction the page cannot make (§2.3) is between this and a healthy instant completion; the data can.

### 1.4 What generate would have done with a proper report

Had `ctx.input` been the bare `ResearchReport`, the handler would have called `deps.runGenerateStage`, which is `runResearchAndPublish(stage: "generate", report)` (`screenerResearch.ts:696-701` → `researchPublish.ts:220-230`):

```ts
if (stage === "generate") {
  const publication = await generateAndStoreResearchReport(ctx, agent, stageReport, { trigger, userLogin: login });
  return { success: true, reportId: publication.reportId, created: publication.created,
    artifacts: publication.artifacts, report: stageReport };
}
```

`generateAndStoreResearchReport` (`researchPublish.ts:88-152`) does three things, in order, and none of them fails the stage if it fails:

1. **PDF** — `generateReportStage` from the unified report pipeline (`src/services/unifiedReportPipeline`), type `"research"`, title `Options research — <date> (<trigger>)`, summary, timestamp. On success returns `{ pdfKey: asset.key, generationId, pdfStatus: "generated" }` (`unifiedReportPipeline.ts:206`); on failure returns `pdfKey: ""`, `pdfStatus: "failed"`, `pdfError: FAILURE_REPORT_PDF_GENERATION` (`:216-218`), logs a warn, and continues. A PDF failure degrades the artifacts, it never throws out of generate.
2. **Workbook (XLSX/CSV)** — `agent.generateAndStoreResearchArtifacts(report)` on the tenant ResearchAgent (`src/agents/research-agent.ts:1003`). On throw, both are marked `failed` with coded errors (`FAILURE_REPORT_XLSX_GENERATION` / `FAILURE_REPORT_CSV_GENERATION`), a warn is logged, and generate continues (`researchPublish.ts:130-141`).
3. **Canonical store** — `storeReportAtGeneration(ctx.ensureTables(), researchReportToStoreInput(report, artifacts, userLogin), env)` (`researchPublish.ts:143-147`). `researchReportToStoreInput` (`src/workflows/researchCanonicalLeg.ts:41-74`) builds the canonical body: the full report spread, plus `cleanArtifacts` (artifact keys, `undefined` values dropped), `success`, `jobRunId` (only when the engine job id is proven, `:53-54`), `engineVersion`, `inputHash: report.generationId`, `captureIds: [report.runId]` — and **no `body.stages`, by design** (`:71-73`, the leg's own comment: "A canonical report is not proof that a J-stack job ran."). `storeReportAtGeneration` (`src/services/scheduledReports.ts:837-…`) writes the `mas_reports` row, **idempotent by generationId**: an existing row for the generation id returns the existing `reportId` with `created: false` (deduped); otherwise a new row is written and `created: true`. "Stored" means a `mas_reports` row exists for the run's `generationId` (`options_research:mwu2akp6-1`), carrying the body (inline or R2 pointer) and the artifact keys.

The step's output would then have been `{ report, publication }` with `publication = { reportId, created, artifacts }`, and its descriptor `research:mwu2akp6-1:generate (<reportId>)` — or `(no report)` if the store refused (missing owner, door refusal, throw → `reportId: null`, `created: false`). Note the failure mode the ledger must handle post-unwrap: generate can **complete** with `(no report)` — a completed stage that stored nothing. The descriptor alone cannot distinguish "stored" from "store refused"; only `publication.created` / `reportId` can, and both live in the stage artifact.

### 1.5 Confirmation: no canonical body and no PDF exist for this run — from generate's side

The analyze RCA established this from analyze's side; from generate's side it is confirmed by exhaustion. There are exactly two writers of a canonical research body in the run, and neither fired:

- **(a) The analyze leg's full-publish path.** `generateAndStoreResearchReport` is called from `runResearchAndPublish` only when `stage !== "analyze"` (`researchPublish.ts:436`). This run's analyze leg ran with `stage === "analyze"`, so the call was skipped. The only other caller in the publish module is the generate stage leg itself (`:221`), which never ran (§1.2). A repo-wide grep finds no other caller of `generateAndStoreResearchReport` in `src` outside `researchPublish.ts`.
- **(b) The residency canonical leg.** `recordResearchRunThroughLeg` (`researchCanonicalLeg.ts:84-140`) is the workflow-resident writer — and it has **zero callers** outside its own file (repo-wide grep). The residency has no production caller, so this writer never ran either.

The earlier runs' PDFs (mwttperr-1, mwttxg38-2) came from the full publish path, not from their generate stages: before #6355, feed/enrich returned `not_configured` outputs, so analyze detected no threaded inputs, passed no `deferPublication`, and `runResearchAndPublish` ran the full leg (agent turn + `generateAndStoreResearchReport` + `deliverResearchReport`). #6355 moved the work into engine stages but did not move the publication: with feed/enrich present, analyze defers publication, and nothing else performs it.

The banner "Done — canonical report stored" is therefore **false for this run**, as the analyze RCA found: it fires in the client whenever `data.success && data.report` (`src/client/options/ResearchRunsPanel.tsx:633-640`), and for this run `data.reportId` is `null` (initialized `null` at `researchPublish.ts:433`, set only inside `if (stage !== "analyze")` at `:436`), so it rendered with an empty reportId — "canonical report  stored" — claiming a store that never happened. The report was visible because it rode the response envelope, not because it was stored canonically. The PDF download endpoint (`/api/research/report.pdf`) resolves a `pdfKey`; for this run there is no `pdfKey` to resolve — nothing to download.

### 1.6 Downstream: deliver takes `not_configured` for the same reason (confirmed)

Generate's no-op output is the input to deliver (`0/4`), and the deliver handler requires what it does not carry (`researchPipelineJobs.ts:253-256`):

```ts
if (!userLogin || !deps.runDeliverStage || !input?.report || input.publication === undefined) {
  return { output: { stage: "deliver", runId, status: "not_configured" },
    descriptor: researchArtifactKey(runId, "deliver") };
}
```

`{ stage: "generate", runId, status: "not_configured" }` has neither `report` nor `publication`, so deliver returns `not_configured`, 0ms, bare descriptor. This is the live run's deliver row, exactly — confirmed from generate's side, as the analyze RCA predicted. (Whether deliver's own deps are wired is moot for this run: its guard fires before the dep is consulted. The wiring exists — `screenerResearch.ts:702-708` — for the post-unwrap world.)

Evaluate (`0/5`) is independent of generate: its handler never reads `ctx.input` — it calls `deps.runEvaluateStage({ runId, userLogin, evaluationStore })` and describes `(N evaluated)` (`researchPipelineJobs.ts:330-360`). Generate's non-run did not block evaluate; evaluate's 0ms / "(0 evaluated)" is its own RCA's territory, not this one's.

### 1.7 Errors/warnings recorded

None surfaced on the step (status `completed`). The `not_configured` early return is silent by design — no log line marks it, no structured event fires, no warn is emitted. The only signals are the artifact's `status` field (§2.1) and the row's `stepStatus` (§2.3), neither of which any surface renders today. A generate-stage failure of the other kind — `runGenerateStage` throwing (PDF pipeline throw is caught inside `generateAndStoreResearchReport`; a throw out of the canonical store is caught by the leg's never-throws contract) — would fail the stage; none occurred, because the stage never reached its work.

## 2. What generate records, field by field

Five stores touch this run. The generate facts each carries — and drops. The store map itself (locations, engines, D1-mirror absence) is the feed RCA's §2; this section gives only the generate-specific contents.

### 2.1 Stage-output artifact (the durable generate record)

- **Where:** the engine writes the step handler's `output` to `<keyPart(0/3)>/stage-output` under the run id (`src/services/jobPipelineEngine.ts:3445`; `executeUnit` returns `executed.output`, `:3595-3639`), DO-SQLite-backed in the **per-login OrchestratorAgent DO SQLite** (feed RCA §2.1).
- **What it carries for this run** — the no-op output, exactly three fields:

  | Field | Value for this run | Notes |
  |---|---|---|
  | `stage` | `"generate"` | |
  | `runId` | `mwu2akp6-1` | |
  | `status` | `"not_configured"` | The no-op signature — the only record that generate did no work |

- **What it would carry post-unwrap** — `{ report, publication }` where `publication = { reportId, created, artifacts: { pdfKey?, pdfStatus, pdfError?, xlsxStatus, xlsxError?, csvStatus, csvError? } }`. The report itself is embedded wholesale (the full `ResearchReport`).
- **What it drops:** everything generate never did — no report id, no PDF key, no artifact statuses, no `created` flag, no error, no reason. The artifact records *that* generate did nothing, not *why*: the `why` (envelope input, `usable === false`) is nowhere in any store. A reader of the artifact alone cannot distinguish "analyze returned the envelope" from "no userLogin" from "dep unwired" — the three guard conjuncts collapse into one `status` string.

### 2.2 Checkpoint (engine instance record)

- **Where:** `stage_checkpoint_json` on the job instance row, same per-login orchestrator SQLite (feed RCA §2.2).
- **What it carries for generate:** stage kind, `startedAt` / `endedAt` (same millisecond), `durationMs` (**0**), unit list (1 unit, attempt, status), `resultRef` = the descriptor string `research:mwu2akp6-1:generate` (bare key, no parenthetical). The OODA page's live view reads this (`readResearchStages`, `researchScreenEngine.ts:494-620`).
- **What it drops:** everything in §2.1 except the descriptor string — including the `status` field. The checkpoint is gone after settlement in the general case; the persisted terminal rows (§2.3) are the fallback.

### 2.3 Stage events (terminal rows)

- **Where:** `job_stage_events` in the per-login orchestrator DO SQLite, written by the engine at settlement (feed RCA §2.3).
- **What the generate row carries:** `stage_status: "completed"`, `duration_ms: 0`, `result_ref: "research:mwu2akp6-1:generate"`, `unit_count: 1`, `failed_unit_count: 0`, timestamps, definition version.
- **D1 mirror: ABSENT for this run** — same as feed/enrich/analyze (feed RCA §2.3): the dispatch passes no `stageEventsMirror` (#6388).
- **The `stepStatus` signal — present in the row, rendered nowhere.** The OODA read (`readStageOutputStatus`, `researchScreenEngine.ts:472-483`) returns the artifact output's `status` field, and `readResearchStages` surfaces it as `stepStatus` on the stage row (`:591`, `:605`). The code's own comment states the contract (`:582-585`): "a future no-op reads as stepStatus `not_configured`, never as a healthy 0 ms completion" — and the `ResearchStageRow` doc (`:448-454`) calls a present `"not_configured"` "the no-op signature: the stage completed without doing its work." For generate this run, `stepStatus` is `"not_configured"` — the **only** stage of the six whose row carries a non-null `stepStatus` (feed/enrich/analyze outputs have no `status` field, so theirs is null). But **the client never renders it**: a repo-wide grep finds zero `stepStatus` hits and zero `attempt` hits in `src/client`. The OODA page shows `durationMs`, `failedUnitCount/unitCount`, and the descriptor (`ResearchRunsPanel.tsx:176-196`) — all of which, for generate, read exactly like a healthy instant completion except for the missing parenthetical in the descriptor. The signal #6355 added exists in the data and is invisible on every surface. That is a surfacing gap in its own right (§3–4), not a data gap.

### 2.4 Canonical `mas_reports` body (the report) — ABSENT for this run

- **Where it would be:** the full `ResearchReport` spread into the canonical body (`src/workflows/researchCanonicalLeg.ts:63-74`), stored by `storeReportAtGeneration` (`src/agents/orchestrator/researchPublish.ts:143-147`) — via `researchReportToStoreInput` (`researchCanonicalLeg.ts:41-74`).
- **For `research:mwu2akp6-1`, there is no canonical body.** It is written only by `generateAndStoreResearchReport`, which runs only (a) in the analyze leg when `stage !== "analyze"` — this run's analyze leg ran with `stage === "analyze"` — or (b) in the generate stage — which took `not_configured` (§1.2). This is generate-specific and compounds #6369 exactly as the analyze RCA found: the ledger's report-only path has nothing to attach for this run even if the family filter were fixed — there is no report document to mint a run from. The only records of the report are the analyze artifact's embedded report (§2.1 of the analyze RCA) and the ResearchAgent's `research_runs` row + KV `research:latest` / `research:history` (`persistRun`, `src/agents/research-agent.ts:1469-1495`).
- **What it drops (when it exists):** `body.stages` — by design (feed RCA §2.4). The leg's comment stands: a canonical report is not proof a J-stack job ran.

### 2.5 D1 ledger row (`job_run_records`)

- **What it carries:** run-level fields only (feed RCA §2.5) — no per-stage data, no generate facts, no per-stage durations, no broker/mode provenance. Nothing in the D1 row says whether a canonical body was ever stored: `outcome: "success"` is the engine outcome, not a publication outcome.

### 2.6 What is NOT recorded anywhere (finding)

- **Why generate took `not_configured`.** The three guard conjuncts collapse into one `status` string (§2.1). Which conjunct fired is recoverable only by re-reading the code against the run's known inputs — not from any store.
- **That no canonical body / no PDF exists for this run.** The absence is derivable (no `mas_reports` row for the generation id, no `pdfKey` anywhere), but no store carries a positive record of it — there is no "publication skipped" entry, no `publication: null` on any row. The ledger can only show the absence by failing to find the row.
- **Per-stage publication outcome on the run record.** The D1 row's `outcome: "success"` does not distinguish "published" from "never published" — the banner's over-claim (§1.5) and the D1 outcome agree with each other and both disagree with the stores.

## 3. What the run ledger shows today vs what it should show

### 3.1 Today: nothing about generate — and the OODA page cannot tell the story either

The two shared misses apply unchanged (feed RCA §3.1): the Workflow Runs ledger row for `research:mwu2akp6-1` shows **nothing** for generate — the dialog renders "No stages recorded" (`src/client/WorkflowRunsPanel.tsx:774`) because the row's `stages` array is empty. (a) The report-only path never fires for research rows, and research bodies carry no `body.stages` by design. (b) The engine-stage join reads the ScheduledAgent DO SQLite while the generate checkpoint and terminal rows live in the per-login OrchestratorAgent DO SQLite.

**A generate-specific miss, worse than feed/enrich/analyze:** even the OODA page — the one surface that *does* show the six stages — cannot tell generate's story. Its generate row reads `completed · 0ms · 0/1 units · Result: research:mwu2akp6-1:generate`. The bare descriptor (no parenthetical) is the only visible hint, and nothing on the page labels a bare descriptor as a no-op. The `stepStatus: "not_configured"` that would name it is in the row data (§2.3) and unrendered. A reader of the OODA page sees a completed 0ms stage and must already know the envelope defect to understand it did nothing. The ledger, if it ever shows the row, would show the same — unless the surfacing spec below is implemented.

### 3.2 What it should show — surfacing spec

For this run, the ledger's generate row should read (through the existing `WorkflowRunStage` shape — `stage / status / durationMs / detail / reason / error / input / output`, `workflowRuns.ts:445`):

- `stage: "generate"`, `status: "completed"`, `durationMs: 0`
- `detail`: `Generate — not run: the analyze step returned the publish envelope, not the report, so the generate guard (report must carry an ideas array) did not pass. No canonical mas_reports row, no PDF, no workbook for this run. The report exists only in the analyze artifact and the ResearchAgent's research_runs row.`
- `output` (evidence object): `{ status: "not_configured", reportId: null, created: false, pdfKey: null, pdfStatus: "not_attempted", xlsxStatus: "not_attempted", csvStatus: "not_attempted", reason: "analyze_envelope_not_report" }`
- `reason`: `research_stage_not_configured: generate input was not a report (analyze returned the publish envelope)` — the row must name the cause, not merely the status. `error`: null (this is a no-op, not a failure — the stage did not error; it refused its input).
- The row should link to the analyze artifact's embedded report (where the report actually lives for this run) and to the ResearchAgent's `research_runs` row — the detail lives there; the ledger only needs to point at it, not duplicate it.

**Derivation rule (reuse-first):** the `stepStatus` is already on the orchestrator-side stage row (`readResearchStages` returns it, §2.3) — no new write, no schema change, no new store. The surfacing projection maps `stepStatus === "not_configured"` on the generate row to the detail above, with the cause read from the input shape: the projection can distinguish the envelope case (analyze artifact is an object with `report` + `success` and no `ideas`) from the other guard conjuncts (no userLogin — step params carry it post-#6355; dep unwired — check the route's `researchDeps`). The `reason` string must be the derived cause, never a bare `"not_configured"`. The descriptor's bare key must **never** be presented as the story: it carries no parenthetical and no counts.

**Post-unwrap shape of the same row** (when the unwrap fix in §4 lands, generate receives a bare report and runs for real):

- `stage: "generate"`, `status: "completed"`, `durationMs: <non-zero>`
- `detail`: `Generate — canonical report <reportId> stored (<created|deduped>); PDF <generated|failed> (<pdfKey|error>); workbook XLSX <status>, CSV <status>.`
- `output`: `{ reportId, created, pdfKey, pdfStatus, pdfError?, xlsxStatus, xlsxError?, csvStatus, csvError?, generationId }`
- `reason` / `error`: null on a clean run. On a store refusal (`reportId: null` — the "(no report)" descriptor case, §1.4), `reason` must name it — `canonical_store_refused` — and the detail must say the report was not stored even though generate ran. On a PDF failure (`pdfStatus: "failed"`), the detail must carry the `pdfError` code — a completed generate with a failed PDF is not a clean generate.

The synthesis must handle **both** shapes (pre-unwrap no-op artifact `{ stage, runId, status }` and post-unwrap `{ report, publication }`), or land after the unwrap. The detail text differs; the read path does not.

**Dependency (a) — the shared ledger read-path fix, decided in the feed step:** new issue #6416 (route research job ids to the orchestrator-side stage read, project the descriptor into `detail`). This spec assumes #6416 lands as specified. If it lands differently, this spec changes as follows:

- If the routing lands via the **D1 mirror** (#6388) instead of the DO read: the generate detail **cannot be written at all**. The D1 stage-event mirror carries only terminal rows (status, duration, `result_ref`) — not artifacts — so `stepStatus` is unreachable, and the generate row would read `Generate — completed, 0ms` with a bare descriptor and no story. That is strictly worse than for feed/enrich (whose descriptors at least carry real counts) and strictly worse than for analyze (whose descriptor at least names the stage's work). For generate, a D1-routed fix shows a no-op as a healthy instant completion — actively misleading, not merely incomplete. It should be recorded as a known limitation of a D1-routed fix, and the fix should not claim generate surfacing. For generate, a D1-routed fix is worthless without the artifact read.
- If #6416's implementation instead extends `stagesFromEngineViews` with an artifact read (rather than routing to `readResearchStages`): the spec is unchanged in content — the projection still reads the generate artifact's `status` field and the publication — but the code location moves. The detail text is unchanged either way.

**Dependency (b) — the unwrap defect (new sub-issue under #5109 vs fold into #6416 — user decision pending):** if the unwrap lands, generate receives a bare report and runs for real — the surfacing spec changes to the post-unwrap shape above (report id, PDF key/status, canonical row created/deduped, workbook statuses). If the unwrap is folded into #6416 instead of its own issue, the surfacing fix and the unwrap land in one PR and the pre-unwrap shape of the spec never ships — the projection only ever needs the post-unwrap shape. Either way, the surfacing must not ship a detail that claims a canonical row exists before the unwrap makes one exist.

**Venue naming:** same rule as feed/enrich/analyze — the report does not name the venue for this run, so any venue in the detail must resolve the same default the provider used (`config/vocabulary.json` defaults via the existing resolver) and label it "(default)" — never present a re-derived default as a recorded selection. Generate's detail for this run names no venue (it did no venue-dependent work).

## 4. Fix direction

Two fixes, different homes — concurring with the analyze RCA §4, not re-deciding it. They must not be conflated: one is a pipeline/dispatch defect, the other is a ledger-read gap.

### 4.1 THE DEFECT — the envelope unwrap: NEW sub-issue under #5109

- **What:** the analyze step must return the report, not the publish envelope. Unwrap `result.report` in the inline dispatch's `runOodaAnalysis` (`src/workflows/researchScreenEngine.ts:252-260`), matching the residency's contract (`src/supra/supraflo/adapters/researchWorkflowStageDeps.ts:89-96`, re-verified on this head: fail closed when `!result.success || !result.report`, return `result.report as ResearchReport`). One seam; the step handler is shared with the residency, so the unwrap must NOT go in the handler (the residency already unwraps — a handler-side unwrap would double-unwrap and break it). The `wiredDeps` wrapper (`:264-269`) is the natural home for the unwrap — it already intercepts the result to capture the outcome; it must capture the *unwrapped* outcome.
- **Why it is its own issue, not part of #6416:** it is not a ledger question. It breaks publication for every engine run with feed/enrich present: generate/deliver can never run, no canonical report or PDF is ever stored, the analyze descriptor is vacuous, and the OODA page banner over-claims "canonical report stored" with an empty reportId. #6416 is the feed ledger-surfacing fix; this defect is the reason the generate/deliver stages are 0ms. It is also the reason the #6355 live-verification criterion "analyze consuming persisted feed/enrich outputs with no second fetch" was the wrong shape of proof: the consumption was real, but the handoff downstream of it was broken.
- **Also in scope for the same issue (same drift, same file area):** set `requireStageInputs: true` on the inline dispatch's deps, matching the residency — so a missing feed/enrich input throws `research_stage_input_missing` instead of silently running the from-scratch path (analyze RCA §1.1). Two lines, same review, same test.
- **Files a fix PR would touch (no code changes now):**
  1. `src/workflows/researchScreenEngine.ts` — `runOodaAnalysis` in `dispatchResearchEngineRun` unwraps `result.report` (fail closed); add `requireStageInputs: true` to the dispatch deps.
  2. Tests: pin the analyze output shape (the step output IS the report — `output.ideas` is an array; the envelope never leaks into the stage artifact) and the fail-closed unwrap (a publish leg returning `{ success: false }` or no `report` throws, never yields a `not_configured` generate) — in the existing research stage pin suites, per gitops §7. Also pin the two dep implementations agree (inline dispatch vs residency) on the `runOodaAnalysis` return contract.
  3. Explicitly **not** touched: the step handler (shared — must stay as is); the publish leg (its envelope is the right return for its HTTP callers); the generate/deliver handlers (they are correct given a report input); `body.stages` synthesis (refused by design); the D1 mirror (#6388).
- **Verification for the fix PR:** a live manual OODA-page run, then: the analyze descriptor carries the true idea count; generate is non-zero with a report id in its descriptor; deliver is non-zero; a canonical `mas_reports` row exists for the run; the PDF downloads; the banner's report id is non-empty. A passing test alone does not verify this — live run or it does not count.
- **Ordering:** this fix lands FIRST, or together with the surfacing fix (§4.2). Without it, the surfacing spec reads a no-op artifact, and generate/deliver stay 0ms. (Note: the enrich fix ownership is also undecided — the enrich RCA recommended extending #6369, predating the user's #6416 choice; the analyze RCA recommends revisiting enrich to ride with #6416 too. The same question applies here: whether the generate *surfacing* rides with #6416 or its own issue is the user's call, separate from the unwrap-defect issue, which is its own issue either way.)

### 4.2 THE SURFACING — the generate ledger row: extend #6416

- **What:** add the generate detail synthesis to #6416's read-path fix (same PR if #6416 has not landed, otherwise a follow-on change under #6416): in the ledger stage projection, synthesize the generate detail and evidence object from the stage row's `stepStatus` and — post-unwrap — the artifact's `publication`, per §3.2 (handling both the pre-unwrap no-op shape and the post-unwrap `{ report, publication }` shape). No route change beyond #6416's.
- **Why #6416 and not a new issue:** the user chose a new per-stage issue for feed (#6416) over extending #6369; the generate surfacing is the same read-path work with a generate-specific projection — it needs the orchestrator-side read #6416 establishes, and it adds one projection to it. A new sub-issue would duplicate #6416's read-path half. A #6355 follow-up issue would be the wrong home — #6355 fixed the stages running; this is the ledger read. (The alternative — folding the surfacing into the unwrap-defect issue — is the user's pending decision in §3.2(b); this RCA recommends against it, because the unwrap is a pipeline defect with its own verification, and the surfacing is read-path work that belongs with #6416's projection. But if the user folds them, the projection only ever needs the post-unwrap shape.)
- **Why not #6369:** #6369 owns the ledger-no-stages gap generally, but the user has already moved the feed fix out of #6369 into #6416; generate surfacing follows the same home as feed.
- **What the surfacing must also carry (generate-specific, beyond #6416's descriptor half):** the `stepStatus` → detail mapping. #6416's descriptor projection alone does nothing for generate pre-unwrap: the descriptor is the bare key, and the story lives only in the artifact's `status` field. The projection must read `stepStatus` (already on the `ResearchStageRow`) and render it — and the client should render it too: the OODA page's stage row currently shows no `stepStatus` and no `attempt` anywhere in `src/client`, so the no-op signature is invisible even on the one surface that shows the stages. Whether the client rendering lands in this PR or in #6362's stage-control work is an implementation decision; the ledger row must not depend on it.
- **Verification:** a live manual OODA-page run, then the Workflow Runs ledger dialog for that run shows the generate row carrying duration + the detail naming the no-op cause (pre-unwrap) or the report id + PDF status (post-unwrap); read-back of the `mas_reports` row confirms the canonical-row claim (exists post-unwrap, absent pre-unwrap), and the PDF downloads post-unwrap. A passing test alone does not verify this — live run or it does not count.

### 4.3 What this RCA does not own

- Deliver / evaluate RCAs (same stage-by-stage sequence, in order — deliver is next, and §1.6 already predicts its finding: it takes `not_configured` because generate's output carries neither `report` nor `publication`; its RCA should confirm from its side and carry the same unwrap fix, not re-derive it).
- #6378 (stage-output viewer — the per-symbol drill-down complement; for generate, the artifact viewer is where the publication object would be inspected); #6370 (outcome/trigger join — why the row reads "skipped"); #6388 (D1 stage-event mirror); #6381/#6399 (durable analyze turn / eviction re-entry); #6354 (the `quote_quality` vs `chain_failed` question); #6322 (the near-band hole); the banner over-claim ("Done — canonical report stored" with an empty reportId — the banner fires on `data.success && data.report` regardless of whether a store happened; fixing the banner is arguably part of the unwrap issue's verification, since the banner becomes truthful once generate runs — but it is not filed anywhere yet, and this RCA does not file it).
- **Open items this RCA leaves unresolved:** (1) the analyze RCA's §1.2 count tension — 13 reported `quote_quality` rejections vs the default `maxChainsPerRun: 12` budget; resolution is a read-back of the analyze artifact's embedded report (`configSnapshot.maxChainsPerRun` + `rejected[]`), a verification step, not a fix. (2) The AAPL thesis-rejection cause (null technicals vs misaligned trend/momentum) — same read-back. (3) The regime value for this run (feed's open item, not generate's). (4) The 9:17 PM ledger lag (cause not established, feed RCA §3.1). (5) The unwrap-defect issue's home (new sub-issue under #5109 vs fold into #6416 — user decision pending). (6) The enrich fix ownership (extend #6369 vs ride #6416 — user decision pending).

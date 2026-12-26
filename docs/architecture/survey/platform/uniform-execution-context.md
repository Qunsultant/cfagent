---
type: survey
status: snapshot
domains: [platform, security, agentic]
capabilities: [SupraSet]
issue: null
adr: []
---

# Uniform execution context — survey + filing record

Date: 2026-11-23. Fresh main head **a5b12e28** (feat(6037) slice (b) merged).
User directive 2026-11-23 19:02 EST: the ledger is owner-scoped (reports by
userLogin, async jobs by session, engine rows carry no login); no view spans
sessions/users/tenants. Fix: every execution record carries the full universal
uniform execution context.

## What each record kind carries today (all file:line on a5b12e28)

### 1. Canonical report rows (mas_reports)
- Store: DO SQLite in the calling (per-login orchestrator) instance;
  `createCanonicalReportStorePorts(ctx.sql)`; single writer
  `storeReportAtGeneration` (generation-id idempotency).
- Columns: id, run_id, title, source, summary, body, created_at,
  generation_id, user_login, body_r2_key, fanout_outcome
  (`src/data/canonicalReportPorts.ts:31-41`, `src/types.ts:1229-1239`,
  `src/data/doSqliteCanonicalReportStoreAdapter.ts:85-112`).
- PRESENT: userLogin (owner, REQUIRED — "mas_reports requires an owning
  user_login — a report without a tenant cannot be stored",
  `src/services/scheduledReports.ts:532`); runId; generationId; source.
- MISSING as first-class columns: tenantId distinct from userLogin
  (user_login IS "the owning tenant login", #584 — in the execution
  stores today tenant == login); sessionId; traceId; trigger, family,
  schedule/async/workflow linkage (body provenance only, when present).
  Broker/mode + binding tuple ride body provenance per #5102.

### 2. Async jobs (mas_async_jobs)
- Store: DO SQLite in the per-login orchestrator instance.
- Columns (`src/data/asyncJobPorts.ts:63-120`): job_id, session_id,
  capability, display_name, status, payload_json, result_json,
  response_status, error, created_at, updated_at, started_at,
  completed_at, parent_job_id, job_kind, channel, not_before, stage,
  chain_id, stuck_alerted_at, trigger, attempts_json, triggered_by,
  schedule_id, tenant_id (#4623, NULL on legacy rows), last_activity_at,
  error_code, host_version.
- PRESENT: session_id; tenant_id; trigger; triggered_by; schedule_id;
  parent_job_id; chain_id.
- MISSING: userLogin (no user column — tenant + session only);
  runId / engine-run linkage (only via payload, or the reverse join
  JobRunRecord.asyncJobId); traceId; family.

### 3. Engine D1 run records (job_run_records, D1 AGENT_DB)
- Type JobRunRecord (`src/data/jobRunRecordPorts.ts:174-249`): system,
  jobId, operation, started, finished, outcome, triggeredBy, trigger?,
  scheduleId?, asyncJobId?, workflowId?, kind?, originRunId?,
  definitionVersion?, error?, detail?, descriptor?, artifactRefs?,
  brokerId?, dataProviderId?, mode?, modeSource?, accountType?,
  accountId?, bindingScope?, bindingSource?.
- The D1 table HAS a tenantId column — but the engine's own `record()`
  does NOT set it (`src/data/d1JobRunRecordAdapter.ts:129-158` — no
  tenantId in the insert values); engine-written rows carry tenantId
  NULL. Only the DO→D1 projector fills it
  (`recordProjectedJobRunRecord`, #6099, with the null-upgrade on
  `isNull(jobRunRecords.tenantId)`).
- Broker provenance (brokerId/dataProviderId/mode/modeSource) is NOT
  carried in D1 at all — "the D1 table has no columns for it, and the
  engine's D1 writes drop it too — the DO row keeps it"
  (`d1JobRunRecordAdapter.ts` #6099 note).
- MISSING on engine rows: tenantId (NULL); userLogin (no column);
  session (no column); traceId (no column); broker/mode provenance.
- RunSummary header (`src/services/runSummaries.ts:20-26`): D1 rows are
  "deployment-level runs, never attributed to the signed-in user — the
  D1 table carries no login column."

### 4. Checkpoints (StageRunnerCheckpoint) + instance records
- Checkpoint (`src/workflows/stageRunnerPorts.ts:282-298`): runId,
  units[], trigger?, kind?. Persisted on the job instance record
  (`stage_checkpoint_json` column) via
  `src/data/jobPipelineStageCheckpoint.ts` — NOT a separate database.
- JobInstanceRecord (`src/data/jobPipelinePorts.ts:256-340`): jobId,
  state, desiredState, currentRunId, runStartedAt, runTrigger,
  runScheduleId, runAsyncJobId, runWorkflowInstanceId, runKind,
  runOriginId, runDefinitionVersion, checkpoint, stageCheckpoint,
  stageDesired, lastError, updatedAt.
- PRESENT: execution linkage (trigger/schedule/async/workflow/kind/
  origin/definitionVersion). MISSING: tenant, userLogin, session, trace.

### 5. Stage-output artifacts
- Keys `<keyPart(path)>/output`, `/stage-output`
  (`src/services/jobPipelineEngine.ts:608,1602,3327,3445`); keyPart
  derives from the node path (job/run/stage coordinates per the #5175
  id convention) — the run's coordinates are implicit in the key.
- MISSING: attribution fields on the artifact record itself
  (tenant/user/session/trace as fields, not path segments).

### 6. Ledger rows as assembled (RunSummary / WorkflowRun)
- RunSummary (`src/services/runSummaries.ts:58-190`): id, runId, trigger,
  status, counts, pdf/xlsx/csv keys, reportId, scanRunId,
  scheduleId/asyncJobId/workflowId, binding tuple, brokerId/mode,
  discoveryRunId, source, runSource, childRunIds/childReportIds.
  NO userLogin, NO tenant, NO sessionId, NO traceId field.
- WorkflowRun (`src/supra/supraflo/core/workflowRuns.ts:179-280`): id, runId,
  engineJobId, workflow, family, title, source, trigger, triggerDetail,
  triggeredBy, status, lifecycle, schedule, workflowId, scheduleId,
  asyncJobId, startedAt, finishedAt, durationMs, lastActivityAt,
  heartbeatAgeMs, broker/mode provenance, binding tuple.
  NO userLogin, NO tenant, NO sessionId, NO traceId field.
- Read paths are owner-scoped by construction: reports by userLogin
  (`listReports`), async jobs by session (`listAsyncJobs`), D1 rows
  deployment-level.

### 7. Audit events
- AuditEvent (`src/types.ts:1195-1206`): id, sessionId, type, agent,
  payload (opaque Record), createdAt, previousEventHash?, eventHash?.
  iaaa_audit_events table: (seq, event_json) — the JSON blob.
- mas_events DDL: id, session_id, type, agent, payload, created_at,
  previous_event_hash, event_hash — no tenant/user/action columns.
- The canonical audit (`recordAuditEvent`) requires tenantId (fails
  closed MISSING_TENANT). #6100 owns the attribution envelope for
  events (see below).

## Existing conventions reused (not redefined)

- **One-id scheme (#5175, closed)** — `docs/architecture/domains/application/execution-model.md`
  §5, ADOPTED 2026-11-17: every generated id is colon-separated
  segments; the first segment is the type; fixed arity per type.
  Family ids: resrch, tradrun, payrun, sagarun (etc.); run ids
  `research:<runId>`; `gen:<runBody>`; stage:/step:/event: namespaces.
  The uniform context REUSES these id shapes for runId/jobId/family.
- **Attribution envelope (#6100, CISO lane, under #5080)** — "One
  attribution envelope: every platform event attributable per tenant /
  user / session / action", type: platform, tenant, user, session,
  action, correlation/trace id. Stamped at the AOP / execution-context
  boundary; carried into every recording path (canonical audit has it;
  OTel logger requires it; mas_events gains it as first-class columns;
  usage_events maps to it). The uniform context REUSES this envelope
  for its attribution fields — it does not redefine them.
- **One trace per run (#6358, engine, under #6324)** — run-context seam
  + traceparent propagation. JobRunSettledInfo today carries jobId,
  runId, trigger, state, error?, kind?, originRunId? — no start time,
  no duration, no traceparent, no tenant/user. The engine has zero
  traceparent hits today. #6358 owns the trace half; its Out of scope
  says attribution envelope fields are #6100's.
- **DO→D1 projector (#6099)** — the mechanism by which a D1 row CAN
  carry tenantId (projection input `{ record, tenantId }`,
  `src/data/runLedgerPorts.ts:108-111`; null-upgrade on NULL tenantId).
- **Binding tuple (#5102, F5 of #5094)** — the precedent for stamping a
  tuple on every run/trade/report/delivery record; DO rows carry it,
  D1 gained the four columns in migration 0084.
- **Membership model** — Membership `{ membershipId, internalUserId,
  tenantId, workspaceId?, roleBindings, createdBy, createdAtMs,
  revokedAtMs?, email? }` (`src/security/authorization.ts:168-186`);
  stored under `iaaa-membership:` keys in the sessions KV namespace;
  `MembershipStore.getMembershipsByUser(internalUserId)`. What a ledger
  view needs from it: user → tenants, for the tenant-member view.
- **Dispatch input today** — DispatchResearchEngineInput
  (`src/workflows/researchScreenEngine.ts:84-106`): runId?, userLogin,
  trigger, sql?, d1?, env?, storageMode?, stores?, runRecorder?,
  flags?, stageModes?, brokerId?, mode?, researchDeps?, execute.
  NO tenantId, NO sessionId, NO traceparent — the dispatch cannot
  stamp what it is never given. (Also `publisher: null`, `:281` —
  owned by #6376/#6380.)

## The uniform execution context (definition)

ONE tuple, ONE type, ONE home — carried by EVERY execution record
(report, async job, engine run row, checkpoint, artifact, ledger row,
audit event). Proposed tuple (each field + its source in code):

| Field | Source in code today |
|---|---|
| platformId | platformIdentity service (per #6100) |
| tenantId | #6100 envelope (audit boundary, fails closed MISSING_TENANT); Membership.tenantId; mas_async_jobs.tenant_id (#4623); D1 tenantId column (#6099) |
| userLogin | the executing login; mas_reports.user_login (#584); DispatchResearchEngineInput.userLogin; research:<login> DO identity |
| sessionId | mas_async_jobs.session_id; AuditEvent.sessionId; execution-context session carrier |
| runId | #5175 run id (research:<runId>); JobRunRecord/JobInstanceRecord.currentRunId; StageRunnerCheckpoint.runId |
| jobId | #5175 job id; JobRunRecord.jobId; JobInstanceRecord.jobId; AsyncJobStoredRow.job_id |
| family | #5175 family ids (resrch…); WorkflowRun.family; RunSummary.runSource |
| trigger | JobRunLedgerTrigger / JobRunTrigger (five modes + worker-cron/async-chain/unknown) |
| kind | JobRunKind (original/re-run/resume/replay, #4767) |
| originRunId | JobRunRecord.originRunId; JobInstanceRecord.runOriginId |
| scheduleId / asyncJobId / workflowId | LedgerLinkage (#3121 S1); JobInstanceRecord.runScheduleId/runAsyncJobId/runWorkflowInstanceId |
| definitionVersion | JobRunRecord.definitionVersion (#5887) |
| traceId / traceparent | #6358's run-context seam (not yet landed); OTEL |
| brokerId / mode / binding tuple | #5102 (already stamped on DO rows; NOT in D1) |
| action | #6100 envelope (for event records; for execution records the action is the operation/capability) |

Tenant vs login: in the execution stores today tenant == login
(user_login is "the owning tenant login"; execution identity is the
login). The tuple carries BOTH tenantId and userLogin, and the
definition issue must settle the mapping rule with evidence (where
they coincide, stamp both with the same value; where they differ,
both are stamped — never collapse one into the other silently).
Legacy rows: a missing field reads as explicit null (the #3121 S1 /
#4767 rule), never backfilled, never invented.

## Filing decisions

- (a) NEW under #5109 — the definition itself (this tuple, one type,
  one home, the rule that every record carries it). Reuses #6100's
  envelope, #5175's ids, #6358's trace context. Home #5109: the
  ledger fix is the driver; engine halves cross-ref #6324.
- (b) NEW under #6324 — engine D1 run records carry the full context
  (engine's record() stamps tenantId/userLogin/session/trace; D1
  columns added by migration where missing). Reuses #6099's projector.
- (c) NEW under #5109 — async jobs carry the full context (add
  userLogin, runId/engine-run linkage, traceId; tenant_id + session_id
  already exist).
- (d) NEW under #5109 — report rows carry the full context (session,
  traceId, trigger/family/linkage as first-class columns; user_login +
  runId + generationId already exist).
- (e) NEW under #6324 — engine instance records, checkpoints, and
  stage-output artifacts carry the full context.
- (f) Ledger views — OWNED by #6379 (scoping model + views). EXTEND
  #6379's body with the uniform-context requirement instead of
  re-filing: the views read the tuple (a) defines; scoping is enforced
  on its tenant/user/session fields.
- Audit events — NO new issue: #6100 owns the envelope for events;
  the execution-identity fields ride the same stamp boundary.
  Recorded in (a) as #6100's to implement.

## Corrections noticed during this survey (record only)

- #6037 slice (b) has MERGED (main a5b12e28): five rule values are now
  read from ResearchConfig.rules (PMCC long-leg min DTE, vertical
  target DTE window 30/45, vertical width 5%, PMCC moneyness 0.9,
  butterfly body tolerance 2%). #6373's inventory line "14 declared
  in researchRules.ts but unread" is now stale — 5 of the 14 are read.
  #6373's owner to update; no issue filed here.
- Sibling filings noted from MEMORY.md while working: #6380 (one way
  via ThinkWorkflow residency), #6381 (long-running), #6382
  (Cloudflare visualization, #6324). None overlaps this task's halves.


---

## CORRECTION — the definition already exists (user, 2026-11-23 19:07 EST)

User: "the context definition itself — this already exists... so reuse it."

### The existing definition (verified on fresh main a5b12e28)

**`ExecutionContext` — `src/security/executionContext.ts:106`** (Issue #1078,
epic #1070, Phase S1: "#1069 §8 requires one validated context carried
through APIs, jobs, agents, and tools. Before this module those fields
existed only piecemeal... This module is the single contract").

Fields: tenantId (required), workspaceId?, principalId (an internal user
id, or a service/agent principal id — NOT the login string),
principalType, initiatingPrincipalId, taskId, agentRunId?, delegationId?,
serviceId, connectionId?, externalAccountId?, environment (sandbox|live),
policyVersion, entitlementReference?, approvalReference?, correlationId
(required), plus the six universal fields (Venus direction 2026-11-22,
#1078 Consistency rule): sessionId?, runId? ("Uniform job/workflow run
id"), platformId?, traceId? ("Trace id, carried by the attribution
envelope"), dispatchMode? (= `JobRunTrigger`, the five modes), execMode?
(sync|async). `resolveExecutionContext()` is the only constructor,
server-side authoritative sources only, frozen, revalidated at use;
delegation narrows, never widens.

It composes with two more existing definitions — no new type is needed:
- **`JobStepContext`** (`src/services/jobPipelineSteps.ts:25-52`): jobId,
  runId, nodePath, kind, stepIndex, item/itemIndex/items, shardKey,
  params, input, now, trigger, runKind — the engine step scope.
- **`JobRunRecord` / `JobInstanceRecord`** (`src/data/jobRunRecordPorts.ts`,
  `src/data/jobPipelinePorts.ts:256-340`): schedule/async/workflow
  linkage, kind, originRunId, definitionVersion, binding tuple — the
  record scope. Plus #5175's id convention (the id shapes) and #6358's
  trace seam (traceparent propagation).

### Coverage vs the tuple

| Tuple field | Covered by | Notes |
|---|---|---|
| tenantId | ExecutionContext (required) | |
| sessionId | ExecutionContext (universal) | |
| runId | ExecutionContext (universal) + JobStepContext | |
| platformId | ExecutionContext (universal) | |
| traceId | ExecutionContext (universal) | #6358's seam fills it |
| trigger | ExecutionContext.dispatchMode (= JobRunTrigger) + JobStepContext.trigger | |
| jobId | JobStepContext + JobRunRecord | NOT in ExecutionContext |
| kind | JobStepContext.runKind + JobRunRecord | NOT in ExecutionContext |
| originRunId | JobRunRecord | NOT in ExecutionContext |
| schedule/async/workflow linkage | JobRunRecord / JobInstanceRecord | NOT in ExecutionContext |
| definitionVersion | JobRunRecord / JobInstanceRecord | NOT in ExecutionContext |
| correlationId | ExecutionContext (required) | |
| userLogin | **MISSING from all three** | principalId is the internal user id (`request.actorInternalUserId`, `src/security/authorization.ts:465`); the login↔internalUserId map lives in IAAA (`src/security/iaaaAdminOverview.ts:280`). #6383 decides: extend ExecutionContext minimally with userLogin, or rule principalId + the IAAA map covers it at stamp time |
| family | **No field; derivable** | First segment of jobId/runId per #5175 — rule it, do not add a field |
| action | **No field; mapping** | #6100's envelope has action; ExecutionContext has serviceId/taskId — rule the mapping |
| brokerId/mode/binding | JobRunRecord (binding tuple) | NOT in ExecutionContext; #5102's tuple, already stamped |

### Not wired (the adoption gap)

- `resolveExecutionContext` has NO callers in the research/engine
  dispatch path (callers today: `commercialExecutionContext`,
  `platformContext`, `providerConnections` only).
- The research route carries its own second, smaller context shape:
  `ScreenerExecutionContext = { userLogin, environment? }`
  (`src/agents/routes/screenerResearch.ts:85`) — exactly the piecemeal
  problem #1078's module was written to fix.
- The dispatch input (`DispatchResearchEngineInput`) carries userLogin
  but no tenantId, sessionId, or traceparent.

### Filing outcome after the correction

- **Definition half: REUSED, not filed.** #6383 was created as a
  definition issue minutes before the correction arrived; it was
  RE-SCOPED the same day (title + full body rewrite, verified by
  read-back) to **#6383 "[5109] Adopt the existing ExecutionContext
  across the OODA dispatch (no new definition)"** — adoption scope:
  decide userLogin, replace `ScreenerExecutionContext` with
  `ExecutionContext`, thread it through `dispatchResearchEngineRun`
  once, rule the family derivation and action mapping.
- **Per-record issues re-pointed** (verified by read-back, no
  "sibling definition issue" text remains in any of them):
  #6384 (engine D1, parent #6324), #6385 (async jobs, parent #5109),
  #6386 (report rows, parent #5109), #6387 (instance/checkpoint/
  artifacts, parent #6324 — verified via get_parent). Each now depends
  on #6383 (adoption) + `ExecutionContext` (`src/security/executionContext.ts:106`, #1078).
- **#6379 extended** (verified by read-back): the uniform-context
  section appended, referencing #6383 + ExecutionContext; plus a
  dependency line. NOTE: #6379's body never contained the assumed
  "definition" Dependencies line (read-back: no "uniform" mention at
  all before the extension) — the extension was appended, nothing
  replaced.
- Labels on all five: `["lane:clo-arsi"]`. No closing keyword in any
  body. All five verified open by read-back.

### Parser lesson (recorded for future filing scripts)

The GitHub CLI result has **ONE content element (index 0)**, whose text
is the JSON string of the created issue. `content[1]` does not exist —
indexing it raises IndexError and makes a successful create look like a
failure. That is why the first filing run printed false "CREATE FAILED"
lines for issues that were in fact created (#6383–#6387). Always parse
`result["content"][0]["text"]`.

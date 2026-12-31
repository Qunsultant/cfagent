# SupraRec — the one-ledger capability

**Status:** Capability document, 2026-12-01. Issue: #7013.
**Capability map:** [`supralab.md`](supralab.md). **Execution account:**
[`supraflo.md`](supraflo.md). **Trace consumer:** SupraLin (lineage,
observability, audit trace over SupraRec records).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraRec owns the platform's single run-ledger contract: what a run record
is, what each stage must record about its own work, where those records live,
how stored report bodies are linked, which fields must be stamped before a
run detail may render them, and what makes a ledger row malformed. SupraFlo
executes and writes records; SupraRec owns the record contract and ledger
home those writes must satisfy. SupraLin does not own a second ledger: it
traces, audits, and observes over SupraRec records.

## 1. What SupraRec owns

| Record surface | SupraRec rule |
|---|---|
| Run record | One terminal/observable record per run, keyed by minted run/job identity, with outcome, timing, trigger/kind, linkage, provenance, counts, and artifact refs. |
| Stage record / checkpoint | Every planned stage/unit has a checkpoint entry recording its own inputs, outputs, counts, refs, timing, status, and coded error where applicable. |
| D1 → R2 linkage | D1 is the one place for checkpoint/run/stage records. The R2 bucket holds report/format bodies only; D1 records point at those objects through minted refs. |
| Run-detail stamping | Request fields, applied defaults, provenance, and lineage are stamped at the store seam from resolved run facts. A surface names an absent legacy field as unknown with its store; it never invents the value. |
| Ledger integrity | A row that cannot identify its job/run, contradicts the run's terminal state, or hides its stage evidence is malformed, not merely sparse. |

| Research task ledger | The research run lifecycle record (`research_tasks` + one `research_task_history` row per transition, D1 since #7895) is a SupraRec run-ledger surface: the ledger core owns transitions, evaluation, and stale/retention semantics; the D1 adapter assembles records relationally (`relations()` + `with: { history }`); interrupted-run recovery is a bounded, heartbeat-gated service sweep, never wake-triggered. DO-held `research_task_store` rows are frozen history (suprarec-SW-3: no DO→D1 data migration; D1 starts from defaults). |

SupraRec does not execute jobs (SupraFlo), decide when they fire (SupraTik),
carry signals (SupraQue), publish outputs (SupraPub), judge performance
(SupraAud), or render the human surface (SupraExp).

## 2. Record model today

### Run records

`JobRunRecord` (`src/data/jobRunRecordPorts.ts`) is the per-run record shape
for the unified run ledger. Since #6101 the production home is D1
(`job_run_records`); the same-named DO table is frozen pre-cutover history.
The record carries, among other fields:

- identity and outcome: `system`, `jobId`, `operation`, `started`,
  `finished`, `outcome` (`success` / `failure` / `skipped`);
- dispatch facts: `triggeredBy`, ledger `trigger`, `scheduleId`,
  `asyncJobId`, `workflowId`, run `kind`, `originRunId`, and
  `definitionVersion`;
- provenance and binding facts: broker, data provider, mode/mode source,
  account/binding tuple, tenant/platform/user/session and correlation/trace
  ids where recorded;
- result facts: coded/free-text error, skip detail, descriptor, scan counts,
  delivery states, and typed artifact links (`pdfKey`, `xlsxKey`, `csvKey`,
  `reportUrl`).

A failure requires error evidence; a skip requires its reason. A null linkage
field is a recorded fact (for example, no originating schedule), not a missing
column to be backfilled by a reader.

The merged ledger read deduplicates by `(jobId, started, operation)` and
orders newest first (`mergeLedgerRuns`, `src/services/unifiedLedger.ts`).
That merge is a read rule over the one record contract, not permission for a
second write contract.

### Stage records and checkpoints

`StageRunnerCheckpoint` and `StageUnitCheckpoint`
(`src/workflows/stageRunnerPorts.ts`) are the common stage-record contract.
Each `(stage, unit)` entry records status, attempt, start/heartbeat/end
stamps, result reference, resume progress where applicable, and the #6763
fields:

- `inputRef` — the hand-off artifact the unit consumed;
- `outputRef` — the artifact holding the unit's output;
- `counts` — counts recorded by the unit's steps, including analysis
  ranked/screened-out/output-row counts;
- `refs` — minted capture, artifact, report, body, and format references;
- `errorCode` — the coded failure/refusal name beside the human error text.

The engine stamps these fields at the common completion write and projects
them through the engine stage view. Analysis output living only in a report
payload is therefore not a complete stage record: the analysis checkpoint
must carry its counts and output reference itself.

For pipeline runs, the checkpoint persists on the job instance record through
the job-pipeline store (`src/data/jobPipelineStageCheckpoint.ts`); the D1
adapter stores that instance record in D1. The generic async checkpoint
adapter still projects `mas_async_jobs` stage rows. That remaining substrate
split is part of the open convergence below, not a second SupraRec contract.

### D1 → R2 linkage

`StageUnitRefs` is the D1-to-R2 pointer shape:

- `captureIds` and `artifactIds` name minted evidence/artifacts;
- `reportId` names the canonical report row;
- `bodyR2Key` names the report body object;
- `formatKeys` names per-format objects such as PDF/XLSX/CSV.

The refs are recorded by the engine/steps that minted them, never derived by
a display surface. Run detail must show the linkage chain: canonical D1 row,
storage pointer/body key, format keys, capture refs, and the checkpoint entry
that points at each stored object.

### Run-detail stamping

`RunDetail` (`src/services/runDetails.ts`) renders request fields, defaults
applied, provenance, lineage, stages, formats, and reasons from recorded
facts. The #6762 stamping work landed the canonical-body read/write paths for
resolved input, defaults, provenance, and feed lineage, including
provider/connector, connector version, snapshot id, freshness, input hash,
engine/catalogue versions, and R2 storage mode where recorded.

Options-only fields on a stock run are explicit resolved/default or
not-applicable facts at the store seam; they are not omitted merely because
the stock writer did not originate them. Legacy bodies that predate a stamp
may still read as unknown, but the unknown names its store and is listed as
incomplete rather than guessed.

## 3. Malformation rules

A SupraRec row or projection is malformed when any of these hold:

1. **Identity is absent or invented.** The row cannot name its job/run, or a
   surface synthesizes stage/run identity instead of using minted execution
   tree ids and checkpoint refs.
2. **Terminal facts disagree.** The ledger outcome/summary contradicts the
   run's recorded terminal state on another SupraRec-backed surface.
3. **Stage evidence is hidden.** A completed stage has no checkpoint entry,
   no output reference, or analysis counts exist only inside a report body.
4. **Linkage is implied.** A report body or format is shown without the D1
   row/ref that points at it, or another run's checkpoint is projected onto
   this run.
5. **Absence is silent.** A failure has no error, a skip has no reason, a
   delivery has neither evidence nor a named skip, or an unstamped legacy
   field is rendered as if known.

#6276 is the open malformation defect for the 2026-11-23 manual screen row:
the ledger row showed blank job/outcome facts and summary `ok` while Reports
showed the same run failed. SupraRec names that shape malformed; this
document does not claim #6276 is fixed.

## 4. Landed vs open

**Landed:**

- #6763 — `StageUnitCheckpoint` inputs/outputs/counts/refs/errorCode at the
  common contract, with cross-family conformance tests.
- #6760 — stock parent run detail projects the engine stage view and D1
  checkpoint labels instead of synthesized canonical-body stages.
- #6762 — canonical run-record stamping for resolved input/defaults/
  provenance/lineage at the store seam.
- #6833/#6895 — recording and delivery evidence are real store stages in the
  stock screener spec, so their outputs are checkpointed stage records.

**Open:**

- #5769 — async-job convergence remains open. Capability execution converged
  onto the engine via #6554, but `mas_async_jobs` still owns claim, heartbeat,
  deadline, and terminal row facts; retiring that row as a second ledger is
  not done.
- #6276 — ledger malformation defect remains open.
- #5852 — the one-store/read-seam decision remains open as tracked. Current
  code has the D1 `job_run_records` home from #6101, but SupraRec does not
  claim every legacy read/store question in #5852 is closed.

## 5. Relationships

- **SupraFlo → SupraRec:** SupraFlo executes stages and writes run/stage
  records under SupraRec's contract. Execution semantics stay SupraFlo's;
  record validity is SupraRec's.
- **SupraRec → SupraLin:** SupraLin builds lineage, audit trace, and
  observability over SupraRec records and refs. It observes; it does not own
  the ledger.
- **SupraRec → SupraExp:** SupraExp renders run ledger/detail surfaces from
  SupraRec records. Rendering never repairs a malformed record by invention.
- **SupraPub → SupraRec:** SupraPub's delivery outcomes become evidence only
  when recorded through the delivery dataset/store stage into SupraRec's
  record model.
- **SupraSet / SupraReg → SupraRec:** resolved configuration and registered
  definitions/steps determine what a run was; SupraRec stamps the resolved
  facts and definition version that prove it.


## Platform qualities, products, and features

This capability is independently configurable through SupraSet and independently
deployable as a platform in a multi-Worker environment by boundary: its products,
features, configuration, records, and deployment seams are named here so it can be
configured, deployed, scaled, secured, reused, and maintained without duplicating
another capability's implementation. Current deployment state remains as stated in
the landed-vs-open section above.

**Complete enumeration scope:** every product surface in this capability's contract
on main is listed below. Finite code/registry lists are enumerated in full. Registry
data rows remain single-sourced in their code/config reader and are enumerated by
that reader's validation, not copied into this document as a second list.

| Product | Complete features | Evidence |
|---|---|---|
| Job run record (`JobRunRecord`, D1 `job_run_records`) | `system`, `jobId`, `operation`, `started`, `finished`, `outcome` (`success`/`failure`/`skipped`), `triggeredBy`, ledger `trigger`, `scheduleId`, `asyncJobId`, `workflowId`, `kind`, `originRunId`, `definitionVersion`, `error`, `detail`, `descriptor`, `artifactRefs`, `brokerId`, `dataProviderId`, `mode`, `modeSource`, `accountType`, `accountId`, `bindingScope`, `bindingSource`, `tenantId`, `platformId`, `userId`, `sessionId`, `correlationId`, `traceId`, `codedError`, `origin`, `scanned`, `matched`, `deliveryStates`, `pdfKey`, `xlsxKey`, `csvKey`, `reportUrl`; failure requires error, skip requires detail | `src/data/jobRunRecordPorts.ts` |
| Stage checkpoint (`StageUnitCheckpoint`) | `stage`, `unitId`, `status`, `attempt`, `error`, `updatedAt`, `startedAt`, `heartbeatAt`, `endedAt`, `resultRef`, `progress.stepIndex`, `progress.itemIndex`, `inputRef`, `outputRef`, `counts`, `refs`, `errorCode` | `src/workflows/stageRunnerPorts.ts` |
| Stage refs (`StageUnitRefs`) | `captureIds`, `artifactIds`, `reportId`, `bodyR2Key`, `formatKeys` | `src/workflows/stageRunnerPorts.ts` |
| Run detail (`RunDetail`) | `catalogVersion`, `id`, `runId`, `kind`, `source`, `title`, `createdAt`, `status`, `resultCount`, `request`, `defaultsApplied`, `provenance`, `lineage`, `stages`, `formats`, `reasons`, `store`; lineage carries `inputHash`, `captureIds`, `captures`, `engineVersion`, `catalogueVersion`, `rendererVersions`, `storageMode`, `bodyR2Key`, `origin`, `artifactLinks`, `incompleteFields` | `src/services/runDetails.ts` |
| Run-detail stage | Stages `feed`, `gather`, `analysis`, `generation`, `recording`, `delivery`; `status`, `durationMs`, `inputIds`, `outputIds`, `errorCode`, `error`, `evidence` | `src/services/runDetails.ts` |
| Ledger read | Merge/dedupe by `(jobId, started, operation)`, newest-first ordering, per-job list/latest/recent store reads | `src/services/unifiedLedger.ts`, `src/data/jobRunRecordPorts.ts` |
| Store-stage evidence | Real `store.apply` stage records; deliver→store verification through D1 delivery-dataset port; checkpointed stage output | #6833, #6895 |
| Ledger integrity rules | Identity absent/invented; terminal facts disagree; stage evidence hidden; linkage implied; absence silent | §3 above |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

## Delivery-outcome record (#7890, #7861)

SupraRec owns the delivery-outcome shape
(`ports/deliveryOutcome.ts`: status, claim identity, channel,
tenant/principal/correlation, attempt, bounded error, retry payload
on failed records only) and its event-log adapter
(`suprapub.delivery_outcome` over mas_events — the existing audit
port, no new table). SupraPub records through the port; the queue
retry consumer reads the claim-check record back by id.

**DO-exit D1 adapters (#7530):** `src/supra/suprarec/adapters/d1JobOutcomeAdapter.ts`, `src/supra/suprarec/adapters/d1RunRegistryAdapter.ts`, `src/supra/suprarec/adapters/d1ScreenRunLockAdapter.ts`, `src/supra/suprarec/adapters/d1ScreeningActivityAdapter.ts` landed in the capability home as portable ANSI SQL D1 adapters (no runtime DDL, no SQLite-specific SQL; census `docs/architecture/domains/data/do-adapter-census-7530.md`). Consumers move off the DO adapters in the consumer async-ification slice; until then these adapters are landed-but-not-yet-consumed, not a completed migration.

## Data residency (#7665 slice 3)

SupraRec trace-record data port, D1 adapter and composition root formerly in `src/data/` are resident under `src/supra/suprarec/{ports,adapters}/` (3 files). Consumers use cycle-safe per-file `@supra/rec/data/...` surfaces where aggregate-barrel loading would change module-initialisation order; originals are archived path-mirrored `.deprecated.ts` with `superseded-by:` markers. Run/transaction ledger and other record data outside this curated set remain named residue in the slice PR, not claimed resident here.

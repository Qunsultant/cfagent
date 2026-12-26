---
type: survey
status: snapshot
domains: [application]
capabilities: []
issue: "#7146"
adr: []
---

# #7146 RCA — the five #7131 live-verification gaps

**Status as of promotion (2026-12-11):** the five gaps below were addressed
in code under #7146 (D1 read-back, job-status routes `GET /api/jobs` and
`GET /api/jobs/{id}`, free-coverage probe on the Copilot door, D1-backed
runs/confirmations surfaces — all present in the promoted tree). #7146
remains open: live verification and the completion report are still owed,
and a later root cause was proven on 2026-12-11 — a standalone feed job
fails inserting an index list because the member rows go in one unchunked
insert (`dml.d1.mas_index_lists.insert` in
`src/data/schemaComponent/dmlEntries.ts`, still unchunked in this tree)
exceeding the D1 bound-parameter cap (100 per query). The chunked-insert fix
(at most 16 member rows per statement, same batch) is designed and pending
the owner's ruling; it is owned by #7146. Gap 5's schedule creation remains
an owner-session operational step under #7146. The gap analysis below is the
2026-12-03 record.

Date: 2026-12-03. Base: main 9d53a438f (includes #7131 merge 2c3ea9d26).
Verification: device browser, agent.openaimp.com, signed in as OpenAIMP, 2026-12-03 16:34–16:52 EST.
Verdict: NOT verified end-to-end. The unified job executes; its results never reach the D1 read path.

Owner direction (2026-12-03 17:02 EST): NO history, NO backfill, NO data migration at all.
The DO history stays frozen and unread; new runs go to D1 from cutover forward. The "data" in
the migration direction means the DATA PATH (new runs writing to D1), not the historical DO data.
The migration is code + config + the D1 data path for new runs, with no DO dependency afterwards.

## Gap 1 — D1 read-back gap (CORE)

**Observed:** manual run completed (25 scanned, 5 opportunities, report stored, reportId
cb45a77c, stage "deliver", stored true). Equity Hub still "No screener runs recorded yet."
after reloads. GET /api/screener/latest returned {"count":0,"runs":[],"latest":null} three
times (before, after, 14 min after). The run is only retrievable via
GET /api/jobs/history?chainId=screener:manual:TECH:2026-12-03T21:37:17.732Z.

**Write path — CORRECT (no fix needed).** The JobPipelineWorkflow collation tail
(createScreenCollationTailDeps, jobPipelineWorkflow.ts:580) calls storeParentScreenReportCanonical
→ storeReportAtGenerationWithR2 (scheduledReports.ts:1388) → storeReportAtGenerationD1,
which inserts a D1 `agentReports` row with source "screener", tenantId =
resolveIaaaTenant(env), userLogin = run owner, generationId = jobId. The write and the
read use the SAME tenant resolution, so there is no tenant/userLogin mismatch.

**Read path — BROKEN, two compounding causes** (screenerResearch.ts, latestScreenerRunsFromD1
→ adapter.listReports(tenantId, {userLogin, limit: 20, source: "screener"}) →
screenRunFromReportRow → screenerRunResultFromReportBody):

1. **R2 pointer never resolved.** storeReportAtGenerationD1 inserts the D1 row with
   `body: bodyR2Key ? "" : rec.body` (scheduledReports.ts, the recordReport call). When
   the R2 body publish succeeds — the production case (REPORTS_BUCKET bound; the manual
   run's report WAS stored with all five formats) — the D1 row's body is "" and bodyR2Key
   is set. listReports → toReportRow returns `body: record.body` RAW (d1AuditReportAdapter.ts:78)
   and never resolves the pointer. screenerRunResultFromReportBody("") throws on
   JSON.parse("") → null → the row is skipped. Every R2-pointer parent row is invisible.
2. **Parent body shape mismatch.** Even for an inline body, the parent collation body
   (parentScreenReportStore.ts) carries NO `timestamp` field (createdAt is a separate
   store parameter, not in the body). screenerRunResultFromReportBody (runSummaries.ts:599)
   requires `typeof c.timestamp === "string" && typeof c.universe === "string"` and
   returns null otherwise. The parent body is a collation shape (parentJobId, shards,
   coverage, counts, opportunityCount, universe-if-present), not a per-shard
   ScreenerRunResult. The #7131 read path was built to parse per-shard bodies; the
   JobPipelineWorkflow only ever writes PARENT rows for source "screener" — so the
   read path rejects 100% of the rows it is supposed to show.

**Fix:** in the screener read surface, resolve the R2 pointer body before parsing
(existing resolveCanonicalReportBody / the R2 body store), and parse the PARENT body
shape: timestamp from the row's createdAtMs, universe/totalScanned/opportunityCount/
pdfKey/xlsxKey/csvKey/trigger from the parent body. One record, one read path.

## Gap 2 — MCP status URLs 404

**Observed:** run_stock_screen queued (job:3634dd96...), statusUrl /api/jobs/job:3634dd96...
404s; GET /api/jobs/{jobId} (with and without the "job:" prefix) and GET /api/jobs?limit=30
all return FAILURE_NOT_FOUND, though MCP Explorer advertises GET /api/jobs and
GET /api/jobs/{jobId}. GET /api/jobs/history?chainId=... works ({"jobs":[],"status":"ok"}).

**Root cause:** the Worker has NO routes for GET /api/jobs/{jobId} or GET /api/jobs.
privacy.ts (the Worker router for /api/jobs/*) serves only GET /api/jobs/history
(line 373) and POST /api/jobs/reconcile (line 486). handleJobStatusRoutes
(jobStatus.ts, serving /api/jobs/:jobId/status and /stages/...) is called ONLY from
the DO orchestrator route (orchestrator.ts:3815) — unreachable from the Worker.
The MCP statusUrl is the BARE /api/jobs/{jobId} (no /status suffix), for which no
handler exists anywhere in the Worker.

**Fix:** add Worker routes for GET /api/jobs/{jobId} and GET /api/jobs, reading the
D1 job_run_records through the same read path /api/jobs/history uses
(listJobsForChain / the D1 adapter). Do not re-point at the DO handler.

## Gap 3 — Copilot paid-gate blocks a free sync screen

**Observed:** Stock Copilot called run_stock_screen with {universe: NASDAQ100,
executionMode: {delivery: "sync"}} and replied the platform requires a receipt email
for paid screens. The UI's async free run succeeded in the same session
("10 free runs remaining this month").

**Root cause:** the MCP/Copilot door (runStockScreenViaDoor, meshScreenDoor.ts:444)
has NO free path. When monetization is on it ALWAYS takes runPaidScreen, which
prices, budget-checks, and REQUIRES a receipt email (checkout_email_required) before
submitting via PaymentWorkflow. It never checks the free-run coverage (the
approved-free quota) that the UI's seam (submitPaidStockScreenOrNull /
probePaidScreenCoverage, paidStockScreenSeam.ts) checks — the UI lets a covered
free run through async, the door does not. The sync 402 (paidStockScreenSeam.ts:130,
monetization_enabled_workflow_required) is the UI seam's refusal of a SYNC screen;
the door's failure is the missing free-coverage check before the paid path.

**Fix:** in runStockScreenViaDoor, check free coverage (the same probe the UI seam
uses) before taking the paid path. A covered-free request routes to runFreeScreen
(the free async path) instead of runPaidScreen — even when the caller asked for
sync (a free request has no checkout to await; it runs async and the door returns
the run handle). A request that is NOT covered-free keeps the paid path and its
checkout_email_required refusal (a real checkout, not a dead end).

## Gap 4 — Reports HTTP 404 (+ pending queue)

**Observed:** Reports tab showed "Could not load the pending-review queue." and the
reports list "Error: HTTP 404" with a Retry button, persisting after Retry.

**Root cause, two parts:**
(a) The Reports list fetches GET /api/runs?kind=${kind}&limit=100 (ReportsPanel.tsx:191).
    There is NO /api/runs route anywhere in the Worker (no match in
    src/server/routes/*.ts, src/server.ts, or orchestrator.ts) → 404.
    (GET /api/reports?limit=100, used by the semantic-search path, is likewise
    unrouted — privacy.ts serves /api/reports/list, not /api/reports.)
(b) The pending queue fetches GET /api/trading/reports/pending (PendingReviewQueue.tsx:64,
    MorningDigest.tsx:137). The handler (reports.ts:300) requires ensureTables — the
    DO SQLite table mas_report_confirmations. The Worker dispatcher
    (copilotSchedulesWorkerApi.ts:69) passes {env, userLogin, audit} with NO
    ensureTables, so the handler answers 503 (reports.ts:304-309), which the client
    renders as "Could not load the pending-review queue."

**Fix:** (a) add a D1-backed GET /api/runs route (the one Runs read surface,
runLedgerReads / the D1 ledger) and route GET /api/reports to the same list surface
(or to /api/reports/list). (b) Replace the DO-backed confirmations store with a
D1-backed one for /api/trading/reports/pending (and /confirm): the confirmations
table moves to D1, the Worker dispatcher passes the D1 port instead of ensureTables,
and the handler never touches the DO. No DO dependency afterwards.

## Gap 5 — No monthly stock screen schedule

**Observed:** Schedules list has 10 schedules, Stocks 0, User-created 0, Agent-created 0.
Only stock-copilot-paper-cycle (paused). The New Schedule form's Job dropdown includes
"Autonomous Market Screen (Stocks)".

**Root cause:** no schedule was ever created — the #7131 end state (a monthly stock
screen schedule through SupraTik) was never executed as an operational step, and the
code side was never verified to support creating/triggering it from Stock Copilot/MCP.

**Fix:** verify the "Autonomous Market Screen (Stocks)" job definition exists and the
schedule-creation path (Stock Copilot/MCP → SupraTik → SupraFlo) can create and
manually trigger it. The schedule itself is created on the live deployment as part
of verification (owner session), not in code — a scheduled run is coverage-gated
under monetization (skipped, never charged, audited, explained) if uncovered.

## Config migration (owner direction)

The DO's screener config is the literal DEFAULT_SCREENER_CONFIG
(src/trading/screenerConfig.ts:119), consumed by screener-agent.ts
(historyLimit), screenerStageServices.ts, and factorGrades.ts. It is a code
literal, not externalized config. The migration externalizes it to the config
system (src/config/environment.config.json, the one text-config home) so the
screener's behaviour-driving values are configuration, not literals — and the
DO's copy is no longer read. After this lands, nothing reads from or calls the DO:
code (JobPipelineWorkflow, #7131), config (this issue), data path (new runs → D1).

## What worked (do not regress)

The manual run completed (25 scanned, 5 opportunities, report stored); the held-items
error state renders as an error with Retry (intended); the Schedules execution history
records the bridged run event; /api/jobs/history works; no orders placed, no payment
made, no schedule created during verification.

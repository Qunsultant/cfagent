---
type: survey
status: snapshot
domains: [application]
capabilities: [SupraRes]
issue: "#7047"
adr: []
---

# #7047 Part 1 — Diagnosis: Equity Hub shows no results

**Status as of promotion (2026-12-11):** historical diagnosis (2026-12-03).
The fix shape proposed below (rewire the Worker dispatchers to the DO-bound
accessors) was superseded by the owner's end-state ruling:
residency-agnostic code on the unified pipeline workflow, no DO in the
execution path, no history migration. That landed as #7131 (PR #7142 merged
2026-12-03); its live-verification gaps were then diagnosed in
`suprares-7146-rca.md` and addressed under #7146. #7047, #7131 and #7146
remain open at promotion (live proof / close decisions owed); retiring the
remaining screener-agent surface is #5828. One stale line below: #6983/PR
#7032 is described as unmerged — it merged 2026-12-02. The diagnosis itself
stands as verified in `suprares-7047-verification.md`.

**Issue:** Qunsultant/cfagent #7047, Part 1 only (Part 2, Opportunity Hunt immutable headers, is fixed separately under #7125 — not touched here).
**Base:** current main `1a619cfdb` (fetched fresh 2026-12-03; diagnosis worktree `~/workspace/7047-diag`).
**Status:** READ-ONLY diagnosis. No file changed, no PR, no screen run, no deploy.
**Live symptom (verified 2026-12-03 00:20 EST, device browser, signed in as OpenAIMP):** Morning digest "0 ran · 0 partial · 0 failed · 0 held for review" / "No runs overnight"; Autonomous Screen panel "No screener runs recorded yet"; Held for review shows BOTH the red banner "Held items could not be loaded." AND "Nothing held for review"; Run detail card absent; no Retry button anywhere. Manual stock-screen run fails with `[FAILURE_UNEXPECTED_ERROR] An unexpected error occurred. Our team has been notified.`

---

## Verdict (one sentence)

**The run history is not empty and was not deleted or moved — the reads are failing.** The #6853 Zero-API-in-DO migration moved `GET /api/screener/latest` and `GET /api/trading/reports/pending` from the OrchestratorAgent DO into the Worker, but the Worker dispatchers pass dependency stubs that omit the DO-bound accessors the handlers require, so both handlers throw a `TypeError` on every call and return 500; the clients swallow the 500s and render the same text as a genuinely empty history. The manual run fails for the same family of cause (an unhandled exception escaping to the worker error boundary), so no new runs are recorded either.

---

## The single unifying root cause

The #6853 API-extraction epic moved `/api/*` routes out of the Durable Object into the Worker ("Zero-API-in-DO"). Two Worker dispatchers invoke the old DO handlers with incomplete deps, hidden from TypeScript by `as never` casts:

| Route | Worker dispatcher | Deps actually passed | Deps the handler requires (missing) |
|---|---|---|---|
| `GET /api/screener/latest` (+ all `/api/screener/*`) | `src/server/routes/brokerScreenerWorkerApi.ts:86` — `{ env, audit: auditFn } as never` | `env`, `audit` | `getScreenerExecutionContext`, `getScreenerAgent`, `getResearchAgent` (`src/server/routes/handlers/screenerResearch.ts:163-167`) |
| `GET /api/trading/reports/pending` (+ all `/api/reports/*`) | `src/server/routes/copilotSchedulesWorkerApi.ts:69` — `{ env, userLogin, audit: auditFn } as never` | `env`, `userLogin`, `audit` | `ensureTables` (`src/server/routes/handlers/reports.ts:78`) |

The DO path still passes the full deps (`src/agents/orchestrator/routeRequest.ts:830` for screener, `:214` for reports) — but it is now unreachable for these paths: `src/server/routes/core.ts:278` dispatches `/api/screener/*` to the Worker router first and returns its response, and the same Worker-first dispatch serves `/api/reports/*`. The DO handler code is intact; its callers lost the wiring.

This is the same defect class as #7007, already fixed for schedules: `copilotSchedulesWorkerApi.ts:78-81` records that the previous `{ env, audit } as never` stub "had no SDK schedule methods, so the list path threw `listSchedules is not a function`" — fixed there by building a proper D1-backed context. The screener and reports paths were not fixed the same way.

---

## Symptom 1 — "No screener runs recorded yet" (history load fails, not empty)

**Root cause:** `GET /api/screener/latest` returns 500 on every call in the Worker path.

Chain, with exact sites:

1. Client: `src/client/EquityHub.tsx:479-491` (`loadAuto`):
   ```ts
   const res = await fetch("/api/screener/latest");
   if (!res.ok) return;                    // line 482 — 500 silently swallowed
   ...
   } catch {
     // Non-critical: panel stays empty.  // line 486
   }
   ```
   `autoRuns` stays `[]`; `autoLoading` clears. There is no error state, no Retry.
2. Render: `src/client/EquityHub.tsx:1114` — when `autoLoading` is false and `autoRuns.length === 0`, the panel renders `"No screener runs recorded yet. Runs appear here when a manual or scheduled screen completes."` — **byte-identical for a failed load and a genuinely empty history.** The MorningDigest receives the same empty list (`runs={autoRuns}`, line 1089), so the digest counts ("0 ran") and "No runs overnight" derive from the same failed load. The Run detail card is absent because it renders from the selected run in that same list.
3. Server: `src/server/routes/handlers/screenerResearch.ts:348-366` (`GET /api/screener/latest`):
   ```ts
   const context = await deps.getScreenerExecutionContext();   // line 354 — THROWS
   ```
   In the Worker path `deps.getScreenerExecutionContext` is `undefined` (never passed), so this is `TypeError: deps.getScreenerExecutionContext is not a function`. The handler's `catch` returns 500 `{ error, runs: [] }`. Even if that call were skipped, line 357 `deps.getScreenerAgent?.(ownerLogin)` yields `undefined` (optional chaining), and `agent.getLatest()` / `agent.getHistory()` would throw on `undefined` — same 500.
4. Auth is NOT the problem: `authenticateWorkerApiRequest` (`src/server/routes/workerApiDispatch.ts:50-52`) deletes any client `x-user-login` and sets the server-verified `caller.userLogin`, so the handler does receive an owner login. The failure is purely the missing deps.

**Where the history actually lives (not empty, not moved):** the ScreenerAgent Durable Object storage, per-login instance (`screener:<login>`, or `"default"` for the service identity — `src/agents/screenerAgentName.ts`, resolved via `src/agents/orchestrator.ts:1370`). Keys: `LATEST_KEY = "screener:latest"` (`src/agents/screener-agent.ts:666`), `HISTORY_KEY = "screener:history"` (`:669`). `getLatest()` (`:3795`) returns null if absent; `getHistory()` (`:3800`) returns `[]` if absent. Writes via `persistRun` (`:~4140`), called from the sync path `runScreen` (`:1949`) and the workflow store stage; history capped at 20 (`src/trading/screenerConfig.ts:128`, `historyLimit = 20` — the panel's own copy says "up to 20 runs"). Nothing in the migration deletes, migrates, or re-keys this store. The old runs are still in the DO; the UI cannot read them.

## Symptom 2 — Held for review: error banner AND "Nothing held for review"

**Root cause:** `GET /api/trading/reports/pending` returns 500 on every call in the Worker path — same defect class.

Chain:

1. Client: `src/client/MorningDigest.tsx:128-146`: on non-OK or catch, sets `heldError` (`"Held items could not be loaded."`, lines 135/140) but never sets `held`, so `held` stays `[]`.
2. Render: `src/client/MorningDigest.tsx:247-258` — the red `Notice` renders when `heldError` is set, **and** `held.length === 0` renders `"Nothing held for review."` (line 256) underneath it. The two states are not mutually exclusive in the render.
3. Server: `src/server/routes/handlers/reports.ts:291-361` (`GET /api/trading/reports/pending`):
   ```ts
   const rows = createOrchestratorTablePorts((deps.ensureTables?.() as any) as never)
     .confirmations.listPending() as any[];   // line 296
   ```
   In the Worker path `deps.ensureTables` is `undefined`, so `deps.ensureTables?.()` is `undefined` and `createOrchestratorTablePorts(undefined)` is called. `createOrchestratorTablePorts` (`src/data/createOrchestratorTablePorts.ts:44-53`) constructs `new DoSqliteReportConfirmationStore(undefined)`; `listPending()` (`src/data/doSqliteReportConfirmationAdapter.ts:97-103`) calls `this.sql.exec(...)` on `undefined` → `TypeError: Cannot read properties of undefined (reading 'exec')`. The handler's `catch` returns 500 `{ error: "Failed to list pending confirmations." }`.
4. The confirmations table itself (`mas_report_confirmations`, DO SQLite in the orchestrator instance's own storage) is intact; only the read path is broken.

## Symptom 3 — Manual stock-screen run fails: `[FAILURE_UNEXPECTED_ERROR]`

**What the text is:** the outcome catalog entry `FAILURE_UNEXPECTED_ERROR` (legacy alias `SYS_001`, `src/outcomes/outcomeCatalog.json`) has businessMessage `"An unexpected error occurred. Our team has been notified."`, httpStatus 500. `codedMessage(code)` (`src/outcomes/outcomeAspects.ts:136-141`) renders `[CODE] message`, so the user sees exactly `[FAILURE_UNEXPECTED_ERROR] An unexpected error occurred. Our team has been notified.`

**Where it is produced:** the worker error boundary, `src/security/workerErrorBoundary.ts:76` (`classifyError`): any error that is not a KV error or a store-limit error falls through to `status 500, body: { error: codedMessage("FAILURE_UNEXPECTED_ERROR"), code: "FAILURE_UNEXPECTED_ERROR" }`. `withErrorBoundary` wraps the entire fetch handler at `src/server.ts:365` (`fetch: withRequestObservability(withErrorBoundary(handleFetch), …)`). So the manual run throws an **unhandled exception that escapes the route handler** (or occurs in dispatch/auth before the handler's try).

**The payment/monetization gate is NOT the source of this error:**
- The "Payment contact email" prompt (`src/client/EquityHub.tsx:1451-1452`, shown when `monetization === "on" || retryPaid`, hint "Needed only when the run needs payment — a covered run starts without it") only means the run rides the paid seam: with monetization ON the body is built by `buildPaidScreenBody` (`src/client/paidScreenSubmit.ts:125-138` — async rides whenever monetization is ON, email only when present; gate-before-email, #2373 S1b) and posted to the active provider's endpoint (`EquityHub.tsx:554`, `endpointByAssetClass[assetClass]` → `/api/etrade/screen`, `/api/market-data/screen`, or `/api/broker/screen`, `src/trading/screeningProvider.ts:125,132,161`).
- The paid seam itself catches its own errors: `src/server/routes/handlers/paidStockScreenSeam.ts:355-367` returns 503 `"Payment workflow could not start; no screener started."` — never the boundary 500. A payment rejection would be a 402 (`monetization_enabled_workflow_required`) or that 503, not `FAILURE_UNEXPECTED_ERROR`.
- The screen handlers catch their own errors too: `POST /api/etrade/screen` is fully inside one try/catch (`src/server/routes/handlers/etradeBroker.ts:251-354`, catch returns raw-message 500); `POST /api/market-data/screen` likewise (`src/server/routes/handlers/marketDataResearch.ts:424-425` onward, try at line 425). The paid seam is awaited *inside* those try blocks (`etradeBroker.ts:337`, `marketDataResearch.ts:495`).

**Therefore the exception escapes from outside those try blocks** — i.e. in the dispatch/auth layer or a handler preamble. The unguarded candidates in that layer (no try/catch): `requireAuth` ← `resolveApiCaller` (`src/server/resolveApiCaller.ts:47`) ← `authenticateWorkerApiRequest` (`src/server/routes/workerApiDispatch.ts:44`) ← the Worker dispatchers. (One preamble checked and cleared: `etradeBroker.ts:182-183` calls `resolveBrokerEnvironmentFromSettings(deps.readSettingRaw, …)`, but that function is defensive — `src/server/routes/handlers/brokerEnvironment.ts:70-80` checks `typeof readSettingRaw === "function"` before calling it, so a missing `readSettingRaw` is safe.)

**Honest limit:** the exact throwing call for the manual-run 500 **cannot be identified from code alone**. The boundary keeps the original error text server-side only; there are no server logs available to this diagnosis. The fix must reproduce the POST against the live Worker (or add the throw site to the boundary log) to name it. What the code proves is the *class* (unhandled exception outside every handler try) and what it is *not* (not the paid seam, not a payment rejection, not inside the screen handlers' try blocks).

**Does the failing run explain the empty history?** Partially. A manual run that dies with the boundary 500 never starts a workflow and never reaches `persistRun`, so **no new runs are recorded** — that explains why nothing new appears. It does **not** explain why old runs disappeared: those are still in the ScreenerAgent DO (Symptom 1). The two effects compound: the read path is broken (old runs invisible) and the write path is broken (no new runs).

---

## The three open questions — answered

### Q1. Is the stored run history genuinely empty under this login, or is the history load failing?
**Answered: the load is FAILING; the history is not proven empty and almost certainly is not.** `GET /api/screener/latest` returns 500 on every call because the Worker-path handler calls `deps.getScreenerExecutionContext()` (screenerResearch.ts:354), which the Worker dispatcher never provides (brokerScreenerWorkerApi.ts:86). The client (`EquityHub.tsx:482,486`) swallows the non-OK response with no error state. The store is the ScreenerAgent DO (`screener:history`, screener-agent.ts:669/3800), which the migration did not touch. To settle "genuinely empty vs failing" definitively for the login, read the DO directly (or fix the deps and re-read) — the code evidence says the load fails before the store is ever consulted.

### Q2. Why does `GET /api/trading/reports/pending` fail?
**Answered.** Same defect class: the Worker dispatcher (`copilotSchedulesWorkerApi.ts:69`) omits `ensureTables`, so `createOrchestratorTablePorts(undefined)` builds a `DoSqliteReportConfirmationStore` over an undefined SQL executor and `listPending()` throws `TypeError: Cannot read properties of undefined (reading 'exec')` (`doSqliteReportConfirmationAdapter.ts:99`), caught by the handler into a 500 (reports.ts:291-361). The `mas_report_confirmations` table itself is intact.

### Q3. If the history is genuinely empty, why did the runs that "used to show" disappear — and where do they live now?
**Answered: the premise is wrong — the runs did not disappear from storage; they disappeared from the UI when the read path broke.** The runs live where they always did: the ScreenerAgent DO storage, `screener:history`, per-login instance `screener:<login>` (or `"default"` for the service identity). No recent migration, store change, or one-run-ledger work moved or orphaned them:
- The #6853 Zero-API-in-DO migration (landed 2026-11-30, closed same day) moved the *route* to the Worker; it did not move, re-key, or delete the DO store. The issue was filed the next day (2026-12-01) — the timing matches a read-path break, not data loss.
- The #6734 one-run-ledger work is about the Hunt's D1 job-run records (`src/data/d1JobRunRecordAdapter.ts`, `src/api/huntHonoApp.ts:245`), not screener history.
- #6983 (Phase 5, DI bags / mode vocabulary) is **unmerged** (PR #7032 conflicted) — it cannot have changed live behavior.
- #6717 ruled **no data migration** of the legacy `ScreenerExecutionContext` login store (comment 7235513866) — stored entries stay as-is.
- Git history for the identity/DO-naming files (`screenerAgentName.ts`, `serviceIdentity.ts`, `screenerResearch.ts`, `scheduleMaintenance.ts`) shows no recent change to login derivation (only the old #992 decomposition commit for `scheduleMaintenance.ts`); note the diagnosis worktree is a shallow clone, so this is a bounded check, not a full-history proof.
- The only other disappearance mechanism, the 20-run cap (`screenerConfig.ts:128`), prunes the oldest runs as new ones arrive — it cannot empty the list while runs are completing, and runs are not completing (Symptom 3 + digest "0 ran").

---

## False empty states — exact code sites (verified)

| False empty state | Swallow site | Render site |
|---|---|---|
| History load fails → "No screener runs recorded yet." | `src/client/EquityHub.tsx:482` (`if (!res.ok) return;`) and `:486` (`// Non-critical: panel stays empty.`) | `src/client/EquityHub.tsx:1114` (renders when `autoRuns.length === 0`, no error branch) |
| Held-items load fails → "Nothing held for review." under the error banner | `src/client/MorningDigest.tsx:134-140` (sets `heldError`, leaves `held` as `[]`) | `src/client/MorningDigest.tsx:247-258` (banner at 247-249 AND "Nothing held for review." at 256 — not mutually exclusive) |
| Digest counts "0 ran" | same `autoRuns` list, passed as `runs={autoRuns}` (`EquityHub.tsx:~1093`) | `src/client/MorningDigest.tsx:150-156` (counts derive from `runs` prop and `held` state; overnight window `overnightWindow(now)`, 6:00 PM–9:00 AM) |

---

## Minimal fix shape (no code written — filing only, per #7047 "No build until discussed")

The fix is a **deps-wiring fix in the Worker dispatchers**, plus the client false-empty states. One issue, one PR (the two handler fixes are the same defect in two dispatchers; the client fixes are the acceptance criteria):

1. **`src/server/routes/brokerScreenerWorkerApi.ts:86`** — provide the DO-bound accessors the screener handler requires (`getScreenerAgent`, `getScreenerExecutionContext`, `getResearchAgent`, plus the other `ScreenerResearchRouteDeps` members the handler uses: `runResearchAndPublish`, `getOrm`, `getStorage`, `readSettingRaw`, `writeSetting`). Follow the #7007 pattern (proper D1/DO-backed context, `copilotSchedulesWorkerApi.ts:78-81`) rather than extending the `as never` stub — and remove the `as never` cast so the type checker enforces the deps. Same for every other handler invoked from this dispatcher whose deps are stubbed (`marketDataResearch`, `brokerScreen`, `etradeBroker`, `watchlists`, `screenerPresets` — audit each; the screen POST handlers call `deps.getScreenerAgent?.`, `deps.readSettingRaw`, `deps.getOrm?.`).
2. **`src/server/routes/copilotSchedulesWorkerApi.ts:69`** — provide `ensureTables` (and the other `ReportsRouteDeps` members the reports handler uses: `getOrm`, `decideReportConfirmation`, `createReportConfirmation`, etc., per `routeRequest.ts:214`) to `handleReportsRoutes`, again without `as never`.
3. **`src/client/EquityHub.tsx:479-491,1114`** — distinguish failed load from empty history: an error state + a Retry button; never render "No screener runs recorded yet." when the load failed. (This is #7047's stated acceptance.)
4. **`src/client/MorningDigest.tsx:128-146,247-258`** — when `heldError` is set, render only the error (and a Retry); never render "Nothing held for review." underneath it. (Also #7047's stated acceptance.)
5. **Manual-run 500** — reproduce `POST /api/etrade/screen` (and `/api/market-data/screen`) against the live Worker and read the boundary log's original error to name the throwing call; the likely site is the dispatch/auth layer (`requireAuth`/`resolveApiCaller`/`authenticateWorkerApiRequest`, all unguarded). If the throw turns out to be another missing Worker-path dep, it folds into (1). Do not guess the site from the client-visible string.
6. **Tests/pins** — add a pin that the Worker dispatchers pass the full handler deps (the `as never` casts are the hole; a test asserting each required dep is a function would have caught both 500s). Update/extend the existing Worker-route coverage for `GET /api/screener/latest` and `GET /api/trading/reports/pending` to assert 200 with the DO-backed deps, not just route matching.

**Out of scope (do not fold in):** Part 2 (Opportunity Hunt immutable headers, #7125); the #7007-style D1 migration of the confirmations store itself (the DO store is fine — only the wiring is missing); any change to the ScreenerAgent DO history store, its keys, or the 20-run cap; any change to the paid seam or monetization behavior (the seam is working as designed).

## Verification for the fix (live, device Chrome, signed in as OpenAIMP)

1. `GET /api/screener/latest` returns 200 with the stored runs (not `runs: []` on a 500); the Autonomous Screen panel lists the retained runs; the morning digest counts match.
2. `GET /api/trading/reports/pending` returns 200; Held for review shows the real queue (or a clean empty state with no error banner).
3. A manual stock-screen run completes (202/200, not `FAILURE_UNEXPECTED_ERROR`) and the new run appears in the history panel.
4. Negative checks: with the Worker path exercised, no `TypeError: … is not a function` in the boundary log for these routes; Tier 1 green including the new deps pin.

## Limits of this diagnosis

- The exact throwing call for the manual-run boundary 500 is **not** identified from code alone (server-side boundary log only). The report names the class and the unguarded layer, not the call.
- Whether the stored history for the OpenAIMP login is non-empty is **not** directly observed (no DO-storage read was available); it is inferred from the 500-before-store evidence plus the pre-migration "used to show" reports. The fix's verification step (1) settles it.
- Git-history checks were bounded by a shallow clone; the "no recent identity change" claim rests on the shallow log plus the #6717 no-migration ruling.

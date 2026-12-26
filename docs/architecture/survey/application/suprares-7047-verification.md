---
type: survey
status: snapshot
domains: [application]
capabilities: []
issue: "#7047"
adr: []
---

# #7047 Part 1 — Re-verification on latest main

**Status as of promotion (2026-12-11):** completed verification record
(2026-12-03 head `0db6575a2`). Verdict stands as written below. The remedy
that followed was the owner's end-state unification (#7131, PR #7142), not
the dispatcher rewiring the diagnosis proposed; remaining live proof is
owned by #7047/#7131/#7146 (all open at promotion) and screener-agent
retirement by #5828.

**Diagnosis under test:** `~/workspace/7047-part1-diagnosis.md` (base main `1a619cfdb`).
**Verified against:** `0db6575a22ce50d1f792d3ff1418869314611b21` — "fix(hunt): stamp the verified login on a fresh request, not the incoming one (#7123)", 2026-12-03 05:31:47 UTC. Main had moved past the `c85adad08` head named in the task by one commit (`0db6575a2`, the #7123/#7125 hunt fix, i.e. Part 2's fix). That commit touches the hunt path only.
**Method:** read-only. `git show origin/main:<path>` for every cited site; `git diff --name-only` and `git log` over the range `1a619cfdb..0db6575a2` for every diagnosis path. No file changed, no PR, no screen run, no deploy.

## Range check (claim 9)

Four commits between the diagnosis base and the verified head:

| Commit | Subject |
|---|---|
| `aebc08ed2` | docs(suprastructure): add API and MCP registry sections to suprareg.md (#7057) |
| `3f047cc86` | quotes WebSocket: direct Worker handler reusing the shared quote service, TickerAgent WS loop removed (#6935 slice 2) |
| `c85adad08` | fix(security): move audit to D1 — the only canonical audit store (#7080) |
| `0db6575a2` | fix(hunt): stamp the verified login on a fresh request, not the incoming one (#7123) |

Of all the diagnosis paths (`brokerScreenerWorkerApi.ts`, `copilotSchedulesWorkerApi.ts`, `handlers/screenerResearch.ts`, `handlers/reports.ts`, `EquityHub.tsx`, `MorningDigest.tsx`, `screener-agent.ts`, `core.ts`, `workerApiDispatch.ts`, `workerErrorBoundary.ts`, `server.ts`, `handlers/paidStockScreenSeam.ts`, `doSqliteReportConfirmationAdapter.ts`, `createOrchestratorTablePorts.ts`, `routeRequest.ts`, `screenerConfig.ts`), **only `src/server.ts` changed** (9 lines: 5 insertions, 4 deletions, from the audit commit). `screener-agent.ts` did not change at all in the range. None of the four commits touches the screener/reports handlers, the Worker dispatchers, the clients, or the ScreenerAgent store.

## Claim-by-claim

### 1. Worker screener dispatcher passes only `{ env, audit } as never` — CONFIRMED
`src/server/routes/brokerScreenerWorkerApi.ts:86`:
```ts
const res = await handleScreenerResearchRoutes(undefined, undefined, {
    env,
    audit: auditFn,
  } as never, normalizedRequest, normalizedUrl, subPath, sessionId);
```
Only `env` and `audit` are passed. The handler's required deps (`src/server/routes/handlers/screenerResearch.ts`, `ScreenerResearchRouteDeps`): `getScreenerAgent`, `getScreenerExecutionContext`, `getResearchAgent`, `runResearchAndPublish`, `getOrm`, `getStorage`, `readSettingRaw` — none of them is passed.

### 2. Handler calls `deps.getScreenerExecutionContext()` at `:354` — CONFIRMED
`src/server/routes/handlers/screenerResearch.ts:352-368` (`GET /api/screener/latest`):
```ts
const context = await deps.getScreenerExecutionContext();   // line 354
const ownerLogin = request.headers.get("x-user-login") || context?.userLogin;
...
const agent = deps.getScreenerAgent?.(ownerLogin);
const latest = await agent.getLatest();
```
Catch at `:366-368` returns `Response.json({ error: ..., runs: [] }, { status: 500 })`. In the Worker path `deps.getScreenerExecutionContext` is `undefined`, so line 354 throws `TypeError: deps.getScreenerExecutionContext is not a function` before the store is ever consulted.

### 3. DO path passes full deps but is unreachable (Worker-first dispatch) — CONFIRMED
- `src/agents/orchestrator/routeRequest.ts:830`: `handleScreenerResearchRoutes(execution, universal, { getScreenerAgent: ..., getScreenerExecutionContext: ..., getResearchAgent: ..., runResearchAndPublish: ..., getOrm: ..., getStorage: ..., readSettingRaw: ... })` — full deps.
- `src/agents/orchestrator/routeRequest.ts:214`: `handleReportsRoutes(execution, universal, { env, notifySettingsChanged, ensureTables: () => deps.ensureTables(), getOrm: ..., getScreenerAgent: ..., ... })` — full deps including `ensureTables`.
- `src/server/routes/core.ts:278`: `const brokerScreenerResponse = await handleBrokerScreenerWorkerRoutes(request, env, url, path);` followed by `if (brokerScreenerResponse) return brokerScreenerResponse;`. The Worker response is returned first, so the DO path is unreachable for `/api/screener/*` (and the same Worker-first dispatch serves `/api/reports/*`).

### 4. Client swallow sites in EquityHub.tsx — CONFIRMED
- `:482` — `if (!res.ok) return;` (inside `loadAuto`, fetch of `/api/screener/latest`).
- `:486` — `// Non-critical: panel stays empty.` (catch block; no error state, no Retry).
- `:1114` — when `autoRuns.length === 0` the panel renders `"No screener runs recorded yet. Runs appear here when a manual or scheduled screen completes."` with no error branch — byte-identical for a failed load and a genuinely empty history.

### 5. Reports dispatcher omits `ensureTables`; `listPending()` throws on undefined SQL — CONFIRMED
- `src/server/routes/copilotSchedulesWorkerApi.ts:69`: `handleReportsRoutes(undefined, undefined, { env, userLogin, audit: auditFn } as never, ...)` — `ensureTables` is not passed. (The #7007 comment at `:78-81` is still present, recording the same defect class fixed for schedules.)
- `src/server/routes/handlers/reports.ts:291` — `GET /api/trading/reports/pending` handler; `:296` — `createOrchestratorTablePorts((deps.ensureTables?.() as any) as never).confirmations.listPending()`; catch at `:348-349` returns `Response.json({ error: "Failed to list pending confirmations." }, { status: 500 })`. (Handler ends at `:351`; the diagnosis's cited range `:291-361` overshoots by 10 lines — the handler and its catch are as described.)
- `src/server/routes/handlers/reports.ts:78` — `ReportsRouteDeps` declares `ensureTables?: () => SqlStorage`, which the Worker dispatcher never provides.
- `src/data/doSqliteReportConfirmationAdapter.ts:99` — `listPending()` calls `this.sql.exec(...)` (`:97-103`); with the store built over `undefined`, this throws `TypeError: Cannot read properties of undefined (reading 'exec')`.

### 6. MorningDigest false empty state — CONFIRMED
- `:135` and `:140` — on non-OK or catch, `setHeldError("Held items could not be loaded.")`; `held` is never set on those paths, so it stays `[]`.
- `:247-251` — the red `Notice` renders when `heldError` is set; `:256` — `"Nothing held for review."` renders when `held.length === 0`. The two are not mutually exclusive, so both render at once, exactly as observed live.

### 7. Run history lives in the ScreenerAgent DO — CONFIRMED, with a line-number correction
- `src/agents/screener-agent.ts:666` — `LATEST_KEY = "screener:latest"`; `:669` — `HISTORY_KEY = "screener:history"`.
- `:3795` — `getLatest()` reads `this.ctx.storage.get(LATEST_KEY)` (`:3796`); `:3800` — `getHistory()` reads `this.ctx.storage.get(HISTORY_KEY)` (`:3801`).
- `:128` in `src/trading/screenerConfig.ts` — `historyLimit: 20`.
- **CORRECTION:** `persistRun` is at `:4119`, and its storage writes are at **`:4140` (`await this.ctx.storage.put(LATEST_KEY, result)`) and `:4143-4145` (`HISTORY_KEY`)** — not `:4173-4178` as the diagnosis cited. I checked `1a619cfdb` too: the puts were already at `:4140` there, so this was a citation error in the original diagnosis, not a shift caused by main moving. The content is identical; only the cited lines were wrong.

### 8. FAILURE_UNEXPECTED_ERROR from the worker error boundary; paid seam returns 503 — CONFIRMED, with a one-line correction
- `src/security/workerErrorBoundary.ts:76` — the fallthrough returns `{ status: 500, body: { error: codedMessage("FAILURE_UNEXPECTED_ERROR"), code: "FAILURE_UNEXPECTED_ERROR" } }`.
- `src/server/routes/handlers/paidStockScreenSeam.ts:355-367` — the catch returns `Response.json({ error: "Payment workflow could not start; no screener started." }, { status: 503 })`. A payment failure is a 503 (or a 402), never the boundary 500.
- **CORRECTION:** the `fetch: withRequestObservability(withErrorBoundary(handleFetch), {` wrapper is at **`src/server.ts:366`** on this head, not `:365`. It was `:365` on `1a619cfdb`; the audit commit (`c85adad08`) changed `server.ts` (5 insertions, 4 deletions) and shifted it by one line. Content is identical.
- Supporting site still as diagnosed: `src/server/routes/workerApiDispatch.ts:50-52` deletes any client `x-user-login` and sets the server-verified `caller.userLogin`, so auth is not the cause of the 500s.

### 9. No diagnosis-altering change in the range — CONFIRMED
Only `src/server.ts` changed among the diagnosis paths (one-line shift of the fetch wrapper, content unchanged). The hunt fix (`0db6575a2`) is Part 2's fix and does not touch the Part 1 sites. The diagnosis's root cause, its three answered questions, and its fix shape are all unaffected.

## Verdict

**Diagnosis holds on `0db6575a2`**, with two line-number corrections and no content change: (a) `persistRun`'s storage writes are at `screener-agent.ts:4140-4145`, not `:4173-4178` (a citation error present on the diagnosis base too); (b) the error-boundary fetch wrapper is at `server.ts:366`, not `:365` (shifted +1 by the audit commit). The reports pending handler ends at `reports.ts:351`, not `:361` as cited. Every load-bearing claim — the two stubbed Worker dispatchers, the throwing handler calls, the unreachable DO path, the client swallow sites, the DO-stored history, and the boundary/paid-seam distinction — is confirmed at the cited (or corrected) lines on latest main.

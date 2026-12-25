---
type: survey
status: snapshot
domains: [data, observability, integration]
capabilities: [SupraLin, SupraTap]
issue: "#6926"
adr: []
---

# #6926 — cross-request promise trace (E*TRADE feed path, R2)

Read-only trace, main `11edbe051`, 2026-11-30. Stock (`etrade-nasdaq100-quotes`) first;
options-chains (`etrade-options-chains`) second — it fails the same way and the
site below covers both.

## Live facts (grounding)

- Run `run:mx3gwwq7-1` (quotes) records `FEED_FETCH_FAILED` with errorMessage
  "This promise was created by a request that has since ended, so it can never
  settle. With the handle_cross_request_promise_resolution compatibility flag,
  a promise can only settle in the request that created it." (page truncates
  at 200 chars; tail unknown).
- The run ledger records one attempt, 239211ms in-flight, and the run-level
  error "Feed job leg timed out after 239402ms (FEED_DEADLINE_EXCEEDED).
  Leg timings: job:root attempt 1: 239211ms (in-flight)."
- Run `run:mx3hy4mj-1` (options-chains) fails the same way (leg timed out
  after 239862ms) — the site is shared, not quotes-specific.
- **No E*TRADE OAuth token is stored in any scope** (verified 2026-11-30
  ~12:03 EST, owner Chrome, read-only): token presence reads login-scoped,
  unscoped, internal-id, alias-login all absent; app banner
  `FAILURE_AUTH_TOKEN_MISSING`; Settings > Broker shows Disconnected/OFFLINE,
  no account bound. Zero `etrade_token_renewal` runs ever in the ledger.

## 0. Verdict up front

**The site is the durable circuit-breaker's hydration promise**
(`DurableCircuitBreaker.hydration`, `src/breakers/durableBreakerAdapter.ts:81`),
started in the constructor (`:109-110`) and awaited on every provider call
(`ensureHydrated`, `:148-150`, called from `execute`). It is the only promise
on the E*TRADE feed path that is created in one request and awaited in
another: everything else on the path is per-call/per-invocation or caches
resolved values only (see §4).

The await sits **before any token work**: `fetchQuotesRemote`
(`src/services/etrade.ts:690`) wraps the call in `withBreaker(etradeBreaker,
...)` (`:707`); `breaker.execute(fn)` awaits hydration **before invoking
`fn`** — so the cross-request failure fires before `fetchQuotes` ever runs,
before `getValidTokens`, before the HTTP fetch. That is why the job records
`FEED_FETCH_FAILED` (a throw) instead of the `FEED_NO_QUOTES_RETURNED` the
null-token branch would record: with no token, `getValidTokens` returns null
and `fetchQuotes` returns `[]` without throwing
(`src/trading/etrade/client.ts:509-524`) — **that branch is never reached**.

**Fixing the promise defect alone does NOT make the job return quotes.** Once
the breaker gate stops hanging/throwing, the null-token branch runs and the
job fast-fails `FEED_NO_QUOTES_RETURNED` (0 received). A reconnect (OAuth
flow / token renewal) is also needed before any quote can return. The promise
fix changes the failure mode from a 240s hang + `FEED_FETCH_FAILED` to a fast,
honest `FEED_NO_QUOTES_RETURNED` — it does not restore data.

## 1. The site, step by step

### 1.1 The flag is on — by default, not by setting

`wrangler.jsonc:10-11`:

```json
"compatibility_date": "2026-10-31",
"compatibility_flags": ["nodejs_compat"],
```

`handle_cross_request_promise_resolution` is **not listed** — and does not
need to be. Per the Cloudflare Workers compatibility-flags docs, its
"Default as of" is **2024-10-14**: with the flag enabled, "promise
continuations are scheduled to run in the correct request context if it is
still alive, or dropped with a warning if the correct context has already
ended." Compatibility date 2026-10-31 is past that default, so the behavior
is live in production. No `no_handle_cross_request_promise_resolution`
opt-out is set anywhere in `src/`, `docs/`, or `wrangler.jsonc` (grep: no
hits). The live error message is the runtime's own wording for this guard.

### 1.2 The promise: breaker hydration (a D1 read, started in the constructor)

`src/breakers/durableBreakerAdapter.ts:81,109-110,148-150`:

```ts
/** Hydration promise (started in the constructor; never
 *  rejects — hydrateOnce catches everything — so awaiting
 *  it cannot poison later executes). */
private readonly hydration: Promise<void>;
...
// Start the load immediately so it overlaps construction;
// execute() awaits it before gating (see ensureHydrated).
this.hydration = this.hydrateOnce();
...
/** Await hydration (first execute only; later calls await an already-resolved promise). */
private async ensureHydrated(): Promise<void> {
  await this.hydration;
}
```

`hydrateOnce()` (`:115-146`) does `await this.store.load(this.providerId)`.
The store is D1-backed in production: `createBreakerStateStoreAdapter`
(`src/data/createBreakerStateStorePorts.ts:23-26`) builds a
`D1BreakerStateStoreAdapter` over `env.AGENT_DB`, and `load`
(`src/data/d1BreakerStateStoreAdapter.ts:79`) is a D1 single-row read. So the
hydration promise wraps one D1 read — an I/O promise owned by the request
that constructed the breaker.

### 1.3 The sharing: a module-level per-isolate registry, eagerly constructed

`src/breakers/createBreakerPorts.ts:48,129,178`:

```ts
let shared: BreakerRegistry | undefined;
...
const create = (providerId: string): CircuitBreaker =>
  new DurableCircuitBreaker(providerId, resolveBreakerPolicyFor(...), store, ...);
for (const id of BREAKER_PROVIDER_IDS) breakers.set(id, create(id));
...
/** Lazily-created shared per-isolate registry (see header). */
export function defaultBreakerRegistry(opts = {}): BreakerRegistry {
  if (!shared) {
    shared = configured
      ? createDurableBreakerRegistry(configured.store, ...)
      : createBreakerRegistry(opts);
  }
  return shared;
}
```

Two facts matter:

- The registry is **module-level shared state per isolate** (`let shared`).
  Every `ETradeService` in the isolate uses it unless a registry is injected:
  `src/services/etrade.ts:151` — `this.breakerRegistry = opts?.breakerRegistry
  ?? defaultBreakerRegistry();` — and the feed path never injects one:
  `createETradeDataProviderFromEnv` (`src/trading/dataProviders/adapters.ts:617`)
  builds `new ETradeService(env, undefined, userLogin)` with no
  `breakerRegistry` override.
- The durable registry **eagerly constructs a breaker for every provider id**
  at creation (`:129`), so the first `defaultBreakerRegistry()` call in an
  isolate starts **all** hydration reads at once — including `etrade`'s —
  before any provider call has happened.

Durability is configured per isolate from the HTTP/queue entry points, not
the workflow entrypoint: `ensureBreakerDurability(env)` is called at
`src/server.ts:118` and `src/server/routes/queue.ts:239,407` ("Called at the
top of fetch, scheduled, and queue entry points, before any breaker use",
`src/server/routes/core.ts:540-561`). The workflow class
(`JobPipelineWorkflow`, exported from the same Worker script,
`src/server.ts:104`; binding `JOB_PIPELINE_WORKFLOW`, `wrangler.jsonc:65`)
never calls it — but the Worker and the workflow share the same script and
isolate pool, so an isolate that previously served an HTTP/queue request
already has durability configured, and a workflow step invocation landing on
that warm isolate reuses the shared durable registry.

### 1.4 The await: before the token, before the fetch

Call chain on the R2 feed path (all verified on `11edbe051`):

| Hop | Site | What happens |
|---|---|---|
| 1. Feed-run route | `src/agents/routes/dataProviders.ts:561` (`feedPipelineDoorFor`, Worker-side dispatcher, #6796); feed-run branch `:1318` | Dispatches; no provider is built here |
| 2. Dispatch | `src/agents/scheduledTasksPipeline.ts:1597` (`dispatchFeedJob`) → `:978` (`startPipelineJobWorkflow`, claim-check payload: ids only) → `:1247` (`awaitJobWorkflowOutcomeFor`) | No promise crosses the boundary (JSON params only) |
| 3. Workflow | `src/workflows/jobPipelineWorkflow.ts` (`JobPipelineWorkflow.run` → `createJobPipelineWorkflowDeps` → `runJobPipelineWorkflowFlow`; `runRecorder` is a `D1JobRunRecordStore`) | Deps built per invocation; engine stages run via `journal.do` → `step.do` |
| 4. Feed step | `src/services/feedJobs.ts:1000` (`runFeedJob`) → `:1256-1265` | `withFeedDeadline(deps.provider.getQuotesBatch(...), timeouts.fetchMs, ...)` |
| 5. Adapter | `src/trading/dataProviders/adapters.ts:465` (`getQuotesBatch`) | `trackedFetch(..., () => service.fetchQuotesRemote(...))` |
| 6. Service | `src/services/etrade.ts:690` (`fetchQuotesRemote`) → `:707` | `withBreaker(etradeBreaker, () => this.client.fetchQuotes(clean))` |
| 7. Breaker | `src/breakers/breakerDecorator.ts:42` → `DurableCircuitBreaker.execute` (`durableBreakerAdapter.ts:200-214`) | **`await this.ensureHydrated()` runs first; `fn()` is invoked only after it returns** |
| 8. Client (never reached when hydration is dead) | `src/trading/etrade/client.ts:492` (`fetchQuotes`) → `:509` | `getValidTokens(...)` → null (no token) → return `[]` |

Step 7 is the boundary crossing. `execute()` awaits `this.hydration`, a
promise created in the **constructor** — i.e. in whichever request first
constructed the shared registry in this isolate. If that request has ended
before the D1 `store.load` settled, the await in the workflow step's request
is a cross-request await of a dead promise.

Which request constructs the registry first? The honest answer is: any
request in the warm isolate that builds an `ETradeService` before the feed
run and returns without calling `execute()` — the provider-status reads the
panel performs are the standing candidate (`isConfigured` defers to `ETradeService.getStatus`, `adapters.ts:294,323`;
`buildPlatformRegistry` constructs the provider on every `GET
/api/data-providers*` read), or an
earlier workflow invocation on the same isolate. The exact constructing
request is the one residual open pin (it is not observable from the repo);
**the fix does not depend on it** — lazy hydration (§3) removes the hazard
for every constructing request at once. What is certain by elimination is
that no other promise on this path crosses a request (§4).

The same site covers the options-chains job: its fetch leg goes through the
same `ETradeService` default (`defaultBreakerRegistry()`), the same
`withBreaker(etradeBreaker, ...)` gate, and the same `execute()` →
`ensureHydrated()` await — which is why `run:mx3hy4mj-1` fails identically
(leg timed out after 239862ms).

### 1.5 Why the creating request can end first

The hydration read is a single D1 row read (milliseconds) — but the
constructing request does not await it: construction starts it
fire-and-forget ("Start the load immediately so it overlaps construction"),
and nothing in a status/read request ever calls `execute()`. The request
returns; the runtime tears down its I/O context; the in-flight D1 subrequest
is cancelled; the hydration promise can never settle. A later request's
`execute()` then awaits a promise whose creating context is gone. Per the
Cloudflare docs, the continuation is then "dropped with a warning if the
correct context has already ended" — and the runtime surfaces the exact live
message ("This promise was created by a request that has since ended, so it
can never settle") when the dead promise is awaited.

## 2. Why the leg hangs to the 240s deadline instead of failing fast

Two runtime behaviors exist for the same dead promise, and the live run shows
traces of both (see the reconciliation note below):

- **Throw at await.** When the creating request has ended and the promise's
  I/O was cancelled, awaiting it throws the cross-request error immediately.
  That is the `FEED_FETCH_FAILED` dataset record: `runFeedJob`'s catch
  (`feedJobs.ts:1273-1290`) records `codedError: FEED_FETCH_FAILED` with the
  thrown message (`scrubFailureMessage(err.message)`).
- **Hang with no diagnostic.** When the continuation is merely dropped, the
  await never resumes. The Cloudflare field report on this exact pattern
  (cached in-flight promise awaited by a later request) measures a silent
  hang with no diagnostic at default verbosity. That is the engine record:
  one attempt, 239211ms in-flight, no error thrown before the deadline.

Why didn't the 60s fetch bound save the leg? `withFeedDeadline`
(`src/services/feedJobTimeouts.ts:193-226`) IS a real race — a `setTimeout`
timer rejecting with `FeedJobTimeoutError` — and the code default for the
fetch bound is 60s (`FEED_JOB_TIMEOUTS.fetchMs: 60_000`, `:66`; knob
`FEED_JOB_FETCH_MS`, `:93`). A 60s operative bound would have recorded
`FEED_FETCH_TIMEOUT` at ~60s and settled the run. The leg hung 239s, so the
**operative fetch bound in production exceeds the 240s execution deadline**.
The panel displays a 10-minute timeout for this job, consistent with a
deployed `FEED_JOB_FETCH_MS` (or equivalent) of ~600s — but the deployed
value is **not in the repo** (`wrangler.jsonc` sets no `FEED_JOB_*` knob) and
is the open pin for the fix PR to confirm from the live deployment. The
execution deadline that did fire is the 240s default
(`FEED_JOB_TIMEOUTS.executionMs: 240_000`, `feedJobTimeouts.ts:70`;
`resolveFeedExecutionDeadlineMs`, `jobPipelineEngine.ts:4049-4050`), and the
caller door bound is 270s (240s + 30s capture,
`scheduledTasksPipeline.ts:1814-1815`). Note also that `withFeedDeadline`
abandons rather than aborts ("The rejection ABANDONS the leg — the
underlying work is not aborted"): even when a bound fires, the hung promise
keeps hanging in the background.

**Reconciliation note (hypothesis, not proven).** The two records do not fit
a single execution: the terminal error
(`jobPipelineEngine.ts:4301-4324`) carries no "Last leg error" suffix, which
means `lastLegError` was null in the dying execution — no attempt threw
before the deadline (`lastLegError` is set in the retry catch,
`jobPipelineEngine.ts:5311-5320`, before every backoff sleep; it starts null,
`:3995`). The leading reconciliation is a **throw variant in one execution
and a hang variant in another**: the first execution's fetch threw at await
and wrote the `FEED_FETCH_FAILED` dataset record; the engine retried with
backoff sleeps (workflow `step.sleep` steps, which suspend and resume the
workflow in a new invocation with a freshly built `RunContext`,
`lastLegError: null`); the resumed execution's fetch await hung instead of
throwing, and the 240s execution deadline killed it with `lastLegError`
still null. Discriminating evidence for the fix PR: the run's workflow
instance history (whether a sleep-step resume/eviction intervened) and the
deployed `FEED_JOB_FETCH_MS` value. Either way, both variants share the one
site in §1 — the dead hydration promise — and both are fixed by §3.

## 3. Minimal fix shape

No new engine, no per-family fork, no flag workaround. Reuse the existing
retry/deadline machinery; fix the one seam that shares a promise across
requests.

1. **Lazy hydration in the breaker adapter** (the fix). Move
   `this.hydration = this.hydrateOnce()` out of the `DurableCircuitBreaker`
   constructor (`durableBreakerAdapter.ts:109-110`) and into `ensureHydrated()`
   (`:148-150`), so the load starts in the request that executes — the same
   request that awaits it:
   ```ts
   private async ensureHydrated(): Promise<void> {
     this.hydration ??= this.hydrateOnce();
     await this.hydration;
   }
   ```
   Concurrent `execute()` calls in the same request share the one load (the
   `??=` guard); a later request starts its own load instead of awaiting a
   dead one. Alternatively, cache the **resolved row** (a value) rather than
   the promise — the Cloudflare rule is "share values, never promises" — but
   the lazy-`??=` form is the smaller diff and keeps the existing
   never-rejects contract (`hydrateOnce` catches everything).
2. **Make the durable registry lazy too** (`createBreakerPorts.ts:129`):
   construct breakers on first `breakerFor`, not eagerly for every provider
   id at registry creation — so a first use never starts hydration reads for
   providers nobody calls. (With lazy hydration this is belt-and-braces, not
   required.)
3. **Do not set `no_handle_cross_request_promise_resolution`.** The flag
   silences the warning; it does not fix the hang (the awaiting request still
   fails), and it would re-enable the cross-request continuations the flag
   exists to prevent.
4. **Separate knob work (already owned by #6926, not this fix):** the fetch
   bound must sit below the execution deadline and the retry budget must fit
   the door bound — the deployed `FEED_JOB_FETCH_MS` and
   `pipeline.retry.acquisition` values. The promise fix stops the hang/throw;
   the knob reconciliation stops the 310s-retry-vs-270s-door double error.
5. **Acceptance (stock first):** with no token stored, the job must fast-fail
   `FEED_NO_QUOTES_RETURNED` (no hang, no `FEED_FETCH_FAILED`) — proving the
   gate no longer throws before the token branch. With a token (reconnect),
   the job returns quotes. The reconnect is a separate step: the promise fix
   alone returns no quotes.

## 4. Ruled out (with evidence)

- **`src/security/etradeTokenCache.ts` — ruled out.** The module-level cache
  holds **values, not promises**: `CacheEntry { tokens: CachedTokenSet |
  null, expiresAt: number }`; `readTokenCache`/`writeTokenCache` deal only
  in resolved token sets. A cached value can be awaited from any request.
- **`src/security/etradeOAuth.ts` token read — ruled out.** `getValidTokens`
  (`:1045`) awaits `readResolvedTokenSet` fresh per call; `readResolvedTokenSet`
  (`:240-268`) awaits `kv.get(key)` per candidate key in the same call;
  `getKv` (`:287-300`) builds a fresh `createStoreKv` over
  `env.SESSION_STORE` per call. No promise is stored or shared. And with no
  token, this path returns null → `[]`, it cannot throw the live error.
- **`src/data/durableKv.ts` store client — ruled out.** `createStoreClient`
  (`:167-296`) returns a per-call `send` closure; each op does its own
  `namespace.get(...).fetch(...)` with `signal: timeoutSignal()` —
  `AbortSignal.timeout(2000)` (`:83,106-110`) — created and awaited in the
  same call. A slow DO aborts at 2s and `send()` returns null (caught), which
  surfaces as a token miss, never as the cross-request error.
- **`src/security/sessionCache.ts`, `src/security/kvResilience.ts` — ruled
  out.** Both module-level maps hold values only (`CacheEntry { data,
  expiresAt, fetchedAtMs }`; `KvHealth { blockedUntil, lastError,
  suppressedReads }`). No promises stored.
- **`src/security/outboundRateLimiter.ts` — ruled out.** The limiter is
  created per client instance (`client.ts:148`,
  `createOutboundRateLimiter(env, "etrade")`); `acquire()` sleeps the
  bucket's `retryAfterMs` in the same request, bounded by `maxWaitMs`
  (default 10_000ms), then throws `OutboundRateLimitError`. A 239s hang
  cannot come from a 10s bounded wait, and no promise leaves the instance.
- **`src/breakers/breakerDecorator.ts` / `InMemoryCircuitBreaker` — ruled
  out.** `withBreaker` (`:42`) is a thin wrapper over `breaker.execute(fn)`;
  it stores no promise. The in-memory adapter has no hydration at all — the
  hazard exists only on the durable path.
- **`DurableCircuitBreaker.persistQueue` — ruled out.** The serialized
  persist chain (`:92-93`) is fire-and-forget; nothing on the fetch leg
  awaits it (only the test seam `drain()` does).
- **`optionsStepDepsForWorkflow` `portsPromise` memoization — ruled out for
  the feed path.** `src/workflows/jobPipelineWorkflow.ts`
  (`optionsStepDepsForWorkflow`): `let portsPromise` is closed over by a
  deps object built fresh per workflow invocation, and the feed leg never
  calls `universeDepsFor` — the feed leg builds its capture port directly
  via `createProviderCaptureAdapter(env)`. (Same-pattern note for the
  options-chains job: its universe resolution shares the per-invocation
  memoization, so it is the same-request by construction; its failure is
  the §1 breaker site, shared with quotes.)
- **Dispatcher → workflow boundary — ruled out.** `startPipelineJobWorkflow`
  (`scheduledTasksPipeline.ts:978`) passes a claim-check payload (ids only)
  to `JOB_PIPELINE_WORKFLOW.create()`; no object — let alone a promise —
  crosses. The workflow rebuilds all deps per invocation.
- **R1/host fallback — ruled out.** `FEED_JOB_RESIDENCY` defaults to
  `workflow` (R2); the feed-run route uses the Worker-side dispatcher
  (`dataProviders.ts:561`, #6796). The failing run executed in R2.
- **`generateOAuth1Header` (crypto) — ruled out.** HMAC via `crypto.subtle`
  is compute, not I/O; subtle promises are not request-bound.
- **The `fetch()` in `throttledFetch` — ruled out.** `client.ts:161-179`:
  `await this.outboundLimiter.acquire(); return fetch(url, init);` — the
  fetch promise is created and awaited in the same call, and with no token
  the call is never reached (early return at `:520-524`).

## 5. R2 ledger stores — D1 and nothing else (stock first)

Owner refinements: the run ledger must use D1 and NOTHING else — no DO joins
at all, on the write path or the read path. SessionStore (the token read) is
the one accepted DO callout for now.

### 5a. Write path — already D1 on the R2 feed path

| Record | Store on the R2 path | Evidence |
|---|---|---|
| Run record / ledger (`job_run_records`) | **D1** (`D1JobRunRecordStore` over `AGENT_DB`) | `jobPipelineWorkflow.ts`: `runRecorder: { recordRun: (record) => runRecords.record(record), ... }` with `runRecords = new D1JobRunRecordStore(createD1JobRunRecordDb(db))` |
| Instance + stage checkpoint | **D1** (`D1JobPipelineStores`) | `createJobPipelineStoresFromD1(db)` (`src/data/createJobPipelinePorts.ts:34-35`); stores shape is `{ definitions, instances, artifacts }` (`src/data/jobPipelinePorts.ts:527-531`); the engine reads/writes the instance via `deps.stores.instances` (`jobPipelineEngine.ts:1376,1440,1781,1930,2115,2177`); stage views project from `instance.stageCheckpoint` (`projectStageViews`, `jobPipelineEngine.ts:1198-1216`; `readStagesFromPipelineStores`, `:1370-1375`) |
| Feed dataset artifact + run record | **D1** (`D1FeedDatasetStore`) | `createFeedDatasetAdapter(env)` → `new D1FeedDatasetStore(createD1FeedDatasetDb(env.AGENT_DB))` (`src/data/createFeedDatasetPorts.ts:31-35`) |
| Provider capture rows | **D1** | `createProviderCaptureAdapter(env)` → `createD1ProviderCaptureDb(env.AGENT_DB)` (`src/data/createProviderCapturePorts.ts:25-29`) |
| Capture blobs | **R2** (not a DO store) | `createR2CaptureBlobStorage(env)` (`jobPipelineWorkflow.ts`, `feedStepDepsForWorkflow`) |
| Delivery suppression claims | **D1** (`mas_delivery_claims`) | `createD1DeliverySuppressor(env)` (`jobPipelineWorkflow.ts`, `createWorkflowDeliveryClaimsSuppressor`) |
| Feed settle observer (Job outcomes row) | **D1** run-ledger adapter | `feedRunSettledObserverForEnv(env)` (`src/services/feedRunSettledObserverWiring.ts:33`); "over the D1 run-ledger adapter — the Orchestrator door was [replaced]" (`:6-9`); unbound `AGENT_DB` fails closed (`:47`) |
| Canonical report (generate leg, not feed) | **D1** seam (#6699) | `recordPipelineGenerateReportFromEnv` via the env-only D1 store seam (`jobPipelineWorkflow.ts`, `generateStepDepsForWorkflow`) — not the Orchestrator door |

**DO-backed stores on the R2 feed path: the SessionStore token read only.**
`getKv` (`src/security/etradeOAuth.ts:287-300`) reads the token from the
SessionStore DO (`sessionstore:etrade:token`). No other leg of the feed run
reads or writes a DO-backed store: universe, dataset, capture, run recorder,
instance/checkpoint, and delivery suppression are all D1; capture blobs are
R2. The write path already satisfies "D1 and nothing else" (plus the accepted
SessionStore token read).

### 5b. Read paths — D1 primary, but three DO joins remain

**`GET /api/workflow-runs`** (`src/agents/routes/workflowRuns.ts`; the
Workflow Runs page and the ledger dialog's list source,
`ScheduleRunLedgerPanel.tsx:352`). Its header claims D1-only (#6103):
"jobs by session id and outcomes from the folded facts on D1
`job_run_records`… stage transitions are not read at all" (`:13-17`). The
D1 half is real — `jobRunRecordReader` defaults to `listD1JobRunRecords`
(`:984`). But the stage readers join DO stores:

| Join | Site | Store |
|---|---|---|
| **#1 — engine stage read** | `jobStageReader` (`workflowRuns.ts:1098`); "Production builds this from the ScheduledAgent door (`getPipelineRunStages`)" (`:115-118`) | **ScheduledAgent DO** — `getPipelineRunStages` is a `ScheduledAgent` method (`src/agents/scheduled-agent.ts:2912-2913`) |
| **#2 — research stage read** | `researchStageReader` (`workflowRuns.ts:1078`); "read from the orchestrator SQLite the research checkpoints live in" (`:119-124`) via `readResearchStages` (`src/workflows/researchScreenEngine.ts:739`) | **OrchestratorAgent DO SQLite** — this is the OODA page's six stages |
| **#3 — options scan-run read** | `scanRunReader` (`workflowRuns.ts:1180-1183`); "Production builds this from the DO store (`createOptionsDiscoveryPorts`, the same reader `/api/runs` uses)" (`:104-109`) | **DO store** (`mas_opportunity_scans`) |
| **#4 — sql-based job/transition reads** | `readWorkflowRunJobs` / `readWorkflowRunTransitions` (`workflowRuns.ts:153,198`) over `ctx.ensureTables()` (the orchestrator stub's `SqlStorage`; `:90-96`, `:1083`) | **OrchestratorAgent DO SQLite** (`mas_async_jobs` rows live there) |

**`GET /api/runs/details`** (`src/agents/routes/reports.ts:1179-1300`) **is
D1-only**: "the detail lookup reads the D1 ledgers alone (no DO read in the
path, no mode switch)" (`:1195-1199`) — projected `mas_reports` summaries
plus D1 `job_run_records`; the body resolves from R2, "never the DO
backfill" (`:1255-1260`). This is the ledger dialog's per-run detail fetch
(`ScheduleRunLedgerPanel.tsx:463`).

**#6369 verdict: body-shape gap, not a DO join.** The ledger shows no stages
for a run the OODA page shows six stages for because the ledger dialog reads
`body.stages` from the `mas_reports` body (D1/R2 via `/api/runs/details`),
and research bodies don't carry stages — while the OODA page reads the same
run's stages from the checkpoint + stage-event journal via the orchestrator
DO SQLite (`researchStageReader`, join #2 above). The gap itself is the
missing `body.stages` field. The two views differ in *both* store and shape,
but the missing stages in the ledger are caused by the shape (no stages
projected into the D1 body), not by a DO join on the ledger side. Closing it
while keeping the ledger D1-only means projecting the stages into the D1
body (or the D1 `job_run_records`) — not adding a DO join to the ledger
read.

**Bottom line for the owner refinement.** The R2 feed run's **write path
already complies**: D1 everywhere, R2 blobs, SessionStore token read as the
only DO callout. The **read path does not yet comply**: `/api/workflow-runs`
joins three DO stores (ScheduledAgent door, orchestrator SQLite, DO
scan-run store) plus the orchestrator-stub SQL reads, while
`/api/runs/details` is D1-only. Making the ledger D1-and-nothing-else means
either projecting stages into D1 (so joins #1–#4 can be dropped) or recording
an explicit accepted-join ruling for them — the same decision shape as the
accepted SessionStore token callout.

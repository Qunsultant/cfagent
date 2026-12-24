---
type: survey
status: snapshot
domains: [application]
capabilities: [SupraRes, SupraTap, SupraTik]
issue: null
adr: []
---

# Leg B — OODA broker/mode matrix and market-data failures

Survey of Qunsultant/cfagent, read-only, against the fresh-main tree at
`~/workspace/ooda-end-to-end/cfagent-main/` (tarball fetch 2026-11-23 ~20:51 UTC;
no `.git` in the tree, so no commit hash to cite — all evidence is file:line).
Nothing was edited, pushed, or re-fetched. Seams belonging to other legs were
not touched: `research-agent.ts` tool delegation, `researchPublish.ts`,
`orchestrator.ts` `enforceScheduleBinding`, schedule-maintenance repair,
`SchedulesPanel`/`ResearchRunsPanel` labels.

Scope per the user's 15:54 EST redirection: **first target is alpaca/paper +
nasdaq100** — that pair leads §1. The rest of the matrix generalizes from it.
Exec-mode notes are brief; the engine palette (sync/async, pacing, sharding,
retries, sequential/parallel) belongs to the separate engine leg.

Terminology fix that shapes the whole matrix: the canonical vocabulary has
**no "test" mode**. `config/vocabulary.json:292-301` lists exactly two modes,
`paper` and `live`. `TEST` is a `TradingEnvironment` token, and every broker
maps `TEST → paper` (`src/trading/brokerCatalog.ts`, `tradingTypeForEnvironment`
per broker). "Test" below therefore always means "the TEST environment token",
never a third mode.

---

## 1. Lead pair: alpaca/paper × nasdaq100 — what it demands, what fails

### 1.1 Venue resolution: alpaca/paper is the default, and the default is not the tenant's stored broker

- An OODA run with no explicit broker/mode resolves through
  `resolveResearchVenue` (`src/services/researchVenue.ts:95-144`):
  broker defaults to `DEFAULT_TENANT_PROVIDERS.brokerId`
  (`researchVenue.ts:100-101`), mode defaults to the literal `"paper"`
  (`researchVenue.ts:103`: `effectiveMode = modeCandidate ?? "paper"`).
- `DEFAULT_TENANT_PROVIDERS.brokerId` is a getter over the deployment
  vocabulary (`src/data/commercialPorts.ts:209-216`), and the vocabulary
  default is `alpaca` / `paper` (`config/vocabulary.json:5-7`).
- **The tenant's stored broker selection is never consulted on the research
  path.** `resolveTenantBroker` (`src/services/tenantProviders.ts:169-176`)
  reads the stored selection first and falls back to the vocabulary default —
  but `resolveResearchVenue` does not call it. A tenant whose stored broker is
  Public.com still gets an alpaca/paper research run unless the caller passes
  the broker explicitly. The manual route does pass a body-supplied broker/mode
  (`src/agents/routes/screenerResearch.ts:641-659`); the tick/nightly dispatch
  passes none, so it always lands on alpaca/paper.
- The research provider is built from that venue
  (`src/services/researchProviders.ts:204-212`): `TradingPlatformRegistry.getPlatform(venue.brokerId, env, …, venue.mode)`.
  The research agent forwards the run's broker/mode into the provider
  (`src/agents/research-agent.ts:598-618`).

### 1.2 What alpaca/paper demands: a key pair, from one of two places

- Alpaca authenticates with an API key pair
  (`src/trading/brokerCatalog.ts`, `credentialKind: "api_key_pair"`; guidance
  env names `ALPACA_PAPER_API_KEY` / `ALPACA_PAPER_SECRET_KEY` /
  `ALPACA_PAPER_URL` for paper).
- One resolver, one precedence — user-stored pair for the side, else the
  deployment pair for that side, else none
  (`src/trading/alpaca/credentialResolution.ts:71-108`,
  `resolveAlpacaPair`). A partial pair resolves to `none`, never to a
  half-credential call.
- The quote provider's own check is `isConfigured()`
  (`src/services/marketDataResearch.ts:2297-2299`): both key and secret
  non-empty. Note the cross-side fallback inside it: the paper branch falls
  back to `ALPACA_LIVE_API_KEY` when no paper key is set
  (`marketDataResearch.ts:2268-2281`, `getApiKey`), and the secret likewise
  (`2283-2296`) — a live key sent to the paper host is a 401, not a paper
  credential. See gap G-6.
- The side itself is pinned by `ALPACA_TRADING_TYPE` first, then the base URL
  (`marketDataResearch.ts:2253-2265`, `alpacaCredentialSide`; same rule in
  `src/trading/alpaca/optionsData.ts:104-155`, `resolveAlpacaTradingBase`).
  A deployment pin of `live` beats a TEST/paper schedule — the scheduled-run
  mode resolver records this explicitly
  (`src/services/scheduledTasks.ts:1903-1909`).

### 1.3 What fails on alpaca/paper for research, in run order

**Quotes — no credential ⇒ no quote ⇒ `data_integrity` rejection, not an auth error.**
`AlpacaMarketDataProvider.getQuote` throws when unconfigured or when the live
fetch fails (`src/services/marketDataResearch.ts:2365-2371`, "no
static/generated substitute"). The research provider catches and returns
`null` (`src/services/researchProviders.ts:262-276`). The pipeline records the
symbol as rejected at gate `data_integrity`, "No quote retrieved"
(`src/services/researchPipeline.ts:1002-1006`). **No `FAILURE_AUTH_TOKEN_MISSING`
is ever emitted on the research path** — there is no auth guard on any research
dispatch (grep: no `guardScheduledAuth`/`guardScheduledBrokerAuth` in
`src/workflows/researchScreenEngine.ts`, `src/services/researchTaskLedger.ts`,
or `src/agents/orchestrator/meshResearchDoor.ts`). A missing Alpaca credential
degrades silently into per-symbol rejections.

**Quotes — even with a credential, the $5B market-cap filter is inoperative on Alpaca.**
Alpaca snapshots carry price/bid/ask/volume/OHLC only — no marketCap
(`src/trading/alpaca/platform.ts:399-430`, issue #1555 comment). The pipeline
filter is `quote.marketCap != null && quote.marketCap < config.marketCapMin`
(`src/services/researchPipeline.ts:1023`), so a null marketCap skips the
filter. On alpaca/paper every nasdaq100 name passes the cap gate by
construction; on E*TRADE the same gate is real (marketCap arrives in $B,
converted back at `src/services/researchProviders.ts:267-272`). The universe
itself is Nasdaq listings regardless of broker
(`src/agents/research-agent.ts:580-596`, `nasdaqUniverseProviderFromRoute`;
`src/trading/universes.ts:46-50`, `NASDAQ100`).

**Technicals/fundamentals — broker-independent, always Yahoo.**
Technicals ride `resolveYahooHistoryDeps`
(`src/agents/research-agent.ts:564-572`) and `fetchPlatformTechnicalsBatch`
(`src/trading/platformHistory.ts:320-355`); Yahoo needs no credential and a
failed fetch degrades to null technicals, never a run failure. Fundamentals
for research are therefore the same on every broker/mode pair. (The copilot's
per-broker `barsProvider` — `alpaca` for Alpaca, `yfinance` for E*TRADE,
`hybrid` for Public — is a copilot declaration in the catalog, not a research
input.)

**Option chains — the near-term window and the rejection gate (live failure (a)).**
Window config, all in `src/services/researchConfig.ts`:
`nearExpiryMinDte: 30`, `nearExpiryMaxDte: 45`, `leapsExpiryMinDte: 180`,
`maxExpiriesPerBand: 4`, `minDte: 7` (`researchConfig.ts:117-120`).
The provider keeps expirations in the near band (30–45 DTE) plus the LEAPS
band (≥180 DTE) and drops the rest
(`src/services/researchProviders.ts:344-354`). When expirations were returned
but none fall in either band, the provider records exactly the live symptom:
"`<source>` returned N expiration(s) for `<symbol>`, but none were in the
configured near-term (30–45 DTE) or LEAPS (≥180 DTE) bands"
(`researchProviders.ts:362-363`). With demo calibrated chains off (production
default), that yields `provenance: "unavailable"`, `expiries: []`
(`researchProviders.ts:427-437`). The pipeline maps that straight to a
rejection at gate `quote_quality`
(`src/services/researchPipeline.ts:1080-1099`, `rejected.push({…, gate:
"quote_quality", reason: symbolEvaluation.reason})`). The gate itself would
also reject a missing chain (`src/services/researchGates.ts:187`: "No option
chain available"), but a chain-unavailable symbol never reaches the gates —
it is rejected in the pipeline first. Note `pickExpiry`
(`src/services/researchPipeline.ts:462-474`) would have fallen back to the
earliest viable expiry if it ever saw the full list; the band filter in the
provider runs before it, so the fallback cannot rescue an empty near band.

Why would Alpaca return expirations with none in 30–45 DTE for a nasdaq100
name? From the code alone there are three live hypotheses, none provable
without a captured response (see gap G-1):
- **Pagination truncation.** `fetchAlpacaOptionExpireDates` lists every
  contract, then dedupes expirations
  (`src/trading/alpaca/optionsData.ts`, `CONTRACT_PAGE_CAP = 5`,
  `CONTRACT_LIMIT = 10000`, lines 89-90, 228). A high-contract underlying can
  exceed 50,000 contracts; which expirations survive depends on Alpaca's
  (undocumented here) page ordering.
- **Persisted-feed read.** The provider first tries the feed dataset keyed by
  broker (`researchProviders.ts`, `chainFeed` with `brokerSource as
  DataProviderId`); a stale/partial alpaca feed row can supply an expiration
  set whose bands are empty while the live endpoint would have answered.
- **Calendar shape on the run date.** The 30–45 DTE band is 15 days wide; a
  name whose listed expirations are weeklies plus quarterlies can genuinely
  have a hole there on some dates.

**Option chains — the two Alpaca-specific zero-contract causes.**
- Contracts fetch: any non-OK response throws `Alpaca option contracts
  unavailable [HTTP <status>]` (`src/trading/alpaca/optionsData.ts:242-246`).
  With no credential the headers are empty strings
  (`optionsData.ts:170-176`, `buildAlpacaOptionsConfig`), so this is a 401/403
  in practice. The throw becomes the chain's `failureReason`
  (`researchProviders.ts:415`) and the same `quote_quality` rejection.
- Snapshots: contracts without a two-sided quote are omitted, and when none
  survive the chain throws "`…`: no contract had a two-sided quote"
  (`src/trading/alpaca/optionsData.ts:506-510`). Snapshots ride
  `GET {data}/v1beta1/options/snapshots/{underlying}?symbols=…` with
  `feed` from `ALPACA_OPTIONS_FEED` (`optionsData.ts:296-340`); the header
  comment states `indicative` "works without an OPRA subscription"
  (`optionsData.ts:60`). Without an OPRA subscription and without
  `feed=indicative`, snapshots return no usable rows — every contract is
  dropped and the chain fails. The multi-contract snapshots endpoint caps at
  100 symbols per call and is chunked (`SNAPSHOT_SYMBOL_LIMIT = 100`,
  `optionsData.ts:96`, `#6208`); the pre-chunking HTTP 400 is fixed in this
  tree, but a 400 from any other cause still throws per chunk
  (`optionsData.ts:320-331`).

**Exec-mode notes on the research path (brief; palette leg owns the detail).**
The engine dispatch is `invocation: "sync"` with a retry policy resolved from
the caller's env (`src/workflows/researchScreenEngine.ts:289-292`). Job config
defaults `retryMaxAttempts: 2` (`src/config/researchJobConfig.ts:153-168`).
Per-stage overrides exist on four axes — concurrency, pacing, delivery, shape
— for the six stages feed/enrich/analyze/generate/deliver/evaluate
(`researchJobConfig.ts:17-35`, `RESEARCH_STAGE_MODES` env JSON, stored
`ResearchConfig.stageModes` winning per stage/axis, #5975). Run budgets:
`maxCandidates: 12`, `maxChainsPerRun: 12`, `oodaMaxIterations: 40`
(`researchConfig.ts:117-133`). Outbound, the Alpaca provider shares one token
bucket, 120 req/min by default (`src/services/marketDataResearch.ts:2214-2218`).
The nightly job is guard-windowed 21:00–21:30 UTC (`researchJobConfig.ts:249-250`).

---

## 2. The full broker × mode matrix for research (quotes / chains / fundamentals)

Brokers in the catalog (`src/trading/brokerCatalog.ts`): `etrade`, `alpaca`,
`public`, `tastytrade`. Modes: `paper`, `live` only. Data providers
`yahoo`/`nasdaq` are pure providers on the vocabulary provider axis
(`config/vocabulary.json:12-45`), not brokers: `isBrokerId("yahoo")` is false,
so `resolveResearchVenue` refuses them as
`research_venue_broker_unknown`. In research they supply listings (Nasdaq) and
technicals/bars (Yahoo) only — never quotes or chains.

| Pair | Meaningful for research (read-only)? | Credential demanded? | What happens without it |
|---|---|---|---|
| **alpaca/paper** | Yes — the default and first target (§1) | Alpaca key pair, paper side: user-stored pair, else deployment `ALPACA_PAPER_API_KEY`/`ALPACA_PAPER_SECRET_KEY` (`credentialResolution.ts:71-108`) | Quote throws → `null` → `data_integrity` rejection; contracts 401 → chain unavailable → `quote_quality` rejection. Never a coded auth failure on the research path |
| **alpaca/live** | Yes | Same, live side: `ALPACA_LIVE_API_KEY`/`ALPACA_LIVE_SECRET_KEY` (or user-stored live pair) | Same as paper, against the live host. Side is pinned by `ALPACA_TRADING_TYPE`, then base URL (`marketDataResearch.ts:2253-2265`) |
| **etrade/paper** | Yes | E*TRADE OAuth 1.0a per login, TEST/sandbox tokens (`brokerCatalog.ts`, `oauth1_per_login`; env names empty — per-user OAuth, no deployment pair) | Client records `token_missing` (`src/trading/etrade/client.ts:257-263`) → quote null / chain unavailable → same two rejections. On the *scheduled-options* path (not research) this surfaces as coded `FAILURE_AUTH_TOKEN_MISSING` (§3b) |
| **etrade/live** | Yes | Same, PROD tokens; tokens expire daily (Eastern) and renew from the hub (`brokerCatalog.ts` guidance) | Same as paper; the midnight-ET token cliff is the known scheduled-run failure mode (`src/services/scheduledTasks.ts:1174-1177` comment) |
| **public/paper** | **No — refused.** `paperMode: false` (`brokerCatalog.ts`, public entry); `resolveResearchVenue` throws `research_venue_pair_unsupported` (`researchVenue.ts:132-139`) | — (pair never reaches a provider) | Refusal is a named 400 on the manual route (`screenerResearch.ts:645-656`); the venue resolver never silently runs paper |
| **public/live** | Yes, in principle | Personal access token: login's stored token, else deployment `PUBLIC_API_KEY` for reads (`src/security/publicOAuth.ts:305-314`, `getPublicAccessToken`; `#4048`: deployment key is read-only, `src/trading/public/platform.ts:136-146`) | Chains/quotes ride the MCP data provider (`src/trading/public/platform.ts:891-935`); a missing token fails inside the MCP call and degrades to null/unavailable like the other brokers. **But scheduled runs never get there** — the guard checks the wrong store (§3b) |
| **tastytrade/paper** | No, in practice | OAuth2 refresh token (`TASTYTRADE_PAPER_CLIENT_SECRET`/`TASTYTRADE_PAPER_REFRESH_TOKEN`) | `optionChains: false`, `optionsScanner: false`, `optionsDiscovery: false` (`brokerCatalog.ts`, tastytrade entry) → `platformChainSource` returns null (`src/trading/optionChainSource.ts:73-88`) → research provider throws "`<broker>` options feed does not expose the option-chain data plane" (`src/services/researchProviders.ts:334`). Quotes work; chains can never work |
| **tastytrade/live** | No, in practice | Same, live side | Same as paper: quotes yes, chains no |
| **yahoo / nasdaq as venue** | No — not brokers | n/a | Refused by the venue resolver; Yahoo supplies technicals, Nasdaq supplies listings, on every broker pair |

Fundamentals/technicals are broker-independent for research on every row:
Yahoo bars via `resolveYahooHistoryDeps`, no credential, null on failure
(§1.3). Quotes and chains are the only broker-dependent legs, and both are
read-only — no order placement exists on the research path
(`src/services/researchProviders.ts` header: "READ-ONLY: no order functions
are imported or called").

---

## 3. Verification of each known live failure

### (a) quote_quality rejections — Alpaca expirations, none in the near-term window

Verified end to end in code. Window: `nearExpiryMinDte 30` / `nearExpiryMaxDte
45` / `leapsExpiryMinDte 180` (`src/services/researchConfig.ts:117-120`).
Filter: `src/services/researchProviders.ts:344-354`. Exact failure text:
`researchProviders.ts:362-363`. Unavailable snapshot (demo calibrated off):
`researchProviders.ts:427-437`. Rejection recorded as `quote_quality`:
`src/services/researchPipeline.ts:1080-1099` (chain-unavailable branch) and
`researchPipeline.ts:1087` in the catch branch. Gate that would also reject:
`src/services/researchGates.ts:187`. The open question is *why* the returned
expiration set had a hole — three code-grounded hypotheses in §1.3 (pagination
cap, persisted-feed row, genuine calendar hole); the run record's
`failureReason` is the only evidence that discriminates them, and it is the
same string in all three cases.

### (b) FAILURE_AUTH_TOKEN_MISSING — 20 scheduled Autonomous Options Runs

The code is emitted in exactly two places, both on the *scheduled* path, never
on the research path:

1. **The scheduled broker guard**
   (`src/services/scheduledBrokerGuard.ts:126-162`). For a non-E*TRADE tenant
   broker it calls `resolveScreenSelection` and, when unresolved, emits
   `FAILURE_AUTH_TOKEN_MISSING` with the broker named in the detail. The
   guard is invoked by `guardScheduledAuth` (`src/services/scheduledTasks.ts:1006`),
   which the options screen calls before scanning
   (`scheduledTasks.ts:3066`, kind `"options"`).
2. **The E*TRADE client**, which records kind `token_missing` when no stored
   session exists (`src/trading/etrade/client.ts:257-263`) and which the route
   layer translates to `FAILURE_AUTH_TOKEN_MISSING`
   (`src/agents/routes/brokerCodedError.ts:66-78`). Note the comment at
   `client.ts:257-260`: missing vs expired-at-midnight-ET are deliberately
   conflated into the one code.

**Which pairs demand a stored credential for research? None, in the coded
sense** — research never runs the guard, so no pair produces this code on the
research path. What each pair demands in fact is §2's table. On the scheduled
options path the enforcement is `resolveScreenSelection`
(`src/services/providerConnections.ts:294-357`): it resolves the broker, then
requires `hasCredentials(brokerId, mode)` (`providerConnections.ts:344-356`,
refusal `CONNECTION_NOT_BOUND`), then requires exactly one brokerage account.

**The 18 Alpaca/paper runs (11/12–11/13).** `defaultHasCredentials` for
Alpaca resolves the pair via `resolveAlpacaPair`
(`providerConnections.ts:184-195`): user-stored pair, else deployment pair.
Live state 2026-11-23: no Alpaca credential stored, and evidently no
deployment pair either — so the guard correctly blocked with
`FAILURE_AUTH_TOKEN_MISSING`. The fix is a credential, not a code change.

**The 2 Public.com/paper runs (11/20 8:35/9:35 AM) — a wrong-store check, not
a missing credential.** `defaultHasCredentials` has exactly two branches
(`providerConnections.ts:177-200`): `alpaca` → `resolveAlpacaPair`; **every
other broker → `getStoredTokens(env, userLogin, overrideEnv)`** — the
E*TRADE OAuth token store (`src/security/etradeOAuth.ts:549-573`). There is no
`public` branch anywhere in `providerConnections.ts` (grep: zero hits). So a
Public.com tenant is asked "do you have stored *E*TRADE* tokens?" — a
connected Public token can never satisfy it, and an unconnected E*TRADE login
fails it. The 11/20 Public runs were therefore refused by a check that cannot
pass for their broker. The correct check would be the Public token presence
(`getPublicCredentialSource`, `src/security/publicOAuth.ts:325-330`), which
the guard never calls. Same defect covers tastytrade (its OAuth2 refresh token
is likewise never checked; the E*TRADE store answers instead).

**Why the blank-broker baseline schedule resolved to Public.com** is the
#6301 seam (in flight, not this leg): `resolveRunBrokerContext`
(`src/services/runBrokerContext.ts:80-144`) resolves caller → schedule-stored
→ tenant, and the guard then reads the tenant broker
(`scheduledBrokerGuard.ts:88-104`). The ledger's `BROKER` column showing "—"
for all autonomous options rows is consistent with the broker living only in
the guard's error text.

### (c) FAILURE_SCREEN_NO_CONTRACTS_EVALUATED — screens discarded, zero contracts, while paired raw E*TRADE scans succeed

**The discard path (two layers, same code).**
- Scheduled monolith: `hasCoverage && evaluatedCount === 0` throws
  `FAILURE_SCREEN_NO_CONTRACTS_EVALUATED` with counts and the top skip reason
  (`src/services/scheduledTasks.ts:3549-3591`); the no-coverage twin is at
  `scheduledTasks.ts:3531-3547`. `evaluated` is the count of non-skipped
  matrix rows (`src/trading/options/opportunityScanner.ts:616-622`).
- Engine: the screen/risk/`shapeReport` stages all declare terminal
  `no_contracts → FAILURE_SCREEN_NO_CONTRACTS_EVALUATED`
  (`src/workflows/blocks/optionsBlocks.ts:91, 107, 136, 181`), and the screen
  leg maps "no fetch errors and zero matches" to `no_contracts`
  (`src/workflows/optionsScreenPorts.ts:349-353`:
  `fetched.fetchErrors.length > 0 ? "partial" : matchedCount === 0 ?
  "no_contracts" : "completed"`).

**Why the screener sees zero contracts — the silent empty slice.**
`DynamicOptionsScreener.fetchChainsForSymbol`
(`src/trading/optionsScreener.ts:606-609`): when expirations exist but none
fall inside the requested DTE window, it returns `{ chains: [], fetchErrors:
[] }` — a "legitimate empty slice" with **no error recorded**. The symbol is
skipped, `evaluated` stays 0, `errors` stays 0, and the run looks like a clean
empty universe. The retry pass deliberately does not retry these symbols
(`optionsScreener.ts:855-880`: "Symbols holding a legitimate empty slice (no
error) … are not retried"). So a whole-universe window miss discards the run
with no diagnostic beyond the counts — the top-skip-reason machinery
(`scheduledTasks.ts:3555-3578`) has nothing to rank when `skipped` carries no
reasons. The scheduled screen's window comes from the report scope DTE
(`src/services/scheduledTasks.ts:2982-2983`, `scopeDte` from
`reportScope.chains.dte`; defaults in `config/options-reports.json:17-21`
are `minDte: null, maxDte: null`, so a stored scope or preset supplies the
band; the thesis table historically used 14–60 DTE,
`src/trading/optionsReportScope.ts:14`).

**The Alpaca-specific zero-contract mechanisms** (any one zeroes the run):
- Contracts fetch 401/403 with no credential (§1.3) → per-symbol fetch error
  → skipped → `evaluated` 0 with `errors` > 0. This is the state the 18
  Alpaca/paper runs were in *before* the guard: the guard now blocks them
  earlier with the auth code, so a zero-contract discard on alpaca/paper today
  implies the guard passed (credential present) and the failure is downstream.
- Snapshots with no two-sided quote (§1.3) → chain throw → fetch error →
  skipped. This needs no missing credential — only a missing OPRA feed / unset
  `ALPACA_OPTIONS_FEED`.
- The `no_contracts` terminal is also the *legitimate* outcome for a quiet
  screen ("zero hits is a legitimate complete", `optionsBlocks.ts:104-108`
  comment), so the code cannot distinguish "no contracts exist" from "the
  fetch silently returned nothing" without the `skipped` reasons.

**Why the paired raw E*TRADE scans succeed.** The raw scan reads E*TRADE
chains through the E*TRADE OAuth session that *is* stored, so its
`getOptionExpireDates` returns the full calendar and its chains fetch. Two
structural asymmetries explain the pairing:
- The feed jobs pull chains per provider into a dataset keyed by provider
  (`src/services/feedJobs.ts:2522-2523` window `minDte 0, maxDte 365`;
  capability refusal `optionsChainsUnsupported` at `feedJobs.ts:2636`), and
  the research provider reads persisted chains keyed by the run's broker
  (`researchProviders.ts`, `chainFeed`). An alpaca run cannot reuse etrade
  feed rows — it falls through to the live Alpaca path and its credential/feed
  failures.
- The unified options service refuses to substitute another broker's data:
  a broker with no chain source throws `provider_unsupported`
  (`src/trading/options/unifiedOptionsService.ts:700-716`), and the screener
  never falls back to E*TRADE for a non-E*TRADE broker. The E*TRADE success
  therefore says nothing about the Alpaca path; the two scans are independent
  by design.

### (d) Tenant-default resolution for research

`resolveResearchVenue` (`src/services/researchVenue.ts:95-144`): broker =
explicit or vocabulary default `alpaca`; mode = explicit or literal `"paper"`;
pair checked against the catalog (`paperMode`). It does **not** read the
tenant store. Contrast the scheduled-run resolution
(`src/services/runBrokerContext.ts:80-144`): caller → schedule-stored →
tenant (`resolveTenantBroker`, stored wins), mode resolved per broker with its
source recorded. The research default is therefore the *deployment* default,
not the tenant default — a tenant that selected Public.com gets alpaca/paper
research, and a tenant that selected E*TRADE gets alpaca/paper research, until
the caller passes a broker explicitly. Whether that is a defect or intended is
a product decision; from the code it is the one place where research diverges
from the "one tenant broker" rule the rest of the platform follows
(`src/services/tenantProviders.ts:150-176`, #3937 comment).

---

## 4. Other broker/mode-dependent failures on the research path

- **Alpaca paper/live key confusion (#3846).** `getApiKey`/`getApiSecret`
  fall back across sides when the requested side's keys are absent
  (`src/services/marketDataResearch.ts:2268-2296`); a live key sent to the
  paper host is a 401 that surfaces as a null quote / unavailable chain, with
  no message naming the side mismatch. The options-data path
  (`src/trading/alpaca/optionsData.ts:170-176`) does *not* cross sides — it
  sends empty headers instead — so quotes and chains can disagree about
  whether a credential exists.
- **Public deployment key is read-only.** `PUBLIC_API_KEY` serves reads;
  mutations refuse with `PUBLIC_DEPLOYMENT_CREDENTIAL_READ_ONLY`
  (`src/trading/public/platform.ts:136-146`). Irrelevant to research (read-only
  anyway) but it means a public/live research run can work on the deployment
  key while the same tenant's scheduled *options* run is guard-blocked (§3b).
- **Tastytrade chains can never work** (§2 table): catalog `optionChains:
  false` + `platformChainSource` null + provider throw. Any schedule or run
  naming tastytrade for options is a guaranteed `no_contracts` / chain-plane
  refusal, not a transient failure.
- **E*TRADE quote carries marketCap; Alpaca does not** (§1.3): the $5B filter,
  the ETF/price-cap filters, and any downstream market-cap use are
  broker-dependent in effect while broker-independent in code.
- **Calibrated-chain fallback is demo-gated** (`researchProviders.ts:427`;
  `isDemoCalibratedChainsEnabled`): in production a chain failure is always
  `unavailable`, never a synthetic substitute — correct, but it means every
  upstream chain failure is a full rejection rather than a degraded idea.
  A calibrated chain that does appear is watchlist-only at the gate
  (`src/services/researchGates.ts:193-201`).

---

## 5. Gap list — broker × mode cells broken or untested, from the code alone

- **G-1 — alpaca/paper + nasdaq100: near-band hole, cause undetermined from
  code.** The provider's failure string is identical for pagination truncation
  (`optionsData.ts:89-90`, 5 pages × 10,000 contracts), a stale persisted-feed
  row, and a genuine calendar hole. Needs a captured `failureReason` + the
  raw expiration count per symbol from a live run to discriminate. Until then
  the window (30–45 DTE) cannot be declared correct or wrong.
- **G-2 — public/paper + any universe: guard checks the wrong credential
  store.** `defaultHasCredentials` answers Public (and tastytrade) from the
  E*TRADE OAuth store (`providerConnections.ts:177-200`). A connected Public
  token cannot pass; the 11/20 runs failed on a check that is false by
  construction for their broker. Fix is a per-broker credential branch
  (Public: `getPublicCredentialSource`); untested in code — no test or caller
  exercises the public branch because none exists.
- **G-3 — tastytrade/paper and tastytrade/live + any universe: chains
  structurally absent.** Catalog `optionChains: false`; research provider
  throws; scheduled screen throws `provider_unsupported`. No credential can
  fix it. Untested live; the refusal path is the only behavior.
- **G-4 — alpaca/paper + nasdaq100: snapshots without OPRA feed.**
  `ALPACA_OPTIONS_FEED` unset + no OPRA subscription ⇒ empty snapshots ⇒
  "no contract had a two-sided quote" ⇒ `quote_quality` rejection for every
  symbol (`optionsData.ts:296-340, 506-510`). Whether the deployment sets the
  feed is not visible in code; the failure mode is silent per symbol and
  only visible in aggregate as 0 evaluated.
- **G-5 — alpaca/paper + nasdaq100: silent empty slice hides the cause.**
  `fetchChainsForSymbol` returns no error when expirations exist outside the
  window (`optionsScreener.ts:606-609`), the retry pass skips it
  (`optionsScreener.ts:855-880`), and the discard gate then reports counts
  with no top skip reason. A window misconfiguration and a quiet market are
  indistinguishable in the run record.
- **G-6 — alpaca/live (and paper): cross-side key fallback.**
  `getApiKey`/`getApiSecret` fall back to the other side's keys
  (`marketDataResearch.ts:2268-2296`), while `resolveAlpacaPair` does not
  (`credentialResolution.ts:71-108`). Quotes and chains can therefore
  disagree about credential presence, and a live key can be sent to the paper
  host producing a 401 misread as "no credential".
- **G-7 — research on any pair: no auth failure is ever coded.**
  The research path has no guard, so a missing credential degrades into
  `data_integrity` / `quote_quality` rejections with no auth signal. The run
  record cannot distinguish "Alpaca credential missing" from "Alpaca returned
  nothing" without reading per-symbol `failureReason` strings. The scheduled
  options path *does* code it — the two paths report the same root cause
  differently.
- **G-8 — research venue default ignores the tenant's stored broker.**
  `resolveResearchVenue` uses the vocabulary default, not
  `resolveTenantBroker` (`researchVenue.ts:100-103` vs
  `tenantProviders.ts:169-176`). A tenant on Public.com or E*TRADE gets
  alpaca/paper research by default. Untested live for non-Alpaca tenants;
  whether the divergence is intended needs a decision, not a code read.
- **G-9 — public/live + any universe: untested end to end from code.**
  The read path exists (deployment key fallback for reads,
  `publicOAuth.ts:305-314`) and the catalog declares chains, but no scheduled
  run can reach it until G-2 is fixed, and no research run has been observed
  on it. The MCP transport's chain behavior under a deployment key vs a user
  token is unverified.
- **G-10 — etrade/live + any universe: daily token expiry untested on the
  research path.** The client conflates missing/expired into `token_missing`
  (`client.ts:257-260`); on research this is a silent per-symbol rejection,
  while on scheduled runs it is the coded auth failure. A run fired after the
  midnight-ET cliff fails the same way a never-connected tenant does.
- **G-11 — alpaca/paper + nasdaq100: market-cap filter inoperative.**
  Alpaca quotes carry no marketCap (`platform.ts:399-430`, #1555), so the $5B
  filter (`researchPipeline.ts:1023`) passes every name. Research on Alpaca
  screens a strictly larger set than the same config on E*TRADE; the
  difference is unflagged in the run record.

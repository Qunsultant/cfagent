/**
 * Issue #7390 — typed-client migration pin (slice 1: pattern slice).
 *
 * Every UI API call goes through `createPlatformApiClient`
 * (`src/client/v2/apiClient.ts`, typed over the generated OpenAPI spec)
 * instead of the untyped `apiFetch` family. The counts below only
 * ratchet DOWN: a rise means a new untyped call site landed, and the PR
 * that did it must either migrate it or raise the ceiling deliberately
 * with a reason in the PR body — never silently.
 *
 * Baseline (verified on main 26cf3a8a, 2026-12-08, by the counting
 * rules in this file — the issue body's 150/67 and the earlier 286/93
 * were superseded by this exact enumeration):
 *   direct `apiFetch(` call sites: 149 across 66 files
 *   aliased `fetch(` call sites (files importing `apiFetch as fetch`): 112 across 26 files
 *   `api<T>` wrapper calls in `src/client/jobsApi.ts`: 23 (one file)
 *   TOTAL: 284 call sites across 92 files (66 + 26, disjoint)
 *   (Not in the census: direct `globalThis.fetch` callers such as
 *   `BrokerDynamicMenu.tsx` `/api/v2/me` — migrated in slice 1 and named
 *   in the PR body, but never counted here.)
 *
 * Slice 1 removes 2 census sites (the 2 wrapper hunt calls; the
 * `/api/v2/me` migration is a direct `globalThis.fetch` call outside the
 * census), so the ceilings below are the post-slice-1 numbers:
 * 149 / 112 / 21 / 282. Three further slice-1 candidates were verified
 * OUT during per-caller checks and are named in the PR body, not
 * migrated: `ScreenerPresetManager` (route defs reference unregistered
 * `ROUTE_SCHEMAS` names), `replayReport` (same), `ResearchRunDetail`
 * (the spec declares no path parameter for `/api/reports/{id}` —
 * zero of 766 path declarations in the generated spec are non-never),
 * and `SemanticSearchTab` `/api/reports?limit=100` (the spec declares
 * no `limit` query parameter).
 *
 * Slice 2 (feeds) removes 41 census sites (20 direct + 21 aliased):
 * the marketData sites re-verified at build time (the three
 * multi-line ResearchRunsPanel calls at :180/:209/:256 carry their
 * URL on the next line — the hand-enumeration counts 29 marketData
 * sites plus `replayReport`, which is outside the census), the
 * slice-1 areas' remaining callers (saga 2, authPublic 6,
 * messagingSocial 2), and one extra aliased site
 * (`ProviderConnectivityDashboard` `/api/v2/sec/etrade/oauth/status` — it
 * imports `apiFetch as fetch`, so the census counts it as aliased).
 * The direct/aliased split corrects the Dec 8 hand-count: the two
 * the retired Schedules ledger runs sites import `apiFetch` directly,
 * so they are direct, not aliased.
 * Ceilings after slice 2: 129 / 91 / 21 / 241.
 *
 * Slice 3 (privacy + commercial) removes 32 census sites (22 direct
 * + 10 aliased): the 13 direct files whose every apiFetch( call
 * serves a slice-3 route (AccountAdminPanel 5, FreeAccessGrantSection
 * 3, FreeRunAllowanceSection 2, SubscriptionGrantSection 1,
 * UnlimitedFreeGrantSection 2, UsageBillingSection 1, ProductsSection
 * helper 1, AccountVersionMoveSection helper 1, UserAdminPanel helper
 * 1, channelAdminApi helper 1, tenantAdminApi helper 1, profileApi
 * helper 1, firstRunApi helpers 2) and the 10 aliased sites (Chat 9:
 * referrals/ads/categories/external-ads GETs + POSTs and revenue
 * GET; GoalScreenPanel 1: commercial pricing GET). Main moved one
 * aliased site out between slice 2 and slice 3 (91 → 90 before the
 * slice), so the ceilings after slice 3 are 107 / 80 / 21 / 208.
 * The 202 question was checked, not assumed: slice-3 POSTs execute
 * directly in the Worker (tests/etrade_sync_immediate_flow.test.ts
 * pins POST /api/platform/accounts/setup and /profile at 200/503
 * with zero DO forwards, #6855/#3309), so no slice-3 caller stays
 * on apiFetch for 202 reasons — unlike slice 2's runNow.
 *
 * Verified OUT in slice 3 (named in the PR body, not migrated):
 * the dynamic-helper global-fetch modules — `commercialApi.ts`
 * `call<T>` (~25 functions over dynamic `${BASE}${path}` + a
 * bespoke CommercialApiError contract), the 7 `*Api.ts` global-fetch
 * helpers (approvedFreeQuotaApi, billingPolicyApi, referralRulesApi,
 * referralTrialApi, refundFlowApi, refundPolicyApi, priceCatalogueApi),
 * `StoreOperatorsPanel.tsx` (globalThis.fetch helper + builder
 * paths), `PaymentWorkflowAssurance.tsx` pricing/prices sites
 * (builder paths over globalThis.fetch) and its start/event/
 * check-payment calls (routes not in the v2 spec, served via
 * `liveCall`); the not-in-spec sub-paths and DELETEs (ads/click,
 * referrals/click, external-ads/impression, external-ads/click,
 * banner-config, DELETE /api/referrals?id=, DELETE
 * /api/categories?id=), the not-in-spec payment routes
 * (`/api/payments/transactions|gateways|create|confirm|receipts`,
 * `/api/payments/agentic/wallet`), and `accountApi.ts` (E*TRADE
 * routes, slice-1 area). The 4 literal global-fetch calls ARE
 * migrated in slice 3 (outside the census, named in the PR body):
 * `commercialApi.ts` `getFeatures` (/api/features),
 * `AuditVaultPage.tsx` /api/memory GET, `ProductCatalogPanel.tsx`
 * + `ProductHub.tsx` /api/products/catalog, and the
 * `PaymentWorkflowAssurance.tsx` status call (the one literal
 * in-spec site in that file).
 * Slice 4 (agentsChat) removes 5 census sites (5 direct): the three
 * search tabs (`SearchAgentTab` /api/search/agent, `KnowledgeTab`
 * /api/search/knowledge, `AiSearchAgentTab` /api/search/ai-agent)
 * and the two `EnrichmentDashboard` sites (GET /api/enrichment/status,
 * POST /api/enrichment/killswitch). The `AgentsPanel` registry call is
 * a literal global-fetch site outside the census, migrated in the
 * same slice. Ceilings after slice 4: 102 / 80 / 21 / 203 (slice 3's 107 / 80 /
 * 21 / 208 minus the 5 direct sites this slice migrates; the 91 -> 90
 * aliased move is slice 3's history, already in its ceilings).
 *
 * Verified OUT in slice 4 (named here, not migrated): `SearchMasTab`
 * POST /api/search/mas (the route is not declared in the v2 spec —
 * the handler serves it but no bridged route file declares it);
 * `CorpusTab` /api/knowledge/integrity, /api/knowledge/corpus-sync,
 * /api/knowledge/corpus (knowledge routes, not agentsChat routes);
 * the /api/nlq callers are already typed (`NlqSearchTab`,
 * `OptionsResearchPanel` — slice 2); no UI caller exists for POST
 * /api/chat, GET /api/mcp/servers, GET /api/mcp/tools, GET
 * /api/enrichment/runs, GET /api/enrichment/runs/{id}, POST
 * /api/enrichment/run, GET /api/enrichment/calibration, POST
 * /a2a/rpc, or GET /.well-known/agent.json.
 *
 * The 202 question was checked, not assumed: no slice-4 handler
 * answers a 202 (grep over searchHub.ts, enrichment.ts,
 * mcpChatNlq.ts finds no 202), so apiFetch's #3309 polling never
 * engages for any migrated caller and no caller stays on apiFetch
 * for 202 reasons — unlike slice 2's ResearchRunsPanel runNow,
 * which stays because POST /api/research/run can answer a 202
 * async-job receipt. *
 * Slice 5 (ops + trading) removes 23 census sites (5 direct + 17
 * aliased + 1 wrapper): direct — otelConfigApi 2 (config GET+POST),
 * otelArchiveApi 1 (archive list GET), otelSloApi 1 (SLO GET),
 * voiceDeskClient 1 (voice turn POST); aliased — Chat 2 (schema
 * tables GET + schema query POST), TradeHub 7 (email inbound POST,
 * slack test POST, broker orders GET, order preview POST ×2, order
 * execute POST, broker connect GET), TradingApprovalsQueue 2 (broker
 * orders GET, order execute POST), EtapiConfigModal 3 (options
 * config GET + POST ×2), StrategyDiscoveryPanel 1 (options config
 * GET), ResearchReportActions 2 (slack test POST, voice turn POST);
 * wrapper — jobsApi listAllRuns (ledger runs GET). Ceilings after
 * slice 5: 102 / 65 / 20 / 187. The aliased ceiling drops by 15, not
 * 17: ResearchReportActions' 2 sites call the local postJson helper,
 * not bare fetch(, so the aliased counter never counted them. The 202
 * question was checked, not assumed: no slice-5 POST answers 202 (the
 * API-key mint answers 201 and the typed client returns undeclared
 * 2xx bodies as `data`, the saga-202 precedent), so no slice-5 caller
 * stays on apiFetch for 202 reasons.
 *
 * Slice 5 also migrates 11 literal global-fetch call sites (outside
 * the census, named in the PR body): AuditVaultPage schema query
 * POST, BrokerPanel order cancel POST, ScannerPanel options catalog
 * GET ×2, accountBindingStore broker accounts GET,
 * AutopilotControlCenter broker orders GET, platformContextStore
 * nav-availability GET, AlpacaSignInCard broker connect GET + POST
 * and disconnect POST. Three helper-wrapped in-spec call groups
 * migrate through their own typed calls while their helpers stay
 * for out-of-spec legs: apiKeysApi fetchApiKeys/mintApiKey (the
 * DELETE revoke stays on the helper — its path is not declared),
 * adminQueueApi previewKvWipe/confirmKvWipe (clear-table/schedules
 * calls stay), accountApi cancelRemoteOrder (the dynamic
 * endpoint-builder calls stay).
 *
 * Verified OUT in slice 5 (named in the PR body, not migrated):
 * the dynamic-URL callers — accountApi endpoint-builder calls
 * (positions/watchlists/create/save/delete/alerts/transactions/
 * remoteOrders; the URL depends on the selected broker at runtime),
 * portfolioRiskApi fetchPortfolioRisk (the neutral leg's URL is
 * built per broker and its sub-paths are not declared),
 * BrokerDynamicMenu apiFetch(url) (URL from connectStatusEndpoint),
 * serverDiscovery fetchServerCatalog/fetchServerDiscovery (the
 * injected fetchImpl is a fetch-shaped test seam; the typed client
 * does not quack like fetch, so it cannot be the default), the
 * PublicTokenCard token endpoints; OptionsResearchPanel run()
 * (dynamic ternary over best-trade/compare/recommend — 2 of 3 legs
 * not in spec); the not-in-spec routes and their callers
 * (/api/broker/account-binding, /api/broker/orders/cancel-all,
 * /api/broker/orders/history, /api/broker/alerts,
 * /api/broker/activities, /api/broker/transactions/*,
 * /api/trading/reports/*, /api/trading/options/regenerate|
 * llm-ideas|best-trade|compare|comparison|strategies|screen|
 * unified, /api/trading/setup-catalog,
 * /api/options/strategy-reviews/decide, /api/options/flows/live|
 * news|insider|congress, /api/options/latest,
 * /api/maintenance/clear-table, /api/maintenance/events-export,
 * /api/broker/etrade/environment, /api/environment/switch,
 * /api/trading/settings/*, /api/audit, /api/memory,
 * /api/trading/voice/ws, /slack/interactions (form-encoded),
 * /api/market-data/alpaca/account); the otel archive-object URL
 * builder (a link, not a call); the api-keys DELETE revoke and the
 * otel config DELETE (paths not declared).
 *
 * Slice 6 (schedules + runs) removes 25 census sites (2 direct +
 * 4 aliased + 19 wrapper): the direct retired-ledger
 * `/api/workflow-runs?limit=100` and `adminQueueApi`
 * `/api/schedules` list; the aliased `jobsApi` `listSchedules` +
 * `getSchedule`, `EquityHub` `/api/schedules/create`, and
 * `StrategyDiscoveryPanel` `/api/schedules/create`; and 19 of the
 * 21 `api<T>` wrapper sites in `jobsApi` (listGoals,
 * getTickHistory, addGoal, listOperations, listBuiltinGoals,
 * setGoalEnabled, triggerGoal, removeGoal, listSystems,
 * listPendingScheduleApprovals, listPendingGoalScheduleApprovals,
 * listScheduleCallbacks, triggerSchedule, bulkScheduleAction,
 * deleteSchedule, cancelSchedule, createSchedule,
 * createStageSchedule, updateSchedule) plus the two bare-`api()`
 * decide calls (which move no ceiling — they branch on `decision`
 * to literal approve/reject typed POSTs). The 2 remaining wrapper
 * sites stay on `api<T>`: `triggerResearchRun`
 * (`/api/research/run`, slice-2 area — it can answer a 202
 * async-job receipt and only apiFetch polls it through) and
 * `listAllRuns` (`/api/ledger/runs`, slice-5 tradingRoutes area).
 * `controlJobStage` (`/api/jobs/{jobId}/stages/...`, not in the
 * slice-6 spec) and `triggerSystemJob` (dynamic route, not in the
 * spec) also stay on bare `api()`. Ceilings after slice 6:
 * The 7 literal global-fetch sites ARE migrated in slice 6
 * (outside the census, named in the PR body):
 * `AsyncJobResultViewer` GET `/api/jobs/{jobId}`,
 * `AsyncJobsPanel` GET `/api/jobs?limit=30` (its retry POST
 * `/api/jobs/{jobId}/retry` stays: not in the spec),
 * `WorkflowCatalogPanel` GET `/api/workflow-runs?limit=50`,
 * `WorkflowDefinitionFlow` POST `/api/schedules/create`,
 * `WorkflowRunsPanel` GET `/api/workflow-runs` (dynamic query
 * rebuilt as a typed `query` object),
 * `ScheduleChannelFlagsPanel` POST `/api/schedules/flags` and
 * `ScheduleControlsPanel` POST `/api/schedules/controls` (their
 * GETs stay on the injected `fetchImpl` seam — exported
 * `fetchScheduleChannelFlags` / `fetchScheduleControls`, tests
 * inject a mock — the serverDiscovery precedent). The 3
 * helper-wrapped `adminQueueApi` `postJson` sites (cancel-all x2,
 * create x1) move to a local `postTyped` helper; `postJson`
 * itself stays (it also serves slice-5 maintenance sites).
 * The 202 question was checked, not assumed: no slice-6 handler
 * answers 202 (all `Response.json` default 200; explicit statuses
 * only 400/401/403/404/409/500/502/503); no test pins a 202 for
 * these routes; the only `submitAsyncJob` use in `schedules.ts`
 * is feed-snapshot (not in the spec). No caller stays on
 * `apiFetch` for 202 reasons.
 *
 * Verified OUT in slice 6 (named in the PR body, not migrated):
 * `scheduleApi.deprecated.ts` (dead deprecated copy, no
 * importers); `/api/runs` + `/api/runs/details` callers
 * (marketData slice-2 area); `WorkflowRunsPanel`
 * `/api/jobs/{id}/retry` + `/runs/{workflowId}/replay` (not in
 * the spec); `SchedulesPanel` / `ScheduledGoalsPanel` /
 * `ScheduledOptionsManager` / `AdminQueueWipePanel` (call
 * `jobsApi` helpers only, no direct fetch).
 * Verified OUT in slice 2 (named in the PR body, not migrated):
 * `ResearchRunsPanel` `runNow` POST `/api/research/run` (it can
 * answer a 202 async-job receipt under the #3309 contract and only
 * apiFetch polls it through — #5721; the typed client does not
 * poll, so migrating it would surface "Failed: unknown error" on
 * a 202; the polling question is for a later slice, not this one);
 * `TradeHub` POST `/slack/interactions` (form-encoded body; the
 * route declares no requestBody — the handler reads a form payload,
 * not JSON; the typed client is a JSON-over-OpenAPI client and
 * cannot express a body the spec does not declare, and declaring a
 * JSON body for a form endpoint would misrepresent the contract);
 * `GoalScreenPanel` POST `/api/saga/journey-decision` (the spec
 * declares GET only; the handler serves POST only; the route is
 * legacy-served, not in the v2 app); `TradeHub`
 * `/api/trading/slack/test` (trading area, routes not strict yet);
 * the not-in-spec market-data routes (`/api/market-data/providers`,
 * `/research`, `/quote`, `/fundamentals`, `/bars`, `/snapshot`,
 * `/compare`, `/api/market-data/alpaca/*`, `/api/screener/runs/latest`)
 * and their callers (`MarketDataResearchHub`, `StrategyDiscoveryPanel`,
 * `TradeHub`, `EquityHub`); `BrokerDynamicMenu` `apiFetch(url)` (the
 * URL comes from `connectStatusEndpoint`, dynamic, not a literal
 * spec path); the retired ledger `/api/workflow-runs`,
 * `/api/options/latest`, `/api/autopilot/jobs` (other areas' routes).
 *
 * The saga 202 question was checked, not assumed: POST
 * `/api/saga/start` answers 202 (created/adopted) and `apiFetch`
 * passes it through unchanged (the 202 body has a statusUrl but no
 * jobId, so the poller never engages — the caller itself documents
 * this). The typed client returns the same 202 body as `data`, so
 * the migration is behavior-identical for that caller. No migrated
 * caller depends on `apiFetch`'s 202 polling.
 *
 * Counting rules (deliberately line-based and deterministic):
 * - Direct: occurrences of `apiFetch(` in `src/client/**` (*.ts, *.tsx),
 *   excluding `src/client/apiFetch.ts` itself, import lines, lines
 *   whose trimmed text starts a comment (`//`, `*`, `/*`), and text
 *   after `//` on a line.
 * - Aliased: in files importing `apiFetch as fetch`, occurrences of
 *   bare `fetch(` (not preceded by a word character or `.`, so member
 *   calls such as `globalThis.fetch(` do not count), same exclusions.
 * - Wrapper: lines in `src/client/jobsApi.ts` containing `api<`,
 *   excluding the `async function api<T>` definition line and
 *   comment-leading lines. Each wrapper call's generic opens on
 *   exactly one line (multi-line generics included), so one line is
 *   one call site.
 * - Scope: `src/client/**` only. `src/components/**` does not exist
 *   on this main; if it appears, this pin must grow to cover it.
 *
 * Slice 7 (iaaa — the LAST slice) removes 24 census sites (24
 * direct): the eleven `*Api.ts` helper modules' apiFetch( sites
 * (iaaaAdminApi 3, bootstrapProposalsApi 3, loggedInUsersApi 4,
 * pdpApi 1, pepApi 1, pipApi 1, policyProposalsApi 3,
 * roleGrantsApi 3, serviceUserApi 1, serviceTokensApi 1,
 * idpProfileAdminApi 3). Five literal global-fetch sites outside
 * the census migrate in the same slice (SecurityHubHome
 * /api/v2/sec/iaaa/access-request; serviceUserApi etrade start/verifier/
 * revoke + provision). Ceilings after slice 7: 76 / 76 / 2 / 154.
 *
 * The 202 question was checked, not assumed: three slice-7 handlers
 * answer 202 with `{ok, pending, proposalId, approvers}` and NO
 * jobId/statusUrl (role-grants/grant, membership/grant,
 * membership/edit), so apiFetch's #3309 polling never engages for
 * them — and openapi-fetch returns any 2xx body as `data`, so the
 * typed client surfaces the pending receipt identically. The
 * provision 202 is dead: provisionServiceUser never answers 202
 * (no 202/jobId/statusUrl anywhere in the handler chain), so the
 * raw-fetch comment claiming otherwise was stale; provision
 * migrates and keeps its `response.status === 202` branch as a
 * guard for the #3309 receipt contract.
 *
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..");
const clientDir = join(repoRoot, "src", "client");

/** Ceilings after slices 5+6+7 on the rebased tree (#7390). Lower them
 * deliberately per slice. Slice-6 state 100 / 76 / 2 / 178 minus slice 5's
 * removals (5 direct, 15 aliased, 1 wrapper) = 95 / 61 / 1 / 157, plus
 * #7543 slice 2's +2 catalogApi direct sites = 97 / 61 / 1 / 159, minus
 * slice 7's removals (24 direct) = 73 / 61 / 1 / 135. To be verified by
 * census on the rebased head. */
// #7558 catalogApi typed-client migration removes 8 direct sites, 73 to 65 and 135 to 127. #7523 already in 97/159 base.
// #8602: apiKeysApi (1 direct apiFetch site) moves to SupraExp security home (63 -> 62).
const CEILING_DIRECT = 62; // #8371: retired ledger archived, its 2 direct apiFetch sites leave src/client (65 -> 63). // #7543 slice 2: +2 catalogApi sites (load + entries-with-version); catalog routes are not in the v2 spec yet — v2 migration scoped in #7558, ceiling ratchets back down there.
const CEILING_ALIASED = 61;
const CEILING_WRAPPER = 1;
// #8602: see CEILING_DIRECT (125 -> 124).
const CEILING_TOTAL = 124; // #8371: see CEILING_DIRECT (127 -> 125). // #7543: see CEILING_DIRECT note.
/** #7523 ceilings as landed (97 / 159 on its base); slice 7  + #7558 supersede
 * them (65 / 127). Restored 2026-12-12 alongside the slice-5 pin block
 * the #7523 landing had dropped. */
const CEILING_DIRECT_7523 = 97;
const CEILING_TOTAL_7523 = 159;
function walkClient(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      walkClient(full, out);
    } else if (full.endsWith(".ts") || full.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

function isImportLine(line: string): boolean {
  return /^\s*import\b/.test(line);
}

function isCommentLeading(line: string): boolean {
  const trimmed = line.trimStart();
  return (
    trimmed.startsWith("//") ||
    trimmed.startsWith("*") ||
    trimmed.startsWith("/*")
  );
}

/** Code before any trailing `//` comment on the line. */
function codeBeforeComment(line: string): string {
  return line.split("//")[0];
}

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  let idx = haystack.indexOf(needle);
  while (idx !== -1) {
    count += 1;
    idx = haystack.indexOf(needle, idx + needle.length);
  }
  return count;
}

/** Escape every regex special character (including backslash) for `new RegExp` — hand-rolled partial escapes trip CodeQL js/incomplete-string-escaping. Same helper shape as tests/ux_landing_fonts_2752.test.ts. */
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function countDirectApiFetch(files: string[]): number {
  let total = 0;
  for (const file of files) {
    if (file.endsWith(`${"src"}/client/apiFetch.ts`)) continue;
    for (const line of readFileSync(file, "utf8").split("\n")) {
      if (isImportLine(line) || isCommentLeading(line)) continue;
      total += countOccurrences(codeBeforeComment(line), "apiFetch(");
    }
  }
  return total;
}

function countAliasedFetch(files: string[]): number {
  let total = 0;
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    if (!src.includes("apiFetch as fetch")) continue;
    for (const line of src.split("\n")) {
      if (isImportLine(line) || isCommentLeading(line)) continue;
      const code = codeBeforeComment(line);
      // Bare fetch(: not preceded by a word char or '.' (member access).
      const matches = code.match(/(?<![\w.])fetch\(/g);
      total += matches ? matches.length : 0;
    }
  }
  return total;
}

function countWrapperCalls(): number {
  const jobsApi = readFileSync(join(clientDir, "jobsApi.ts"), "utf8");
  let total = 0;
  for (const line of jobsApi.split("\n")) {
    if (isCommentLeading(line)) continue;
    if (/function\s+api</.test(line)) continue;
    if (line.includes("api<")) total += 1;
  }
  return total;
}

describe("typed-client migration #7390 — untyped call-site ceilings", () => {
  it("ratchets the untyped call-site counts down (slice 1: 284 -> 282)", () => {
    const files = walkClient(clientDir);
    const direct = countDirectApiFetch(files);
    const aliased = countAliasedFetch(files);
    const wrapper = countWrapperCalls();
    expect(direct).toBeLessThanOrEqual(CEILING_DIRECT);
    expect(aliased).toBeLessThanOrEqual(CEILING_ALIASED);
    expect(wrapper).toBeLessThanOrEqual(CEILING_WRAPPER);
    expect(direct + aliased + wrapper).toBeLessThanOrEqual(CEILING_TOTAL);
  });


  it("#7523: untyped call-site counts ratchet down (direct 102 -> 100, total 203 -> 201)", () => {
    const files = walkClient(clientDir);
    const direct = countDirectApiFetch(files);
    const aliased = countAliasedFetch(files);
    const wrapper = countWrapperCalls();
    expect(direct).toBeLessThanOrEqual(CEILING_DIRECT_7523);
    expect(aliased).toBeLessThanOrEqual(CEILING_ALIASED);
    expect(wrapper).toBeLessThanOrEqual(CEILING_WRAPPER);
    expect(direct + aliased + wrapper).toBeLessThanOrEqual(CEILING_TOTAL_7523);
  });

  it("slice 1: the two opportunity-hunt calls no longer go through the api<T> wrapper", () => {
    const jobsApi = readFileSync(join(clientDir, "jobsApi.ts"), "utf8");
    expect(jobsApi).not.toMatch(/api<[^;]*\/api\/opportunity-hunt\/run/);
    expect(jobsApi).not.toMatch(/api<[^;]*\/api\/opportunity-hunt\/report/);
    expect(jobsApi).toContain("platformApiClient");
  });

  it("slice 1: the /api/v2/me call no longer uses globalThis.fetch", () => {
    const menu = readFileSync(join(clientDir, "BrokerDynamicMenu.tsx"), "utf8");
    expect(menu).not.toContain('fetch("/api/v2/me")');
    expect(menu).not.toContain("globalThis.fetch");
    expect(menu).toContain("platformApiClient");
  });

  it("slice 1: apiFetch is deprecated in place, pointing at createPlatformApiClient", () => {
    const apiFetch = readFileSync(join(clientDir, "apiFetch.ts"), "utf8");
    expect(apiFetch).toContain("@deprecated");
    expect(apiFetch).toContain("createPlatformApiClient");
  });
});

describe("typed-client migration #7390 — slice 2 feeds", () => {
  const read = (...segments: string[]) =>
    readFileSync(join(clientDir, ...segments), "utf8");

  it("slice 2: fully-migrated direct callers no longer use apiFetch", () => {
    for (const file of [
      "CalibrationDashboard.tsx",
      join("chat", "tabs", "ResearchIdeasBrowser.tsx"),
      join("chat", "tabs", "ResearchRunDetail.tsx"),
      join("chat", "tabs", "ResearchTrackRecord.tsx"),
      join("quotes", "quotesService.ts"),
      join("search", "tabs", "NlqSearchTab.tsx"),
      join("search", "tabs", "SemanticSearchTab.tsx"),
    ]) {
      const src = read(file);
      expect(src).not.toContain("apiFetch(");
      expect(src).toContain("platformApiClient");
    }
  });

  it("slice 2: fully-migrated aliased callers no longer use fetch", () => {
    for (const file of [
      "DocsAndReportsPanel.tsx",
      "RegeneratePdfButton.tsx",
      "ReportsPanel.tsx",
      "ScreenerPresetManager.tsx",
    ]) {
      const src = read(file);
      expect(src).not.toContain("apiFetch as fetch");
      expect(src).not.toMatch(/(?<![\w.])fetch\(/);
      expect(src).toContain("platformApiClient");
    }
  });

  it("slice 2: ResearchRunsPanel 8 of 9 calls go through the typed client (runNow stays on apiFetch: 202 polling)", () => {
    const src = read(join("options", "ResearchRunsPanel.tsx"));
    // Exactly one apiFetch( call remains — runNow, below. The other
    // 8 sites (stages list/control, settings GET/POST, latest,
    // history, evaluate) are on the typed client.
    expect(src.match(/apiFetch\(/g)?.length ?? 0).toBe(1);
    // runNow stays on apiFetch: POST /api/research/run can answer a
    // 202 async-job receipt ({jobId, statusUrl}) under the #3309
    // contract, and only apiFetch polls it through to the completed
    // job (#5721). The typed client does not poll; migrating this
    // call would surface "Failed: unknown error" on a 202. The
    // pin's direct ceiling (129) counts this site.
    expect(src).toContain('apiFetch("/api/research/run"');
    expect(src).toContain("platformApiClient");
  });

  it("slice 2: BrokerDynamicMenu quotes/source calls go through the typed client (dynamic apiFetch(url) stays)", () => {
    const src = read("BrokerDynamicMenu.tsx");
    expect(src).not.toContain('apiFetch("/api/market/quotes/source")');
    expect(src).toContain("platformApiClient");
  });

  it("slice 2: Chat market-quotes call goes through the typed client", () => {
    const src = read("Chat.tsx");
    expect(src).not.toContain('fetch("/api/market/quotes")');
    expect(src).toContain("platformApiClient");
  });

  it("slice 2: GoalScreenPanel saga + runs calls go through the typed client (journey-decision POST stays)", () => {
    const src = read("GoalScreenPanel.tsx");
    expect(src).not.toContain('fetch("/api/saga/start"');
    expect(src).not.toContain('fetch("/api/saga/journey-gates"');
    expect(src).not.toContain("fetch(`/api/runs?kind=all&limit=100`");
    expect(src).toContain("platformApiClient");
  });

  it("slice 2: MarketDataResearchHub screen call goes through the typed client", () => {
    const src = read("MarketDataResearchHub.tsx");
    expect(src).not.toContain("fetch(`/api/screener/screens?");
    expect(src).toContain("platformApiClient");
  });

  it("slice 2: TradeHub etrade-oauth calls go through the typed client (slack interactions stays: form-encoded, no requestBody declared)", () => {
    const src = read("TradeHub.tsx");
    expect(src).not.toContain('fetch("/api/v2/sec/etrade/oauth/status"');
    expect(src).not.toContain('fetch("/api/v2/sec/etrade/oauth/start"');
    expect(src).not.toContain('fetch("/api/v2/sec/etrade/oauth/verifier"');
    expect(src).not.toContain('fetch("/api/v2/sec/etrade/oauth/renew"');
    expect(src).not.toContain('fetch("/api/v2/sec/etrade/oauth/revoke"');
    // POST /slack/interactions stays on apiFetch: form-encoded body,
    // the route declares no requestBody, the typed client cannot
    // express it. The pin's aliased ceiling (91) counts this site.
    expect(src).toContain('fetch("/slack/interactions"');
    expect(src).toContain("platformApiClient");
  });

  it("slice 2: OptionsResearchPanel nlq call goes through the typed client", () => {
    const src = read(join("options", "OptionsResearchPanel.tsx"));
    expect(src).not.toContain('fetch("/api/nlq"');
    expect(src).toContain("platformApiClient");
  });

  it("slice 2: WorkflowRunsPanel runs calls go through the typed client (#8371 successor)", () => {
    const src = read("WorkflowRunsPanel.tsx");
    expect(src).not.toContain('apiFetch("/api/runs?kind=all&limit=100")');
    expect(src).not.toContain("apiFetch(`/api/runs/details?");
    expect(src).toContain("platformApiClient");
  });

  it("slice 2: replayReport goes through the typed client (outside the census)", () => {
    const src = read("replayReport.ts");
    expect(src).not.toContain('fetch("/api/reports/replay"');
    expect(src).toContain("platformApiClient");
  });

  it("slice 2: ProviderConnectivityDashboard etrade-status call goes through the typed client (outside the census)", () => {
    const src = read("ProviderConnectivityDashboard.tsx");
    expect(src).not.toContain('fetch("/api/v2/sec/etrade/oauth/status")');
    expect(src).toContain("platformApiClient");
  });
});

describe("typed-client migration #7390 — slice 3 privacy + commercial", () => {
  const read = (...segments: string[]) =>
    readFileSync(join(clientDir, ...segments), "utf8");

  it("slice 3: fully-migrated direct callers no longer use apiFetch", () => {
    for (const file of [
      "AccountAdminPanel.tsx",
      "AccountVersionMoveSection.tsx",
      "FreeAccessGrantSection.tsx",
      "FreeRunAllowanceSection.tsx",
      "ProductsSection.tsx",
      "SubscriptionGrantSection.tsx",
      "UnlimitedFreeGrantSection.tsx",
      "UsageBillingSection.tsx",
      "UserAdminPanel.tsx",
      "channelAdminApi.ts",
      "firstRunApi.ts",
      "profileApi.ts",
      "tenantAdminApi.ts",
    ]) {
      const src = read(file);
      expect(src).not.toContain("apiFetch(");
      expect(src).toContain("platformApiClient");
    }
  });

describe("typed-client migration #7390 — slice 4 agentsChat", () => {
  const read = (...segments: string[]) =>
    readFileSync(join(clientDir, ...segments), "utf8");

  it("slice 4: fully-migrated direct callers no longer use apiFetch", () => {
    for (const file of [
      join("search", "tabs", "SearchAgentTab.tsx"),
      join("search", "tabs", "KnowledgeTab.tsx"),
      join("search", "tabs", "AiSearchAgentTab.tsx"),
      "EnrichmentDashboard.tsx",
    ]) {
      const src = read(file);
      expect(src).not.toContain("apiFetch(");
      expect(src).toContain("platformApiClient");
    }
  });

  it("slice 3: Chat in-spec commercial calls go through the typed client (sub-paths + DELETEs stay: not in the v2 spec)", () => {
    const src = read("Chat.tsx");
    for (const call of [
      'fetch("/api/referrals")',
      'fetch("/api/ads")',
      'fetch("/api/categories")',
      'fetch("/api/external-ads")',
      'fetch("/api/revenue")',
    ]) {
      expect(src).not.toContain(call);
    }
    expect(src).not.toMatch(/fetch\("\/api\/referrals",\s*\{\s*method: "POST"/);
    expect(src).not.toMatch(/fetch\("\/api\/ads",\s*\{\s*method: "POST"/);
    expect(src).not.toMatch(/fetch\("\/api\/categories",\s*\{\s*method: "POST"/);
    expect(src).not.toMatch(/fetch\("\/api\/external-ads",\s*\{\s*method: "POST"/);
    // Not in the v2 spec: the click/impression sub-paths and the
    // ?id= DELETEs stay on apiFetch. The pin's aliased ceiling (80)
    // counts these 7 sites.
    expect(src).toContain('fetch("/api/ads/banner-config")');
    expect(src).toContain('fetch("/api/ads/click"');
    expect(src).toContain('fetch("/api/referrals/click"');
    expect(src).toContain('fetch("/api/external-ads/impression"');
    expect(src).toContain('fetch("/api/external-ads/click"');
    expect(src).toContain("fetch(`/api/referrals?id=");
    expect(src).toContain("fetch(`/api/categories?id=");
    expect(src).toContain("platformApiClient");
  });

  it("slice 3: GoalScreenPanel commercial pricing call goes through the typed client", () => {
    const src = read("GoalScreenPanel.tsx");
    expect(src).not.toContain('fetch(commercialPath("pricing")');
    expect(src).toContain("platformApiClient");
  });

  it("slice 3: literal global-fetch calls go through the typed client (outside the census)", () => {
    // commercialApi.ts getFeatures (/api/features) — the only literal
    // in-spec site in that file; the dynamic call<T> helper stays.
    const commercial = read("commercialApi.ts");
    expect(commercial).not.toContain('fetch("/api/features")');
    expect(commercial).toContain("platformApiClient");
    // AuditVaultPage /api/memory GET (its DELETE stays: not in spec).
    const audit = read("AuditVaultPage.tsx");
    expect(audit).not.toContain('fetch("/api/memory")');
    expect(audit).toContain("platformApiClient");
    // ProductCatalogPanel + ProductHub /api/products/catalog.
    for (const file of ["ProductCatalogPanel.tsx", "ProductHub.tsx"]) {
      const src = read(file);
      expect(src).not.toContain('fetch("/api/products/catalog")');
      expect(src).toContain("platformApiClient");
    }
  });

  it("slice 3: PaymentWorkflowAssurance status call goes through the typed client (pricing/prices + start/event/check-payment stay)", () => {
    const src = read("PaymentWorkflowAssurance.tsx");
    expect(src).not.toContain("liveCall(`/api/assurance/payment-workflow/status");
    expect(src).toContain("platformApiClient");
  });
});

// The five slice-4 tests below sit inside the slice-3 describe (not the
// slice-4 describe, which closes just above) — the slice-4 layout on main.
  it("slice 4: search tabs call the typed client for their routes", () => {
    expect(read(join("search", "tabs", "SearchAgentTab.tsx"))).toContain(
      'platformApiClient.POST("/api/search/agent"',
    );
    expect(read(join("search", "tabs", "KnowledgeTab.tsx"))).toContain(
      'platformApiClient.POST("/api/search/knowledge"',
    );
    expect(read(join("search", "tabs", "AiSearchAgentTab.tsx"))).toContain(
      'platformApiClient.POST("/api/search/ai-agent"',
    );
  });

  it("slice 4: EnrichmentDashboard calls the typed client for status + killswitch", () => {
    const src = read("EnrichmentDashboard.tsx");
    expect(src).toContain('platformApiClient.GET("/api/enrichment/status"');
    expect(src).toContain('platformApiClient.POST("/api/enrichment/killswitch"');
  });

  it("slice 4: AgentsPanel registry call goes through the typed client (outside the census)", () => {
    const src = read("AgentsPanel.tsx");
    expect(src).not.toContain('fetch("/api/agents/registry")');
    expect(src).toContain('platformApiClient.GET("/api/agents/registry"');
    expect(src).toContain("platformApiClient");
  });

  it("slice 4: no slice-4 caller stays on apiFetch for 202 polling", () => {
    // No slice-4 handler answers a 202 (grep over searchHub.ts,
    // enrichment.ts, mcpChatNlq.ts), so apiFetch's #3309 polling
    // never engages for any migrated caller — unlike slice 2's
    // ResearchRunsPanel runNow, which stays on apiFetch.
    for (const file of [
      join("search", "tabs", "SearchAgentTab.tsx"),
      join("search", "tabs", "KnowledgeTab.tsx"),
      join("search", "tabs", "AiSearchAgentTab.tsx"),
      "EnrichmentDashboard.tsx",
      "AgentsPanel.tsx",
    ]) {
      expect(read(file)).not.toContain("apiFetch(");
    }
  });

  it("slice 4: out-of-spec search callers stay on apiFetch (named, not silently left)", () => {
    // POST /api/search/mas is served by the search handler but not
    // declared in any v2 route file; the knowledge routes are not
    // agentsChat routes. Both stay until their routes land in the
    // spec — later slices.
    expect(read(join("search", "tabs", "SearchMasTab.tsx"))).toContain(
      'apiFetch("/api/search/mas"',
    );
    expect(read(join("search", "tabs", "CorpusTab.tsx"))).toContain(
      'apiFetch("/api/knowledge/corpus"',
    );
  });
});

describe("typed-client migration #7390 — slice 5 ops + trading", () => {
  const read = (...segments: string[]) =>
    readFileSync(join(clientDir, ...segments), "utf8");

  it("slice 5: fully-migrated direct callers no longer use apiFetch (otelConfig DELETE stays: not in spec)", () => {
    for (const file of [
      "otelArchiveApi.ts",
      "otelSloApi.ts",
      "voiceDeskClient.ts",
    ]) {
      const src = read(file);
      expect(src).not.toContain("apiFetch(");
      expect(src).toContain("platformApiClient");
    }
    // otelConfigApi: GET + POST go through the typed client; the
    // DELETE stays on apiFetch (its path is not declared — only
    // GET+POST /api/otel/v1/config are in the spec). Exactly one
    // apiFetch( call remains.
    const config = read("otelConfigApi.ts");
    expect(config).not.toContain('apiFetch("/api/otel/v1/config")');
    expect(config).not.toContain('apiFetch("/api/otel/v1/config",');
    expect(config.match(/apiFetch\(/g)?.length ?? 0).toBe(1);
    expect(config).toContain('method: "DELETE"');
    expect(config).toContain("platformApiClient");
  });

  it("slice 5: jobsApi listAllRuns goes through the typed client (wrapper ceiling 21 -> 20)", () => {
    const src = read("jobsApi.ts");
    expect(src).not.toMatch(/api<[^;]*\/api\/ledger\/runs/);
    expect(src).toContain("platformApiClient");
  });

  it("slice 5: Chat schema calls go through the typed client (click/impression + DELETEs stay: not in spec)", () => {
    const src = read("Chat.tsx");
    expect(src).not.toContain('fetch("/api/schema/tables")');
    expect(src).not.toContain('fetch("/api/schema/query"');
    expect(src).toContain("platformApiClient");
  });

  it("slice 5: TradeHub broker + omni calls go through the typed client (slack interactions stays: form-encoded)", () => {
    const src = read("TradeHub.tsx");
    for (const call of [
      'fetch("/api/trading/email/inbound"',
      'fetch("/api/trading/slack/test"',
      'fetch("/api/broker/orders")',
      'fetch("/api/broker/order/preview"',
      'fetch("/api/broker/order/execute"',
      'fetch(`/api/broker/connect/alpaca?environment=',
    ]) {
      expect(src).not.toContain(call);
    }
    expect(src).toContain('fetch("/slack/interactions"');
    expect(src).toContain("platformApiClient");
  });

  it("slice 5: TradingApprovalsQueue broker calls go through the typed client", () => {
    const src = read("TradingApprovalsQueue.tsx");
    expect(src).not.toContain('fetch("/api/broker/orders")');
    expect(src).not.toContain('fetch("/api/broker/order/execute"');
    expect(src).toContain("platformApiClient");
  });

  it("slice 5: EtapiConfigModal + StrategyDiscoveryPanel config calls go through the typed client", () => {
    const modal = read(join("options", "EtapiConfigModal.tsx"));
    expect(modal).not.toContain('fetch("/api/trading/options/config"');
    expect(modal).toContain("platformApiClient");
    const panel = read(join("options", "StrategyDiscoveryPanel.tsx"));
    expect(panel).not.toContain('fetch("/api/trading/options/config"');
    expect(panel).toContain("platformApiClient");
  });

  it("slice 5: ResearchReportActions omni calls go through the typed client (reports/email + reports/webhook stay: not in spec)", () => {
    const src = read("ResearchReportActions.tsx");
    expect(src).not.toContain('postJson("/api/trading/slack/test"');
    expect(src).not.toContain('postJson("/api/trading/voice/turn"');
    expect(src).toContain("platformApiClient");
  });

  it("slice 5: literal global-fetch calls go through the typed client (outside the census)", () => {
    const audit = read("AuditVaultPage.tsx");
    expect(audit).not.toContain('fetch("/api/schema/query"');
    expect(audit).toContain("platformApiClient");
    const brokerPanel = read("BrokerPanel.tsx");
    expect(brokerPanel).not.toContain('fetch("/api/broker/order/cancel"');
    expect(brokerPanel).toContain("platformApiClient");
    const scanner = read("ScannerPanel.tsx");
    expect(scanner).not.toContain('fetch("/api/trading/options/catalog")');
    expect(scanner).toContain("platformApiClient");
    const binding = read("accountBindingStore.ts");
    expect(binding).not.toContain('fetch("/api/broker/accounts")');
    expect(binding).toContain("platformApiClient");
    const autopilot = read("components/AutopilotControlCenter.tsx");
    expect(autopilot).not.toContain('fetch("/api/broker/orders")');
    expect(autopilot).toContain("platformApiClient");
    const platformCtx = read("platformContextStore.ts");
    expect(platformCtx).not.toContain('fetch("/api/platform/nav-availability")');
    expect(platformCtx).toContain("platformApiClient");
    const alpacaCard = read("AlpacaSignInCard.tsx");
    expect(alpacaCard).not.toContain('fetch("/api/broker/connect/alpaca"');
    expect(alpacaCard).not.toContain('fetch("/api/broker/disconnect/alpaca"');
    expect(alpacaCard).toContain("platformApiClient");
  });

  it("slice 5: helper-wrapped in-spec calls go through the typed client (helpers stay for out-of-spec legs)", () => {
    // #8602 resident home (SupraExp security folder).
    const apiKeys = read(
      "..",
      "supra",
      "supraexp",
      "hubs",
      "exphub",
      "security",
      "apiKeysApi.ts",
    );
    // fetchApiKeys GET + mintApiKey POST no longer go through the
    // send() helper; revokeApiKey DELETE stays on it (path not declared).
    expect(apiKeys).not.toMatch(/send<[^;]*"\/api\/v2\/sec\/api-keys"/);
    expect(apiKeys).toContain('`/api/v2/sec/api-keys/${encodeURIComponent(id)}`');
    expect(apiKeys).toContain("platformApiClient");
    const adminQueue = read("adminQueueApi.ts");
    expect(adminQueue).not.toContain('postJson("/api/maintenance/kv-wipe"');
    expect(adminQueue).toContain("platformApiClient");
    const account = read("accountApi.ts");
    expect(account).not.toContain('sendJson("/api/broker/order/cancel"');
    expect(account).toContain("platformApiClient");
  });
});
describe("typed-client migration #7390 — slice 6 schedules + runs", () => {
  const read = (...segments: string[]) =>
    readFileSync(join(clientDir, ...segments), "utf8");

  // Rebase onto slice 5: slice 5 moved listAllRuns (/api/ledger/runs)
  // from api<...> to the typed client, so only the research run
  // still uses api<T> here (its own test asserts the ledger read
  // is typed). Exactly 1 wrapper site remains.
  it("slice 6: jobsApi keeps exactly 1 api<T> wrapper site (research run only)", () => {
    const jobsApi = read("jobsApi.ts");
    const wrapperSites = jobsApi.split("\n").filter((line) => {
      if (/function\s+api</.test(line)) return false;
      // Same exclusions as the pin's countWrapperCalls: comment-leading
      // lines (//, *, /*) do not count — the apiTyped doc comment
      // names `api<T>` in prose.
      const trimmed = line.trimStart();
      if (
        trimmed.startsWith("//") ||
        trimmed.startsWith("*") ||
        trimmed.startsWith("/*")
      ) {
        return false;
      }
      return line.includes("api<");
    });
    expect(wrapperSites.length).toBe(1);
    expect(jobsApi).toContain('"/api/research/run"');
    expect(jobsApi).toContain("/api/ledger/runs");
    for (const path of [
      "/api/schedule/goals",
      "/api/v2/tik/api_tik_schedule_operation_list",
      "/api/v2/tik/api_tik_goal_builtin_list",
      "/api/schedule/systems",
      "/api/schedules",
      "/api/schedules/callbacks",
      "/api/v2/tik/api_tik_schedule_cancel",
      "/api/schedules/create",
      "/api/schedules/workflow-stages",
    ]) {
      expect(jobsApi).not.toMatch(new RegExp(`api<[^;]*${escapeRegExp(path)}`));
    }
    expect(jobsApi).toContain("platformApiClient");
  });

  it("slice 6: jobsApi decide calls branch on decision to literal approve/reject typed POSTs", () => {
    const jobsApi = read("jobsApi.ts");
    expect(jobsApi).toContain('platformApiClient.POST("/api/v2/tik/api_tik_approval_approve"');
    expect(jobsApi).toContain('platformApiClient.POST("/api/v2/tik/api_tik_approval_reject"');
    expect(jobsApi).toContain('platformApiClient.POST("/api/v2/tik/api_tik_approval_approve"');
    expect(jobsApi).toContain('platformApiClient.POST("/api/v2/tik/api_tik_approval_reject"');
    expect(jobsApi).not.toContain("approvals/${encodeURIComponent(id)}/${decision}");
  });

  it("slice 6: jobsApi bulk action uses bulk action door typed POST", () => {
    const jobsApi = read("jobsApi.ts");
    expect(jobsApi).toContain('platformApiClient.POST("/api/v2/tik/api_tik_schedule_bulk_action"');
    expect(jobsApi).toContain('platformApiClient.POST("/api/v2/tik/api_tik_schedule_bulk_action"');
    expect(jobsApi).toContain('platformApiClient.POST("/api/v2/tik/api_tik_schedule_bulk_action"');
    expect(jobsApi).not.toContain("`/api/schedules/${verb}`");
  });

  it("slice 6: jobsApi list/get schedules go through the typed client (aliased fetch sites gone)", () => {
    const jobsApi = read("jobsApi.ts");
    expect(jobsApi).toContain('platformApiClient.GET("/api/v2/tik/api_tik_schedule_list"');
    expect(jobsApi).toContain('platformApiClient.GET("/api/v2/tik/api_tik_schedule_get"');
    expect(jobsApi).not.toContain('fetch("/api/schedules"');
    expect(jobsApi).not.toContain("fetch(`/api/schedules/${encodeURIComponent(id)}`");
  });

  it("slice 6: WorkflowRunsPanel + adminQueueApi list calls go through the typed client (#8371 successor)", () => {
    const ledger = read("WorkflowRunsPanel.tsx");
    expect(ledger).not.toContain('apiFetch("/api/workflow-runs?limit=100")');
    expect(ledger).toContain("platformApiClient");
    const queue = read("adminQueueApi.ts");
    expect(queue).not.toContain('apiFetch("/api/schedules")');
    expect(queue).toContain("platformApiClient");
  });

  it("slice 6: adminQueueApi cancel-all + create go through the local postTyped helper (postJson stays for maintenance sites)", () => {
    const queue = read("adminQueueApi.ts");
    expect(queue).not.toContain('postJson("/api/v2/tik/api_tik_schedule_cancel-all"');
    expect(queue).not.toContain('postJson("/api/schedules/create"');
    expect(queue).toContain("postTyped");
    expect(queue).toContain("platformApiClient");
  });

  it("slice 6: EquityHub + StrategyDiscoveryPanel create calls go through the typed client", () => {
    const stockHub = read("EquityHub.tsx");
    expect(stockHub).not.toContain('fetch("/api/schedules/create"');
    expect(stockHub).toContain("platformApiClient");
    const discovery = read(join("options", "StrategyDiscoveryPanel.tsx"));
    expect(discovery).not.toContain('fetch("/api/schedules/create"');
    expect(discovery).toContain("platformApiClient");
  });

  it("slice 6: literal global-fetch calls go through the typed client (retry + replay stay: not in the spec)", () => {
    const viewer = read("AsyncJobResultViewer.tsx");
    expect(viewer).not.toContain("globalThis.fetch(`/api/jobs/${jobId}`)");
    expect(viewer).toContain("platformApiClient");
    const jobsPanel = read("AsyncJobsPanel.tsx");
    expect(jobsPanel).not.toContain('globalThis.fetch("/api/jobs?limit=30")');
    // The retry POST stays on globalThis.fetch: /api/jobs/{id}/retry
    // is not in the slice-6 spec.
    expect(jobsPanel).toContain("globalThis.fetch(`/api/jobs/${jobId}/retry`");
    expect(jobsPanel).toContain("platformApiClient");
    const catalog = read("WorkflowCatalogPanel.tsx");
    expect(catalog).not.toContain('fetch("/api/workflow-runs?limit=50"');
    expect(catalog).toContain("platformApiClient");
    const flow = read("WorkflowDefinitionFlow.tsx");
    expect(flow).not.toContain('fetch("/api/schedules/create"');
    expect(flow).toContain("platformApiClient");
    const runsPanel = read("WorkflowRunsPanel.tsx");
    expect(runsPanel).not.toContain("fetch(`/api/workflow-runs?");
    expect(runsPanel).toContain("platformApiClient");
  });

  it("slice 6: flags + controls POSTs go through the typed client (GETs stay on the injected fetchImpl seam)", () => {
    const flags = read("ScheduleChannelFlagsPanel.tsx");
    expect(flags).not.toContain('fetch("/api/schedules/flags",');
    expect(flags).toContain("fetchScheduleChannelFlags");
    expect(flags).toContain("platformApiClient");
    const controls = read("ScheduleControlsPanel.tsx");
    expect(controls).not.toContain('fetch("/api/schedules/controls",');
    expect(controls).toContain("fetchScheduleControls");
    expect(controls).toContain("platformApiClient");
  });
});


describe("typed-client migration #7390 — slice 7 iaaa", () => {
  const read = (...segments: string[]) =>
    readFileSync(join(clientDir, ...segments), "utf8");

  it("slice 7: fully-migrated direct callers no longer use apiFetch", () => {
    for (const file of [
      "iaaaAdminApi.ts",
      "bootstrapProposalsApi.ts",
      "loggedInUsersApi.ts",
      "pdpApi.ts",
      "pepApi.ts",
      "pipApi.ts",
      "policyProposalsApi.ts",
      "roleGrantsApi.ts",
      "serviceUserApi.ts",
      "../supra/supraexp/hubs/exphub/security/serviceTokensApi.ts", // #8602 resident home
      "idpProfileAdminApi.ts",
    ]) {
      const src = read(file);
      expect(src).not.toContain("apiFetch(");
      expect(src).toContain("platformApiClient");
    }
  });

  it("slice 7: iaaaAdminApi calls the typed client for its routes", () => {
    const src = read("iaaaAdminApi.ts");
    expect(src).toContain('platformApiClient.GET("/api/v2/sec/iaaa/overview"');
    expect(src).toContain('platformApiClient.GET("/api/v2/sec/iaaa/access-requests"');
    expect(src).toContain('platformApiClient.GET("/api/v2/sec/iaaa/memberships"');
    expect(src).toContain('platformApiClient.POST("/api/v2/sec/iaaa/membership/grant"');
    expect(src).toContain('platformApiClient.POST("/api/v2/sec/iaaa/membership/revoke"');
    expect(src).toContain('platformApiClient.POST("/api/v2/sec/iaaa/membership/edit"');
    expect(src).toContain('platformApiClient.POST("/api/v2/sec/iaaa/deactivate"');
    expect(src).toContain('platformApiClient.POST("/api/v2/sec/iaaa/offboard"');
    expect(src).toContain('platformApiClient.POST("/api/v2/sec/iaaa/access-request/decision"');
  });

  it("slice 7: proposal + grants + quota callers go through the typed client", () => {
    expect(read("bootstrapProposalsApi.ts")).toContain(
      'platformApiClient.GET("/api/v2/sec/iaaa/bootstrap-proposals"',
    );
    expect(read("bootstrapProposalsApi.ts")).toContain(
      'platformApiClient.POST("/api/v2/sec/iaaa/bootstrap-proposals/propose"',
    );
    expect(read("policyProposalsApi.ts")).toContain(
      'platformApiClient.GET("/api/v2/sec/iaaa/policy-proposals"',
    );
    expect(read("policyProposalsApi.ts")).toContain(
      'platformApiClient.POST("/api/v2/sec/iaaa/policy-proposals/propose"',
    );
    expect(read("roleGrantsApi.ts")).toContain(
      'platformApiClient.GET("/api/v2/sec/iaaa/role-grants"',
    );
    expect(read("roleGrantsApi.ts")).toContain(
      'platformApiClient.POST("/api/v2/sec/iaaa/role-grants/grant"',
    );
    expect(read("loggedInUsersApi.ts")).toContain(
      'platformApiClient.GET("/api/v2/sec/iaaa/logged-in-users"',
    );
    expect(read("loggedInUsersApi.ts")).toContain(
      'platformApiClient.GET("/api/v2/sec/iaaa/quota-usage"',
    );
    expect(read("loggedInUsersApi.ts")).toContain(
      'platformApiClient.POST("/api/v2/sec/iaaa/quota-usage/override"',
    );
  });

  it("slice 7: security + identity callers go through the typed client", () => {
    expect(read("pdpApi.ts")).toContain('platformApiClient.GET("/api/v2/sec/pdp"');
    expect(read("pepApi.ts")).toContain('platformApiClient.GET("/api/v2/sec/pep"');
    expect(read("pipApi.ts")).toContain('platformApiClient.GET("/api/v2/sec/pip"');
    // The config GET spans two lines (path on its own line), so the
    // pin checks the call and the path separately.
    expect(read("idpProfileAdminApi.ts")).toContain("platformApiClient.GET(");
    expect(read("idpProfileAdminApi.ts")).toContain(
      '"/api/v2/sec/iaaa/identity-profile/config"',
    );
    expect(read("idpProfileAdminApi.ts")).toContain(
      'platformApiClient.GET("/api/v2/sec/iaaa/identity/lookup"',
    );
  });

  it("slice 7: service-user + tokens callers go through the typed client", () => {
    expect(read("serviceUserApi.ts")).toContain(
      'platformApiClient.GET("/api/v2/sec/admin/service-user/status"',
    );
    expect(read("serviceUserApi.ts")).toContain(
      'platformApiClient.POST("/api/v2/sec/admin/service-user/etrade/start"',
    );
    expect(read("serviceUserApi.ts")).toContain(
      'platformApiClient.POST("/api/v2/sec/admin/service-user/etrade/verifier"',
    );
    expect(read("serviceUserApi.ts")).toContain(
      'platformApiClient.POST("/api/v2/sec/admin/service-user/etrade/revoke"',
    );
    expect(read("serviceUserApi.ts")).toContain(
      'platformApiClient.POST("/api/v2/sec/admin/service-user/provision"',
    );
    expect(
      read("..", "supra", "supraexp", "hubs", "exphub", "security", "serviceTokensApi.ts"),
    ).toContain(
      'platformApiClient.GET("/api/v2/sec/admin/service-user/tokens"',
    );
    expect(
      read("..", "supra", "supraexp", "hubs", "exphub", "security", "serviceTokensApi.ts"),
    ).toContain(
      'platformApiClient.POST("/api/v2/sec/admin/service-user/tokens"',
    );
    expect(
      read("..", "supra", "supraexp", "hubs", "exphub", "security", "serviceTokensApi.ts"),
    ).toContain(
      'platformApiClient.POST("/api/v2/sec/admin/service-user/tokens/rotate"',
    );
    expect(
      read("..", "supra", "supraexp", "hubs", "exphub", "security", "serviceTokensApi.ts"),
    ).toContain(
      'platformApiClient.POST("/api/v2/sec/admin/service-user/tokens/revoke"',
    );
  });

  it("slice 7: SecurityHubHome access-request goes through the typed client (outside the census)", () => {
    const src = read("SecurityHubHome.tsx");
    expect(src).not.toContain('globalThis.fetch("/api/v2/sec/iaaa/access-request"');
    // The POST spans two lines (path on its own line), so the pin
    // checks the call and the path separately.
    expect(src).toContain("platformApiClient.POST(");
    expect(src).toContain('"/api/v2/sec/iaaa/access-request"');
    expect(src).toContain("platformApiClient");
  });

  it("slice 7: no slice-7 caller stays on apiFetch for 202 polling", () => {
    // Three slice-7 handlers answer 202 with {ok, pending,
    // proposalId, approvers} and NO jobId/statusUrl, so apiFetch's
    // #3309 polling never engages for them — and openapi-fetch
    // returns any 2xx body as data, so the typed client surfaces
    // the pending receipt identically. The provision 202 is dead:
    // provisionServiceUser never answers 202 anywhere in its chain.
    for (const file of [
      "iaaaAdminApi.ts",
      "roleGrantsApi.ts",
      "serviceUserApi.ts",
    ]) {
      expect(read(file)).not.toContain("apiFetch(");
    }
  });
});

describe("typed-client migration #7390 — #7523 data providers (#7523)", () => {
  const read = (...segments: string[]) =>
    readFileSync(join(clientDir, ...segments), "utf8");

  it("#7523: the four bridged data-providers calls go through the typed client (send() stays for the unbridged routes)", () => {
    const src = read("dataProvidersApi.ts");
    // Exactly one apiFetch( call remains — the send() seam, used only
    // by the routes this change does NOT bridge (provider lifecycle
    // actions, per-job schedule, enrich / analyze / generate /
    // deliver actions, pipeline chains). The pin's direct ceiling
    // (100) counts this site.
    expect(src.match(/apiFetch\(/g)?.length ?? 0).toBe(1);
    expect(src).toContain('platformApiClient.POST("/api/data-providers/{id}/feed-run"');
    expect(src).toContain('platformApiClient.POST(');
    expect(src).toContain('"/api/data-providers/{id}/feed-jobs/{jobId}/{action}"');
    expect(src).toContain('platformApiClient.GET("/api/data-providers/{id}/feed-artifact"');
    expect(src).toContain('platformApiClient.GET("/api/data-providers"');
    expect(src).toContain("platformApiClient");
    // The unbridged routes still go through send().
    expect(src).toContain('send<FeedJobScheduleResult>');
    expect(src).toContain("/enrich-jobs/");
  });

  it("#7523: feedJobConfigApi is fully migrated (no apiFetch)", () => {
    const src = read("feedJobConfigApi.ts");
    expect(src).not.toContain("apiFetch(");
    expect(src).toContain('platformApiClient.GET("/api/data-providers/feed-jobs/config"');
    expect(src).toContain('platformApiClient.POST("/api/data-providers/feed-jobs/config"');
    expect(src).toContain("platformApiClient");
    expect(src).toContain("FeedJobConfigApiError");
  });

  it("#7523: the shared apiTyped contract carries the server's stable refusal code", () => {
    const src = read("jobsApi.ts");
    expect(src).toContain("export async function apiTyped");
    expect(src).toContain("err.code = ");
  });
});

// superseded-by: tests/thin_router_inventory.test.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * Issue #359-17 (FINAL slice of the #359 orchestrator breakup): the
 * thin-router inventory.
 *
 * Issue #2942 moved the dispatcher itself out of OrchestratorAgent into
 * src/supra/supravia/routeDispatch.ts (#7469 SupraVia home; thin wrapper left on the class);
 * the pinned delegation order, guards, prelude, terminus and full route
 * inventory below are unchanged - only the file the scan reads moved.
 *
 * After slices #359-01..16 extracted every domain block and this slice
 * extracted the last two inline blocks (schema introspection into
 * routes/schema.ts, Cloudflare Agentic Payments into
 * routes/agenticPayments.ts), OrchestratorAgent.routeRequest is a THIN
 * ordered dispatcher: a prelude (url/path, ensureTables, sessionKey, the
 * requestedEnv binding), a sequence of delegation calls to
 * src/server/routes/handlers/*.ts - each guarded by `if (response) return
 * response;` - and the Not-found fallthrough. NO path-matched handler
 * block remains inline.
 *
 * This test pins that end state:
 *  (a) the delegation sequence (24 calls, exact order) and its guards;
 *  (b) the absence of any inline path-matching condition in
 *      routeRequest;
 *  (c) the non-handler logic that legitimately stays inline (the
 *      dispatcher prelude and the 404 terminus, after the last
 *      delegation);
 *  (d) the FULL ordered route inventory: every path-matching condition
 *      in the whole router, reconstructed by walking routeRequest and
 *      expanding each delegation into its module's conditions in order -
 *      150 conditions, byte-for-byte the pre-breakup sequence (proven
 *      against the pre-slice tree by the same scripted scan during the
 *      slice; the two blocks this slice moved appear at positions
 *      14-15 (schema) and 44-47 (agentic payments), now attributed to
 *      their handlers).
 *
 * Post-#359 growth, recorded deliberately: issue #126 (PR-E) added
 * two route conditions — GET /etrade/options/discovery-runs (in
 * handleEtradeOptionsRoutes, after scans/diff) and POST
 * /schedules/trigger-discovery (in handleSchedulesRoutes, last) —
 * bringing the inventory to 152. New routes update this pin; the
 * pin's purpose (no UNINTENTIONAL route-surface change) is unchanged.
 * Issue #341 added one more — GET /api/reports/research/browse (in
 * handleReportsRoutes, after the trading/reports webhook handler and
 * before the reports list) — bringing the inventory to 156.
 * Issue #340 added GET /research/track-record (in
 * handleScreenerResearchRoutes, after /research/history) — 157.
 * Issue #273 added seven — POST /schedules/:id/pause, /resume and
 * /trigger plus PUT /schedules/:id (in handleSchedulesRoutes, after
 * the get-by-id block and before create) — bringing the inventory
 * to 164.
 * Issue #649 added one more — POST /reports/semantic-search (in
 * handleReportsRoutes, after the /api/reports list) — bringing the
 * inventory to 165; the pin update landed with #714 after the route
 * was found unpinned during #686 post-merge verification.
 * #714 also pinned five more routes that had landed unpinned:
 * /trading/setup-catalog and /learnings ×2 (handleEtradeBroker-
 * ActivityRoutes, after /etrade/lookup; #650, #706) and
 * /options/strategy-reviews + /options/strategy-reviews/decide
 * (handleEtradeOptionsRoutes, after /trading/options/config; #653)
 * — bringing the inventory to 170. Issue #705 added one more —
 * POST /reflection/run (handleEtradeBrokerActivityRoutes, last) —
 * 171, pinned by #714 as well. Issue #1057 (consolidation S5) added
 * one more — GET /runs (in handleReportsRoutes, after
 * /reports/research/browse and before the reports list) — bringing
 * the inventory to 172.
 * Issue #1162 (epic #1096 Phase 6) added three more — GET
 * /screening/activity and GET|POST /screening/controls (in
 * handleScreenerResearchRoutes, after /research/evaluate, last in
 * that handler) — bringing the pinned array to 192 entries.
 * Issue #1201 (consolidation C1) added two more — POST
 * /screening/goal-screen and POST /screening/backtest (in
 * handleScreenerResearchRoutes, after /screening/controls, last in
 * that handler) — bringing the pinned array to 197 entries.
 * Issue #1246 (consolidation C2) added six more — GET
 * /adaptation/candidates/approvals and GET
 * /adaptation/candidates/verdicts (in handleScreenerResearchRoutes,
 * after /adaptation/candidates/evaluations), and GET
 * /screening/goals, POST /screening/goals/decide, GET
 * /screening/reselection-proposals and GET /screening/outcomes (in
 * handleScreenerResearchRoutes, after /screening/controls, before
 * /screening/goal-screen) — bringing the pinned array to 203 entries.
 * Issue #1278 (#1173 R5) added one more — POST
 * /screener/report/regenerate (in handleScreenerResearchRoutes, after
 * /screener/report.pdf, before /screener/report.xlsx) — bringing the
 * pinned array to 204 entries.
 * Issue #1361 (consolidation C5) added two more — GET
 * /trading/options/comparison/outcomes and POST
 * /trading/options/comparison (in handleEtradeOptionsRoutes, after
 * /trading/options/compare, before /trading/options/recommend) —
 * bringing the pinned array to 206 entries.
 * Issue #1257 (challenger re-point) removes one — POST
 * /adaptation/candidates/approve/decide, retired with the #759
 * two-step — and adds three: GET /adaptation/promotions/active
 * (drain gate), POST /adaptation/promotions/promote, and POST
 * /adaptation/promotions/rollback — bringing the pinned array to
 * 208 entries.
 * Issue #1257 (retirement) removes three — POST
 * /adaptation/promotions/start, POST /adaptation/promotions/advance,
 * and GET /adaptation/promotions/active, deleted with
 * stagedPromotion once the active list drained to empty.
 * Issue #1326 added one more — GET /trading/reports/confirmations
 * (in handleReportsRoutes, after the pending list).
 * Issue #1169 (S1) added one more — POST /knowledge/corpus (in
 * handleKnowledgeCorpusRoutes, after the data-provider handler) —
 * bringing the pinned array to 216 entries and the delegation
 * sequence to 24 calls.
 * Issue #1169 (S2) added one more — GET /knowledge/file (in
 * handleKnowledgeCorpusRoutes, before POST /knowledge/corpus in
 * source order, flag-gated: returns null when
 * KNOWLEDGE_SERVING_ENABLED is off) — bringing the pinned array
 * to 217 entries; the delegation sequence is unchanged (same
 * handler, same position).
 * Issue #1169 (S4-4) added two more — GET /knowledge/integrity
 * (in handleKnowledgeCorpusRoutes, after GET /knowledge/file in
 * source order, audit read, NOT flag-gated) and POST
 * /knowledge/corpus-sync (in handleKnowledgeCorpusRoutes, after
 * POST /knowledge/corpus) — bringing the pinned array to 268
 * entries; the delegation sequence is unchanged (same handler,
 * same position).
 * Issue #1888 added six — GET /enrichment/status, GET
 * /enrichment/runs, POST /enrichment/run, POST
 * /enrichment/killswitch, GET /enrichment/calibration (in
 * handleEnrichmentRoutes, after the data-provider handler), plus
 * the canonical GET /market-data/bars alias (in
 * handleMarketDataQuoteResearchRoutes, before the retained legacy bars
 * path) — bringing the delegation sequence to 26 calls.
 *
 * Issue #1906 renamed the research routes to canonical /market-data/*
 * paths (handlers handleMarketDataQuoteResearchRoutes,
 * handleAlpacaMarketDataRoutes, handleMarketDataCompareScreenRoutes in
 * marketDataResearch.ts / alpaca.ts) with the deprecated /foss/*
 * aliases on the same branches — bringing the pinned array to 236
 * entries (225 + 11 alias entries); the delegation sequence is
 * unchanged at 26 calls.
 *
 * Issue #2059 added four — POST /api/assurance/payment-workflow/start,
 * POST /api/assurance/payment-workflow/event, GET
 * /api/assurance/payment-workflow/status, POST
 * /api/assurance/payment-workflow/check-payment (in
 * handlePaymentAssuranceLiveRoutes, between the payments and
 * agentic-payments handlers) — bringing the pinned array to 240
 * entries and the delegation sequence to 27 calls.
 *
 * Issue #2019 added two — POST /payments/agentic/ledger/record-cfpay
 * and GET /payments/agentic/ledger/cfpay (in
 * handleAgenticPaymentsRoutes, after the #896 record endpoint) —
 * bringing the pinned array to 242 entries; the delegation sequence
 * is unchanged (same handler, same position).
 *
 * Issue #2022 added one — GET /payments/agentic/ledger/cfpay-revenue
 * (in handleAgenticPaymentsRoutes, after the cfpay list endpoint) —
 * bringing the pinned array to 243 entries; the delegation sequence
 * is unchanged (same handler, same position).
 *
 * Issue #2022 added one — GET /ads/banner-config (in
 * handleReferralsAdsRoutes, before the /ads block) — bringing the
 * pinned array to 247 entries on the post-#2089 main; the
 * delegation sequence is unchanged (same handler, same position).
 *
 * Issues #2015/#2020/#2022 added seven — the commercial account,
 * credits, tenant-settings, submit, and submission-status
 * endpoints (in handleAgenticPaymentsRoutes, after the cfpay
 * revenue endpoint) — bringing the pinned array to 254 entries;
 * the delegation sequence is unchanged (same handler, same
 * position). The D1 rework dropped the three hop-only endpoints
 * (consume, redeem-credit, unredeemed-credit): with D1 shared
 * across instances, the adapter and submit route call the port
 * directly, so no hop-only endpoint needs to exist.
 *
 * Issue #2137 added three — the checkout UI support routes
 * (pricing, submission check-payment, goal-command, in
 * handleAgenticPaymentsRoutes, after the submission-status
 * endpoint) — bringing the pinned array to 257 entries; the
 * delegation sequence is unchanged (same handler, same position).
 *
 * Issues #2020/#2127 added seven — the subscription plans list,
 * create, and deactivate endpoints plus the subscription
 * checkout, purchase, cancel, and status endpoints (in
 * handleAgenticPaymentsRoutes, after the submission-status
 * endpoint) — bringing the pinned array to 263 entries; the
 * delegation sequence is unchanged (same handler, same
 * position).
 *
 * Issue #1169 (S4-2) added one — POST /search/mas (in
 * handleSearchHubRoutes, after /search/knowledge) — bringing the
 * pinned array to 264 entries; the delegation sequence is
 * unchanged (same handler, same position).
 *
 * Issue #3323 added one — POST /search/ai-agent (in
 * handleSearchHubRoutes, after /search/mas) — bringing the pinned
 * array to 386 entries; the delegation sequence is unchanged
 * (same handler, same position).
 * Rebuild of #2137 onto current main (superseding #2163)
 * re-applies the same three checkout UI routes (pricing,
 * submission check-payment, goal-command, in
 * handleAgenticPaymentsRoutes, after the subscription
 * endpoints) — bringing the pinned array to 267 entries; the
 * delegation sequence is unchanged. The rebuild also restores
 * the two search-hub entries and the search nav entry the old
 * branch had dropped at navOrder 23.
 *
 * Issue #1169 (S4-1) added one more — POST /trading/reports/index-backfill (in
 * handleReportsRoutes, after the trading/reports webhook handler and before
 * /reports/research/browse) — bringing the pinned array to 263 entries; the
 * delegation sequence is unchanged (same handler, same position).
 *
 * Issue #2185 added one — POST /payments/agentic/commercial/prices (in
 * handleAgenticPaymentsRoutes, after the pricing route) — bringing the
 * pinned array to 275 entries; the delegation sequence is unchanged
 * (same handler, same position).
 *
 * Issue #2208 adds seven — the referral balance and
 * record-earn endpoints plus the lifecycle preferences
 * (GET + POST), welcome, digest send, and unsubscribe
 * endpoints (in handleAgenticPaymentsRoutes, after the
 * auto-approve-limit block) — bringing the pinned array to
 * 282 entries; the delegation sequence is unchanged (same
 * handler, same position).
 *
 * Issue #2192 added one more — POST /payments/agentic/ledger/record-native (in
 * handleAgenticPaymentsRoutes, after the record-cfpay endpoint) — bringing the
 * pinned array to 283 entries; the delegation sequence is unchanged (same
 * handler, same position). The webhook native branch reuses the existing
 * /payments/webhook condition, so it adds no inventory entry. (Rebuild of
 * #2234 onto current main 3d90dfb2: main's baseline was already 282 via the
 * lifecycle slice, so the rebuild's count is 283, not the old PR's 276.)
 *
 * Issue #2204 added six — POST /payments/agentic/commercial/refunds,
 * POST /payments/agentic/commercial/refunds/approve, POST
 * /payments/agentic/commercial/refunds/execute, GET
 * /payments/agentic/commercial/refunds, GET
 * /payments/agentic/commercial/refund-policy, and POST
 * /payments/agentic/commercial/refund-policy (in
 * handleAgenticPaymentsRoutes, after the prices route) — bringing the
 * pinned array to 289 entries; the delegation sequence is unchanged
 * (same handler, same position). (Main-based rebuild superseding
 * #2298: main's EXPECTED_INVENTORY was measured at 283 entries on
 * current main, so the rebuild's count is 289, not the old PR's 291.)
 * Issue #2219 added one — GET /payments/agentic/commercial/identity (in
 * handleAgenticPaymentsRoutes, after the commercial account GET) —
 * bringing the pinned array to 294 entries; the delegation sequence
 * is unchanged (same handler, same position).
 *
 * Issue #2457 added five — GET /admin/tenants and POST
 * /admin/tenants/:tenantId/queues/resolve, /dump, /cancel-all,
 * /clear-table (in handleAdminTenantQueueRoutes, after serviceUser,
 * before schedules) — bringing the pinned array to 299 entries and
 * the delegation sequence to 32 calls.
 *
 * Issue #2481 added one — GET/POST /tenant/settings/auto-refresh
 * (in handleReportsRoutes, after the report-dispatch-hitl handler
 * and before /trading/reports/confirm) — bringing the pinned
 * array to 301 entries; the delegation sequence is unchanged
 * (same handler, same position).
 *
 * Issue #2964 added two — GET /schedules/runs and GET
 * /schedules/callbacks (in handleSchedulesRoutes, before
 * get-by-id, so the runs routes are never swallowed by it).
 *
 * Issue #2656 (Phase 2.1) added four — POST
 * /payments/agentic/commercial/subscription/billing-checkout,
 * POST /payments/agentic/commercial/subscription/billing-purchase,
 * POST /payments/agentic/commercial/billing/webhook, and
 * GET/POST /payments/agentic/commercial/billing-policy (a single
 * combined branch, so one inventory entry) — in
 * handleAgenticPaymentsRoutes, after the subscription purchase
 * route and before the cancel route — bringing the pinned array
 * to 323 entries; the delegation sequence is unchanged (same
 * handler, same position).
 * Issue #2739 added one — GET /payments/agentic/commercial/prices
 * (in handleAgenticPaymentsRoutes, immediately before the POST
 * prices route, so the two prices entries sit adjacent) — bringing
 * the pinned array to 336 entries (measured); the delegation sequence is
 * unchanged (same handler, same position).
 * Issue #2598 added eleven — the live-chain options paths, gated a
 * second time in handleOptionsProviderGateRoutes (undefined, undefined, ahead of the
 * channel read, immediately before
 * the options delegation, so the gate's entries precede the options
 * entries): chains, expire-dates, strategy, recommend, llm-ideas,
 * compare, comparison, strategies, best-trade, screen, unified —
 * bringing the pinned array to 334 entries and the delegation
 * sequence to 37 calls (gate + migration delegations included).
 * The gate adds no new route surface: every gated path was already
 * an options route; the gate only refuses it for non-chain providers.
 *
 * Issue #2657 (Phase 2.2) added one — POST
 * /payments/agentic/commercial/referral/attribute — in
 * handleAgenticPaymentsRoutes, after the referral record-earn
 * route — bringing the pinned array to 324 entries (measured);
 * the delegation sequence is unchanged (same handler, same position).
 * Issue #2680 added three — GET /payments/agentic/commercial/operators
 * and POST .../operators/add and .../operators/remove (in
 * handleAgenticPaymentsRoutes, after the prices route) — bringing the
 * pinned array to 339 entries (measured); the delegation sequence is
 * unchanged (same handler, same position).
 * Phase 5 Slice 1 (#2000) added two — GET /api/ops/dlq/records and
 * POST /api/ops/dlq/replay (in handleDlqRoutes, after the meter
 * delegation) — bringing the pinned array to 341 entries; the
 * delegation sequence gains handleDlqRoutes after handleMeterRoutes.
 * Issue #1257 (live-check route) added one — GET
 * /adaptation/promotions/active-check (in handleScreenerResearchRoutes,
 * immediately before GET /adaptation/promotions) — bringing the pinned
 * array to 408 entries (measured); the delegation sequence is unchanged (same
 * handler, same position).
 * Issue #2667 (Phase 2.12) added one — GET
 * /payments/agentic/commercial/usage-billing — in
 * handleAgenticPaymentsRoutes, after the commercial identity GET —
 * bringing the pinned array to 409 entries (measured); the delegation
 * sequence is unchanged (same handler, same position).
 * Issue #2781 (Monetization Phase 2.15) added six — GET/POST
 * /payments/agentic/commercial/bundles, POST /bundles/approve, POST
 * /bundles/deactivate, POST
 * /payments/agentic/commercial/subscription/bundle-checkout, and POST
 * /payments/agentic/commercial/subscription/bundle-purchase (in
 * handleAgenticPaymentsRoutes, after the plans routes) — bringing the
 * pinned inventory to 477 entries (measured: 471 on main + 6); the
 * delegation
 * sequence is unchanged (same handler, same position).
 *
 * LANDMARK RULE (#405): all position assertions anchor to DELEGATION
 * CALLS - the only landmarks a thin router has.
 *
 * Issue #2220 added two — GET /api/admin/platform-users/me and GET
 * /api/admin/platform-users/lookup (in handlePlatformUsersRoutes,
 * delegated immediately after the agentic-payments delegation, before
 * premium) — bringing the delegation sequence to 38 calls and the
 * pinned inventory to 354 entries (measured: 352 + 2).
 * Issue #2222 added three — GET /platform/accounts/self, POST
 * /platform/accounts/setup, and GET /platform/accounts/lookup (in
 * handlePlatformAccountRoutes, delegated immediately after the
 * platform-users delegation, before premium) — bringing the
 * delegation sequence to 40 calls and the pinned inventory to
 * 357 entries (measured: 354 + 3).
 *
 * Issue #3153 added three — POST /api/v2/sec/iaaa/delegations/create,
 * POST /api/v2/sec/iaaa/delegations/revoke, GET /api/v2/sec/iaaa/delegations
 * (in handleDelegationRoutes, after the service-user handler) —
 * bringing the delegation sequence to 42 calls and the pinned
 * inventory to 362 entries (measured).
 *
 * Issue #3089 added three — POST /broker/order/preview, POST
 * /broker/order/execute, and GET /broker/orders (in
 * handleBrokerOrderRoutes, delegated immediately after the
 * E*TRADE block, before trading-integrations) — bringing the
 * delegation sequence to 43 calls and the pinned inventory to
 * 365 entries (measured: 362 + 3).
 *
 * Issue #3256 added two — GET/POST /platform/onboarding/state (in
 * handlePlatformAccountRoutes, after the lookup condition in
 * source order) — bringing the pinned inventory to 367 entries
 * (measured: 365 + 2); the delegation sequence is unchanged (same
 * handler, same position).
 *
 * Issue #3422 added two — GET /stock-copilot/status and POST
 * /stock-copilot/control (in handleStockCopilotRoutes, delegated
 * last, after the schedules handler, before the Not-found
 * fallthrough) — bringing the pinned inventory to 369 entries
 * (measured: 367 + 2) and the delegation sequence to 51 calls.
 *
 * Issue #3261 added two — GET/POST /platform/accounts/profile (in
 * handlePlatformAccountRoutes, after the onboarding-state conditions
 * in source order) — bringing the pinned inventory to 403 entries
 * (measured: 401 + 2); the delegation sequence is unchanged (same
 * handler, same position).
 *
 * Issue #3527 (S4) added one more — POST
 * /trading/reports/index-backfill-sweep (in handleReportsRoutes,
 * after the index-backfill page route) — bringing the pinned
 * inventory to 404 entries; the delegation sequence is unchanged
 * (same handler, same position).
 *
 * Issue #3773 added one — GET /copilot-channels (in the new
 * handleCopilotChannelsRoutes, delegated last, after the Stock
 * Copilot routes) — bringing the pinned inventory to 413 entries
 * and the delegation sequence to 52 calls. The #3773 model-backend
 * follow-up added two more in the same handler — POST
 * /copilot-channels/voice/stt and /copilot-channels/voice/tts —
 * bringing the pinned inventory to 415 entries; the delegation
 * sequence is unchanged (same handler, same position).
 *
 * Issue #3796 added three more in the same handler — GET
 * /voice/backend and POST /voice/stt and /voice/tts (the
 * surface-parameterized voice routes) — bringing the pinned
 * inventory to 418 entries; the delegation sequence is unchanged
 * (same handler, same position).
 *
 * Issue #3741 added two more in the same handler — GET and POST
 * /copilot-channels/config (the one resolver's config read +
 * write door; the pin format does not capture the method, so
 * the path appears twice, in declaration order) — bringing the pinned inventory to 420 entries;
 * the delegation sequence is unchanged (same handler, same
 * position).
 *
 * Issue #3289 (slice 1) added four — POST
 * /payments/agentic/commercial/subscriptions/:subscriptionId/move
 * and POST /payments/agentic/commercial/accounts/:userId/segment
 * (in handleAgenticPaymentsRoutes, after the prices route, before
 * the operators routes). Each path-param route contributes two
 * inventory entries (an includes literal for the prefix and an
 * endsWith literal for the suffix, in source order) — bringing
 * the pinned inventory to 424 entries; the delegation sequence
 * is unchanged (same handler, same position).
 *
 * Issue #3289 (slice 2) added eighteen — GET/POST
 * /payments/agentic/commercial/products, GET/POST
 * /payments/agentic/commercial/products/:productId/versions,
 * POST .../versions/:versionId/approve, POST
 * .../versions/:versionId/deactivate, GET/POST
 * /payments/agentic/commercial/catalogue/versions, POST
 * /payments/agentic/commercial/products/:productId/bulk-move,
 * and GET .../bulk-moves + GET .../bulk-moves/:bulkMoveId (in
 * handleAgenticPaymentsRoutes, after the set-segment route,
 * before the operators routes). Each path-param route
 * contributes two inventory entries (an includes literal for
 * the prefix and an endsWith/includes literal for the suffix,
 * in source order) — bringing the pinned inventory to 447
 * entries (429 measured on main before this slice); the
 * delegation sequence is unchanged (same handler, same
 * position).
 * Issue #3121 #3310 added one more — POST
 * /api/schedules/workflow-stages (in handleSchedulesRoutes,
 * immediately before the generic create route) — bringing the
 * pinned inventory to 448 entries.
 *
 * Issue #3246 (slice 1) added five — POST
 * /payments/agentic/commercial/offer, GET
 * /payments/agentic/commercial/offer/compare, POST
 * /payments/agentic/commercial/offer/dismiss, and POST
 * /payments/agentic/commercial/products/:productId/rank (in
 * handleAgenticPaymentsRoutes, after the products routes,
 * before the versions routes). The path-param rank route
 * contributes two inventory entries (an includes literal for
 * the prefix and an endsWith literal for the suffix, in
 * source order) — bringing the pinned inventory to 456
 * entries (451 measured on main before this slice); the
 * delegation sequence is unchanged (same handler, same
 * position).
 *
 * Issue #3246 (slice 3) added two — POST
 * /payments/agentic/commercial/runs-packs/checkout and POST
 * /payments/agentic/commercial/runs-packs/confirm (in
 * handleAgenticPaymentsRoutes, after the top-up routes, before
 * the subscription-grant route, in source order) — bringing the
 * pinned inventory to 458 entries (456 measured on the slice-1
 * head); the delegation sequence is unchanged (same handler,
 * same position).
 *
 * Issue #3247 (slice 1) added three — POST
 * /payments/agentic/commercial/free-access/grant, POST
 * /payments/agentic/commercial/free-access/revoke, and GET
 * /payments/agentic/commercial/free-access (in
 * handleAgenticPaymentsRoutes, after the referral routes,
 * before the lifecycle routes, in source order) — bringing the
 * pinned inventory to 461 entries (458 measured on main
 * before this slice); the delegation sequence is unchanged
 * (same handler, same position).
 *
 * Issue #3307 (slice 1) added ten — GET/POST
 * /payments/agentic/commercial/referral-code-rules, POST
 * /payments/agentic/commercial/referral-codes/issue, GET
 * /payments/agentic/commercial/referral-codes, POST
 * /payments/agentic/commercial/referral-codes/revoke, POST
 * /payments/agentic/commercial/referral-codes/redeem, GET/POST
 * /payments/agentic/commercial/referral-codes/mine, POST
 * /payments/agentic/commercial/referral-codes/mine/revoke, and
 * GET /payments/agentic/commercial/referral-codes/balance (in
 * handleAgenticPaymentsRoutes, after the runs-pack routes,
 * before the subscription-grant route, in source order) —
 * bringing the pinned inventory to 471 entries (461 measured on
 * main before this slice); the delegation sequence is unchanged
 * (same handler, same position).
 *
 * Issue #2846 changed no route surface, but it changed how the
 * commercial conditions are WRITTEN: the ~80 commercial literals
 * in handleAgenticPaymentsRoutes became catalog references
 * (COMMERCIAL_ROUTE_SUFFIXES.<id>, `${COMMERCIAL_BARE_BASE}...`,
 * `${commercialBarePath("<id>")}...`). The enumeration resolves
 * those references to their literal values by parsing
 * src/data/commercialUrlCatalog.ts as source text (see the
 * catalog-resolution rule above conditionsIn), so the pinned
 * inventory stays 471 entries and no coverage is lost.
 *
 * Issue #4383 added two — POST /maintenance/recreate-schema (in
 * handleMaintenanceRoutes, before /maintenance/clear-table in
 * source order) and POST /data-lifecycle/recreate (in
 * handleDataLifecycleRoutes, after /data-lifecycle/tenant-bootstrap
 * in source order) — bringing the pinned inventory to 479 entries
 * (477 measured on the slice base); the delegation sequence is
 * unchanged (same handlers, same positions).
 *
 * Issue #4988 added five — POST /admin/service-user/etrade/start,
 * /verifier and /revoke (in handleServiceUserRoutes, after the
 * service-tokens routes and before provision, in source order).
 * The guard matches all three paths and the dispatch matches start
 * and verifier individually, so the three routes contribute five
 * inventory entries — bringing the pinned inventory to 485 entries
 * (480 measured on the slice base); the delegation sequence is
 * unchanged (same handler, same position).
 *
 * Issue #2437 added one — GET /api/audit/chain-verification (in
 * handleAuditRoutes, before the /audit detail branch in source
 * order) — bringing the pinned inventory to 487 entries.
 * Correction (CI run 44069015909): the first #2437 commit wrongly
 * deleted the #4672 exercise entry from this pin while removing no
 * such route from source, so CI read 487 against a pinned 486.
 * The entry is restored here; the route still exists in source.
 *
 * Issue #4260 added four — GET /schedules/flags and POST
 * /schedules/flags (in handleSchedulesRoutes, after the approvals
 * read, before the approvals decide match; bare + /api forms) —
 * bringing the pinned inventory to 494 entries (490 measured on
 * the slice base); the delegation sequence is unchanged (same
 * handler, same position).
 *
 * Issue #5572 removed one — POST
 * /payments/agentic/ledger/record-native (in
 * handleAgenticPaymentsRoutes, after the record-cfpay endpoint)
 * — zero production HTTP callers on a re-verified grep; the
 * workflow calls the native port directly. Bringing the pinned
 * inventory to 494 entries (495 measured on the slice base);
 * the delegation sequence is unchanged (same handler, same
 * position).
 *
 * Issue #5175 slice 5 added one — GET /api/ids/resolve (in
 * handleIdResolveRoutes, after the audit handler in the
 * delegation sequence) — bringing the pinned inventory to 495
 * entries.
 *
 * Issue #5878 added three — POST /schedules/pause, /resume and
 * /trigger (in handleSchedulesRoutes, immediately before the
 * single-row pause/resume/trigger branches they must precede) —
 * bringing the pinned inventory to 498 entries.
 *
 * Issue #4782 added two — GET/POST /trading/settings/pipeline-policy
 * (in handleReportsRoutes, after the report-dispatch-hitl handler,
 * before /tenant/settings/auto-refresh) — bringing the pinned
 * inventory to 500 entries (498 on current main); the
 * delegation sequence is unchanged (same handler, same position).
 * Issue #6914 removed those two — the route moved to the Worker
 * (src/server/routes/pipelinePolicyWorkerApi.ts) because the DO
 * handler was unreachable under zero-API-in-DO routing.
 *
 * Issue #6482 added four — GET /schedules/controls and POST
 * /schedules/controls (in handleSchedulesRoutes, after the flags
 * read, before the cancel-all branch; bare + /api forms) —
 * bringing the pinned inventory to 510 entries (506 in this file
 * before the change); the delegation sequence is unchanged (same
 * handler, same position).
 *
 * Issue #6604 added two — GET/POST /api/catalog/entries (in
 * handleCatalogRoutes, after handleStockCopilotRoutes, before
 * handleCopilotChannelsRoutes; list and create share the path
 * condition) — bringing the pinned inventory to 511 entries and the
 * delegation sequence to 56 calls. The pinned conditions are the
 * DO-facing stripped paths ("/catalog/entries" — the Worker
 * strips "/api" before forwarding); the public paths stay
 * "/api/catalog/entries".
 *
 * The P0 amendment added one more — GET /api/catalog/definitions
 * (in handleCatalogRoutes, after the entries conditions) — bringing
 * the pinned inventory to 512 entries. The PUT update route reuses
 * the entry regex, which the scan does not count as a condition.
 *
 * Issue #6799 added one — GET/POST /data-providers/feed-jobs/config
 * (in handleDataProviderRoutes, after the bare list conditions;
 * GET and POST share the path condition, so the scan counts one) —
 * bringing the pinned inventory to 511 entries.
 *
 * Issue #7827 item 6 (#7953) replaced the sequential delegation
 * calls inside routeRequest with the ONE SupraVia dispatch table,
 * SUPRAVIA_DISPATCH_TABLE in the same routeDispatch.ts: one entry
 * per handler in the exact pinned order below, each entry's run()
 * carrying that handler's bespoke context construction, invoking
 * exactly its own handler once, and returning its response or
 * null. routeRequest itself is now prelude + the
 * `for (const entry of SUPRAVIA_DISPATCH_TABLE)` first-non-null
 * loop + the 404 terminus. This pin follows the table without
 * weakening: the delegation sequence is read from the table's
 * `handler:` fields (exact order), every entry's invocation and
 * identity argument are pinned as before, no inline path-matching
 * condition may appear in the table or routeRequest, and the full
 * inventory expands the handlers in table order.
 * EXPECTED_DELEGATIONS and EXPECTED_INVENTORY are unchanged by
 * this move, so no route-surface change is absorbed. requestedEnv
 * moved from an inline dispatcher binding to the memoised lazy
 * ctx.requestedEnv() resolver, resolved once at its historical
 * first-consumer position (handleTradingIntegrationsRoutes, then
 * handleEtradeOptionsRoutes and handleWatchlistsRoutes).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const src = (rel: string) => readFileSync(`src/${rel}`, "utf8");

const HANDLER_FILE: Record<string, string> = {
  "handleReportsRoutes": "reports.ts",
  // #7838: screener presets/screen/reports serve through the
  // SupraRes service delegations in legacyScreenerDispatch.ts.
  "handleScreenerPresetServiceRoutes": "supra/suprares/doors/legacyScreenerDispatch.ts",
  "handleMarketDataScreenServiceRoutes": "supra/suprares/doors/legacyScreenerDispatch.ts",
  "handleScreenerReportServiceRoutes": "supra/suprares/doors/legacyScreenerDispatch.ts",
  "handleMcpChatNlqRoutes": "mcpChatNlq.ts",
  "handleSchemaRoutes": "schema.ts",
  "handleAdsRevenueReferralsRoutes": "adsRevenueReferrals.ts",
  "handleReferralsAdsRoutes": "adsRevenueReferrals.ts",
  "handleAuditRoutes": "audit.ts",
  "handleIdResolveRoutes": "idResolve.ts",
  "handleMeterRoutes": "meter.ts",
  "handleDlqRoutes": "dlq.ts",
  "handleDataProviderRoutes": "dataProviders.ts",
  "handleEnrichmentRoutes": "enrichment.ts",
  "handleWorkflowRunsRoutes": "workflowRuns.ts",
  "handleKnowledgeCorpusRoutes": "knowledgeCorpus.ts",
  "handleSearchHubRoutes": "searchHub.ts",
  "handleAutopilotRoutes": "autopilot.ts",
  "handleMemoryResetRoutes": "memoryReset.ts",
  "handlePaymentsRoutes": "payments.ts",
  "handlePaymentAssuranceLiveRoutes": "paymentAssuranceLive.ts",
  "handleAgenticPaymentsRoutes": "agenticPayments.ts",
  "handlePlatformUsersRoutes": "supra/suprasec/doors/platformUsers.ts",
  "handlePlatformAccountRoutes": "platformAccounts.ts",
  "handlePremiumRoutes": "premium.ts",
  "handleEtradeBrokerRoutes": "etradeBroker.ts",
  "handleBrokerOrderRoutes": "brokerOrders.ts",
  "handleBrokerOptionsRoutes": "brokerOptions.ts",
  "handleBrokerReadsRoutes": "brokerReads.ts",
  "handleBrokerRiskRoutes": "brokerRisk.ts",
  "handleBrokerScreenRoutes": "brokerScreen.ts",
  // Issue #3351: Alpaca sign-in (verify, store, disconnect).
  "handleBrokerConnectRoutes": "brokerConnect.ts",
  // Issue #5113: account binding GET/PUT/DELETE.
  "handleAccountBindingRoutes": "accountBindings.ts",
  "handleBrokerGateRoutes": "brokerGate.ts",
  "handleEtradeBrokerActivityRoutes": "etradeBroker.ts",
  "handleTradingIntegrationsRoutes": "tradingIntegrations.ts",
  "handleOptionsProviderGateRoutes": "optionsProviderGate.ts",
  "handleEtradeOptionsRoutes": "etradeOptions.ts",
  "handleWatchlistsRoutes": "watchlists.ts",
  "handleAlpacaTradingRoutes": "alpaca.ts",
  "handleAlpacaMarketDataRoutes": "alpaca.ts",
  "handleMarketDataQuoteResearchRoutes": "marketDataResearch.ts",
  "handleMarketDataCompareScreenRoutes": "marketDataResearch.ts",
  "handleScreenerResearchRoutes": "screenerResearch.ts",
  // Issue 6273: Opportunity Hunt on-demand run.
  "handleOpportunityHuntRoutes": "opportunityHunt.ts",
  "handleMaintenanceRoutes": "maintenance.ts",
  "handleServiceUserRoutes": "supra/suprasec/doors/serviceUser.ts",
  "handleDelegationRoutes": "supra/suprasec/doors/delegations.ts",
  "handleAdminTenantQueueRoutes": "adminTenantQueues.ts",
  "handlePlatformTenantRoutes": "platformTenants.ts",
  "handlePlatformChannelRoutes": "platformChannels.ts",
  "handleKvWipeRoutes": "kvWipe.ts",
  "handleDataLifecycleRoutes": "dataLifecycle.ts",
  "handleOrchestratorMigrationRoutes": "orchestratorMigration.ts",
  "handleSchedulesRoutes": "schedules.ts",
  // Issue #3422: Stock Copilot status + pause/resume control.
  "handleStockCopilotRoutes": "stockCopilot.ts",
  // Issue #3773: the chat surface's per-registration channel read.
  "handleCopilotChannelsRoutes": "copilotChannels.ts"
};

const EXPECTED_DELEGATIONS = [
  "handleReportsRoutes",
  "handleScreenerPresetServiceRoutes",
  "handleMcpChatNlqRoutes",
  "handleSchemaRoutes",
  "handleAdsRevenueReferralsRoutes",
  "handleAuditRoutes",
  "handleIdResolveRoutes",
  "handleMeterRoutes",
  "handleDlqRoutes",
  "handleDataProviderRoutes",
  "handleEnrichmentRoutes",
  "handleWorkflowRunsRoutes",
  "handleKnowledgeCorpusRoutes",
  "handleSearchHubRoutes",
  "handleAutopilotRoutes",
  "handleMemoryResetRoutes",
  "handleReferralsAdsRoutes",
  "handlePaymentsRoutes",
  "handlePaymentAssuranceLiveRoutes",
  "handleAgenticPaymentsRoutes",
  "handlePlatformUsersRoutes",
  "handlePlatformTenantRoutes",
  "handlePlatformAccountRoutes",
  "handlePlatformChannelRoutes",
  "handlePremiumRoutes",
  "handleBrokerOptionsRoutes",
  "handleBrokerReadsRoutes",
  "handleBrokerRiskRoutes",
  "handleBrokerScreenRoutes",
  "handleBrokerConnectRoutes",
  "handleAccountBindingRoutes",
  "handleBrokerGateRoutes",
  "handleEtradeBrokerRoutes",
  "handleBrokerOrderRoutes",
  "handleTradingIntegrationsRoutes",
  "handleEtradeBrokerActivityRoutes",
  "handleOptionsProviderGateRoutes",
  "handleEtradeOptionsRoutes",
  "handleWatchlistsRoutes",
  "handleAlpacaTradingRoutes",
  "handleMarketDataQuoteResearchRoutes",
  "handleAlpacaMarketDataRoutes",
  "handleMarketDataCompareScreenRoutes",
  "handleMarketDataScreenServiceRoutes",
  "handleScreenerReportServiceRoutes",
  "handleScreenerResearchRoutes",
  "handleOpportunityHuntRoutes",
  "handleMaintenanceRoutes",
  "handleServiceUserRoutes",
  "handleDelegationRoutes",
  "handleAdminTenantQueueRoutes",
  "handleKvWipeRoutes",
  "handleDataLifecycleRoutes",
  "handleOrchestratorMigrationRoutes",
  "handleSchedulesRoutes",
  "handleStockCopilotRoutes",
  "handleCopilotChannelsRoutes"
];

const EXPECTED_INVENTORY = [
  "handleReportsRoutes :: endsWith(\"/trading/reports/pending\")",
  "handleReportsRoutes :: endsWith(\"/trading/reports/confirmations\")",
  "handleReportsRoutes :: endsWith(\"/trading/settings/report-dispatch-hitl\")",
  "handleReportsRoutes :: endsWith(\"/trading/settings/report-dispatch-hitl\")",
  "handleReportsRoutes :: endsWith(\"/tenant/settings/auto-refresh\")",
  "handleReportsRoutes :: endsWith(\"/tenant/settings/providers\")",
  "handleReportsRoutes :: endsWith(\"/trading/reports/confirm\")",
  "handleReportsRoutes :: endsWith(\"/trading/reports/email\")",
  "handleReportsRoutes :: endsWith(\"/trading/reports/webhook\")",
  "handleReportsRoutes :: endsWith(\"/trading/reports/index-backfill\")",
  "handleReportsRoutes :: endsWith(\"/trading/reports/index-backfill-sweep\")",
  "handleReportsRoutes :: endsWith(\"/reports/research/browse\")",
  // Issue #2534: GET /api/runs/details (in handleReportsRoutes,
  // before /runs so the details path is not swallowed by /runs).
  "handleReportsRoutes :: endsWith(\"/runs/details\")",
  "handleReportsRoutes :: endsWith(\"/runs/replay\")",
  "handleReportsRoutes :: endsWith(\"/recommendation-snapshots\")",
  "handleReportsRoutes :: endsWith(\"/recommendation-snapshots/construct\")",
  "handleReportsRoutes :: endsWith(\"/runs\")",
  "handleReportsRoutes :: endsWith(\"/reports\")",
  "handleReportsRoutes :: === \"/reports\"",
  "handleReportsRoutes :: === \"/api/reports\"",
  // Issue #2863: POST /reports/replay (in handleReportsRoutes,
  // before /reports/semantic-search, as in reports.ts).
  "handleReportsRoutes :: endsWith(\"/reports/replay\")",
  "handleReportsRoutes :: endsWith(\"/reports/semantic-search\")",
  "handleMcpChatNlqRoutes :: endsWith(\"/mcp\")",
  "handleMcpChatNlqRoutes :: === \"/chat\"",
  "handleMcpChatNlqRoutes :: === \"/api/chat\"",
  "handleMcpChatNlqRoutes :: endsWith(\"/nlq\")",
  "handleSchemaRoutes :: endsWith(\"/schema/tables\")",
  "handleSchemaRoutes :: endsWith(\"/schema/query\")",
  "handleAdsRevenueReferralsRoutes :: endsWith(\"/categories\")",
  "handleAdsRevenueReferralsRoutes :: endsWith(\"/revenue\")",
  "handleAdsRevenueReferralsRoutes :: endsWith(\"/external-ads\")",
  "handleAdsRevenueReferralsRoutes :: endsWith(\"/external-ads/impression\")",
  "handleAdsRevenueReferralsRoutes :: endsWith(\"/external-ads/click\")",
  "handleAuditRoutes :: endsWith(\"/audit/chain-verification\")",
  "handleAuditRoutes :: endsWith(\"/audit\")",
  "handleAuditRoutes :: endsWith(\"/audit\")",
  "handleAuditRoutes :: endsWith(\"/audit/event\")",
  "handleIdResolveRoutes :: endsWith(\"/ids/resolve\")",
  "handleMeterRoutes :: endsWith(\"/meter/event\")",
  "handleDlqRoutes :: endsWith(\"/ops/dlq/records\")",
  "handleDlqRoutes :: endsWith(\"/ops/dlq/replay\")",
  "handleDataProviderRoutes :: === \"/data-providers\"",
  "handleDataProviderRoutes :: === \"/data-providers/\"",
  "handleDataProviderRoutes :: === \"/data-providers/feed-jobs/config\"",
  "handleEnrichmentRoutes :: === \"/enrichment/status\"",
  "handleEnrichmentRoutes :: === \"/enrichment/runs\"",
  "handleEnrichmentRoutes :: === \"/enrichment/run\"",
  "handleEnrichmentRoutes :: === \"/enrichment/killswitch\"",
  "handleEnrichmentRoutes :: === \"/enrichment/calibration\"",
  "handleWorkflowRunsRoutes :: === \"/workflow-runs\"",
  "handleWorkflowRunsRoutes :: === \"/api/workflow-runs\"",
  "handleKnowledgeCorpusRoutes :: endsWith(\"/knowledge/file\")",
  "handleKnowledgeCorpusRoutes :: endsWith(\"/knowledge/integrity\")",
  "handleKnowledgeCorpusRoutes :: endsWith(\"/knowledge/corpus\")",
  "handleKnowledgeCorpusRoutes :: endsWith(\"/knowledge/corpus-sync\")",
  "handleSearchHubRoutes :: endsWith(\"/search/agent\")",
  "handleSearchHubRoutes :: endsWith(\"/search/knowledge\")",
  "handleSearchHubRoutes :: endsWith(\"/search/mas\")",
  "handleSearchHubRoutes :: endsWith(\"/search/ai-agent\")",
  "handleAutopilotRoutes :: endsWith(\"/autopilot\")",
  "handleAutopilotRoutes :: endsWith(\"/autopilot/jobs\")",
  "handleAutopilotRoutes :: endsWith(\"/autopilot/state\")",
  "handleAutopilotRoutes :: endsWith(\"/autopilot/kill-switch\")",
  "handleAutopilotRoutes :: endsWith(\"/autopilot/limits\")",
  "handleAutopilotRoutes :: endsWith(\"/autopilot/evaluate\")",
  "handleMemoryResetRoutes :: endsWith(\"/memory\")",
  "handleMemoryResetRoutes :: endsWith(\"/clear\")",
  "handleMemoryResetRoutes :: endsWith(\"/reset\")",
  "handleReferralsAdsRoutes :: endsWith(\"/referrals\")",
  "handleReferralsAdsRoutes :: endsWith(\"/referrals/click\")",
  "handleReferralsAdsRoutes :: endsWith(\"/ads/banner-config\")",
  "handleReferralsAdsRoutes :: endsWith(\"/ads\")",
  "handleReferralsAdsRoutes :: endsWith(\"/ads/click\")",
  "handlePaymentsRoutes :: endsWith(\"/payments/gateways\")",
  "handlePaymentsRoutes :: endsWith(\"/payments/status\")",
  "handlePaymentsRoutes :: endsWith(\"/payments/dids\")",
  "handlePaymentsRoutes :: endsWith(\"/payments/transactions\")",
  "handlePaymentsRoutes :: endsWith(\"/payments/receipts\")",
  "handlePaymentsRoutes :: endsWith(\"/payments/create\")",
  "handlePaymentsRoutes :: endsWith(\"/payments/confirm\")",
  "handlePaymentsRoutes :: endsWith(\"/payments/capture\")",
  "handlePaymentsRoutes :: endsWith(\"/payments/webhook\")",
  "handlePaymentAssuranceLiveRoutes :: endsWith(\"/api/assurance/payment-workflow/start\")",
  "handlePaymentAssuranceLiveRoutes :: endsWith(\"/api/assurance/payment-workflow/event\")",
  "handlePaymentAssuranceLiveRoutes :: endsWith(\"/api/assurance/payment-workflow/status\")",
  "handlePaymentAssuranceLiveRoutes :: endsWith(\"/api/assurance/payment-workflow/check-payment\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/wallet\")",
  "handleAgenticPaymentsRoutes :: includes(\"/payments/agentic/wallet\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/ledger/record\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/ledger/record-cfpay\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/ledger/cfpay\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/ledger/cfpay-revenue\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/account\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/identity\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/usage-billing\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/account\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/account/credits\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/free-run-allowance\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/free-run-allowance\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/approved-free-quota\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/approved-free-quota\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/tenant-settings\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/tenant-settings\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/submit\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/submission-status\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/plans\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/plans\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/plans/approve\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/plans/deactivate\")",
  // Issue #2781: GET/POST /bundles, POST /bundles/approve, POST
  // /bundles/deactivate, POST /subscription/bundle-checkout, POST
  // /subscription/bundle-purchase (in handleAgenticPaymentsRoutes,
  // after the plans routes, so the bundle entries sit adjacent to
  // the plans entries they mirror).
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/bundles\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/bundles\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/bundles/approve\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/bundles/deactivate\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/subscription/bundle-checkout\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/subscription/bundle-purchase\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/subscription/checkout\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/subscription/purchase\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/top-up/checkout\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/top-up/confirm\")",
  // Issue #3246 (slice 3): POST /payments/agentic/commercial/runs-packs/checkout and
  // POST .../runs-packs/confirm (in handleAgenticPaymentsRoutes, after the top-up routes,
  // before the subscription-grant route, in source order).
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/runs-packs/checkout\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/runs-packs/confirm\")",
  // Issue #3307 (slice 1): ten referral-code routes (in
  // handleAgenticPaymentsRoutes, after the runs-pack routes,
  // before the subscription-grant route, in source order) —
  // GET/POST .../referral-code-rules, POST .../referral-codes/issue,
  // GET .../referral-codes, POST .../referral-codes/revoke, POST
  // .../referral-codes/redeem, GET/POST .../referral-codes/mine,
  // POST .../referral-codes/mine/revoke, GET .../referral-codes/balance.
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/referral-code-rules\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/referral-code-rules\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/referral-codes/issue\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/referral-codes\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/referral-codes/revoke\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/referral-codes/redeem\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/referral-codes/mine\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/referral-codes/mine\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/referral-codes/mine/revoke\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/referral-codes/balance\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/subscription/grant\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/subscription/trial\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/subscription/billing-checkout\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/subscription/billing-purchase\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/billing/webhook\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/billing-policy\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/commercial/channel/checkout\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/commercial/channel/purchase\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/commercial/channel/purchases\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/commercial/channel/reconcile\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/subscription/cancel\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/subscription/billing-change-plan\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/subscription\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/pricing\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/prices\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/prices\")",
  "handleAgenticPaymentsRoutes :: includes(\"/payments/agentic/commercial/subscriptions/\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/move\")",
  "handleAgenticPaymentsRoutes :: includes(\"/payments/agentic/commercial/accounts/\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/segment\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/products\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/products\")",
  // Issue #3246 (slice 1): POST /payments/agentic/commercial/offer,
  // GET .../offer/compare, POST .../offer/dismiss (in
  // handleAgenticPaymentsRoutes, after the products routes, before
  // the versions routes), and POST .../products/:productId/rank
  // (two entries: includes prefix + endsWith suffix, in source order).
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/offer\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/offer/compare\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/offer/dismiss\")",
  "handleAgenticPaymentsRoutes :: includes(\"/payments/agentic/commercial/products/\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/rank\")",
  "handleAgenticPaymentsRoutes :: includes(\"/payments/agentic/commercial/products/\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/versions\")",
  "handleAgenticPaymentsRoutes :: includes(\"/payments/agentic/commercial/products/\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/versions\")",
  "handleAgenticPaymentsRoutes :: includes(\"/payments/agentic/commercial/products/\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/approve\")",
  "handleAgenticPaymentsRoutes :: includes(\"/payments/agentic/commercial/products/\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/deactivate\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/catalogue/versions\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/catalogue/versions\")",
  "handleAgenticPaymentsRoutes :: includes(\"/payments/agentic/commercial/products/\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/bulk-move\")",
  "handleAgenticPaymentsRoutes :: includes(\"/payments/agentic/commercial/products/\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/bulk-moves\")",
  "handleAgenticPaymentsRoutes :: includes(\"/payments/agentic/commercial/products/\")",
  "handleAgenticPaymentsRoutes :: includes(\"/bulk-moves/\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/operators\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/operators/add\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/operators/remove\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/refunds\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/refunds/approve\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/refunds/execute\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/refunds\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/refund-policy\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/refund-policy\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/refund-policy/approve\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/submission/check-payment\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/goal-command\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/ledger/budget-state\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/ledger/payments\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/auto-approve-limit\")",
  "handleAgenticPaymentsRoutes :: includes(\"/payments/agentic/auto-approve-limit\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/referral/balance\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/referral/rules\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/referral/rules\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/referral/record-earn\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/referral/attribute\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/free-access/grant\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/free-access/revoke\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/free-access\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/lifecycle/preferences\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/lifecycle/preferences\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/lifecycle/welcome\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/lifecycle/digest/send\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/lifecycle/digest/run-due\")",
  "handleAgenticPaymentsRoutes :: endsWith(\"/payments/agentic/commercial/lifecycle/unsubscribe\")",
  "handlePlatformUsersRoutes :: endsWith(\"/admin/platform-users/me\")",
  "handlePlatformUsersRoutes :: endsWith(\"/admin/platform-users/lookup\")",
  "handlePlatformTenantRoutes :: endsWith(\"/platform-tenants\")",
  "handlePlatformTenantRoutes :: includes(\"/platform-tenants/\")",
  "handlePlatformAccountRoutes :: endsWith(\"/platform/accounts/self\")",
  "handlePlatformAccountRoutes :: endsWith(\"/platform/accounts/setup\")",
  "handlePlatformAccountRoutes :: endsWith(\"/platform/accounts/lookup\")",
  // Issue #3256 added two — GET/POST /platform/onboarding/state (in
  // handlePlatformAccountRoutes, after lookup in source order).
  "handlePlatformAccountRoutes :: endsWith(\"/platform/onboarding/state\")",
  "handlePlatformAccountRoutes :: endsWith(\"/platform/onboarding/state\")",
  // Issue #3261 added two — GET/POST /platform/accounts/profile (in
  // handlePlatformAccountRoutes, after the onboarding-state conditions
  // in source order).
  "handlePlatformAccountRoutes :: endsWith(\"/platform/accounts/profile\")",
  "handlePlatformAccountRoutes :: endsWith(\"/platform/accounts/profile\")",
  "handlePlatformChannelRoutes :: includes(\"/platform-channels/\")",
  "handlePremiumRoutes :: includes(\"/premium/options-scan\")",
  "handlePremiumRoutes :: includes(\"/premium/market-research\")",
  "handlePremiumRoutes :: includes(\"/premium/stock-signals\")",
  // Issue #3233: broker-neutral options reads (chains + expiry dates).
  "handleBrokerOptionsRoutes :: endsWith(\"/broker/options/chains\")",
  "handleBrokerOptionsRoutes :: endsWith(\"/broker/options/expire-dates\")",
  // Issue #3272: the neutral options screen rides the same handler.
  "handleBrokerOptionsRoutes :: endsWith(\"/broker/options/screen\")",
  // Issue #7402 S3: the stored options reads (IV history, discovery runs,
  // scan runs, saved strategy profiles) ride the same handler, broker-scoped by the selected broker.
  "handleBrokerOptionsRoutes :: endsWith(\"/broker/options/iv-history\")",
  "handleBrokerOptionsRoutes :: endsWith(\"/broker/options/discovery-runs\")",
  "handleBrokerOptionsRoutes :: endsWith(\"/broker/options/scans\")",
  "handleBrokerOptionsRoutes :: endsWith(\"/broker/options/scans/diff\")",
  "handleBrokerOptionsRoutes :: endsWith(\"/broker/options/profiles\")",
  // Issue #2853: the neutral account/position reads the broker panels render.
  "handleBrokerReadsRoutes :: endsWith(\"/broker/accounts\")",
  "handleBrokerReadsRoutes :: endsWith(\"/broker/positions\")",
  // Issue #3293: status and quote reads are neutral too.
  "handleBrokerReadsRoutes :: endsWith(\"/broker/status\")",
  "handleBrokerReadsRoutes :: endsWith(\"/broker/quote\")",
  // Issue #3359: the account-history reads (distinct from /broker/orders, the
  // stored-draft route).
  "handleBrokerReadsRoutes :: endsWith(\"/broker/orders/history\")",
  "handleBrokerReadsRoutes :: endsWith(\"/broker/activities\")",
  "handleBrokerReadsRoutes :: endsWith(\"/broker/watchlists\")",
  // Issue #3937: the broker's own alerts.
  "handleBrokerReadsRoutes :: endsWith(\"/broker/alerts\")",
  // Issue #3324: the risk model runs on the selected broker's book.
  "handleBrokerRiskRoutes :: endsWith(\"/broker/portfolio-risk\")",
  "handleBrokerRiskRoutes :: endsWith(\"/broker/portfolio-risk/evaluate\")",
  "handleBrokerRiskRoutes :: endsWith(\"/broker/portfolio-risk/correlation\")",
  "handleBrokerRiskRoutes :: endsWith(\"/broker/portfolio-risk/size\")",
  // Issue #3272 S2: the neutral stock screen.
  "handleBrokerScreenRoutes :: endsWith(\"/broker/screen\")",
  // Issue #3351: the credential surface for a key-pair broker.
  "handleBrokerConnectRoutes :: endsWith(\"/broker/connect/alpaca\")",
  // Issue #3990: the neutral connect read for the Public broker
  // (personal-token status; the paste itself lives at /api/v2/sec/public/connect).
  "handleBrokerConnectRoutes :: endsWith(\"/broker/connect/public\")",
  "handleBrokerConnectRoutes :: endsWith(\"/broker/disconnect/alpaca\")",
  "handleAccountBindingRoutes :: endsWith(\"/broker/account-binding\")",
  "handleBrokerGateRoutes :: includes(\"/etrade/\")",
  "handleBrokerGateRoutes :: includes(\"/etrade/options/\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/environment/switch\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/broker/etrade/environment\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/environment/switch\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/broker/etrade/environment\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/etrade/status\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/etrade/diagnostics\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/etrade/accounts\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/etrade/screen\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/etrade/quote\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/etrade/order/preview\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/etrade/order/execute\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/etrade/positions\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/etrade/portfolio-risk\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/etrade/portfolio-risk/evaluate\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/etrade/portfolio-risk/correlation\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/etrade/portfolio-risk/size\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/etrade/portfolio-risk/bundle\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/etrade/think/evaluate\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/etrade/hedge/analyze\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/etrade/portfolio-repair/analyze\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/etrade/orders\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/etrade/orders/remote\")",
  "handleEtradeBrokerRoutes :: endsWith(\"/etrade/orders/cancel\")",
  "handleBrokerOrderRoutes :: endsWith(\"/broker/order/preview\")",
  "handleBrokerOrderRoutes :: endsWith(\"/broker/order/execute\")",
  // Issue #4670: the neutral replace route — same router, same tenant broker.
  "handleBrokerOrderRoutes :: endsWith(\"/broker/order/replace\")",
  // Issue #4672: the neutral option exercise route — same router, same tenant broker.
  "handleBrokerOrderRoutes :: endsWith(\"/broker/position/exercise\")",
  // Issue #3390: the neutral cancel route, on the same delegating router.
  "handleBrokerOrderRoutes :: endsWith(\"/broker/order/cancel\")",
  // Issue #3884: the per-ticker cancel scope.
  "handleBrokerOrderRoutes :: endsWith(\"/broker/orders/cancel-ticker\")",
  // Issue #3884: the per-ticker cancel scope.
  "handleBrokerOrderRoutes :: endsWith(\"/broker/orders/cancel-all\")",
  "handleBrokerOrderRoutes :: endsWith(\"/broker/orders\")",
  "handleTradingIntegrationsRoutes :: endsWith(\"/trading/email/inbound\")",
  "handleTradingIntegrationsRoutes :: endsWith(\"/trading/email/approve-link\")",
  "handleTradingIntegrationsRoutes :: endsWith(\"/trading/slack/event\")",
  "handleTradingIntegrationsRoutes :: endsWith(\"/trading/slack/interaction\")",
  "handleTradingIntegrationsRoutes :: endsWith(\"/trading/slack/command\")",
  "handleTradingIntegrationsRoutes :: endsWith(\"/trading/browser/transaction-snap\")",
  "handleTradingIntegrationsRoutes :: endsWith(\"/browser/transaction-snap\")",
  "handleTradingIntegrationsRoutes :: endsWith(\"/trading/voice/turn\")",
  "handleTradingIntegrationsRoutes :: endsWith(\"/trading/voice/greeting\")",
  "handleEtradeBrokerActivityRoutes :: endsWith(\"/etrade/transactions\")",
  "handleEtradeBrokerActivityRoutes :: includes(\"/etrade/transactions/\")",
  "handleEtradeBrokerActivityRoutes :: endsWith(\"/etrade/alerts\")",
  "handleEtradeBrokerActivityRoutes :: includes(\"/etrade/alerts/\")",
  "handleEtradeBrokerActivityRoutes :: includes(\"/etrade/alerts/\")",
  "handleEtradeBrokerActivityRoutes :: endsWith(\"/etrade/lookup\")",
  "handleEtradeBrokerActivityRoutes :: endsWith(\"/trading/setup-catalog\")",
  "handleEtradeBrokerActivityRoutes :: endsWith(\"/learnings\")",
  "handleEtradeBrokerActivityRoutes :: endsWith(\"/learnings\")",
  "handleEtradeBrokerActivityRoutes :: endsWith(\"/reflection/run\")",
  "handleOptionsProviderGateRoutes :: endsWith(\"/etrade/options/chains\")",
  "handleOptionsProviderGateRoutes :: endsWith(\"/etrade/options/expire-dates\")",
  "handleOptionsProviderGateRoutes :: endsWith(\"/etrade/options/strategy\")",
  "handleOptionsProviderGateRoutes :: endsWith(\"/trading/options/recommend\")",
  "handleOptionsProviderGateRoutes :: endsWith(\"/trading/options/llm-ideas\")",
  "handleOptionsProviderGateRoutes :: endsWith(\"/trading/options/compare\")",
  "handleOptionsProviderGateRoutes :: endsWith(\"/trading/options/comparison\")",
  "handleOptionsProviderGateRoutes :: endsWith(\"/trading/options/strategies\")",
  "handleOptionsProviderGateRoutes :: endsWith(\"/trading/options/best-trade\")",
  "handleOptionsProviderGateRoutes :: endsWith(\"/trading/options/screen\")",
  "handleOptionsProviderGateRoutes :: endsWith(\"/trading/options/unified\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/options/latest\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/etrade/options/chains\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/etrade/options/strategy\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/etrade/options/expire-dates\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/etrade/options/scans\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/etrade/options/scans/diff\")",
  // Issue #2180: the discovery run-report downloads.
  "handleEtradeOptionsRoutes :: endsWith(\"/discovery/report.pdf\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/discovery/report.xlsx\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/discovery/report.csv\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/etrade/options/discovery-runs\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/etrade/options/iv-history\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/etrade/options/profiles\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/etrade/options/profiles\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/trading/options/llm-ideas\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/trading/options/compare\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/trading/options/compare\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/trading/options/comparison/outcomes\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/trading/options/comparison\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/trading/options/recommend\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/trading/options/strategies\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/trading/options/best-trade\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/best-trade\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/trading/options/screen\")",
  // Issue #2603: options-run regenerate (sibling of the unified route).
  "handleEtradeOptionsRoutes :: endsWith(\"/trading/options/regenerate\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/trading/options/unified\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/trading/options/config\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/options/strategy-reviews\")",
  "handleEtradeOptionsRoutes :: endsWith(\"/options/strategy-reviews/decide\")",
  "handleWatchlistsRoutes :: endsWith(\"/etrade/watchlists\")",
  "handleWatchlistsRoutes :: endsWith(\"/etrade/watchlist/details\")",
  "handleWatchlistsRoutes :: endsWith(\"/etrade/watchlist/create\")",
  "handleWatchlistsRoutes :: endsWith(\"/etrade/watchlist/save-screen\")",
  "handleWatchlistsRoutes :: endsWith(\"/etrade/watchlist/delete\")",
  "handleAlpacaTradingRoutes :: endsWith(\"/trading/alpaca/order\")",
  "handleAlpacaTradingRoutes :: endsWith(\"/trading/alpaca/account\")",
  "handleAlpacaTradingRoutes :: endsWith(\"/trading/alpaca/positions\")",
  "handleAlpacaTradingRoutes :: endsWith(\"/trading/alpaca/orders\")",
  "handleMarketDataQuoteResearchRoutes :: endsWith(\"/market-data/quote\")",
  "handleMarketDataQuoteResearchRoutes :: endsWith(\"/foss/quote\")",
  "handleMarketDataQuoteResearchRoutes :: endsWith(\"/market-data/fundamentals\")",
  "handleMarketDataQuoteResearchRoutes :: endsWith(\"/foss/fundamentals\")",
  "handleMarketDataQuoteResearchRoutes :: endsWith(\"/market-data/bars\")",
  "handleMarketDataQuoteResearchRoutes :: endsWith(\"/foss/bars\")",
  "handleMarketDataQuoteResearchRoutes :: endsWith(\"/market-data/research\")",
  "handleMarketDataQuoteResearchRoutes :: endsWith(\"/foss/research\")",
  "handleAlpacaMarketDataRoutes :: endsWith(\"/market-data/snapshot\")",
  "handleAlpacaMarketDataRoutes :: endsWith(\"/foss/snapshot\")",
  "handleAlpacaMarketDataRoutes :: endsWith(\"/market-data/alpaca/account\")",
  "handleAlpacaMarketDataRoutes :: endsWith(\"/foss/alpaca/account\")",
  "handleAlpacaMarketDataRoutes :: endsWith(\"/market-data/alpaca/positions\")",
  "handleAlpacaMarketDataRoutes :: endsWith(\"/foss/alpaca/positions\")",
  "handleAlpacaMarketDataRoutes :: endsWith(\"/market-data/alpaca/orders\")",
  "handleAlpacaMarketDataRoutes :: endsWith(\"/foss/alpaca/orders\")",
  "handleAlpacaMarketDataRoutes :: endsWith(\"/market-data/alpaca/order\")",
  "handleAlpacaMarketDataRoutes :: endsWith(\"/foss/alpaca/order\")",
  "handleMarketDataCompareScreenRoutes :: endsWith(\"/market-data/compare\")",
  "handleMarketDataCompareScreenRoutes :: endsWith(\"/foss/compare\")",
  "handleMarketDataCompareScreenRoutes :: endsWith(\"/market-data/providers\")",
  "handleMarketDataCompareScreenRoutes :: endsWith(\"/foss/providers\")",
  "handleScreenerResearchRoutes :: endsWith(\"/screening/goal-screen/report.pdf\")",
  "handleScreenerResearchRoutes :: endsWith(\"/screening/goal-screen/report.xlsx\")",
  "handleScreenerResearchRoutes :: endsWith(\"/screening/goal-screen/report.csv\")",
  "handleScreenerResearchRoutes :: endsWith(\"/options/report.xlsx\")",
  "handleScreenerResearchRoutes :: endsWith(\"/options/report.csv\")",
  "handleScreenerResearchRoutes :: endsWith(\"/options/report.pdf\")",
  "handleScreenerResearchRoutes :: endsWith(\"/research/report.pdf\")",
  // Issue #2167: the research workbook and CSV download routes.
  "handleScreenerResearchRoutes :: endsWith(\"/research/report.xlsx\")",
  "handleScreenerResearchRoutes :: endsWith(\"/research/report.csv\")",
  "handleScreenerResearchRoutes :: endsWith(\"/research/run\")",
  // Issue #6503: POST /research/scheduled-tick is retired — nightly
  // research is a stored schedule fired through runResearchSchedule.
  "handleScreenerResearchRoutes :: endsWith(\"/research/latest\")",
  "handleScreenerResearchRoutes :: endsWith(\"/research/history\")",
  "handleScreenerResearchRoutes :: endsWith(\"/research/track-record\")",
  "handleScreenerResearchRoutes :: endsWith(\"/research/track-record/calibration\")",
  "handleScreenerResearchRoutes :: endsWith(\"/adaptation/weights\")",
  "handleScreenerResearchRoutes :: endsWith(\"/adaptation/weights/run\")",
  "handleScreenerResearchRoutes :: endsWith(\"/adaptation/candidates\")",
  "handleScreenerResearchRoutes :: endsWith(\"/adaptation/candidates/generate\")",
  "handleScreenerResearchRoutes :: endsWith(\"/adaptation/candidates/evaluate\")",
  "handleScreenerResearchRoutes :: endsWith(\"/adaptation/candidates/evaluations\")",
  "handleScreenerResearchRoutes :: endsWith(\"/adaptation/candidates/approvals\")",
  "handleScreenerResearchRoutes :: endsWith(\"/adaptation/candidates/verdicts\")",
  "handleScreenerResearchRoutes :: endsWith(\"/adaptation/candidates/approve\")",
  "handleScreenerResearchRoutes :: endsWith(\"/adaptation/candidates/gate\")",
  "handleScreenerResearchRoutes :: endsWith(\"/adaptation/promotions/active-check\")",
  "handleScreenerResearchRoutes :: endsWith(\"/adaptation/promotions\")",
  "handleScreenerResearchRoutes :: endsWith(\"/adaptation/promotions/promote\")",
  "handleScreenerResearchRoutes :: endsWith(\"/adaptation/promotions/rollback\")",
  "handleScreenerResearchRoutes :: endsWith(\"/research/settings\")",
  "handleScreenerResearchRoutes :: endsWith(\"/research/settings\")",
  "handleScreenerResearchRoutes :: endsWith(\"/research/evaluate\")",
  "handleScreenerResearchRoutes :: endsWith(\"/screening/activity\")",
  "handleScreenerResearchRoutes :: endsWith(\"/screening/controls\")",
  "handleScreenerResearchRoutes :: endsWith(\"/screening/controls\")",
  "handleScreenerResearchRoutes :: endsWith(\"/screening/goals\")",
  "handleScreenerResearchRoutes :: endsWith(\"/screening/goals/decide\")",
  "handleScreenerResearchRoutes :: endsWith(\"/screening/reselection-proposals\")",
  "handleScreenerResearchRoutes :: endsWith(\"/screening/outcomes\")",
  "handleScreenerResearchRoutes :: endsWith(\"/screening/goal-screen\")",
  "handleScreenerResearchRoutes :: endsWith(\"/screening/backtest\")",
  "handleOpportunityHuntRoutes :: endsWith(\"/opportunity-hunt/run\")",
  "handleOpportunityHuntRoutes :: endsWith(\"/opportunity-hunt/report\")",
  "handleOpportunityHuntRoutes :: endsWith(\"/opportunity-hunt/report.pdf\")",
  "handleMaintenanceRoutes :: endsWith(\"/maintenance/events-export\")",
  "handleMaintenanceRoutes :: endsWith(\"/maintenance/recreate-schema\")",
  "handleMaintenanceRoutes :: endsWith(\"/maintenance/clear-table\")",
  "handleServiceUserRoutes :: endsWith(\"/admin/service-user/tokens\")",
  "handleServiceUserRoutes :: includes(\"/admin/service-user/tokens/\")",
  "handleServiceUserRoutes :: endsWith(\"/admin/service-user/tokens\")",
  "handleServiceUserRoutes :: endsWith(\"/admin/service-user/tokens/rotate\")",
  "handleServiceUserRoutes :: endsWith(\"/admin/service-user/tokens/revoke\")",
  "handleServiceUserRoutes :: endsWith(\"/admin/service-user/etrade/start\")",
  "handleServiceUserRoutes :: endsWith(\"/admin/service-user/etrade/verifier\")",
  "handleServiceUserRoutes :: endsWith(\"/admin/service-user/etrade/revoke\")",
  "handleServiceUserRoutes :: endsWith(\"/admin/service-user/etrade/start\")",
  "handleServiceUserRoutes :: endsWith(\"/admin/service-user/etrade/verifier\")",
  "handleServiceUserRoutes :: endsWith(\"/admin/service-user/provision\")",
  "handleServiceUserRoutes :: endsWith(\"/admin/service-user/revoke\")",
  "handleServiceUserRoutes :: endsWith(\"/admin/service-user/status\")",
  "handleDelegationRoutes :: endsWith(\"/api/v2/sec/iaaa/delegations/create\")",
  "handleDelegationRoutes :: endsWith(\"/api/v2/sec/iaaa/delegations/revoke\")",
  "handleDelegationRoutes :: endsWith(\"/api/v2/sec/iaaa/delegations\")",
  "handleAdminTenantQueueRoutes :: endsWith(\"/admin/tenants\")",
  "handleAdminTenantQueueRoutes :: endsWith(\"/queues/resolve\")",
  "handleAdminTenantQueueRoutes :: endsWith(\"/queues/dump\")",
  "handleAdminTenantQueueRoutes :: endsWith(\"/queues/cancel-all\")",
  "handleAdminTenantQueueRoutes :: endsWith(\"/queues/clear-table\")",
  "handleKvWipeRoutes :: endsWith(\"/maintenance/kv-wipe\")",
  "handleDataLifecycleRoutes :: endsWith(\"/data-lifecycle/clean-state\")",
  "handleDataLifecycleRoutes :: endsWith(\"/data-lifecycle/export\")",
  "handleDataLifecycleRoutes :: endsWith(\"/data-lifecycle/bootstrap\")",
  "handleDataLifecycleRoutes :: endsWith(\"/data-lifecycle/bootstrap\")",
  "handleDataLifecycleRoutes :: endsWith(\"/data-lifecycle/tenant-bootstrap\")",
  "handleDataLifecycleRoutes :: endsWith(\"/data-lifecycle/recreate\")",
  "handleOrchestratorMigrationRoutes :: endsWith(\"/admin/orchestrator-migration/export\")",
  "handleOrchestratorMigrationRoutes :: endsWith(\"/admin/orchestrator-migration/import\")",
  "handleOrchestratorMigrationRoutes :: endsWith(\"/admin/orchestrator-migration/migrate\")",
  "handleSchedulesRoutes :: endsWith(\"/schedules/webhook/followup\")",
  "handleSchedulesRoutes :: endsWith(\"/schedules\")",
  "handleSchedulesRoutes :: endsWith(\"/api/schedules\")",
  "handleSchedulesRoutes :: === \"/schedules\"",
  "handleSchedulesRoutes :: === \"/api/schedules\"",
  "handleSchedulesRoutes :: endsWith(\"/schedules/cancel\")",
  "handleSchedulesRoutes :: includes(\"/schedules/cancel/\")",
  "handleSchedulesRoutes :: includes(\"/schedules/\")",
  "handleSchedulesRoutes :: endsWith(\"/schedules/approvals\")",
  "handleSchedulesRoutes :: endsWith(\"/api/schedules/approvals\")",
  // Issue #4260 — the schedules-home flags surface (in
  // handleSchedulesRoutes, after the approvals read, before the
  // approvals decide match): GET then POST, bare + /api forms.
  "handleSchedulesRoutes :: endsWith(\"/schedules/flags\")",
  "handleSchedulesRoutes :: endsWith(\"/api/schedules/flags\")",
  "handleSchedulesRoutes :: endsWith(\"/schedules/flags\")",
  "handleSchedulesRoutes :: endsWith(\"/api/schedules/flags\")",
  // Issue #6482 — the runaway controls surface (in
  // handleSchedulesRoutes, after the flags read, before the
  // cancel-all branch): GET then POST, bare + /api forms.
  "handleSchedulesRoutes :: endsWith(\"/schedules/controls\")",
  "handleSchedulesRoutes :: endsWith(\"/api/schedules/controls\")",
  "handleSchedulesRoutes :: endsWith(\"/schedules/controls\")",
  "handleSchedulesRoutes :: endsWith(\"/api/schedules/controls\")",
  "handleSchedulesRoutes :: endsWith(\"/schedules/cancel-all\")",
  "handleSchedulesRoutes :: === \"/schedules/runs\"",
  // Issue #3121 Phase 2 (#3123) — the ledger record route, placed
  // between the runs reads and the callbacks branch it sits next to.
  "handleSchedulesRoutes :: endsWith(\"/schedules/runs/record\")",
  "handleSchedulesRoutes :: === \"/schedules/callbacks\"",
  "handleSchedulesRoutes :: includes(\"/schedules/\")",
  // Issue #5878 — bulk pause / resume / run-now by scope, placed
  // immediately before the single-row branches they must precede.
  "handleSchedulesRoutes :: endsWith(\"/schedules/pause\")",
  "handleSchedulesRoutes :: endsWith(\"/schedules/resume\")",
  "handleSchedulesRoutes :: endsWith(\"/schedules/trigger\")",
  "handleSchedulesRoutes :: includes(\"/schedules/\")",
  "handleSchedulesRoutes :: endsWith(\"/pause\")",
  "handleSchedulesRoutes :: includes(\"/schedules/\")",
  "handleSchedulesRoutes :: endsWith(\"/resume\")",
  "handleSchedulesRoutes :: includes(\"/schedules/\")",
  "handleSchedulesRoutes :: endsWith(\"/trigger\")",
  "handleSchedulesRoutes :: includes(\"/schedules/\")",
  // Issue #3121 #3310 — the stage-schedule create route, placed
  // immediately before the generic create route it sits next to.
  "handleSchedulesRoutes :: endsWith(\"/schedules/workflow-stages\")",
  "handleSchedulesRoutes :: endsWith(\"/schedules/create\")",
  "handleSchedulesRoutes :: endsWith(\"/schedules\")",
  "handleSchedulesRoutes :: endsWith(\"/schedules/trigger-screen\")",
  "handleSchedulesRoutes :: endsWith(\"/schedules/trigger-renew\")",
  "handleSchedulesRoutes :: endsWith(\"/schedules/trigger-options-analysis\")",
  // Issue #3121 S5: the cron-dispatch ledger record route, placed
  // immediately before the trigger-retention branch it sits next to.
  "handleSchedulesRoutes :: endsWith(\"/schedules/record-cron-dispatch\")",
  "handleSchedulesRoutes :: endsWith(\"/schedules/trigger-retention\")",
  "handleSchedulesRoutes :: endsWith(\"/schedules/trigger-iv-collection\")",
  "handleSchedulesRoutes :: endsWith(\"/schedules/trigger-discovery\")",
  "handleSchedulesRoutes :: endsWith(\"/schedules/feed-snapshot\")",
  // Issue #3422 / #3588 / #3514: Stock Copilot status/introspect read + learnings/evaluate + pause/resume write
  // (in handleStockCopilotRoutes).
  "handleStockCopilotRoutes :: endsWith(\"/stock-copilot/status\")",
  "handleStockCopilotRoutes :: endsWith(\"/stock-copilot/introspect\")",
  "handleStockCopilotRoutes :: endsWith(\"/stock-copilot/learnings\")",
  "handleStockCopilotRoutes :: endsWith(\"/stock-copilot/evaluate\")",
  "handleStockCopilotRoutes :: endsWith(\"/stock-copilot/control\")",
  "handleStockCopilotRoutes :: endsWith(\"/stock-copilot/proposals/file\")",
  // Issue #3741: the one resolver's config read + write door
  // (in handleCopilotChannelsRoutes, declared first in the
  // handler; GET and POST share the path condition).
  "handleCopilotChannelsRoutes :: endsWith(\"/copilot-channels/config\")",
  "handleCopilotChannelsRoutes :: endsWith(\"/copilot-channels/config\")",
  // Issue #3773: the chat surface's per-registration channel-projection read
  // (in handleCopilotChannelsRoutes, delegated last).
  "handleCopilotChannelsRoutes :: endsWith(\"/copilot-channels\")",
  // Issue #3773 (model backend): the copilot voice STT/TTS endpoints
  // (in handleCopilotChannelsRoutes, same handler, same position).
  "handleCopilotChannelsRoutes :: endsWith(\"/copilot-channels/voice/stt\")",
  "handleCopilotChannelsRoutes :: endsWith(\"/copilot-channels/voice/tts\")",
  // Issue #3796: the surface-parameterized voice routes (same
  // handler, same position).
  "handleCopilotChannelsRoutes :: endsWith(\"/voice/backend\")",
  "handleCopilotChannelsRoutes :: endsWith(\"/voice/stt\")",
  "handleCopilotChannelsRoutes :: endsWith(\"/voice/tts\")"
];

function routeRequestBody(orchSrc: string): string {
  const start = orchSrc.indexOf("export async function routeRequest(");
  expect(start, "routeRequest must exist").toBeGreaterThan(-1);
  return orchSrc.slice(start);
}

/**
 * The SUPRAVIA_DISPATCH_TABLE literal (#7827 item 6 / #7953): from
 * its declaration to the routeRequest that executes it. The table
 * is the delegation sequence now — routeRequest only loops it.
 */
function dispatchTableBody(orchSrc: string): string {
  const start = orchSrc.indexOf("export const SUPRAVIA_DISPATCH_TABLE");
  expect(start, "SUPRAVIA_DISPATCH_TABLE must exist").toBeGreaterThan(-1);
  const end = orchSrc.indexOf("export async function routeRequest(", start);
  expect(end, "routeRequest must follow the dispatch table").toBeGreaterThan(start);
  return orchSrc.slice(start, end);
}

/** The table's ordered `handler:` fields — the pinned delegation order. */
function dispatchTableHandlers(table: string): string[] {
  return [...table.matchAll(/^\s+handler: (handle\w+Routes),$/gm)].map((m) => m[1]);
}

const COND_RE = /path\.(endsWith|includes|startsWith)\("([^"]+)"\)|path === "([^"]+)"/g;

// Issue #2846 — commercial route conditions are written as catalog
// references, not literals, and the inventory enumeration resolves them
// to the exact strings the old literals carried, so EXPECTED_INVENTORY
// is unchanged:
//   path.endsWith(COMMERCIAL_ROUTE_SUFFIXES.<id>)
//     -> the route's matchSuffix (src/data/commercialUrlCatalog.ts);
//   path.includes(`${COMMERCIAL_BARE_BASE}<tail>`)
//     -> COMMERCIAL_BARE_BASE + <tail>;
//   path.includes(`${commercialBarePath("<id>")}<tail>`)
//     -> the route's bare path + <tail>.
// Issue #5610 — the catalog pattern extended to parameterized routes and
// the platform families; the same resolution, so EXPECTED_INVENTORY is
// unchanged:
//   matchCatalogRoute(commercialRouteById("<id>"), path)
//     -> the route's matchIncludes (each as path.includes) in order,
//        then path.endsWith(matchSuffix) when the suffix is non-empty;
//   matchCatalogRoute(platformRouteById("<id>"), path)
//     -> the same, from the platform catalog (src/data/platformUrlCatalog.ts);
//   path.endsWith(PLATFORM_ROUTE_SUFFIXES.<id>)
//     -> the platform route's matchSuffix.
// The catalog is parsed as SOURCE TEXT via the same readFileSync
// approach this test already uses — the test never imports the catalog
// at runtime, so a catalog that fails to parse (or an id the catalog
// does not define) fails this test loudly instead of silently
// shrinking the inventory. If a resolved value ever differs from its
// old literal, that is a route change and this pin fails; it is never
// silently absorbed. The `route(...)` calls are parsed with a
// paren-balancing scanner (string/template aware), so multi-line calls
// with options objects parse exactly like single-line ones.
/** Split a `route(...)` call's argument list on top-level commas. */
function splitTopLevelArgs(args: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let current = "";
  for (let i = 0; i < args.length; i++) {
    const c = args[i];
    if (quote) {
      current += c;
      if (c === "\\") {
        current += args[i + 1] ?? "";
        i++;
        continue;
      }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      quote = c;
      current += c;
      continue;
    }
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth--;
    if (c === "," && depth === 0) {
      parts.push(current);
      current = "";
      continue;
    }
    current += c;
  }
  if (current.trim().length > 0) parts.push(current);
  return parts;
}

/** Every `route(...)` call inside a catalog array, as its split argument list. */
function catalogRouteCalls(catalogSrc: string, arrayName: string): string[][] {
  const arrayStart = catalogSrc.indexOf(arrayName);
  if (arrayStart < 0) throw new Error(`${arrayName} not found in the catalog`);
  const arrayEnd = catalogSrc.indexOf("\n];", arrayStart);
  const body = arrayEnd < 0 ? catalogSrc.slice(arrayStart) : catalogSrc.slice(arrayStart, arrayEnd);
  const calls: string[][] = [];
  let from = 0;
  for (;;) {
    const at = body.indexOf("route(", from);
    if (at < 0) break;
    let depth = 0;
    let i = at + "route(".length - 1;
    let quote: string | null = null;
    for (; i < body.length; i++) {
      const c = body[i];
      if (quote) {
        if (c === "\\") {
          i++;
          continue;
        }
        if (c === quote) quote = null;
        continue;
      }
      if (c === '"' || c === "'" || c === "`") {
        quote = c;
        continue;
      }
      if (c === "(") depth++;
      else if (c === ")") {
        depth--;
        if (depth === 0) break;
      }
    }
    if (depth !== 0) throw new Error(`unbalanced route( call in ${arrayName}`);
    calls.push(splitTopLevelArgs(body.slice(at + "route(".length, i)));
    from = i + 1;
  }
  return calls;
}

/** The first `"..."` string in an argument, or null when there is none. */
function firstString(arg: string | undefined): string | null {
  if (arg === undefined) return null;
  const m = arg.match(/"([^"]*)"/);
  return m ? m[1] : null;
}

/**
 * The `matchIncludes` strings of one argument: every `"..."` / `` `...` ``
 * segment in order, with `${COMMERCIAL_BARE_BASE}` expanded. Any other
 * template interpolation fails loudly — the resolver must never guess.
 */
function includesStrings(arg: string | undefined, bareBase: string): string[] {
  if (arg === undefined) return [];
  const out: string[] = [];
  for (const m of arg.matchAll(/`([^`]*)`|"([^"]*)"/g)) {
    const raw = m[1] ?? m[2] ?? "";
    if (raw.includes("${") && !raw.includes("${COMMERCIAL_BARE_BASE}"))
      throw new Error(`unsupported template interpolation in matchIncludes: ${raw}`);
    out.push(raw.replaceAll("${COMMERCIAL_BARE_BASE}", bareBase));
  }
  return out;
}

interface CommercialCatalog {
  bareBase: string;
  suffixById: Map<string, string>;
  bareById: Map<string, string>;
  /** matchSuffix + matchIncludes per id — the #5610 `matchCatalogRoute` form. */
  matchById: Map<string, { suffix: string; includes: string[] }>;
}

let commercialCatalogCache: CommercialCatalog | null = null;

function commercialCatalog(): CommercialCatalog {
  if (commercialCatalogCache) return commercialCatalogCache;
  const catalogSrc = src("data/commercialUrlCatalog.ts");
  const bareBaseMatch = catalogSrc.match(/COMMERCIAL_BARE_BASE\s*=\s*"([^"]+)"/);
  if (!bareBaseMatch)
    throw new Error("COMMERCIAL_BARE_BASE must be a string literal in the URL catalog");
  const bareBase = bareBaseMatch[1];
  const suffixById = new Map<string, string>();
  const bareById = new Map<string, string>();
  const matchById = new Map<string, { suffix: string; includes: string[] }>();
  for (const args of catalogRouteCalls(catalogSrc, "COMMERCIAL_ROUTES")) {
    const id = firstString(args[0]);
    const stem = firstString(args[2]);
    if (id === null || stem === null)
      throw new Error(`unparseable commercial route call: ${args.join(",")}`);
    const bare = bareBase + stem;
    const suffix = firstString(args[3]) ?? bare;
    bareById.set(id, bare);
    suffixById.set(id, suffix);
    matchById.set(id, { suffix, includes: includesStrings(args[4], bareBase) });
  }
  if (suffixById.size === 0)
    throw new Error("the URL catalog must define at least one route");
  commercialCatalogCache = { bareBase, suffixById, bareById, matchById };
  return commercialCatalogCache;
}

interface PlatformCatalog {
  suffixById: Map<string, string>;
  /** matchSuffix + matchIncludes per id — the #5610 `matchCatalogRoute` form. */
  matchById: Map<string, { suffix: string; includes: string[] }>;
}

let platformCatalogCache: PlatformCatalog | null = null;

function platformCatalog(): PlatformCatalog {
  if (platformCatalogCache) return platformCatalogCache;
  const catalogSrc = src("data/platformUrlCatalog.ts");
  const suffixById = new Map<string, string>();
  const matchById = new Map<string, { suffix: string; includes: string[] }>();
  for (const args of catalogRouteCalls(catalogSrc, "PLATFORM_ROUTES")) {
    const id = firstString(args[0]);
    const bare = firstString(args[2]);
    if (id === null || bare === null)
      throw new Error(`unparseable platform route call: ${args.join(",")}`);
    const suffix = firstString(args[3]) ?? bare;
    suffixById.set(id, suffix);
    // The options object (5th arg) carries matchIncludes, when present.
    const options = args[4] ?? "";
    const includesMatch = options.match(/matchIncludes:\s*\[([^\]]*)\]/);
    const includes = includesMatch
      ? [...includesMatch[1].matchAll(/"([^"]*)"/g)].map((m) => m[1])
      : [];
    matchById.set(id, { suffix, includes });
  }
  if (suffixById.size === 0)
    throw new Error("the platform URL catalog must define at least one route");
  platformCatalogCache = { suffixById, matchById };
  return platformCatalogCache;
}

function resolveCommercialRefs(text: string): string {
  const { bareBase, suffixById, bareById, matchById } = commercialCatalog();
  const { suffixById: platformSuffixById, matchById: platformMatchById } = platformCatalog();
  // The #5610 `matchCatalogRoute` form expands to the route's old
  // literals: its includes first (in catalog order), then the endsWith
  // tail when the suffix is non-empty — the order the old branches
  // wrote them in.
  const matchConditions = (match: { suffix: string; includes: string[] }, id: string): string => {
    const parts = match.includes.map((inc) => `path.includes("${inc}")`);
    if (match.suffix.length > 0) parts.push(`path.endsWith("${match.suffix}")`);
    if (parts.length === 0) throw new Error(`route ${id} has no match conditions`);
    return parts.join(" && ");
  };
  return text
    .replace(
      /matchCatalogRoute\(commercialRouteById\("([A-Za-z0-9_]+)"\), path\)/g,
      (_m, id) => {
        const match = matchById.get(id);
        if (match === undefined) throw new Error(`unknown commercialRouteById id: ${id}`);
        return matchConditions(match, id);
      },
    )
    .replace(
      /matchCatalogRoute\(platformRouteById\("([A-Za-z0-9_]+)"\), path\)/g,
      (_m, id) => {
        const match = platformMatchById.get(id);
        if (match === undefined) throw new Error(`unknown platformRouteById id: ${id}`);
        return matchConditions(match, id);
      },
    )
    .replace(
      /path\.(endsWith|includes|startsWith)\(PLATFORM_ROUTE_SUFFIXES\.([A-Za-z0-9_]+)\)/g,
      (_m, method, id) => {
        const suffix = platformSuffixById.get(id);
        if (suffix === undefined)
          throw new Error(`unknown PLATFORM_ROUTE_SUFFIXES id: ${id}`);
        return `path.${method}("${suffix}")`;
      },
    )
    .replace(/path === PLATFORM_ROUTE_SUFFIXES\.([A-Za-z0-9_]+)/g, (_m, id) => {
      const suffix = platformSuffixById.get(id);
      if (suffix === undefined)
        throw new Error(`unknown PLATFORM_ROUTE_SUFFIXES id: ${id}`);
      return `path === "${suffix}"`;
    })
    .replace(
      /path\.(endsWith|includes|startsWith)\(COMMERCIAL_ROUTE_SUFFIXES\.([A-Za-z0-9_]+)\)/g,
      (_m, method, id) => {
        const suffix = suffixById.get(id);
        if (suffix === undefined)
          throw new Error(`unknown COMMERCIAL_ROUTE_SUFFIXES id: ${id}`);
        return `path.${method}("${suffix}")`;
      },
    )
    .replace(/path === COMMERCIAL_ROUTE_SUFFIXES\.([A-Za-z0-9_]+)/g, (_m, id) => {
      const suffix = suffixById.get(id);
      if (suffix === undefined)
        throw new Error(`unknown COMMERCIAL_ROUTE_SUFFIXES id: ${id}`);
      return `path === "${suffix}"`;
    })
    .replace(
      /path\.(endsWith|includes|startsWith)\(`\$\{COMMERCIAL_BARE_BASE\}([^`]*)`\)/g,
      (_m, method, tail) => `path.${method}("${bareBase}${tail}")`,
    )
    .replace(/path === `\$\{COMMERCIAL_BARE_BASE\}([^`]*)`/g, (_m, tail) => {
      return `path === "${bareBase}${tail}"`;
    })
    .replace(
      /path\.(endsWith|includes|startsWith)\(`\$\{commercialBarePath\("([^"]+)"\)\}([^`]*)`\)/g,
      (_m, method, id, tail) => {
        const bare = bareById.get(id);
        if (bare === undefined)
          throw new Error(`unknown commercialBarePath id: ${id}`);
        return `path.${method}("${bare}${tail}")`;
      },
    )
    .replace(/path === `\$\{commercialBarePath\("([^"]+)"\)\}([^`]*)`/g, (_m, id, tail) => {
      const bare = bareById.get(id);
      if (bare === undefined)
        throw new Error(`unknown commercialBarePath id: ${id}`);
      return `path === "${bare}${tail}"`;
    });
}

function conditionsIn(text: string): string[] {
  const out: string[] = [];
  for (const m of resolveCommercialRefs(text).matchAll(COND_RE))
    out.push(m[3] !== undefined ? `=== "${m[3]}"` : `${m[1]}("${m[2]}")`);
  return out;
}

function handlerConditions(handler: string): string[] {
  const file = HANDLER_FILE[handler];
  expect(file, `no route module mapped for ${handler}`).toBeTruthy();
  const moduleSrc = src(file.startsWith("supra/") ? file : `server/routes/handlers/${file}`);
  const start = moduleSrc.indexOf(`export async function ${handler}(`);
  expect(start, `${handler} must be exported from routes/${file}`).toBeGreaterThan(-1);
  const rest = moduleSrc.slice(start);
  const nextExport = rest.indexOf("\nexport ", 10);
  const body = nextExport < 0 ? rest : rest.slice(0, nextExport);
  return conditionsIn(body).map((c) => `${handler} :: ${c}`);
}

describe("thin router inventory (#359-17)", () => {
  it("SUPRAVIA_DISPATCH_TABLE lists the route modules in the pinned order, each entry invoking exactly its own handler", () => {
    const dispatchSrc = src("supra/supravia/routeDispatch.ts");
    const table = dispatchTableBody(dispatchSrc);
    const body = routeRequestBody(dispatchSrc);
    // The exact ordered handlers of the one dispatch table — the
    // delegation sequence routeRequest executes (#7827 item 6).
    expect(dispatchTableHandlers(table)).toEqual(EXPECTED_DELEGATIONS);
    // Every entry's run() invokes exactly its own handler, once, in
    // the same order: the invocation sequence read from the table
    // must equal the handler-field sequence, so no entry can run a
    // different (or additional) handler than the one it declares.
    const delegations = [...table.matchAll(/const (\w+) = await (handle\w+Routes)\((?:request, url, path, (\w+),|execution, universal, (?:\{[\s\S]*?\}|[A-Za-z_$][\w$]*\([^)]*\)), request, url, path, (\w+)[,)])/g)];
    expect(delegations.map((m) => m[2])).toEqual(EXPECTED_DELEGATIONS);
    // Issue #6257 — the binding route keys by the verified login, not the DO
    // id; every other delegation passes the session id.
    expect(delegations.map((m) => [m[2], m[3] ?? m[4]]).filter(([, identity]) => identity !== "sessionId")).toEqual([
      ["handleAccountBindingRoutes", "bindingUserLogin"],
    ]);
    // Every entry returns its handler's response or null, in the
    // same order — a non-null return matched, exactly as the old
    // `if (<var>) return <var>;` guards returned directly.
    const returns = [...table.matchAll(/return (\w+) \?\? null;/g)].map((m) => m[1]);
    expect(returns).toEqual(delegations.map((m) => m[1]));
    // routeRequest executes the table in order, first non-null
    // wins: exactly one table loop, guarded by the one return.
    expect([...body.matchAll(/for \(const entry of SUPRAVIA_DISPATCH_TABLE\) \{/g)]).toHaveLength(1);
    expect(body).toContain("const response = await entry.run(ctx);");
    const guards = [...body.matchAll(/if \((\w+)\) return \1;/g)].map((m) => m[1]);
    expect(guards).toEqual(["response"]);
  });

  it("the dispatch table and routeRequest contain NO inline path-matching conditions", () => {
    const dispatchSrc = src("supra/supravia/routeDispatch.ts");
    const dispatch = dispatchTableBody(dispatchSrc) + routeRequestBody(dispatchSrc);
    const inline = [...dispatch.matchAll(/path\.(endsWith|includes|startsWith)\("/g)];
    expect(inline, "no path.endsWith/includes/startsWith conditions may remain inline").toHaveLength(0);
    const inlineEq = [...dispatch.matchAll(/path === "/g)];
    expect(inlineEq, "no path === conditions may remain inline").toHaveLength(0);
  });

  it("the only logic left in routeRequest is the dispatcher prelude, the table loop and the 404 terminus", () => {
    const dispatchSrc = src("supra/supravia/routeDispatch.ts");
    const table = dispatchTableBody(dispatchSrc);
    const body = routeRequestBody(dispatchSrc);
    // Prelude: request-scoped bindings the table entries consume,
    // assembled once into the dispatch context.
    expect(body).toContain("const url = new URL(request.url);");
    expect(body).toContain("const path = url.pathname;");
    expect(body).toContain("const sql = deps.ensureTables();");
    expect(body).toContain("const sessionId = deps.sessionKey();");
    expect(body).toContain("const platform = doRoutePlatformContext(request);");
    expect(body).toContain('const execution = platform?.outcome === "resolved" ? platform.context : undefined;');
    expect(body).toContain('const universal = platform?.outcome === "resolved" ? platform.env : undefined;');
    expect(body).toContain("const supraSetSettings = resolveSettingsD1(deps.env);");
    expect(body).toContain("deps, request, url, path, sql, sessionId, execution, universal,");
    // requestedEnv is resolved once, lazily, through the memoised
    // ctx.requestedEnv() resolver (#7953) — not recomputed per
    // entry and not resolved before its historical first consumer.
    expect(body).toContain("let requestedEnvPromise: Promise<TradingMode | undefined> | undefined;");
    expect(body).toContain("requestedEnv: () => (requestedEnvPromise ??= (async () => {");
    // Its consumers, in table order: the trading-integrations entry
    // resolves it at the historical position, then the E*TRADE
    // options and watchlists entries consume it through their
    // contexts. No other entry may resolve it.
    const requestedEnvConsumers: string[] = [];
    let currentHandler = "";
    for (const m of table.matchAll(/^\s+handler: (handle\w+Routes),$|await ctx\.requestedEnv\(\)/gm)) {
      if (m[1] !== undefined) currentHandler = m[1];
      else requestedEnvConsumers.push(currentHandler);
    }
    expect(requestedEnvConsumers).toEqual([
      "handleTradingIntegrationsRoutes",
      "handleEtradeOptionsRoutes",
      "handleWatchlistsRoutes",
    ]);
    // Terminus: exactly one Not-found fallthrough, after the table
    // loop (which itself follows the prelude).
    const notFound = [...body.matchAll(/return new Response\("Not found", \{ status: 404 \}\);/g)];
    expect(notFound).toHaveLength(1);
    const loop = body.indexOf("for (const entry of SUPRAVIA_DISPATCH_TABLE)");
    expect(loop).toBeGreaterThan(body.indexOf("const sessionId = deps.sessionKey();"));
    expect(body.indexOf('return new Response("Not found"')).toBeGreaterThan(loop);
  });

  it("the full ordered route inventory across all modules matches the pinned pre-breakup sequence", () => {
    // Expand each handler's path-matching conditions in exact
    // SUPRAVIA_DISPATCH_TABLE order. Inline conditions cannot hide
    // between entries: the test above pins zero inline conditions
    // in the table and routeRequest.
    const table = dispatchTableBody(src("supra/supravia/routeDispatch.ts"));
    const inventory = dispatchTableHandlers(table).flatMap((handler) => handlerConditions(handler));
    expect(inventory).toEqual(EXPECTED_INVENTORY);
  });
});

/**
 * Issue #7445 (program) / #7446 (slice 1) — the timeouts catalogue: ONE file
 * holding every timeout/limit family, with one env knob per value and one
 * fail-closed resolver per family.
 *
 * Owner directive 2026-12-07: "all of them must be externalized in a single
 * file that all jobs can use". Slice 1 builds the TEST family only — the
 * vitest global default + hook budget and every per-test budget. Later
 * slices of #7445 move the other families in (feed, stage, chatAwait,
 * research, turnStep, polling, retry, workflow), one family per slice,
 * deleting each old module as its family moves so no value ever lives in
 * two places.
 *
 * HOME — owner correction 2026-12-09 15:41 EST: this file must NOT live under
 * SupraFlo at all; it is part of `config/` in the test suite. The Dec 7
 * investigation recommended `src/supra/supraflo/config/timeouts.ts` because a
 * docs/supra line names SupraFlo config as the first occupant of the config
 * home — but SupraFlo is not a user of this file. The users are the operator
 * (one env knob per bound, no code edit), every job family (later slices),
 * and the test suite (this slice). The home follows the users, not the docs
 * line.
 *
 * WHY TS, NOT JSON — a JSON file would need a new loader module to merge env
 * over JSON and validate fail-closed, which is exactly the new-loader cost
 * the catalogue exists to avoid. A TS module is directly importable by
 * `vite.config.ts` (`./config/timeouts.ts`) and by test files
 * (`../config/timeouts.ts`) with zero new loader — vitest/vite transpile TS
 * on import. The shape (defaults table + knobs + resolvers) needs code, so
 * TS is the form.
 *
 * CAVEATS, recorded honestly:
 * - No `.ts` precedent in `config/` (all `.json` + `catalog/` today).
 * - Root `tsconfig.json` includes only `src/**`, so this file sits outside
 *   `tsc --noEmit` — the same as `vite.config.ts` and `tests/` themselves.
 *   Type errors here surface at test runtime (vitest transpiles on import),
 *   not at typecheck; the pin test in `tests/timeouts_catalogue_7446.test.ts`
 *   exercises the resolvers directly.
 * - `tests/catalog_definitions_6604.test.ts` enumerates only
 *   `config/catalog/<layer>/*.json`, so a root file does not break it.
 * - The universal resolver census (`tests/universal_resolver_census_6528.test.ts`)
 *   pins `src/` resolvers; this module is outside its scan.
 *
 * SHAPE — the feed-knob idiom (`src/supra/supraflo/config/feedJobTimeouts.ts`,
 * #3992/#4312) reused verbatim: a defaults table, one env knob per bound,
 * and resolvers that refuse an invalid knob BY NAME (naming the knob and the
 * raw value) — never silently treating it as the default, another bound, or
 * "no deadline".
 *
 * CONSUMPTION — `TEST_TIMEOUTS` is the resolved table (defaults overlaid
 * with `process.env` at import) and is what `vite.config.ts` and test files
 * import: one import, one named value per site. `TEST_TIMEOUT_DEFAULTS` is
 * the raw defaults table the pin test asserts against;
 * `resolveTestTimeouts(env)` is the pure resolver the pin test drives with
 * synthetic envs. `TIMEOUTS` is the catalogue grouping by family — later
 * slices add their families here as the old modules are deleted.
 */

/** The resolved bounds for the test family, in milliseconds. */
export interface TestTimeouts {
  /** Vitest `testTimeout` — the default budget for every test. */
  defaultMs: number;
  /** Vitest `hookTimeout` — the default budget for setup/teardown hooks. */
  hookMs: number;
  /** agentic_payments.test.ts — "issues a signed mppx WWW-Authenticate challenge when MPP_SECRET_KEY is set". */
  agenticPaymentsMppChallengeMs: number;
  /** api_zero_do_boundary.test.ts — "every /api/* path the client calls is claimed by a Worker router or the named /api/chat dispatch". */
  apiZeroDoBoundaryClaimedPathsMs: number;
  /** broker_environment_client_2482.test.ts — "clears both stale keys on import and defaults to paper". */
  brokerEnvironmentClientStaleKeysMs: number;
  /** client_mounts_without_buffer_7213.test.tsx — "imports and mounts Chat with globalThis.Buffer deleted". */
  clientMountsWithoutBufferMs: number;
  /** cross_store_consistency_pin_4935.test.ts — "P-A: every projection call is in the audited census". */
  coldDbRunPathMs: number;
  crossStoreConsistencyPinAMs: number;
  /** cross_store_consistency_pin_4935.test.ts — "P-D: reconcile entry points are referenced only from operator paths". */
  crossStoreConsistencyPinDMs: number;
  /** data_foundation_slice2.test.ts — "onLegOutcome receives completed + submitted legs, never skipped/unimplemented". */
  dataFoundationOnLegOutcomeMs: number;
  /** data_foundation_slice2.test.ts — "a throwing callback never fails the run; a failed leg is reported, later legs are not". */
  dataFoundationThrowingCallbackMs: number;
  /** data_lifecycle_recreate_4383.test.ts — "a failed D1 batch yields a truthful partial report and a safe re-run" (#6683-era 120s literal, 2026-12-06). */
  d1RecreateRetryMs: number;
  /** data_lifecycle_recreate_4383.test.ts — "a second run is a no-op on both legs". NEW in this slice: the test had no budget and timed out twice on 2026-12-07; 120_000 matches its neighbour, per the Dec 7 investigation's recommendation. */
  d1RecreateSecondRunMs: number;
  /** data_lifecycle_recreate_4383.test.ts — "requires confirmText CLEAN PLATFORM and auditConfirm, and fans out to every member instance" (60s literal, 2026-12-05, #6683). */
  d1RecreatePlatformScopeMs: number;
  /** factor8_fail_closed_probes_2860.test.ts — "refuses submission when the lock probe cannot answer". */
  factor8FailClosedProbeMs: number;
  /** iaaa_do_exit_7195.test.ts — "CONCURRENCY PROOF: N concurrent consumes on separate file-backed connections yield exactly one winner". */
  iaaaDoExitConcurrencyProofMs: number;
  /** iaaa_do_exit_7195.test.ts — "the same-value trap: claimants passing the SAME value still yield exactly one winner". */
  iaaaDoExitSameValueTrapMs: number;
  /** market_data_research.test.ts — "offline research report rejects — no non-live report is assembled". */
  marketDataResearchReportMs: number;
  /** omnichannel_trading.test.ts — "handles portfolio balance inquiries via email". */
  omnichannelTradingPortfolioBalanceMs: number;
  /** operation-generation.generated.contract.medium.i2.test.ts — "generator reads definitions directly and is wired into build/gen:check/pins" (spawns the full generator --check subprocess). */
  operationGenerationGenCheckMs: number;
  /** options_flow_925.test.ts — "GET /live with all sources failing returns empty flows + dataUnavailable". */
  optionsFlow925LiveMs: number;
  /** options_flow_925.test.ts — "GET /summary with all sources failing returns zero totals + dataUnavailable". */
  optionsFlow925SummaryMs: number;
  /** options_flow_provenance.test.ts — "GET /live with all sources failing returns empty + dataUnavailable, never generated samples". */
  optionsFlowProvenanceLiveMs: number;
  /** options_flow_provenance.test.ts — "GET /historical discloses that no historical tape exists". */
  optionsFlowProvenanceHistoricalMs: number;
  /** screen_run_lock_1993.test.ts — "refuses submission while a monolithic run holds the lock". */
  screenRunLockRefusesSubmissionMs: number;
  /** screen_run_lock_1993.test.ts — "submits when no run holds the lock". */
  screenRunLockSubmitsMs: number;
  /** store_op_metrics.test.ts — "emits a failed record when the store call times out". */
  /** trading-boundary.test.ts — "the boundary index re-exports the capabilities external code used". */
  tradingBoundaryReExportsMs: number;
  /** trading-boundary.test.ts — "MAX_SCAN_SYMBOLS is pinned to the options binding, not the screener one". */
  tradingBoundaryMaxScanSymbolsMs: number;
  /** turn_step_timeout_5423.test.ts — "a step that exceeds stepMs aborts with a named TimeoutError". */
  turnStepExceedsStepMs: number;
  /** turn_step_timeout_5423.test.ts — "the timer is per-step: a fast first step does not consume the second step's budget". */
  turnStepPerStepTimerMs: number;
  /** turn_step_timeout_5423.test.ts — "the step-count cap still binds alongside the timeout". */
  turnStepCountCapMs: number;
  /** unidirectional_do_boundary.test.ts — "no direct DO calls outside the allowlist". */
  unidirectionalDoBoundaryDirectCallsMs: number;
  /** unidirectional_do_boundary.test.ts — "no direct banned value-imports outside the allowlist". */
  unidirectionalDoBoundaryBannedImportsMs: number;
  /** unidirectional_do_boundary.test.ts — "no transitive value-import of cloudflareActorGateway outside the allowlist". */
  unidirectionalDoBoundaryTransitiveImportMs: number;
  /** universal_resolver_census_6528.test.ts — "no test-only or scripts-only resolver is counted as production". */
  universalResolverCensusMs: number;
  /** commercial_url_catalog_2846.test.ts — full-tree commercial path literal scan (2846). Full-shard coverage contention inflates intrinsic cost ~5x (measured 2026-12-21, #8023 shard 2/4 main-level break); 120_000 restores headroom without touching assertions. */
  commercialUrlCatalogScanMs: number;
  /** console_migration_ratchet_3515.test.ts — "no file exceeds its pinned ceiling; new files must be at zero". Full-shard coverage contention inflates intrinsic cost ~5x (measured 2026-12-21, #8023 shard 2/4 main-level break); 120_000 restores headroom without touching assertions. */
  consoleMigrationRatchetCeilingMs: number;
  /** screener_execution_context_single_definition_6714.test.ts — "exactly one ScreenerExecutionContext definition exists in src/, at the canonical file, exported". Full-shard coverage contention inflates intrinsic cost ~5x (measured 2026-12-21, #8023 shard 2/4 main-level break); 120_000 restores headroom without touching assertions. */
  screenerExecutionContextSingleDefinitionMs: number;
  /** orchestrator-actor-cutover.test.ts — "route parity across the golden corpus, now on the real class" (#8088 mock-D1 heaviness). Full-shard coverage contention inflates intrinsic cost ~5x (measured 2026-12-21, #8023 shard 2/4 main-level break); 120_000 restores headroom without touching assertions. */
  orchestratorActorCutoverRouteParityMs: number;
  /** universal_context_census_6528.test.ts — "no test-only *Context definition exists". Full-shard coverage contention inflates intrinsic cost ~5x (measured 2026-12-21, #8023 shard 2/4 main-level break); 120_000 restores headroom without touching assertions. */
  universalContextCensusMs: number;
  /** one_way_census_7048.test.ts — "capability descriptors validate against the one SupraReg Zod schema". Full-shard coverage contention inflates intrinsic cost ~5x (measured 2026-12-21, #8023 shard 2/4 main-level break); 120_000 restores headroom without touching assertions. */
  oneWayCapabilityDescriptorsMs: number;
  /** supratap_alpaca_provider_8043.test.ts — "barrel exposes the data surface" (120s literal on main, catalogued #7800 recomposition). */
  supratapAlpacaBarrelMs: number;
  /** supratap_providers_ynp_8046.test.ts — "strategy registry is keyed by seed adapterKind with precedence" (120s literal on main, catalogued #7800 recomposition). */
  supratapProvidersRegistryMs: number;
}

/**
 * The DEFAULTS table for the test family's bounds, in milliseconds — the
 * values recorded on issue #7446, moved from `vite.config.ts` (the 25s
 * global default + hook budget) and the 31 per-test literals surveyed on
 * 2026-12-09 (see `~/workspace/tmp-issues/7446-regressions-analysis.md`),
 * plus the one missing budget (the second-run recreate test, 120_000).
 * This is the fallback only: consumers read the resolved `TEST_TIMEOUTS`,
 * which overlays these defaults with the env knobs below.
 */
export const TEST_TIMEOUT_DEFAULTS: TestTimeouts = {
  defaultMs: 25_000,
  hookMs: 25_000,
  agenticPaymentsMppChallengeMs: 60_000,
  apiZeroDoBoundaryClaimedPathsMs: 120_000,
  brokerEnvironmentClientStaleKeysMs: 120_000,
  clientMountsWithoutBufferMs: 60_000,
  coldDbRunPathMs: 120_000,
  crossStoreConsistencyPinAMs: 120_000,
  crossStoreConsistencyPinDMs: 120_000,
  dataFoundationOnLegOutcomeMs: 120_000,
  dataFoundationThrowingCallbackMs: 120_000,
  d1RecreateRetryMs: 120_000,
  d1RecreateSecondRunMs: 120_000,
  d1RecreatePlatformScopeMs: 60_000,
  factor8FailClosedProbeMs: 120_000,
  iaaaDoExitConcurrencyProofMs: 30_000,
  iaaaDoExitSameValueTrapMs: 30_000,
  marketDataResearchReportMs: 15_000,
  omnichannelTradingPortfolioBalanceMs: 25_000,
  operationGenerationGenCheckMs: 180_000,
  optionsFlow925LiveMs: 30_000,
  optionsFlow925SummaryMs: 30_000,
  optionsFlowProvenanceLiveMs: 30_000,
  optionsFlowProvenanceHistoricalMs: 30_000,
  screenRunLockRefusesSubmissionMs: 60_000,
  screenRunLockSubmitsMs: 60_000,
  tradingBoundaryReExportsMs: 120_000,
  tradingBoundaryMaxScanSymbolsMs: 120_000,
  turnStepExceedsStepMs: 10_000,
  turnStepPerStepTimerMs: 10_000,
  turnStepCountCapMs: 10_000,
  unidirectionalDoBoundaryDirectCallsMs: 120_000,
  unidirectionalDoBoundaryBannedImportsMs: 120_000,
  unidirectionalDoBoundaryTransitiveImportMs: 300_000,
  universalResolverCensusMs: 120_000,
  commercialUrlCatalogScanMs: 120_000,
  consoleMigrationRatchetCeilingMs: 120_000,
  screenerExecutionContextSingleDefinitionMs: 120_000,
  orchestratorActorCutoverRouteParityMs: 120_000,
  universalContextCensusMs: 120_000,
  oneWayCapabilityDescriptorsMs: 120_000,
  supratapAlpacaBarrelMs: 120_000,
  supratapProvidersRegistryMs: 120_000,
};

/**
 * The env knobs, one per bound (#7446). An operator changes a bound by
 * setting its knob — no code change, no redeploy of this module. Values are
 * milliseconds; a knob holds either a decimal string ("60000") or a number
 * (120000).
 */
export const TEST_TIMEOUT_KNOBS: Record<keyof TestTimeouts, string> = {
  defaultMs: "TEST_TIMEOUT_DEFAULT_MS",
  hookMs: "TEST_TIMEOUT_HOOK_MS",
  agenticPaymentsMppChallengeMs: "TEST_TIMEOUT_AGENTIC_PAYMENTS_MPP_CHALLENGE_MS",
  apiZeroDoBoundaryClaimedPathsMs: "TEST_TIMEOUT_API_ZERO_DO_BOUNDARY_CLAIMED_PATHS_MS",
  brokerEnvironmentClientStaleKeysMs: "TEST_TIMEOUT_BROKER_ENVIRONMENT_CLIENT_STALE_KEYS_MS",
  clientMountsWithoutBufferMs: "TEST_TIMEOUT_CLIENT_MOUNTS_WITHOUT_BUFFER_MS",
  coldDbRunPathMs: "TEST_TIMEOUT_COLD_DB_RUN_PATH_MS",
  crossStoreConsistencyPinAMs: "TEST_TIMEOUT_CROSS_STORE_CONSISTENCY_PIN_A_MS",
  crossStoreConsistencyPinDMs: "TEST_TIMEOUT_CROSS_STORE_CONSISTENCY_PIN_D_MS",
  dataFoundationOnLegOutcomeMs: "TEST_TIMEOUT_DATA_FOUNDATION_ON_LEG_OUTCOME_MS",
  dataFoundationThrowingCallbackMs: "TEST_TIMEOUT_DATA_FOUNDATION_THROWING_CALLBACK_MS",
  d1RecreateRetryMs: "TEST_TIMEOUT_D1_RECREATE_RETRY_MS",
  d1RecreateSecondRunMs: "TEST_TIMEOUT_D1_RECREATE_SECOND_RUN_MS",
  d1RecreatePlatformScopeMs: "TEST_TIMEOUT_D1_RECREATE_PLATFORM_SCOPE_MS",
  factor8FailClosedProbeMs: "TEST_TIMEOUT_FACTOR8_FAIL_CLOSED_PROBE_MS",
  iaaaDoExitConcurrencyProofMs: "TEST_TIMEOUT_IAAA_DO_EXIT_CONCURRENCY_PROOF_MS",
  iaaaDoExitSameValueTrapMs: "TEST_TIMEOUT_IAAA_DO_EXIT_SAME_VALUE_TRAP_MS",
  marketDataResearchReportMs: "TEST_TIMEOUT_MARKET_DATA_RESEARCH_REPORT_MS",
  omnichannelTradingPortfolioBalanceMs: "TEST_TIMEOUT_OMNICHANNEL_TRADING_PORTFOLIO_BALANCE_MS",
  operationGenerationGenCheckMs: "TEST_TIMEOUT_OPERATION_GENERATION_GEN_CHECK_MS",
  optionsFlow925LiveMs: "TEST_TIMEOUT_OPTIONS_FLOW_925_LIVE_MS",
  optionsFlow925SummaryMs: "TEST_TIMEOUT_OPTIONS_FLOW_925_SUMMARY_MS",
  optionsFlowProvenanceLiveMs: "TEST_TIMEOUT_OPTIONS_FLOW_PROVENANCE_LIVE_MS",
  optionsFlowProvenanceHistoricalMs: "TEST_TIMEOUT_OPTIONS_FLOW_PROVENANCE_HISTORICAL_MS",
  screenRunLockRefusesSubmissionMs: "TEST_TIMEOUT_SCREEN_RUN_LOCK_REFUSES_SUBMISSION_MS",
  screenRunLockSubmitsMs: "TEST_TIMEOUT_SCREEN_RUN_LOCK_SUBMITS_MS",
  tradingBoundaryReExportsMs: "TEST_TIMEOUT_TRADING_BOUNDARY_RE_EXPORTS_MS",
  tradingBoundaryMaxScanSymbolsMs: "TEST_TIMEOUT_TRADING_BOUNDARY_MAX_SCAN_SYMBOLS_MS",
  turnStepExceedsStepMs: "TEST_TIMEOUT_TURN_STEP_EXCEEDS_STEP_MS",
  turnStepPerStepTimerMs: "TEST_TIMEOUT_TURN_STEP_PER_STEP_TIMER_MS",
  turnStepCountCapMs: "TEST_TIMEOUT_TURN_STEP_COUNT_CAP_MS",
  unidirectionalDoBoundaryDirectCallsMs: "TEST_TIMEOUT_UNIDIRECTIONAL_DO_BOUNDARY_DIRECT_CALLS_MS",
  unidirectionalDoBoundaryBannedImportsMs: "TEST_TIMEOUT_UNIDIRECTIONAL_DO_BOUNDARY_BANNED_IMPORTS_MS",
  unidirectionalDoBoundaryTransitiveImportMs: "TEST_TIMEOUT_UNIDIRECTIONAL_DO_BOUNDARY_TRANSITIVE_IMPORT_MS",
  universalResolverCensusMs: "TEST_TIMEOUT_UNIVERSAL_RESOLVER_CENSUS_MS",
  commercialUrlCatalogScanMs: "TEST_TIMEOUT_COMMERCIAL_URL_CATALOG_SCAN_MS",
  consoleMigrationRatchetCeilingMs: "TEST_TIMEOUT_CONSOLE_MIGRATION_RATCHET_CEILING_MS",
  screenerExecutionContextSingleDefinitionMs: "TEST_TIMEOUT_SCREENER_EXECUTION_CONTEXT_SINGLE_DEFINITION_MS",
  orchestratorActorCutoverRouteParityMs: "TEST_TIMEOUT_ORCHESTRATOR_ACTOR_CUTOVER_ROUTE_PARITY_MS",
  universalContextCensusMs: "TEST_TIMEOUT_UNIVERSAL_CONTEXT_CENSUS_MS",
  oneWayCapabilityDescriptorsMs: "TEST_TIMEOUT_ONE_WAY_CAPABILITY_DESCRIPTORS_MS",
  supratapAlpacaBarrelMs: "TEST_TIMEOUT_SUPRATAP_ALPACA_BARREL_MS",
  supratapProvidersRegistryMs: "TEST_TIMEOUT_SUPRATAP_PROVIDERS_REGISTRY_MS",
};

/**
 * Resolve one bound from its env knob (#7446), in the feed-knob idiom (an
 * env record passed in, fallback to the recorded default — cf.
 * resolveFeedJobTimeoutMs in feedJobTimeouts.ts). Absent knob ⇒ the default.
 * A present knob must name a positive finite number of milliseconds;
 * anything else is a configuration error, refused by NAME (naming the knob
 * and the raw value) — never silently treated as the default, another bound,
 * or "no deadline".
 */
export function resolveTestTimeoutMs(
  env: Record<string, unknown>,
  knob: string,
  fallback: number,
): number {
  const raw = env[knob];
  if (raw === undefined) return fallback;
  const parsed = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : Number.NaN;
  if (!Number.isFinite(parsed) || parsed <= 0) {
    const shown = typeof raw === "string" ? `"${raw}"` : String(raw);
    throw new Error(
      `Invalid ${knob} value ${shown}: the bound must be a positive finite number of milliseconds.`,
    );
  }
  return parsed;
}

/**
 * Resolve all test-family bounds from env (#7446). Each knob is
 * independent: a set knob overrides only its own bound, the rest fall back
 * to TEST_TIMEOUT_DEFAULTS per bound.
 */
export function resolveTestTimeouts(
  env: Record<string, unknown> = {},
): TestTimeouts {
  const resolved = {} as TestTimeouts;
  for (const key of Object.keys(TEST_TIMEOUT_DEFAULTS) as (keyof TestTimeouts)[]) {
    resolved[key] = resolveTestTimeoutMs(env, TEST_TIMEOUT_KNOBS[key], TEST_TIMEOUT_DEFAULTS[key]);
  }
  return resolved;
}

/**
 * The resolved test-family bounds — the defaults overlaid with the operator's
 * env knobs at import time. This is what `vite.config.ts` and the test files
 * consume: one import, one named value per site. A bad knob throws at import
 * (fail-closed, by name) rather than letting the suite run on a silently
 * wrong budget.
 */
export const TEST_TIMEOUTS: TestTimeouts = resolveTestTimeouts(process.env);

/**
 * The catalogue: one defaults table grouped by family. Slice 1 (#7446)
 * carries the test family only; later slices of #7445 add their families
 * here as the old modules are deleted (feed, stage, chatAwait, research,
 * turnStep, polling, retry, workflow) — one table, zero timeout literals
 * outside it.
 */
export const TIMEOUTS = {
  test: TEST_TIMEOUT_DEFAULTS,
} as const;

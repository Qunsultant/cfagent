/**
 * Issue #1815: Feature Flag Port (ADR 0006).
 *
 * Domain code depends ONLY on these interfaces. This module is
 * deliberately free of any Cloudflare runtime types, any provider
 * binding references, and any environment variable inspection.
 *
 * The composition root (src/features/createFeatureFlagPort.ts) wires
 * provider adapters (cloud native, environment variables, or
 * in-memory mocks) to this port; domain code never touches the adapter.
 */

export type FeatureFlag =
  | "screener"
  | "options_research"
  | "autopilot"
  | "trading_orders"
  | "voice_trading"
  | "social_publishing"
  | "nlq"
  | "payments"
  // Issue #2043: cfpay monetization gate. Default off (fail-closed).
  // Provider key "monetization": OFF = free path, ON = payment
  // workflow gate (per run-request, testnet only until gates pass).
  | "monetization"
  | "schedules"
  // Issue #1997: goal-screen workflow path. Default off (fail-closed).
  | "goal_workflow"
  | "enrichment_alpaca"
  // Issue #2049: PaymentWorkflow assurance page. Provider key
  // "payment_assurance": default ON since issue #2054 (OFF only on
  // explicit disable); ON = assurance page visible (test-only, fake
  // seams).
  | "payment_assurance"
  // Issue #2596 (Options Screener product programme, slice 1):
  // parent flag for the whole options product line. Its own parent
  // is options_research (see OPTIONS_PRODUCT_FLAG_PARENTS), so an
  // absent options_screener inherits options_research.
  | "options_screener"
  // Issue #2596: one kill-switch flag per options sub-product.
  // An explicitly OFF flag always wins; an absent flag inherits
  // options_screener (see OPTIONS_PRODUCT_FLAG_PARENTS). These are
  // rollout/kill-switch flags, not behaviour changes.
  | "options_contract_screen"
  | "options_strategy_panel"
  | "options_best_trade"
  | "options_compare"
  | "options_llm_ideas"
  | "options_llm_evaluate"
  | "options_discovery"
  | "options_scheduled"
  | "options_flows"
  | "options_iv_history"
  // Issue #2853 (programme #3216, gap G2): broker panel contract.
  // Rollout/kill-switch flag for the neutral broker panels; an
  // absent value inherits options_screener (see
  // OPTIONS_PRODUCT_FLAG_PARENTS), an explicit OFF always wins.
  | "broker_panel_contract"
  // Issue #5122 (#5109 S8): flagship cutover flag for the nightly
  // OODA research engine job (`research:<runId>`). OFF rolls back to
  // the direct pipeline entry.
  | "research_engine_cutover"
  /**
   * Issue #5915 — the ONLY way to run the nightly research job outside the
   * engine. Named for what it does (a direct rollback), default off, and
   * deliberately not the old cutover flag: ordinary configuration can no
   * longer turn the engine off, because the direct path fabricates stage
   * rows and has no stage control.
   */
  | "research_engine_direct_rollback"
  // Issue #4249 ([3122] agentic scheduling): one flag per scheduling
  // entry point. schedule_chat gates schedule requests from the chat
  // (the schedule.* A2A ops); schedule_nlq gates the NLQ schedule
  // intents (nlq.execute's scheduling plans). Defaults: chat ON
  // (the default channel, listed first), NLQ OFF (secondary).
  | "schedule_chat"
  | "schedule_nlq"
  // Issue #6115 (S1 referential spine): the D1 FK-enforcement gate.
  // Default OFF (fail-closed): flag OFF = the pragma is never issued
  // and writes behave exactly as today; flag ON = `PRAGMA
  // foreign_keys = ON` once per D1 session, so the 53 REFERENCES of
  // migration 0109 are enforced. Reversible: flip OFF to roll back.
  | "d1_fk_enforcement";

export const DEFAULT_MONETIZATION_FLAG_VALUE = false;

/**
 * Issue #4249: the scheduling-channel defaults, in one home (the
 * adapters and the channel gate read these, never literals).
 * Chat is the default channel (ON when unconfigured); NLQ is
 * secondary and OFF when unconfigured.
 */
export const DEFAULT_SCHEDULE_CHAT_FLAG_VALUE = true;
export const DEFAULT_SCHEDULE_NLQ_FLAG_VALUE = false;

export const ALL_FEATURE_FLAGS: readonly FeatureFlag[] = [
  "screener",
  "options_research",
  "autopilot",
  "trading_orders",
  "voice_trading",
  "social_publishing",
  "nlq",
  "payments",
  // Issue #2742 / #4613: single monetization default (ON).
  "monetization",
  "schedules",
  // Issue #1888: Alpaca enrichment selector. Default off (fail-closed)
  // means Yahoo enrichment is active; flipping this flag on selects
  // Alpaca-primary-with-Yahoo-fallback with no code change.
  "enrichment_alpaca",
  // Issue #1997: goal-screen workflow path. Default off (fail-closed);
  // flag OFF = the direct engine, flag ON = the staged goal flow.
  "goal_workflow",
  // Issue #2049: PaymentWorkflow assurance page, registered here.
  // Default is ON since issue #2054 (adapters); an explicit
  // disable still wins everywhere.
  "payment_assurance",
  // Issue #2596: options product line (parent + per-product flags).
  // Defaults are resolved by inheritance in the adapters, never here:
  // an absent flag inherits its parent, an explicit OFF always wins.
  "options_screener",
  "options_contract_screen",
  "options_strategy_panel",
  "options_best_trade",
  "options_compare",
  "options_llm_ideas",
  "options_llm_evaluate",
  "options_discovery",
  "options_scheduled",
  "options_flows",
  "options_iv_history",
  // Issue #2853: broker panel contract (inherits options_screener).
  "broker_panel_contract",
  // Issue #5122: flagship cutover flag for research:<runId>.
  "research_engine_cutover",
  "research_engine_direct_rollback",
  // Issue #4249: agentic-scheduling channels — chat (default ON) and
  // NLQ (default OFF). Registered here; evaluated through the
  // FeatureFlagPort; no second flag mechanism.
  "schedule_chat",
  "schedule_nlq",
  // Issue #6115 (S1 referential spine): the D1 FK-enforcement gate.
  // Default OFF; evaluated through the FeatureFlagPort like every
  // other flag (see the type comment above).
  "d1_fk_enforcement",
] as const;

/**
 * Issue #2596: parent flag for each options product flag.
 *
 * Inheritance chain (resolved by every adapter, not by callers):
 *   per-product flag (absent) -> options_screener (absent)
 *   -> options_research -> the adapter's normal default for that flag.
 * An explicitly set per-product flag (ON or OFF) never consults its
 * parent, so an explicit OFF always wins even when the parent is ON.
 * Stock screener products need no new flag: the stock screener and
 * the strategy scanner are already gated by "screener".
 */
export const OPTIONS_PRODUCT_FLAG_PARENTS: Readonly<
  Record<string, FeatureFlag>
> = {
  options_screener: "options_research",
  options_contract_screen: "options_screener",
  options_strategy_panel: "options_screener",
  options_best_trade: "options_screener",
  options_compare: "options_screener",
  options_llm_ideas: "options_screener",
  options_llm_evaluate: "options_screener",
  options_discovery: "options_screener",
  options_scheduled: "options_screener",
  options_flows: "options_screener",
  options_iv_history: "options_screener",
} as const;

export function getOptionsProductParentFlag(
  flag: string
): FeatureFlag | null {
  return OPTIONS_PRODUCT_FLAG_PARENTS[flag] ?? null;
}

/**
 * Issue #2853: flags that inherit a parent but are NOT options
 * sub-products. They are kept out of OPTIONS_PRODUCT_FLAG_PARENTS so
 * that map keeps its meaning ("the parent and one flag per options
 * sub-product", pinned by tests/options_product_slice1.test.ts).
 * `broker_panel_contract` inherits the options product tree because
 * the broker panels live inside it today; when a broker-neutral shell
 * owns them, only this mapping changes.
 */
export const SURFACE_FLAG_PARENTS: Readonly<Record<string, FeatureFlag>> = {
  broker_panel_contract: "options_screener",
} as const;

/** The one parent lookup every adapter uses (#2596 + #2853). */
export function getFeatureFlagParent(flag: string): FeatureFlag | null {
  return OPTIONS_PRODUCT_FLAG_PARENTS[flag] ?? SURFACE_FLAG_PARENTS[flag] ?? null;
}

const KNOWN_FLAGS = new Set<string>(ALL_FEATURE_FLAGS);

export function isKnownFeatureFlag(flag: string): flag is FeatureFlag {
  return KNOWN_FLAGS.has(flag);
}

export interface FeatureEvaluationContext {
  userId?: string;
  userLogin?: string;
  environment?: string;
  [key: string]: unknown;
}

/**
 * Issue #4260 ([3121] surface the scheduling-channel flags): the
 * result of a flag write through the port. A write is OPTIONAL on
 * the port — adapters whose source is operator-owned (the provider
 * dashboard, environment variables) cannot persist a
 * runtime write and simply do not implement it; the caller reports
 * FLAG_WRITE_UNSUPPORTED instead of inventing a second store.
 */
export type FeatureFlagWriteCode = "FLAG_WRITE_UNSUPPORTED" | "UNKNOWN_FLAG";

export type FeatureFlagWriteResult =
  | { ok: true }
  | { ok: false; code: FeatureFlagWriteCode; message: string };

/**
 * Port interface for feature flag evaluation.
 * Conforms to OpenFeature provider evaluation semantics.
 */
export interface FeatureFlagPort {
  /**
   * Returns whether a named feature flag is enabled for the given context.
   * Must fail closed (return false) on unknown flags, missing config, or provider errors.
   */
  isEnabled(flag: string, context?: FeatureEvaluationContext): Promise<boolean>;

  /**
   * Evaluates all known feature flags and returns a map of flag name to boolean status.
   */
  getAllFlags(context?: FeatureEvaluationContext): Promise<Record<FeatureFlag, boolean>>;

  /**
   * Issue #4260: persist a flag value through the one flag mechanism.
   * Optional — only adapters with a writable backing (today the
   * in-memory adapter) implement it. Adapters over operator-owned
   * sources (provider dashboard, env vars) leave it absent; callers
   * must treat the absence as FLAG_WRITE_UNSUPPORTED, never as a
   * reason to build a second flag store.
   */
  setEnabled?(
    flag: string,
    enabled: boolean,
    context?: FeatureEvaluationContext,
  ): Promise<FeatureFlagWriteResult>;
}

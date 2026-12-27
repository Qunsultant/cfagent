// superseded-by: src/supra/suprareg/seeds/pickers.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * #7954 — platform picker seed definitions (SupraReg seed home).
 * The one definition list per picker axis; suprareg/catalogue/*
 * are derived projections of these rows, never literal copies.
 * Research-service definitions live in suprares/seeds (research
 * owned); broker/provider/universe/index/sector/pattern/strategy/
 * job pickers derive from their owning capability seeds.
 */
export interface PickerSeedDefinition {
  id: string;
  shortName: string;
  description: string;
  capability: string;
}
const d = (id: string, shortName: string, description: string, capability: string): PickerSeedDefinition =>
  ({ id, shortName, description, capability });

export const ACCOUNT_TYPE_DEFINITIONS: readonly PickerSeedDefinition[] = [
  d("margin", "margin", "Account type margin.", "account"),
  d("cash", "cash", "Account type cash.", "account"),
  d("retirement", "retirement", "Account type retirement.", "account"),
];
export const ASSET_TYPE_DEFINITIONS: readonly PickerSeedDefinition[] = [
  d("stock", "stock", "Asset type stock.", "asset"),
  d("options", "options", "Asset type options.", "asset"),
  d("futures", "futures", "Asset type futures.", "asset"),
  d("forex", "forex", "Asset type forex.", "asset"),
  d("crypto", "crypto", "Asset type crypto.", "asset"),
  d("bonds", "bonds", "Asset type bonds.", "asset"),
  d("commodities", "commodities", "Asset type commodities.", "asset"),
];
export const CHANNEL_DEFINITIONS: readonly PickerSeedDefinition[] = [
  d("email", "Email", "Delivery by email.", "delivery"),
  d("slack", "Slack", "Delivery to a Slack channel.", "delivery"),
  d("webhook", "Webhook", "Delivery to a webhook URL.", "delivery"),
  d("chat", "Chat", "Delivery in chat.", "delivery"),
  d("ui", "UI", "Delivery in the app UI.", "delivery"),
];
export const HORIZON_DEFINITIONS: readonly PickerSeedDefinition[] = [
  d("intraday", "intraday", "Trading horizon intraday.", "horizon"),
  d("day", "day", "Trading horizon day.", "horizon"),
  d("swing", "swing", "Trading horizon swing.", "horizon"),
  d("position", "position", "Trading horizon position.", "horizon"),
];
export const MODE_DEFINITIONS: readonly PickerSeedDefinition[] = [
  "ads", "payments", "apiIngress", "asyncJob", "chatNlq", "etrade",
  "goalChain", "httpDelivery", "jobList", "knowledge", "memory",
  "marketData", "nlq", "otel", "screener", "schedule", "trading",
].map((id) => d(id, id, `Mode family ${id}; switches externalized in config.`, "mode"));
export const REPORT_FORMAT_DEFINITIONS: readonly PickerSeedDefinition[] = [
  d("pdf", "PDF", "Report format pdf.", "report"),
  d("xlsx", "XLSX", "Report format xlsx.", "report"),
  d("csv", "CSV", "Report format csv.", "report"),
];
export const SESSION_DEFINITIONS: readonly PickerSeedDefinition[] = [
  d("pre-market", "Pre-market", "Pre-market session.", "session"),
  d("regular", "Regular", "Regular trading session.", "session"),
  d("after-hours", "After-hours (EXTO)", "Extended-hours trading.", "session"),
  d("overnight", "Overnight 24h", "Round-the-clock session.", "session"),
];
export const TIER_PLAN_DEFINITIONS: readonly PickerSeedDefinition[] = [
  d("free", "Free", "Free plan.", "plan"),
  d("pay-per-use", "PayPerUse", "Pay per use / credits.", "plan"),
  d("subscribed", "Subscribed", "Subscription plan.", "plan"),
];

/** #8016 — typed mode axes, defined once here (SupraReg seed home).
 * MODES above is the platform mode-family picker; the axes below are
 * the values a run actually selects. Catalogue/modes.ts derives the
 * typed lists; the vocabulary mode axis, screener data-mode
 * type/options and screen-mode enum all derive from them. */
export interface ModeSeedDefinition {
  id: string;
  label: string;
  description: string;
}
const mode = <const I extends string>(id: I, label: string, description: string) =>
  ({ id, label, description });

/** Broker account modes a job may select (the vocabulary `mode` axis). */
export const BROKER_MODE_DEFINITIONS = [
  mode("paper", "Paper", "Paper-trading account mode."),
  mode("live", "Live", "Live-trading account mode."),
] as const satisfies readonly ModeSeedDefinition[];

/** Screener data modes: which data/broker combination a screen run uses. */
export const SCREENER_DATA_MODE_DEFINITIONS = [
  mode("broker-yahoo", "Broker + Yahoo",
    "Yahoo market data with the tenant broker as execution context."),
  mode("yahoo-only", "Yahoo only (no broker)",
    "Yahoo market data, no broker involved."),
] as const satisfies readonly ModeSeedDefinition[];

/** Screen execution modes. */
export const SCREEN_MODE_DEFINITIONS = [
  mode("deterministic", "Deterministic", "Deterministic screen execution."),
  mode("non-deterministic", "Non-deterministic",
    "Non-deterministic screen execution (async only)."),
] as const satisfies readonly ModeSeedDefinition[];

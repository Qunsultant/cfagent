/**
 * SupraExp public surface (#7534) — the barrel, only importable entry.
 * Consumers import via the @supra/exp alias; no deep imports (SW-45).
 *
 * First occupant: the navigation registry (config/nav-config.json) —
 * configuration as data (SupraSet discipline). The registry is the one
 * home for every surface's URL; routes.ts and navConfig.ts read it
 * through this barrel, never by path.
 */
export { navConfigData } from "./config/navConfigData";
export {
  useUrlSyncedTabs,
  type UseUrlSyncedTabsOptions,
  type UseUrlSyncedTabsResult,
} from "./shell/useUrlSyncedTabs";
export * from "./hubs/equityhub/paidScreenSubmit";

/**
 * The Fluent seam (#7788): Microsoft Fluent wrapped once behind
 * this barrel. Pages consume these SupraExp components; only
 * ./seam/fluent.tsx imports @fluentui; ./seam/generatedForm.tsx is
 * the sole @rjsf importer (#7838 Slice 2).
 */
export * from "./seam";
export * from "./generated";
export * from "./composition";
export * from "./hubs";
export * from "./invhub";
export { didProofSignatureDisplay, NO_PROOF_SIGNATURE_MESSAGE } from "./core/didProofCard";
export { safeNumberFormat, safePriceFormat } from "./core/formatters";
export * from "./data-lifecycle/dataLifecycleApi";
export {
  nextTableSort,
  sortTableRows,
  tableSortAria,
  type SortDirection,
  type TableSort,
} from "./core/tableSort";
// Reply completeness (#7614 architecture conformance): pure detector +
// closing-summary builder consumed by SupraVia chat turns via this barrel.
export { auditReplyCompleteness, synthesizeToolTurnSummary } from "./core/replyCompleteness";
// Platform-context nav merge (#6151): selection ∩ availability, pure core
export { mergeVisibleTabs } from "./core/platformContextNav";

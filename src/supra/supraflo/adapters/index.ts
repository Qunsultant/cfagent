/** SupraFlo adapters — D1 adapters landing per DO-exit census 2026-12-15 (#7530): UnifiedSchedule, CancelPreview, AutopilotState. */
/**
 * SupraFlo adapters (#7654 §4 layout): implementations of
 * SupraFlo ports against platform services live with their
 * hosts (Workflow runtime R2, D1 stores); no adapter is
 * constructed in core. This barrel names the seam.
 */
export const SUPRAFLO_ADAPTERS = [] as const;
export * from "./d1CancelPreviewAdapter";

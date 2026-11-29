/**
 * Issue #6733 — DEPRECATED re-export shim. The sector vocabulary
 * moved to `src/data/sectorIds.ts` (see its header): the #290
 * trading boundary forbids modules outside `src/trading/` from
 * importing a trading-internal path, and the services that need
 * these keys live outside it. This shim keeps the old path
 * resolving for any importer that still names it; the single
 * source of truth is `src/data/sectorIds.ts`. Do not add names
 * here — add them to the leaf.
 */
export * from "../data/sectorIds";

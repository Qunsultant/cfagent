/**
 * SupraReg usage (#7558 home; writers land in slice 4, #7545).
 *
 * Usage-by-id is part of the registry contract today:
 * CatalogStore.recordUsage / listUsage (core/catalogPorts.ts,
 * store/d1CatalogAdapter.ts, strategy_usage table). Slice 4 adds
 * the run-side writers here; nothing new is built in this move.
 */
export type { CatalogUsageRecord } from "../core/catalogPorts";

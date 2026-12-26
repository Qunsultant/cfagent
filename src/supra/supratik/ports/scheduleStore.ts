/**
 * SupraTik ports — schedule store (#7215).
 *
 * The schedule store is D1 ONLY (owner direction 2026-11-25, FAIL
 * CLOSED): the unified store is built from the bound AGENT_DB and
 * throws when the binding is absent — no DO fallback, no KV
 * fallback. The DO `unified_schedules` table and the `"goals"` KV
 * key are never read or written; D1 starts empty (NO-COPY).
 *
 * This module is the port surface: the store interface, the record
 * shape, and the D1 factory. The DO adapter lives in ../adapters/do.ts
 * and is deprecated.
 */
export {
  createD1UnifiedSchedulePorts,
  createD1UnifiedSchedulePortsFromEnv,
  type D1UnifiedSchedulePortInputs,
  type D1UnifiedSchedulePorts,
} from "../adapters/createUnifiedSchedulePorts";

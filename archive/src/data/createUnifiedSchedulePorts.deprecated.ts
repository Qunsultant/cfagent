/**
 * ARCHIVED 2026-12-23 (SupraTik data-ports home move): zero callers on the
 * old path after consumer repointing in the same PR. Superseded by
 * `src/supra/supratik/adapters/createUnifiedSchedulePorts.ts` behind the `@supra/tik` barrel. Never deleted, never a
 * fallback (deprecation-process.md, gitops section 22).
 */
/**
 * Issue #6503 / #7530 DO-exit — composition root for the
 * unified schedule store. The live store is D1 ONLY:
 * `createD1UnifiedSchedulePorts` builds the D1 adapter from a
 * bound AGENT_DB and THROWS when the binding is absent. There
 * is no DO fallback, ever — an unbound host refuses the
 * schedule control plane rather than silently reading/writing
 * a DO table. No rows are copied — D1 starts empty.
 *
 * #CDO-mha7
 */
import {
  createD1UnifiedScheduleDb,
  D1UnifiedScheduleAdapter,
} from "./d1UnifiedScheduleAdapter";
import type { ScheduleStore } from "./unifiedSchedulePorts";

export interface D1UnifiedSchedulePorts {
  /** The async port adapter over D1 — the live store. */
  unifiedSchedules: ScheduleStore;
}

export interface D1UnifiedSchedulePortInputs {
  /**
   * The bound D1 database (env.AGENT_DB). REQUIRED — a missing
   * binding is a fail-closed error, not a DO fallback (owner
   * decision 2026-11-25, issue #6503).
   */
  d1: D1Database | undefined | null;
}

/**
 * Build the D1 schedule ports from a bound AGENT_DB — the one seam
 * for the AGENT_DB-unbound behavior. It lands fail-closed: an
 * unbound host throws here, at construction, so the schedule
 * control plane refuses instead of silently operating on a DO
 * table that no longer exists as a live store.
 */
export function createD1UnifiedSchedulePorts(
  inputs: D1UnifiedSchedulePortInputs,
): D1UnifiedSchedulePorts {
  if (!inputs.d1) {
    throw new Error(
      "Schedule store unavailable: AGENT_DB is not bound on this host. " +
        "The unified schedule store lives in D1 only (#6503, fail-closed); " +
        "there is no Durable Object fallback — bind AGENT_DB on both DO hosts.",
    );
  }
  return {
    unifiedSchedules: new D1UnifiedScheduleAdapter(
      createD1UnifiedScheduleDb(inputs.d1),
    ),
  };
}

/** #7654 config-port seam: AGENT_DB binding read lives in src/data
 *  (registered port home), never in capability core code. */
export function createD1UnifiedSchedulePortsFromEnv(
  env: { AGENT_DB?: D1Database | null },
): D1UnifiedSchedulePorts {
  return createD1UnifiedSchedulePorts({ d1: env.AGENT_DB });
}

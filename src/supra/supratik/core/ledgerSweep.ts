/**
 * SupraTik core — stale ledger-task sweep, direct (#8628,
 * Orchestrator DO exit).
 *
 * Moved verbatim from OrchestratorAgent.sweepStaleLedgerTasksUnrecorded:
 * each ledger is swept in isolation so one failure cannot block the
 * other; swept tasks end escalated, never auto-rerun. The research
 * executor and screener doors are Worker constructions over D1
 * (#8468), and usage-event retention pruning is the D1 maintenance
 * leg — no Durable Object is addressed. The recording wrapper in
 * callbackExecution records the run once.
 */
import type { Env } from "../../../types";
import { createResearchTaskLedgerFromD1 } from "../../../data/d1ResearchTaskLedgerAdapter";
import { runResearchTaskRecoverySweep } from "../../../services/researchTaskRecoverySweep";
import { createScreenerDoors } from "../../suprares/doors/screenerDoors";
import { pruneUsageEventsMaintenance } from "@supra/lin";
import { structuredLog } from "../config/host";

export interface StaleLedgerSweepResult {
  userLogin: string | null;
  researchSwept: number;
  screenerSwept: number;
  researchPruned: number;
  screenerPruned: number;
}

export interface StaleLedgerSweepHost {
  env: Env;
  /** Stored screener execution-context login, when the host has one. */
  contextUserLogin?: string;
  sessionKey: () => string;
}

/** Run the stale research/screener ledger sweep for one owner. */
export async function sweepStaleLedgerTasksDirect(
  host: StaleLedgerSweepHost,
  payload?: { userLogin?: string },
): Promise<StaleLedgerSweepResult> {
  const userLogin = host.contextUserLogin || payload?.userLogin;
  if (!userLogin) {
    structuredLog.warn("supratik.stale_task_sweep_skipped_no_owner", {
      message: "[SupraTik] Skipping stale-task sweep without an authenticated account owner.",
    });
    return {
      userLogin: null,
      researchSwept: 0,
      screenerSwept: 0,
      researchPruned: 0,
      screenerPruned: 0,
    };
  }
  // Issue #7895 — research recovery is the bounded D1 service
  // sweep (researchTaskRecoverySweep), fired by this SupraTik
  // maintenance dispatch. No ResearchAgent DO call: the ledger
  // lives in D1 and the sweep runs against it directly. The
  // sweep closes stale records as interrupted and prunes
  // terminal records past retention in the same bounded run.
  let researchSwept = 0;
  let researchPruned = 0;
  try {
    const ledger = createResearchTaskLedgerFromD1(host.env);
    if (!ledger) {
      structuredLog.warn("supratik.research_sweep_d1_unbound", {
        message: `[SupraTik] Research task sweep skipped for ${userLogin}: D1 ledger unbound (no AGENT_DB binding)`,
        userLogin,
      });
    } else {
      const sweep = await runResearchTaskRecoverySweep(ledger);
      researchSwept = sweep.recovered.length;
      researchPruned = sweep.pruned.length;
      if (sweep.remaining > 0) {
        structuredLog.warn("supratik.research_sweep_bound_reached", {
          message: `[SupraTik] Research task sweep bound reached for ${userLogin}: ${sweep.remaining} stale record(s) remain for the next sweep`,
          userLogin,
          remaining: sweep.remaining,
          limit: sweep.limit,
        });
      }
    }
  } catch (error) {
    structuredLog.warn("supratik.stale_research_sweep_failed", {
      message: `[SupraTik] Stale research sweep failed for ${userLogin}:`,
      userLogin,
      error: error instanceof Error ? error.message : String(error),
    });
  }
  let screenerSwept = 0;
  try {
    screenerSwept = (
      await createScreenerDoors(host.env as never, {
        userLogin,
      }).sweepStaleScreenerTasks()
    ).length;
  } catch (error) {
    structuredLog.warn("supratik.stale_screener_sweep_failed", {
      message: `[SupraTik] Stale screener sweep failed for ${userLogin}:`,
      userLogin,
      error: error instanceof Error ? error.message : String(error),
    });
  }
  // Retention pruning rides the same maintenance path, in its own
  // isolated legs — a prune failure never affects sweeps.
  let screenerPruned = 0;
  try {
    screenerPruned = (
      await createScreenerDoors(host.env as never, {
        userLogin,
      }).pruneExpiredScreenerTasks()
    ).length;
  } catch (error) {
    structuredLog.warn("supratik.screener_retention_prune_failed", {
      message: `[SupraTik] Screener retention prune failed for ${userLogin}:`,
      userLogin,
      error: error instanceof Error ? error.message : String(error),
    });
  }
  const [usageEventsPrunedDo, usageEventsPrunedMirror, usageEventsPrunedResearch] =
    await pruneUsageEventsMaintenance(
      undefined,
      undefined,
      { env: host.env, sessionKey: host.sessionKey },
      userLogin,
    );
  if (
    researchSwept > 0 ||
    screenerSwept > 0 ||
    researchPruned > 0 ||
    screenerPruned > 0 ||
    usageEventsPrunedDo > 0 ||
    usageEventsPrunedResearch > 0
  ) {
    structuredLog.info("supratik.task_maintenance_summary", {
      message: `[SupraTik] Task maintenance for ${userLogin}: research swept=${researchSwept} pruned=${researchPruned}; screener swept=${screenerSwept} pruned=${screenerPruned}; usage-events pruned do=${usageEventsPrunedDo} research=${usageEventsPrunedResearch} mirror=${usageEventsPrunedMirror}.`,
      userLogin,
      researchSwept,
      researchPruned,
      screenerSwept,
      screenerPruned,
      usageEventsPrunedDo,
      usageEventsPrunedResearch,
      usageEventsPrunedMirror,
    });
  }
  return { userLogin, researchSwept, screenerSwept, researchPruned, screenerPruned };
}

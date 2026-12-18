/**
 * SupraTik core — async jobs and sweeps, direct (#7215).
 *
 * The async-job surface on this host is already direct: a job
 * minted here lives in this host's store and executes locally
 * through the module functions (`executeAsyncJob`,
 * `sweepStaleAsyncJobs` in src/agents/orchestrator/asyncJobs.ts),
 * behind the same claim guard that makes the branch safe under
 * duplicate firings. This module is that seam — the host's
 * callback methods call these legs instead of inlining the
 * store check, so the dispatch decision has exactly one home.
 *
 * OPEN DECISION — the R2 dispatch for async jobs is NOT wired:
 * `dispatchDiscreteJob` into the DiscreteJobWorkflow (SupraFlo)
 * requires a registered discrete job, and no discrete job exists
 * for `executeAsyncJob` / the sweeps. Registering one is not a
 * rename: the workflow executor receives only `(env, params)` —
 * no DO sql, no AgentContext — so it cannot run the module
 * functions against the orchestrator-minted rows, which live in
 * the orchestrator DO's async-job store. The R2 dispatch becomes
 * possible when the async-job store moves to D1 (#7216/#7217
 * family); until then the orchestrator-minted branch stays on
 * the deprecated `executeScheduleCallback` RPC, named here and
 * in the #7215 PR body — never presented as moved, never a
 * silent fallback. The same blocker holds the remote leg of
 * `sweepStaleAsyncJobs` and the screener leg of
 * `sweepStaleLedgerTasks` (the ScreenerAgent DO task store).
 * The research leg left the blocker in #7895: the research
 * task ledger lives in D1 and its recovery sweep
 * (researchTaskRecoverySweep) runs against D1 directly on this
 * maintenance dispatch — no DO store read.
 */
import {
  executeAsyncJob as executeAsyncJobModule,
  getAsyncJob,
  sweepStaleAsyncJobs as sweepStaleAsyncJobsModule,
  type AsyncJobsDeps,
} from "../../supraflo";
import type { AsyncJobPayload } from "../../../types";

/** Why the R2 discrete-job dispatch for async jobs is not wired yet. */
export const ASYNC_JOB_R2_DISPATCH_BLOCKER =
  "no discrete job is registered for executeAsyncJob / the sweeps, and the workflow executor cannot read the orchestrator DO async-job store; blocked on the async-job store move to D1 (#7216/#7217 family)";

/** True when the job row lives on this host's store (local execution). */
export async function isAsyncJobLocal(
  deps: AsyncJobsDeps,
  jobId: string,
): Promise<boolean> {
  return (await getAsyncJob(undefined, undefined, deps, jobId)) !== undefined;
}

/**
 * Execute one async job against this host's store. The caller
 * checks `isAsyncJobLocal` first; a job minted elsewhere is NOT
 * executed here (its row lives on the other host).
 */
export async function executeAsyncJobOnHost(
  deps: AsyncJobsDeps,
  payload: AsyncJobPayload,
): Promise<void> {
  await executeAsyncJobModule(undefined, undefined, deps, payload);
}

/** The stale-async-job sweep over this host's rows. */
export async function sweepStaleAsyncJobsOnHost(
  deps: AsyncJobsDeps,
): Promise<{ examined: number; alerted: number; reaped: number }> {
  return sweepStaleAsyncJobsModule(undefined, undefined, deps);
}

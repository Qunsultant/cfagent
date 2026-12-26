/**
 * SupraTik core — async jobs and sweeps, direct (#7215, #8628).
 *
 * mas_async_jobs is one D1 store (#7505). A job executes on the
 * SupraTik Worker runtime under the session scope that minted it;
 * a row outside this host's session scope refuses by name
 * (FAILURE_ASYNC_JOB_NOT_ON_HOST) — the Orchestrator DO execution
 * leg is retired, no RPC remains. The ledger sweep lives in
 * core/ledgerSweep.ts over D1 stores.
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
  "no discrete job is registered for executeAsyncJob / the sweeps; execution is direct on the SupraTik Worker runtime over the D1 mas_async_jobs store (#8628)";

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

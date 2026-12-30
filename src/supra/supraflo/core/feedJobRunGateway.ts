/** Feed-job resolution and run operation (Adapter over pipeline dispatcher). */
import type { Env } from "../../../types";
import { getPipelineDispatcher } from "./pipelineDispatcher";
import { resolveFeedJobWithUniverse, type FeedJobSurfaceView } from "@supra/tap";
import type { AsyncJobPorts } from "../../../data/createAsyncJobPorts";
import { MeshDoorError, requireActingLogin } from "@supra/via/door-identity";

// ---------------------------------------------------------------------------
// Worker-side pipeline dispatcher — the job pipeline's feed jobs (#3535)
// ---------------------------------------------------------------------------
// Issue #6796 — the pipeline control plane reaches the Worker-side
// dispatcher (getPipelineDispatcher), not the ScheduledAgent DO stub:
// the same verbs, over the same D1 stores, without a DO. The goal
// doors above stay on the DO (slice C).

/**
 * Resolve a caller's feed-job name ("Yahoo", "Alpaca",
 * "Nasdaq-100", "SP100", "fundamentals", an exact job id) to its
 * catalog entry. An ambiguous or unknown name is an honest
 * feed_job_not_found error — the door never guesses a job.
 *
 * Issue #7523 — returns the entry AND the universe a run of it
 * must pull: a retired fixed-universe name carries its universe
 * (the parameterized job + the retired name's universe); a live
 * name carries none, and the label is the retired name's label
 * when one resolved.
 */
export function resolveFeedJobOrThrow(source: string) {
  const resolved = resolveFeedJobWithUniverse(source);
  if (!resolved) {
    throw new MeshDoorError(
      "feed_job_not_found",
      `No feed job matches "${source}". Name a source (yahoo, alpaca, etrade, public), a universe (nasdaq100, sp100), "fundamentals", or an exact feed job id.`,
    );
  }
  return resolved;
}

export interface FeedJobRunGatewayResult {
  jobId: string;
  label: string;
  runId: string;
  state: string;
  error?: string;
  status: FeedJobSurfaceView;
}

/**
 * Run one feed job now through the pipeline host's control plane
 * and report its settled outcome + the merged status view (the
 * same view the UX surface renders — one source of truth). The
 * acting login threads into the per-login provider wiring
 * (E*TRADE / Public) exactly as a session dispatch would.
 */
export async function runFeedJobViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
  runInputs?: Record<string, unknown>,
): Promise<FeedJobRunGatewayResult> {
  const login = requireActingLogin(actingLogin);
  const { entry, universe, label } = resolveFeedJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  // Issue #7523 — a retired fixed-universe name carries its universe
  // into the run inputs (the #6682 carrier); a caller-named universe
  // wins over the retired name's universe.
  const callerUniverse =
    runInputs && typeof runInputs.universe === "string" && runInputs.universe.trim()
      ? runInputs.universe
      : undefined;
  const effectiveRunInputs = {
    ...(universe && !callerUniverse ? { universe } : {}),
    ...(runInputs ?? {}),
  };
  const run = await dispatcher.runPipelineJob(entry.jobId, {
    userLogin: login,
    // Issue #6682 — the one carrier binds these at dispatch.
    ...(Object.keys(effectiveRunInputs).length > 0 ? { runInputs: effectiveRunInputs } : {}),
  });
  const status = await dispatcher.getFeedJobSurfaceStatus(entry.jobId);
  return {
    jobId: entry.jobId,
    label: label ?? entry.label,
    runId: run.runId,
    state: run.state,
    ...(run.error ? { error: run.error } : {}),
    status,
  };
}

/**
 * Issue #6722 — the read bridge a caller supplies when it owns a
 * mas_async_jobs store (the MCP command's orchestrator instance
 * store, or the route's agent storage). Same handle shape as the
 * #3787 run bridge; absent → the view is served unjoined (no
 * dispatch row, no stuck flag). The door never invents a store:
 * without a handle there is nowhere honest to read the row from.
 */
export interface FeedJobDispatchReadBridge {
  ports: AsyncJobPorts;
  /** The mas_async_jobs session (the orchestrator instance id). */
  sessionId: string;
}

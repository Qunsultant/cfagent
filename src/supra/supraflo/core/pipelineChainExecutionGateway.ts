/** Pipeline-chain resolution, run contract, execution, status, stage control and replay. */
import type { Env } from "../../../types";
import { getPipelineDispatcher } from "./pipelineDispatcher";
import { resolvePipelineChain, type PipelineChainSurfaceView } from "../adapters/chainPipelineJobs";
import { bridgeRunComplete, bridgeRunFail, bridgeRunStart } from "../adapters/runBridge";
import type { AsyncJobPorts } from "../../../data/createAsyncJobPorts";
import { MeshDoorError, requireActingLogin } from "@supra/via/door-identity";

/**
 * Resolve a caller's chain name ("yahoo nasdaq100 pipeline",
 * "alpaca pipeline", an exact chain job id) to its catalog
 * entry. An ambiguous or unknown name is an honest
 * pipeline_chain_not_found error — the door never guesses.
 */
export function resolvePipelineChainOrThrow(source: string) {
  const entry = resolvePipelineChain(source);
  if (!entry) {
    throw new MeshDoorError(
      "pipeline_chain_not_found",
      `No pipeline chain matches "${source}". Name a source with its universe ("yahoo nasdaq100 pipeline", "sp100 pipeline", "alpaca pipeline", "etrade pipeline", "public pipeline") or an exact pipeline chain job id.`,
    );
  }
  return entry;
}

export interface PipelineChainRunGatewayResult {
  jobId: string;
  label: string;
  runId: string;
  state: string;
  error?: string;
  status: PipelineChainSurfaceView;
}

/**
 * Issue #3787: the bridge handle a caller supplies when it owns
 * a mas_async_jobs store for this chain run (the MCP command's
 * orchestrator instance store). Absent → the chain runs
 * unbridged (its own control-plane records still exist; only
 * its stuck coverage is off). The door never invents a store:
 * without a handle there is nowhere honest to write the row.
 */
export interface PipelineChainRunBridge {
  ports: AsyncJobPorts;
  /** The mas_async_jobs session (the orchestrator instance id). */
  sessionId: string;
}

/**
 * Run one feedsrc chain end-to-end through the pipeline
 * host's control plane (the chain dispatch refreshes the
 * chain definition from the stored stage definitions first)
 * and report its settled outcome + the end-to-end status view
 * (the same view the UX renders).
 *
 * Issue #3787: when a bridge handle is supplied, the run is
 * bridged into mas_async_jobs (insert + claim to `running`
 * before dispatch, settled from the run's terminal state
 * after) so the #3784 sweep owns stuck detection for it — a
 * dispatch that never settles leaves its row `running` for
 * the sweep to alert (30 min) and reap (2h). A dispatch that
 * throws fails the bridge row with the throw's message (the
 * run never started under this call). Non-terminal states
 * (running/queued/paused) leave the row `running` — the sweep
 * owns the verdict, including for a paused run (see the #3787
 * repair doc's known limitation).
 */
export async function runPipelineChainViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
  opts?: { runBridge?: PipelineChainRunBridge },
): Promise<PipelineChainRunGatewayResult> {
  const login = requireActingLogin(actingLogin);
  const entry = resolvePipelineChainOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  const bridge = opts?.runBridge;
  const nowIso = new Date().toISOString();
  const bridgeJobId = `chain:${entry.jobId}:${nowIso}:${crypto.randomUUID().slice(0, 8)}`;
  let bridged = false;
  if (bridge) {
    bridged = await bridgeRunStart(bridge.ports, {
      jobId: bridgeJobId,
      sessionId: bridge.sessionId,
      capability: "pipeline.chain",
      // Issue #4774: the entry label already carries the feedsrc
      // short id ("feedsrc — <lineage>"), so it IS the display
      // name — prefixing "Pipeline chain — " again would repeat it.
      displayName: entry.label,
      userLogin: login,
      trigger: "manual",
      chainJobId: entry.jobId,
      nowIso,
    });
  }
  let run: Awaited<ReturnType<typeof dispatcher.runPipelineChain>>;
  try {
    run = await dispatcher.runPipelineChain(entry.jobId, { userLogin: login });
  } catch (err) {
    if (bridged && bridge) {
      await bridgeRunFail(
        bridge.ports,
        bridgeJobId,
        err instanceof Error ? err.message : String(err),
      );
    }
    throw err;
  }
  if (bridged && bridge) {
    if (run.state === "completed") {
      await bridgeRunComplete(
        bridge.ports,
        bridgeJobId,
        JSON.stringify({ status: "completed", runId: run.runId, state: run.state }),
      );
    } else if (run.state === "failed" || run.state === "cancelled") {
      await bridgeRunFail(
        bridge.ports,
        bridgeJobId,
        run.error ?? `Pipeline chain run ${run.runId} ended with state "${run.state}".`,
      );
    }
    // running / queued / paused: leave the row running — the
    // #3784 sweep owns the stuck verdict.
  }
  const status = await dispatcher.getPipelineChainSurfaceStatus(entry.jobId);
  return {
    jobId: entry.jobId,
    label: entry.label,
    runId: run.runId,
    state: run.state,
    ...(run.error ? { error: run.error } : {}),
    status,
  };
}

/** One chain's end-to-end status (per-stage states + frontier). */
export async function getPipelineChainStatusViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
): Promise<PipelineChainSurfaceView> {
  requireActingLogin(actingLogin);
  const entry = resolvePipelineChainOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  return dispatcher.getPipelineChainSurfaceStatus(entry.jobId);
}

/**
 * Issue #4362 — drive one stage of one engine run through the dispatcher. The
 * acting login is required (the same operator gate the options stage tool
 * uses): stage control is never anonymous.
 */
export async function controlPipelineStageViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  jobId: string,
  stage: string,
  operation: "run" | "rerun" | "stop" | "resume" | "cancel",
): Promise<{
  jobId: string;
  stageId: string;
  nodePath: string;
  operation: string;
  state: string;
  runId: string | null;
}> {
  const login = requireActingLogin(actingLogin);
  return getPipelineDispatcher(env).controlPipelineStage(jobId, stage, operation, {
    userLogin: login,
  });
}

/**
 * Issue #4467 — replay one past run through the door: the engine mints a
 * new run from that run's recorded definition version. Same operator
 * gate as stage control — control is never anonymous — and the same host
 * seam, so there is no second execution path.
 */
export async function replayPipelineRunViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  jobId: string,
  runId: string,
  stage?: string | null,
): Promise<{
  jobId: string;
  replayedRunId: string;
  runId: string;
  state: string;
  stage?: string;
}> {
  const login = requireActingLogin(actingLogin);
  return getPipelineDispatcher(env).replayPipelineRun(jobId, runId, {
    userLogin: login,
    // Issue #6400 — one stage of that past run; absent means the whole run.
    ...(stage ? { stage } : {}),
  });
}

/**
 * Issue #5739 — drive one WHOLE engine job through the door: start /
 * pause / resume / cancel / retry. The stage tool (#4362) addresses one
 * stage of a run; this one addresses the job, and both reach the same
 * control plane (`JobPipelineControl`) through the same host. Same
 * operator gate: control is never anonymous.
 */

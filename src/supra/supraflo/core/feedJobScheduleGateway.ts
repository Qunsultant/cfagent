/** Feed-job schedule configuration operation and its patch/result contract. */
import type { Env } from "../../../types";
import { getPipelineDispatcher } from "./pipelineDispatcher";
import type { JobScheduleConfig } from "../../../data/jobPipelinePorts";
import type { FeedJobSurfaceView } from "@supra/tap";
import { requireActingLogin } from "@supra/via/door-identity";
import { resolveFeedJobOrThrow } from "./feedJobRunGateway";

/** A feed job's schedule patch, in the engine's native shape (#3530 scheduling-config). */
export interface FeedJobSchedulePatch {
  enabled?: boolean;
  interval?: string;
  cron?: string;
}

export interface FeedJobScheduleGatewayResult {
  jobId: string;
  label: string;
  /** The stored schedule after the patch, as the surface view reports it. */
  schedule: FeedJobSurfaceView["schedule"];
  status: FeedJobSurfaceView;
}

/**
 * Configure one feed job's schedule through the pipeline host's
 * control plane (#3530 scheduling-config). The patch MERGES over
 * the stored schedule — fields the patch omits keep their stored
 * values, so disabling a schedule never loses its cadence and a
 * cadence change never flips its enablement — and is applied as
 * the engine's own configure patch ({ root: { schedule } }); no
 * parallel schedule shape exists anywhere in the chain. The
 * stored schedule the result reports is read back from the merged
 * status view: the same source the UX renders.
 */
export async function configureFeedJobScheduleViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
  patch: FeedJobSchedulePatch,
): Promise<FeedJobScheduleGatewayResult> {
  requireActingLogin(actingLogin);
  const { entry } = resolveFeedJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  const before = await dispatcher.getFeedJobSurfaceStatus(entry.jobId);
  const current = before.schedule;
  // An interval patch supersedes a stored cron and vice versa:
  // the engine's grammar carries one cadence mechanism per node.
  const interval = patch.interval ?? (patch.cron ? null : (current?.interval ?? null));
  const cron = patch.cron ?? (patch.interval ? null : (current?.cron ?? null));
  const schedule: JobScheduleConfig = {
    enabled: patch.enabled ?? current?.enabled ?? true,
    ...(interval ? { interval } : {}),
    ...(cron ? { cron } : {}),
  };
  await dispatcher.configurePipelineJob(entry.jobId, { root: { schedule } });
  const status = await dispatcher.getFeedJobSurfaceStatus(entry.jobId);
  return { jobId: entry.jobId, label: entry.label, schedule: status.schedule, status };
}

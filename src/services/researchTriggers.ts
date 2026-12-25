/**
 * Issue #319 (amendment 2) — run entry points as thin triggers.
 *
 * The manual route and the scheduled tick both invoke the SAME publish
 * entry with only the trigger source differing. Zero duplicated
 * screening/validation/report logic between them.
 */

import type { ResearchReport, TriggerSource } from "./researchPipeline";
import type { ResearchFeedStageOutput } from "./researchFeedHandoff";
import type { ResearchEnrichStageOutput } from "./researchEnrichHandoff";
import type {
  ResearchStageModes,
  ResearchStageRetryBuckets,
  ResearchStageTimeouts,
} from "../config/researchJobConfig";

const runIdStack: string[] = [];

/** Bind the active engine `runId` across async research dispatch without altering 2-arg trigger signatures (#581). */
export async function runWithResearchRunId<T>(runId: string, fn: () => Promise<T>): Promise<T> {
  runIdStack.push(runId);
  try {
    return await fn();
  } finally {
    runIdStack.pop();
  }
}

export function currentResearchRunId(): string | undefined {
  return runIdStack[runIdStack.length - 1];
}

/** Issue #5912 — the venue/mode a run names (both optional). */
export interface ResearchRunSelection {
  brokerId?: string;
  mode?: string;
  /**
   * Issue #5911 — the run id when the caller already has one (an engine
   * dispatch minted it). The pipeline then runs under THAT id: one job, one
   * run id, no second mint.
   */
  runId?: string;
  /** Issue #6063 — the feed stage output, threaded into the run. */
  feed?: ResearchFeedStageOutput;
  /** Issue #6064 — the enrich stage output, threaded into the run. */
  enrich?: ResearchEnrichStageOutput;
  /** Issue #6065 — analyze stops at the report; generate/deliver own publication. */
  stage?: "analyze" | "generate" | "deliver";
  /**
   * Issue #6040 — the payloads the analyze/generate/deliver legs actually
   * pass: the report being published and its publication options. The type
   * omitted both while the route passed them untyped, so the publish entry's
   * real contract was wider than the type it declared.
   */
  report?: ResearchReport;
  publication?: unknown;
}

export type PublishEntry<R> = (
  trigger: TriggerSource,
  userLogin?: string,
  selection?: ResearchRunSelection
) => Promise<R>;

/** Thin trigger for the manual run route. */
export function triggerManualResearch<R>(
  publish: PublishEntry<R>,
  userLogin?: string,
  selection?: ResearchRunSelection
): Promise<R> {
  return selection ? publish("manual", userLogin, selection) : publish("manual", userLogin);
}

/**
 * Thin trigger for the scheduled tick (server.ts cron). The caller
 * supplies the tick's identity (the configured service identity,
 * asserted by server.ts on the dispatch); there is deliberately no
 * default value — an absent login reaches the publish entry, which
 * fails closed (issue #2327).
 *
 * Issue #5911 — the run id when the caller already has one (an engine
 * dispatch minted it). The pipeline then runs under THAT id: one job, one
 * run id, no second mint.
 */
export function triggerScheduledResearch<R>(
  publish: PublishEntry<R>,
  userLogin?: string,
  feed?: ResearchFeedStageOutput,
  enrich?: ResearchEnrichStageOutput,
  deferPublication?: boolean,
  runId?: string,
): Promise<R> {
  const selection: ResearchRunSelection = {
    ...(feed ? { feed } : {}),
    ...(enrich ? { enrich } : {}),
    ...(deferPublication ? { stage: "analyze" as const } : {}),
    ...(runId ? { runId } : {}),
  };
  return Object.keys(selection).length > 0
    ? publish("scheduled", userLogin, selection)
    : publish("scheduled", userLogin);
}

/**
 * The minimal source the stored-config helpers need: anything that can
 * hand back the owner's research agent. Both the manual route context
 * and the OrchestratorAgent satisfy it.
 */
export interface ResearchConfigAgentSource {
  getResearchExecutor(userLogin: string): {
    getResearchConfig(): Promise<{
      stageModes?: ResearchStageModes;
      stageTimeouts?: ResearchStageTimeouts;
      stageRetryBuckets?: ResearchStageRetryBuckets;
      settlementWaitMs?: number | null;
    }>;
  } | null;
}

/**
 * Issue #5975 - the owner's stored per-stage modes, resolved once per
 * dispatch. A missing agent or a config read failure answers undefined, which
 * leaves the deployment default (`RESEARCH_STAGE_MODES`) in force: the run
 * never fails because a preference could not be read, and no mode is
 * invented in its place. (Hoisted from the manual route, issue #6926 —
 * the scheduled engine dispatch resolves the same stored modes.)
 */
export async function storedStageModesFor(
  source: ResearchConfigAgentSource,
  userLogin: string,
): Promise<ResearchStageModes | undefined> {
  try {
    const agent = source.getResearchExecutor(userLogin);
    if (!agent) return undefined;
    const config = await agent.getResearchConfig();
    return config.stageModes && Object.keys(config.stageModes).length > 0
      ? config.stageModes
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Issue #6466 parts 3–4 — the owner's stored execution limits for a
 * dispatch: per-stage timeouts, per-stage retry buckets, and the settlement
 * wait. Same fail-open shape as `storedStageModesFor`: a missing agent or a
 * config read failure answers undefined, which leaves the deployment
 * carriers in force — the run never fails because a preference could not
 * be read, and no limit is invented in its place. (Hoisted from the manual
 * route, issue #6926 — the scheduled engine dispatch resolves the same
 * stored limits.)
 */
export async function storedResearchLimitsFor(
  source: ResearchConfigAgentSource,
  userLogin: string,
): Promise<
  | {
      stageTimeouts?: ResearchStageTimeouts;
      stageRetryBuckets?: ResearchStageRetryBuckets;
      settlementWaitMs?: number | null;
    }
  | undefined
> {
  try {
    const agent = source.getResearchExecutor(userLogin);
    if (!agent) return undefined;
    const config = await agent.getResearchConfig();
    const limits: {
      stageTimeouts?: ResearchStageTimeouts;
      stageRetryBuckets?: ResearchStageRetryBuckets;
      settlementWaitMs?: number | null;
    } = {};
    if (config.stageTimeouts && Object.keys(config.stageTimeouts).length > 0) {
      limits.stageTimeouts = config.stageTimeouts;
    }
    if (config.stageRetryBuckets && Object.keys(config.stageRetryBuckets).length > 0) {
      limits.stageRetryBuckets = config.stageRetryBuckets;
    }
    if (config.settlementWaitMs !== null && config.settlementWaitMs !== undefined) {
      limits.settlementWaitMs = config.settlementWaitMs;
    }
    return Object.keys(limits).length > 0 ? limits : undefined;
  } catch {
    return undefined;
  }
}

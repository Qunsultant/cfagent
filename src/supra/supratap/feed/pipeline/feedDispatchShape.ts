/**
 * Issue #6722 — the feed-dispatch row matchers, moved verbatim from
 * src/agents/orchestrator/asyncJobs.ts (the #3784 sweep's matchers)
 * so the mesh-door join reuses the sweep's exact matching without
 * a second implementation and without an orchestrator import cycle
 * (asyncJobs transitively imports the mesh doors through the MCP
 * commands, so the doors cannot import the matchers from there).
 *
 * Pure, no I/O. The sweep keeps using these through its import —
 * no behaviour change.
 */
import { buildFeedJobRegistry } from "./feedJobs";
import { FEED_PIPELINE_CATALOG, resolveFeedJob } from "../catalog/feedPipelineJobs";
import { envStrings } from "../../../supraflo/core/envStrings";
import type { DataProviderId } from "../../../../trading";
import type { Env } from "../../../../types";

/** Issue #4002: parse a row's stored payload, or null when it is
 *  not valid JSON — an unparseable row can never be re-armed. */
export function parseRowPayload(row: Record<string, unknown>): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(String(row.payload_json ?? "")) as Record<string, unknown>;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/** Issue #4002: is this payload a pipeline feed-job dispatch at
 *  all — the shape, without the re-arm's payment guard? Two
 *  shapes: the HTTP feed-run route (the POST
 *  /data-providers/:id/feed-run the workflow runs show) and the
 *  MCP run_feed_job tool (the copilot-dispatched shape — the
 *  sentiment run). The recording slice uses this shape alone:
 *  identification is always safe, even for a row that must
 *  never be re-executed. */
export function isFeedDispatchShape(capability: string, payload: Record<string, unknown>): boolean {
  if (capability === "http.request") {
    if (
      payload.method !== "POST" ||
      typeof payload.pathAndQuery !== "string"
    ) {
      return false;
    }
    // The provider-level feed-run route.
    if (/^\/data-providers\/[^/]+\/feed-run$/.test(payload.pathAndQuery)) return true;
    // Issue #4002 (third slice): the per-job feed-jobs action
    // route — run / retry / resume execute the pipeline (a long
    // dispatch, orphanable like a feed-run). Pause / cancel are
    // fast control calls and are excluded.
    return /^\/data-providers\/[^/]+\/feed-jobs\/[^/]+\/(run|retry|resume)$/.test(
      payload.pathAndQuery,
    );
  }
  if (capability === "mcp.tool") {
    return payload.toolName === "run_feed_job";
  }
  return false;
}

/** Issue #4002 (recording slice): the feed job id a feed
 *  dispatch resolves to — the id the Workflow Runs view and the
 *  audits must carry, because the dispatch itself records no job
 *  id anywhere. HTTP: the provider in the feed-run path -> the
 *  registry's forSource (the same rule the route uses, so the id
 *  is the one the run actually executed). MCP: the run_feed_job
 *  source argument -> resolveFeedJob (exact id / alias), falling
 *  back to forSource. Pure, no I/O. Null when nothing resolves
 *  — never invented. */
export function resolveFeedDispatchJobId(
  env: Env,
  capability: string,
  payload: Record<string, unknown>,
): string | null {
  // Issue #4782 S3 — one shared env→strings helper, ./envStrings.
  const registry = buildFeedJobRegistry(envStrings(env));
  if (capability === "http.request") {
    const path = payload.pathAndQuery;
    if (typeof path !== "string") return null;
    // Issue #4002 (third slice): the per-job feed-jobs action
    // route names its job id in the path — validated by EXACT
    // catalog match, never taken on trust (a row for an
    // unregistered id records nothing). resolveFeedJob's alias /
    // containing fallbacks are for copilot queries, not path
    // segments: a near-miss id must never silently resolve to
    // another job (#2144 no-silent-substitution).
    const feedJobsMatch =
      /^\/data-providers\/[^/]+\/feed-jobs\/([^/]+)\/(run|retry|resume)$/.exec(path);
    if (feedJobsMatch) {
      return FEED_PIPELINE_CATALOG.find((e) => e.jobId === feedJobsMatch[1])?.jobId ?? null;
    }
    const match = /^\/data-providers\/([^/]+)\/feed-run$/.exec(path);
    if (!match) return null;
    // Same cast as the route (dataProviders.ts:965): the path
    // segment is a provider id by construction, and forSource
    // returns undefined for anything unregistered.
    return registry.forSource(match[1] as DataProviderId)?.id ?? null;
  }
  if (capability === "mcp.tool") {
    const args = payload.arguments;
    const source =
      args && typeof args === "object"
        ? (args as Record<string, unknown>).source
        : undefined;
    if (typeof source !== "string" || !source.trim()) return null;
    return (
      resolveFeedJob(source)?.jobId ??
      registry.forSource(source as DataProviderId)?.id ??
      null
    );
  }
  return null;
}

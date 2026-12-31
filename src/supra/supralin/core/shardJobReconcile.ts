/** #7790 (Thin Orchestrator slice 4, #7456) — moved from src/agents/orchestrator/shardJobReconcile.ts into the WisHub/CDO-owned SupraLin home; execution unchanged, deps stay injected. */
/**
 * Issue #1676 ([AGENTIC] Slice 2, shard jobs projection) — the
 * shard job reconcile's execution, extracted from
 * OrchestratorAgent following the #992 decomposition pattern
 * (thin delegating wrapper on the class, execution here).
 * This keeps orchestrator.ts within its standing size budget.
 *
 * This function must run on the Orchestrator instance's
 * storage: the rails list reads that instance's mas_async_jobs
 * rows (already session-filtered by listAsyncJobs), and only
 * terminal rows carrying a chain id converge into the
 * projection. Queued/running rows are not terminal and are
 * skipped; rows without a chain id cannot join a chain's
 * history and are skipped. Throws when AGENT_DB is unbound —
 * the caller surfaces the error, never a fabricated report.
 *
 * Bounded window: listAsyncJobs clamps to 100 rows, so a
 * reconcile pass covers the most recent rails jobs only.
 * That bound is honest and documented, not hidden.
 */
import { createShardJobAdapter   } from "@supra/flo/data/ports/createShardJobPorts";
import { recordAuditEventBestEffort } from "../../../data/createAuditReportPorts";
import { ensureShardJobSchema   } from "@supra/flo/data/adapters/d1ShardJobAdapter";
import {
  reconcileShardJobs,
  type RailsJobState,
  type ReconcileShardJobsReport  } from "@supra/flo/data/core/shardJobProjection";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";

export type { ReconcileShardJobsReport };

/** Structural subset of AsyncJobRecord that reconcile needs. */
export interface RailsJobInput {
  jobId: string;
  chainId?: string;
  status: string;
  stage?: string;
  capability: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

/** #6983: the subset of OrchestratorAgent surface the shard-job reconcile needs. */
export interface ShardJobReconcileDeps {
  /** #6983: raw Worker env, the boundary raw-env seam — the AGENT_DB binding has no UniversalEnvContext field. */
  env: { AGENT_DB?: unknown };
  listRailsJobs: () => Promise<RailsJobInput[]>;
}

export async function runShardJobReconcile(
  // #6983: the composed pair leads every handler signature. This
  // function reads no mode values and no identity, so the pair is
  // unused here; the caller passes no pair (env-only fallback).
  // tenantId and nowMs are per-call values, now explicit args.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ShardJobReconcileDeps,
  tenantId: string,
  nowMs: number,
): Promise<ReconcileShardJobsReport> {
  void execution;
  void universal;
  const adapter = createShardJobAdapter(deps.env);
  if (!adapter) {
    throw new Error(
      "[data-foundation] AGENT_DB is not bound; cannot reconcile shard jobs",
    );
  }
  await ensureShardJobSchema(adapter.db);
  const railsStates: RailsJobState[] = (await deps
    .listRailsJobs())
    .filter(
      (job) =>
        job.chainId !== undefined &&
        (job.status === "completed" || job.status === "failed"),
    )
    .map((job) => ({
      jobKey: job.jobId,
      chainId: job.chainId as string,
      status: job.status as "completed" | "failed",
      stage: job.stage ?? "unknown",
      capabilityId: job.capability,
      detail:
        job.error ?? `Rails job ${job.jobId} ${job.status}.`,
      createdAtMs: Number.isNaN(Date.parse(job.createdAt))
        ? nowMs
        : Date.parse(job.createdAt),
      updatedAtMs: Number.isNaN(Date.parse(job.updatedAt))
        ? nowMs
        : Date.parse(job.updatedAt),
    }));
  const report = await reconcileShardJobs({
    store: adapter,
    tenantId,
    workspaceId: "primary",
    nowMs,
    railsStates,
  });
  // Issue #1688 (slice 3, R5): a reconcile pass writes one
  // tenant-wide audit event carrying its report counts.
  // Best-effort and never blocking: the helper never throws.
  await recordAuditEventBestEffort(deps.env, {
    tenantId,
    workspaceId: "primary",
    chainId: null,
    eventKind: "reconcile",
    subjectType: "job",
    subjectId: tenantId,
    actor: "system",
    detailJson: JSON.stringify(report),
    occurredAtMs: nowMs,
    provenanceWriter: "orchestrator:reconcileShardJobProjection",
    provenanceSourceDo: "Orchestrator",
    provenanceSourceVersion: "1",
  }, nowMs);
  return report;
}

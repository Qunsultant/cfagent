/**
 * SupraRec AgentDB projection reads (#7793): moved — never copied —
 * from src/mcps/openaimp/agentDbReadCommands.ts, where these reads
 * ran as PlatformCommandRegistry commands (agentdb.chain.status,
 * agentdb.jobs.history, agentdb.audit.history, agentdb.reports.list,
 * agentdb.trace.get). The one execution path is now the SupraRec
 * door registry (doors/operations.ts): api_rec_agentdb_* /
 * mcp_rec_agentdb_* generated from one schema per operation.
 *
 * Read contract (unchanged from #1697/#2428): projection only,
 * through the slice read helpers behind the ports — no duplicated
 * query logic, no writes. Tenancy: tenant from IAAA resolution of
 * env, never a caller argument; a forged tenant value is ignored
 * by the door schemas (no tenant field). An unbound store yields a
 * clean unavailable error, never a crash. Auth is the door host's
 * (v2 caller / openaimp session-or-API-key), exactly as before.
 * Explicitly out of scope: chain.run execution.
 */

import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { Env } from "../../../types";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";
import { readChainStatus } from "../../../data/createChainSchedulePorts";
import { readJobHistory } from "../../../data/createShardJobPorts";
import {
  readAuditHistory,
  readReports,
} from "../../../data/createAuditReportPorts";
import { readTraceHops } from "../../../data/createMeshTracePorts";
import { assembleMeshTrace } from "../../../observability/meshTrace";
import type {
  ChainRow,
  ScheduleRow,
} from "../../../data/chainSchedulePorts";
import type { ShardJobRow } from "../../../data/shardJobPorts";
import type {
  AuditEventRow,
  CanonicalReportRow,
} from "../../../data/auditReportPorts";

/* ------------------------------------------------------------------ */
/* Result shapes (mirror the dashboard route bodies)                   */
/* ------------------------------------------------------------------ */

export interface AgentDbChainStatusResult {
  projected: boolean;
  chain: {
    chainId: string;
    status: string;
    version: number;
    goal: string;
    updatedAtMs: number;
  } | null;
  schedule: {
    scheduleId: string;
    status: string;
    version: number;
    kind: string;
    cron: string | null;
    updatedAtMs: number;
  } | null;
}

export interface AgentDbJobsHistoryResult {
  chainId: string;
  jobs: Array<{
    jobKey: string;
    status: string;
    stage: string;
    capabilityId: string;
    detail: string;
    version: number;
    updatedAtMs: number;
    /** Issue #1737: capped collation/summary JSON (see the route shape). */
    resultJson: string;
  }>;
}

export interface AgentDbAuditHistoryResult {
  chainId: string;
  events: Array<{
    eventKind: string;
    subjectType: string;
    subjectId: string;
    actor: string;
    detailJson: string;
    occurredAtMs: number;
  }>;
}

export interface AgentDbReportsListResult {
  reports: Array<{
    reportId: string;
    runId: string;
    generationId: string | null;
    title: string;
    source: string;
    summary: string;
    version: number;
    updatedAtMs: number;
  }>;
}

/** Map projection rows to the chain-status result shape. */
export function chainStatusToMcpResult(status: {
  chain: ChainRow | null;
  schedule: ScheduleRow | null;
}): AgentDbChainStatusResult {
  return {
    projected: status.chain !== null || status.schedule !== null,
    chain: status.chain
      ? {
          chainId: status.chain.chainId,
          status: status.chain.status,
          version: status.chain.version,
          goal: status.chain.goal,
          updatedAtMs: status.chain.updatedAtMs,
        }
      : null,
    schedule: status.schedule
      ? {
          scheduleId: status.schedule.scheduleId,
          status: status.schedule.status,
          version: status.schedule.version,
          kind: status.schedule.kind,
          cron: status.schedule.cron,
          updatedAtMs: status.schedule.updatedAtMs,
        }
      : null,
  };
}

/** Map projection rows to the job-history result shape. */
export function jobsToMcpResult(
  chainId: string,
  jobs: ShardJobRow[],
): AgentDbJobsHistoryResult {
  return {
    chainId,
    jobs: jobs.map((job) => ({
      jobKey: job.jobKey,
      status: job.status,
      stage: job.stage,
      capabilityId: job.capabilityId,
      detail: job.detail,
      version: job.version,
      updatedAtMs: job.updatedAtMs,
      resultJson: job.resultJson,
    })),
  };
}

/** Map projection rows to the audit-history result shape. */
export function auditToMcpResult(
  chainId: string,
  events: AuditEventRow[],
): AgentDbAuditHistoryResult {
  return {
    chainId,
    events: events.map((event) => ({
      eventKind: event.eventKind,
      subjectType: event.subjectType,
      subjectId: event.subjectId,
      actor: event.actor,
      detailJson: event.detailJson,
      occurredAtMs: event.occurredAtMs,
    })),
  };
}

/**
 * Map projection rows to the reports-list result shape.
 * Bodies stay out — the durable object holds the full copy.
 */
export function reportsToMcpResult(
  reports: CanonicalReportRow[],
): AgentDbReportsListResult {
  return {
    reports: reports.map((report) => ({
      reportId: report.reportId,
      runId: report.runId,
      generationId: report.generationId,
      title: report.title,
      source: report.source,
      summary: report.summary,
      version: report.version,
      updatedAtMs: report.updatedAtMs,
    })),
  };
}

/* ------------------------------------------------------------------ */
/* Projection reads (tenant from env, never from caller input)         */
/* ------------------------------------------------------------------ */

function requireChainId(tool: string, chainId: unknown): string {
  if (typeof chainId !== "string" || chainId.trim().length === 0) {
    throw new BusinessError(`${tool}: chainId is required.`);
  }
  return chainId;
}

export async function chainStatusForMcp(
  env: Partial<Env>,
  chainId: string,
): Promise<AgentDbChainStatusResult> {
  const tenantId = resolveIaaaTenant(env);
  const status = await readChainStatus(env, tenantId, chainId);
  if (status === null) {
    throw new BusinessError(
      "agentdb.chain.status unavailable: AgentDB is not bound.",
    );
  }
  return chainStatusToMcpResult(status);
}

export async function jobsHistoryForMcp(
  env: Partial<Env>,
  chainId: string,
): Promise<AgentDbJobsHistoryResult> {
  const tenantId = resolveIaaaTenant(env);
  const jobs = await readJobHistory(env, tenantId, chainId);
  if (jobs === null) {
    throw new BusinessError(
      "agentdb.jobs.history unavailable: AgentDB is not bound.",
    );
  }
  return jobsToMcpResult(chainId, jobs);
}

export async function auditHistoryForMcp(
  env: Partial<Env>,
  chainId: string,
): Promise<AgentDbAuditHistoryResult> {
  const tenantId = resolveIaaaTenant(env);
  const events = await readAuditHistory(env, tenantId, chainId);
  if (events === null) {
    throw new BusinessError(
      "agentdb.audit.history unavailable: AgentDB is not bound.",
    );
  }
  return auditToMcpResult(chainId, events);
}

export async function reportsListForMcp(
  env: Partial<Env>,
  reportId?: string | null,
): Promise<AgentDbReportsListResult> {
  const tenantId = resolveIaaaTenant(env);
  const reports = await readReports(env, tenantId, reportId ?? null);
  if (reports === null) {
    throw new BusinessError(
      "agentdb.reports.list unavailable: AgentDB is not bound.",
    );
  }
  return reportsToMcpResult(reports);
}

/* ------------------------------------------------------------------ */
/* agentdb.trace.get (#2428, Agent Mesh S17 — unified traces)          */
/* ------------------------------------------------------------------ */

export interface AgentDbTraceGetResult {
  traceId: string;
  /** True only when every hop this trace's shape requires is present. */
  complete: boolean;
  hops: Array<{
    kind: string;
    operation: string;
    timestampMs: number;
    caller?: string;
    agent?: string;
    jobId?: string;
  }>;
  /** Named breaks: each expected-but-missing hop, stated plainly. */
  breaks: string[];
  /** The existing run identities the trace maps to (workflow jobIds). */
  jobIds: string[];
}

/** Reader seams for traceForMcp (the production defaults read env; tests inject). */
export interface TraceForMcpDeps {
  /** Tenant override (tests); absent → resolveIaaaTenant(env), the sibling commands' resolution. */
  tenantId?: string;
  readHops?: (traceId: string) => Promise<import("../../../data/meshTracePorts").MeshTraceHop[]>;
  readJobs?: (tenantId: string, chainId: string) => Promise<ShardJobRow[] | null>;
}

const TRACE_ID_SHAPE = /^[0-9a-f]{32}$/;

/**
 * Assemble one mesh trace for the read surface. Tenancy (R7):
 * the tenant is resolved from env exactly like the sibling
 * commands; hops recorded under a DIFFERENT tenant are
 * excluded before assembly (a hop whose tenant is null — an
 * ingress boundary with no scope — stays visible: it carries
 * no tenant material). The trace id itself is an unguessable
 * 128-bit identifier; malformed ids are refused, never
 * normalized into a lookup.
 */
export async function traceForMcp(
  env: Partial<Env>,
  traceId: string,
  deps: TraceForMcpDeps = {},
): Promise<AgentDbTraceGetResult> {
  if (typeof traceId !== "string" || !TRACE_ID_SHAPE.test(traceId)) {
    throw new BusinessError("agentdb.trace.get: traceId must be a W3C trace id (32 lowercase hex).");
  }
  const tenantId = deps.tenantId ?? resolveIaaaTenant(env as Env);
  const readHops = deps.readHops ?? ((id: string) => readTraceHops(env, id));
  const readJobs = deps.readJobs ?? ((t: string, c: string) => readJobHistory(env, t, c));

  const allHops = await readHops(traceId);
  const hops = allHops.filter(
    (hop) => hop.tenantId === undefined || hop.tenantId === null || hop.tenantId === tenantId,
  );
  const jobIds = [
    ...new Set(
      hops
        .map((hop) => hop.jobId)
        .filter((j): j is string => typeof j === "string" && j.length > 0),
    ),
  ];
  const rows: ShardJobRow[] = [];
  for (const jobId of jobIds) {
    const jobRows = await readJobs(tenantId, jobId).catch(() => null);
    if (jobRows) rows.push(...jobRows);
  }
  const assembly = assembleMeshTrace(traceId, hops, rows);
  return {
    traceId: assembly.traceId,
    complete: assembly.complete,
    hops: assembly.hops.map((hop) => ({
      kind: hop.kind,
      operation: hop.operation,
      timestampMs: hop.timestampMs,
      ...(hop.caller ? { caller: hop.caller } : {}),
      ...(hop.agent ? { agent: hop.agent } : {}),
      ...(hop.jobId ? { jobId: hop.jobId } : {}),
    })),
    breaks: assembly.breaks,
    jobIds: assembly.jobIds,
  };
}


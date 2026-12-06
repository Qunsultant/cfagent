/**
 * Issue #992: Research publish (autonomous options-research run, canonical store, delivery through the #308 seams) — extracted from
 * OrchestratorAgent (src/agents/orchestrator.ts) with no behaviour
 * change. The class keeps state/lifecycle ownership and composes
 * these functions through the context builder in orchestrator.ts;
 * each function receives its dependencies explicitly via
 * ResearchPublishContext.
 */

import type { AgentContext } from "agents";
import type { DatabaseORM } from "../../orm";
import type { Env } from "../../types";
import { ETradeEmailTradingService } from "../../trading";
import { deliverGatedSlack } from "../../services/gatedSlackDelivery";
import {
  evaluateResearchOutcome,
  type ResearchExecutionPath,
} from "../../services/researchTaskLedger";
import type { ResearchAgent } from "../research-agent";
import type { ResearchReport } from "../../services/researchPipeline";
import type { ResearchFeedStageOutput } from "../../services/researchFeedHandoff";
import type { ResearchReportArtifactOutcome } from "../../trading";
import { resolveCopilotTradingSelection } from "../copilotTradingMode";
import { resolveTenantBroker } from "../../services/tenantProviders";
import { resolveSharedTradingEnvironment } from "../../server/routes/handlers/brokerEnvironment";
import { tradingTypeFor } from "../../trading";
import { createStructuredLogger } from "../../observability/structuredLogger";
import { createObservabilitySink } from "../../observability/createObservabilityPorts";
import {
  runWithResearchRunId,
  triggerScheduledResearch,
  type PublishEntry,
} from "../../services/researchTriggers";
import type { ResearchEnrichStageOutput } from "../../services/researchEnrichHandoff";
import type { UniversalEnvContext } from "../../config/environment";
import type { ExecutionContext } from "../../security/executionContext";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "agents/orchestrator/researchPublish",
});

/**
 * Ports the research-publish functions receive from the class.
 * Storage, lifecycle and the report-dispatch HITL seam stay owned by
 * OrchestratorAgent (the HITL accessors bind the class wrappers the
 * bodies already called); these are bound views of the class's own
 * members. RESEARCH_TASK_HEARTBEAT_MS remains the class-scope module
 * const declared in orchestrator.ts, passed by value under its own
 * name so the dispatch body keeps referring to the named constant.
 */
export interface ResearchPublishDeps {
  env: Env;
  readSettingRaw?: (key: string) => string | null;
  agentCtx: AgentContext;
  ensureTables: () => AgentContext["storage"]["sql"];
  getOrm: () => DatabaseORM;
  getResearchAgent: (userLogin?: string) => ResearchAgent | null;
  runAgentTool: (
    cls: unknown,
    options: {
      input: {
        trigger: "manual" | "scheduled";
        userLogin: string;
        /** Issue #5911 — the run id the engine minted for this run. */
        runId?: string;
        /** Issue #5912 — the venue/mode this run names, when it named one. */
        brokerId?: string;
        mode?: string;
      };
    }
  ) => Promise<{ status: string; error?: string; summary?: string; output?: unknown }>;
  getReportDispatchHitl: () => boolean;
  createReportConfirmation: (kind: "email" | "webhook", payloadJson: string, reportId?: string | null, createdBy?: string | null) => string | Promise<string>;
}

/**
 * SupraDoc #7152 (named removal): generateAndStoreResearchReport was
 * removed — it generated the PDF (generateReportStage), the workbook +
 * CSV (ResearchAgent.generateAndStoreResearchArtifacts) and the
 * canonical row (storeReportAtGeneration) inside the publish leg's
 * agent turn. Generation + the canonical row now belong to the
 * generate.apply stage body (src/supra/supradoc/generateApply.ts);
 * the publish leg consumes the stage's output through
 * runSupraDocResearchGenerate below. The deliver leg is untouched.
 */

/** The publication shape the publish/deliver legs consume. */
interface ResearchPublication {
  reportId: string | null;
  created: boolean;
  artifacts: ResearchReportArtifactOutcome;
}

/**
 * Map a generate stage's output into the publication shape. Accepts
 * both shapes the leg can receive: the generate.apply step's raw
 * output (formats matrix + per-format keys) and an already-mapped
 * publication (a caller that ran the stage first). Unknown/missing
 * fields read as failed, never as generated.
 */
function publicationFromGenerateStageOutput(output: unknown): ResearchPublication {
  const out = (output !== null && typeof output === "object" ? output : {}) as Record<
    string,
    unknown
  >;
  const existing = out.artifacts;
  if (
    existing !== null &&
    typeof existing === "object" &&
    typeof (existing as Record<string, unknown>).pdfStatus === "string" &&
    typeof (existing as Record<string, unknown>).xlsxStatus === "string" &&
    typeof (existing as Record<string, unknown>).csvStatus === "string"
  ) {
    return {
      reportId: typeof out.reportId === "string" ? out.reportId : null,
      created: out.created === true,
      artifacts: existing as ResearchReportArtifactOutcome,
    };
  }
  const formats = (out.formats !== null && typeof out.formats === "object" ? out.formats : {}) as Record<
    string,
    { status?: unknown; error?: unknown }
  >;
  const statusOf = (format: string): "generated" | "failed" =>
    formats[format]?.status === "generated" ? "generated" : "failed";
  const pdfKey = typeof out.pdfKey === "string" && out.pdfKey.length > 0 ? out.pdfKey : undefined;
  const xlsxKey =
    typeof out.xlsxKey === "string" && out.xlsxKey.length > 0 ? out.xlsxKey : undefined;
  const csvKey = typeof out.csvKey === "string" && out.csvKey.length > 0 ? out.csvKey : undefined;
  const errorOf = (format: string): string | undefined => {
    const error = formats[format]?.error;
    return typeof error === "string" && error.length > 0 ? error : undefined;
  };
  const pdfError = errorOf("pdf");
  const xlsxError = errorOf("xlsx");
  const csvError = errorOf("csv");
  return {
    reportId: typeof out.reportId === "string" ? out.reportId : null,
    created: out.created === true,
    artifacts: {
      pdfStatus: statusOf("pdf"),
      xlsxStatus: statusOf("xlsx"),
      csvStatus: statusOf("csv"),
      ...(pdfKey ? { pdfKey } : {}),
      ...(xlsxKey ? { xlsxKey } : {}),
      ...(csvKey ? { csvKey } : {}),
      ...(pdfError ? { pdfError } : {}),
      ...(xlsxError ? { xlsxError } : {}),
      ...(csvError ? { csvError } : {}),
    },
  };
}

/** The all-failed publication for a generate stage that refused outright. */
function failedPublication(error: unknown): ResearchPublication {
  const message = error instanceof Error ? error.message : String(error);
  return {
    reportId: null,
    created: false,
    artifacts: {
      pdfStatus: "failed",
      pdfError: message,
      xlsxStatus: "failed",
      xlsxError: message,
      csvStatus: "failed",
      csvError: message,
    },
  };
}

/**
 * SupraDoc #7152 — invoke the generate.apply stage body for a research
 * report and consume its output as the publication. Generation runs in
 * the SupraDoc stage body on Workers (deterministic, zero DO), never in
 * the publish leg's agent turn: the report is the hand-off (the analyze
 * stage's output), the writer persists blobs + the canonical row from
 * the leg's env. Throws only when the stage refuses outright (every
 * requested format failed) — the caller maps that to failed artifacts.
 */
async function runSupraDocResearchGenerate(
  deps: ResearchPublishDeps,
  report: ResearchReport,
  opts: { trigger: "manual" | "scheduled"; userLogin: string },
): Promise<ResearchPublication> {
  const { JobStepRegistry, directStepContextFields } = await import("../../services/jobPipelineSteps");
  const { GenerateJobRegistry } = await import("../../services/generateJobs");
  const { GENERATE_APPLY_STEP, registerSupraDocGenerateStep } = await import(
    "../../supra/supradoc/generateApply"
  );
  const registry = new JobStepRegistry();
  registerSupraDocGenerateStep(registry, {
    registry: new GenerateJobRegistry(),
    analyzedStore: null,
    writer: { env: deps.env },
  });
  const step = registry.resolve(GENERATE_APPLY_STEP);
  const { output } = await step({
    jobId: `research:${report.runId}`,
    runId: report.runId,
    nodePath: "",
    kind: "generate",
    stepIndex: 0,
    item: null,
    itemIndex: null,
    items: [],
    shardKey: null,
    params: {
      type: "research",
      formats: ["pdf", "xlsx", "csv"],
      userLogin: opts.userLogin,
    },
    input: report,
    now: new Date().toISOString(),
    trigger: opts.trigger,
    runKind: "original",
    ...directStepContextFields(GENERATE_APPLY_STEP),
  });
  return publicationFromGenerateStageOutput(output);
}

/**
 * Issue #319: THE single publish entry for autonomous options research.
 * The manual route and the scheduled tick are thin triggers over this
 * method (amendment 2). The ResearchAgent runs the pipeline; the
 * canonical copy is stored here via the #308 seam on D1
 * agent_reports (#6101 step 8) — the table the Reports tab (#318)
 * and AI Search read.
 */
export async function runResearchAndPublish(
  // #6983: the composed pair leads every handler signature (see runResearchAndPublish).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ResearchPublishDeps,
  researchTaskHeartbeatMs: number,
  trigger: "manual" | "scheduled",
  userLogin?: string,
  /** Issue #5912 — the venue/mode this run names, if any. */
  selection?: {
    brokerId?: string;
    mode?: string;
    runId?: string;
    feed?: ResearchFeedStageOutput;
    enrich?: import("../../services/researchEnrichHandoff").ResearchEnrichStageOutput;
    /** Issue #6066 - the publish leg this call performs; absent = the full run. */
    stage?: "analyze" | "generate" | "deliver";
    /** Generate/deliver input: the report analyze returned. */
    report?: ResearchReport;
    /** Deliver input: the generation result. */
    publication?: { reportId: string | null; created: boolean; artifacts: ResearchReportArtifactOutcome };
  },
): Promise<{
  success: boolean;
  error?: string;
  reportId?: string | null;
  created?: boolean;
  emailed?: boolean;
  /** Issue #6416 — the full delivery outcome (deliver leg + full-publish
   * leg): which channels fired, whether the run was HITL-held and under
   * which confirmation, and why a channel did not fire. Absent on the
   * analyze-only leg, which delivers nothing. */
  slack?: boolean;
  webhook?: boolean;
  held?: boolean;
  confirmationId?: string;
  emailTo?: string | null;
  pdfAttached?: boolean;
  reasons?: { slack?: string; email?: string; webhook?: string };
  /** Issue #2167: the run's recorded document set (keys + per-format status). */
  artifacts?: ResearchReportArtifactOutcome;
  report?: unknown;
  taskId?: string | null;
  executionPath?: ResearchExecutionPath;
}> {
  void execution;
  void universal;
  // Issue #2327 (Agent Mesh S3): the publish entry names its actor
  // or refuses. Callers arrive with an identity — the manual route
  // with the session login, the scheduled tick with the configured
  // service identity (server.ts skips that dispatch entirely when
  // none is configured, #1185) — so an absent, blank, or
  // retired-literal login here means the run has no actor, and it
  // fails closed rather than publishing under a synthetic
  // "default" identity.
  const trimmedLogin = typeof userLogin === "string" ? userLogin.trim() : "";
  if (!trimmedLogin || trimmedLogin === "default") {
    return {
      success: false,
      error:
        "Research run requires an explicit userLogin — runs are never attributed to a default identity (issue #2327).",
    };
  }
  const login = userLogin as string;
  const agent = deps.getResearchAgent(login);
  if (!agent) {
    return { success: false, error: "ResearchAgent binding not configured." };
  }
  // Issue #6066 - the generate and deliver legs are their own stages: they take
  // the report (and the generation result) from the previous engine step and do
  // only their leg. No pipeline run, no second document, no second delivery.
  const stage = selection?.stage ?? "full";
  if (stage === "generate" || stage === "deliver") {
    const stageReport = selection?.report;
    if (!stageReport) {
      return { success: false, error: "research_stage_report_missing" };
    }
    if (stage === "generate") {
      // SupraDoc #7152: the publish leg no longer generates — the
      // generate.apply stage owns generation + the canonical row.
      // The leg consumes the stage's output: a caller that already
      // ran the stage passes its publication; otherwise the leg
      // invokes the stage body (a Worker service, not the agent
      // turn) and consumes its output.
      const publication = selection?.publication
        ? publicationFromGenerateStageOutput(selection.publication)
        : await runSupraDocResearchGenerate(deps, stageReport, {
            trigger,
            userLogin: login,
          });
      return {
        success: true,
        reportId: publication.reportId,
        created: publication.created,
        artifacts: publication.artifacts,
        report: stageReport,
      };
    }
    const publication = selection?.publication;
    if (!publication) {
      return { success: false, error: "research_stage_publication_missing" };
    }
    const delivery = await deliverResearchReport(execution, universal, deps, agent, stageReport, {
      reportId: publication.reportId,
      pdfKey: publication.artifacts.pdfKey ?? null,
      trigger,
      userLogin: login,
    });
    // Issue #6416 — the deliver leg returns the FULL delivery outcome,
    // not `emailed` alone: the leg previously dropped slack, webhook,
    // held and the confirmation id, so the stage artifact could never
    // say what delivery did. The spread forwards every field
    // deliverResearchReport records, including fields added later —
    // nothing is silently dropped by this leg.
    return { success: true, reportId: publication.reportId, ...delivery, report: stageReport };
  }
  // Research uses the same tenant broker + paper/live selection as Copilot.
  // Resolve missing fields once at the publish boundary so manual and
  // scheduled runs carry the identical selection through J-stack and the
  // ResearchAgent; an explicit per-run value still takes precedence.
  let effectiveSelection = selection;
  if (!selection?.brokerId || !selection.mode) {
    const resolved = await resolveCopilotTradingSelection({
      env: deps.env,
      readSettingRaw: deps.readSettingRaw,
    });
    const fallbackSelection = resolved.resolved
      ? resolved.selection
      : await (async () => {
          // OODA is read-only. If the optional commercial settings adapter is
          // unbound, use the platform's documented broker default and the
          // shared TEST/paper trade-environment default; never deployment PROD.
          const brokerId = await resolveTenantBroker(deps.env);
          const environment = resolveSharedTradingEnvironment(
            deps.readSettingRaw,
            deps.env,
          );
          return {
            brokerId,
            mode: tradingTypeFor(brokerId, environment),
          };
        })();
    effectiveSelection = { ...fallbackSelection, ...selection };
  }
  // Dispatch discovery through the SDK agent-tool run. The child
  // invokes its deterministic, read-only pipeline tool and persists the
  // typed report before returning its summary.
  const { ResearchAgent } = await import("../research-agent");
  const previousRunId = (await agent.getLatest())?.runId;
  // Issue #577: durable task record for this delegated run (mandate §6;
  // design in docs/agents/agentic-architecture.md §5/§7). The ledger
  // dedups the *record* for duplicate dispatches after the same
  // predecessor report; execution suppression is deliberately not
  // implied. Ledger failures never break research — warn, continue.
  let taskId: string | null = null;
  try {
    const created = await agent.createResearchTask({
      trigger,
      userLogin: login,
      idempotencyKey: `research:${trigger}:${login}:${previousRunId ?? "none"}`,
    });
    taskId = created.task.id;
    if (created.task.status === "queued") {
      await agent.beginResearchTask(taskId);
    }
  } catch (err) {
    structuredLog.warn("researchPublish.research_task_ledger_create_failed", {
      message: `[OrchestratorAgent] Research task ledger unavailable (create/begin): ${err instanceof Error ? err.message : String(err)}`,
      error: err instanceof Error ? err.message : String(err),
    });
    taskId = null;
  }
  // Issue #624: heartbeat the task while dispatch is in flight —
  // the agent-tool run below is awaited here, so one timer bounds
  // the heartbeat gap. Cleared in the finally on every exit; the
  // ledger rejects heartbeats from terminal states, so a stray tick
  // would be harmless anyway.
  let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
  if (taskId) {
    const id = taskId;
    heartbeatTimer = setInterval(() => {
      void agent.heartbeatResearchTask(id).catch(() => undefined);
    }, researchTaskHeartbeatMs);
  }
  try {
    // Issue #1738: the dispatch is the SDK's runAgentTool on an
    // Agents SDK actor — the "think" label died with the Think base
    // class. Issue #6250: the agent turn is the ONLY dispatch path
    // when no feed is present — the direct-pipeline fallback is
    // removed, so a failed turn never degrades to a non-engine
    // execution. Issue #5109 Fix 1: when the feed stage already ran
    // on J-stack, the analyze leg executes the pipeline as engine
    // step work on the tenant agent (the feed branch below) — the
    // leg's primary execution, consuming the engine's persisted
    // stage outputs, not a fallback.
    const executionPath: ResearchExecutionPath = "agent";
    // Issue #1387: a THROWN agent dispatch (e.g. the sub-agent bootstrap
    // error when the root namespace is missing) converts to an
    // error-status child — the #6250 incomplete guard below fails
    // the run with a named error instead of degrading it to the
    // direct pipeline, which no longer exists as a fallback after a
    // failed turn.
    // Issue #5109 Fix 1 — the analyze leg executes the pipeline as engine
    // step work. When the feed stage already ran on J-stack, the leg runs
    // on the tenant agent with the persisted feed/enrich (no second fetch,
    // no second agent turn) and the leg's report is read directly from the
    // run result — never re-read from getLatest(), which this branch
    // cannot satisfy. This is the analyze leg's PRIMARY execution, not a
    // fallback: #6250's rule stands — a failed or thrown agent turn never
    // degrades to the direct pipeline (see the else branch below, and the
    // #1387 / fallback-observability pins, which scope the no-direct-call
    // rule to the dispatch section).
    let child: { status: string; error?: string; summary?: string; output?: unknown };
    let legReport: ResearchReport | null = null;
    if (effectiveSelection?.feed) {
      try {
        const leg = await agent.runResearch({
          trigger,
          userLogin: login,
          ...(effectiveSelection?.runId ? { runId: effectiveSelection.runId } : {}),
          ...(effectiveSelection?.brokerId ? { brokerId: effectiveSelection.brokerId } : {}),
          ...(effectiveSelection?.mode ? { mode: effectiveSelection.mode } : {}),
          feed: effectiveSelection.feed,
          ...(effectiveSelection.enrich ? { enrich: effectiveSelection.enrich } : {}),
        });
        if (leg.report) {
          // The leg produced a report: the parent judges it exactly as it
          // judges a completed turn's report (fresh run id, matching
          // trigger/login — the guard below). A dataRefusal report is a
          // report too: it flows through here exactly as it would from a
          // completed turn, and the engine records the coded failure.
          legReport = leg.report;
          child = { status: "completed" };
        } else {
          child = { status: "error", error: leg.error ?? "research_pipeline_failed" };
        }
      } catch (err) {
        child = {
          status: "error",
          error: err instanceof Error ? err.message : String(err),
        };
      }
    } else {
      try {
        child = await deps.runAgentTool(ResearchAgent, {
          input: {
            trigger,
            userLogin: login,
            ...(effectiveSelection?.runId ? { runId: effectiveSelection.runId } : {}),
            ...(effectiveSelection?.brokerId ? { brokerId: effectiveSelection.brokerId } : {}),
            ...(effectiveSelection?.mode ? { mode: effectiveSelection.mode } : {}),
          },
        });
      } catch (err) {
        child = {
          status: "error",
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }
    // Issue #5109 Fix 1 — the leg's report wins: the feed branch reads the
    // report the leg produced, never re-reads getLatest().
    let report = legReport ?? (await agent.getLatest());
    if (child.status !== "completed" || !report || report.runId === previousRunId || report.trigger !== trigger || report.userLogin !== login) {
      // Issue #6250 — no direct-pipeline fallback after a failed turn:
      // the agent turn is the ONE dispatch path when no feed is present
      // (OODA runs on j-stack and nowhere else). An incomplete turn
      // fails the run with a named error instead of silently degrading
      // to a non-engine execution. (The feed branch above is the
      // analyze leg's primary execution, not a fallback — #5109 Fix 1.)
      // Issue #543: the failure must not silently mask which
      // execution path ran — emit a structured warning carrying the
      // identifiers an operator needs to correlate it in Workers Logs.
      // Issue #5109: carry the child's summary too (the model's final
      // text — what it did in its turn, e.g. whether it called the
      // research tool at all). The turn can end "completed" without
      // ever calling the tool, and without the summary the parent
      // cannot tell that from a tool run whose report went elsewhere.
      structuredLog.warn("researchPublish.research_agent_turn_incomplete", {
        message: `[OrchestratorAgent] Agent research turn incomplete — failing the run with a named error (no direct-pipeline fallback): trigger=${trigger} userLogin=${login} childStatus=${child.status} childError=${child.error ?? "none"} childSummary=${(child.summary ?? "").slice(0, 500)} previousRunId=${previousRunId ?? "none"} latestRunId=${report?.runId ?? "none"}`,
        trigger,
        userLogin: login,
        childStatus: child.status,
        childError: child.error ?? "none",
        childSummary: (child.summary ?? "").slice(0, 500),
        previousRunId: previousRunId ?? "none",
        latestRunId: report?.runId ?? "none",
      });
      const failure = `research_agent_turn_incomplete: ${child.error ?? `Research agent finished with status ${child.status}.`}`;
      // Issue #577: a total failure escalates the task for a human
      // instead of vanishing into this error return.
      if (taskId) {
        try {
          await agent.failResearchTask(taskId, failure, true);
        } catch {
          // Ledger is best-effort; the error return stands either way.
        }
      }
      return { success: false, error: failure, taskId };
    }
    // Issue #2167: generate the full document set BEFORE the canonical write,
    // so the row carries the artifact keys. Issue #6066: this leg is the
    // generate stage; an analyze-only stage returns before it.
    let delivery: ResearchDeliveryOutcome | null = null;
    let reportId: string | null = null;
    let created = false;
    let artifacts: ResearchReportArtifactOutcome | undefined;
    if (stage !== "analyze") {
      // SupraDoc #7152: generation runs in the generate.apply stage
      // body (Worker service), consumed here as the publication. The
      // leg never throws on a refused stage: a run whose documents
      // all failed still gets its delivery attempt with failed
      // artifacts. (The stage writes the canonical row before
      // refusing on an all-failed render, so the record exists even
      // when the leg cannot name its id.)
      let publication: ResearchPublication;
      try {
        publication = await runSupraDocResearchGenerate(deps, report, {
          trigger,
          userLogin: login,
        });
      } catch (err) {
        structuredLog.warn("researchPublish.research_generation_failed", {
          message: "[OrchestratorAgent] Research generation failed:",
          error: err instanceof Error ? err.message : String(err),
        });
        publication = failedPublication(err);
      }
      reportId = publication.reportId;
      created = publication.created;
      artifacts = publication.artifacts;
      const pdfKey = publication.artifacts.pdfKey ?? null;
      // #336: full delivery through the #308 seams (Slack, email, webhook),
      // delivering the canonical stored copy. Best-effort; never fails the run.
      try {
        delivery = await deliverResearchReport(execution, universal, deps,
          agent,
          report,
          {
            reportId: publication.reportId,
            pdfKey,
            trigger,
            userLogin: login,
          }
        );
      } catch (err) {
        structuredLog.warn("researchPublish.research_delivery_failed", {
          message: "[OrchestratorAgent] Research delivery failed:",
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }    // Issue #577: complete the task with the path actually taken and a
    // deterministic evaluation of the outcome (never a model grading
    // itself). Best-effort — the published result stands either way.
    if (taskId) {
      try {
        const evaluation = evaluateResearchOutcome(
          {
            reportRunId: report.runId,
            previousRunId: previousRunId ?? null,
            expectedTrigger: trigger,
            expectedUserLogin: login,
            reportTrigger: report.trigger,
            reportUserLogin: report.userLogin,
            summary: report.summary,
            ideas: report.ideas.length,
            watchlist: report.watchlist.length,
            rejected: report.rejected.length,
          },
          new Date().toISOString()
        );
        await agent.completeResearchTask(taskId, {
          path: executionPath,
          reportRunId: report.runId,
          evaluation,
        });
      } catch (err) {
        structuredLog.warn("researchPublish.research_task_ledger_complete_failed", {
          message: `[OrchestratorAgent] Research task ledger unavailable (complete): ${err instanceof Error ? err.message : String(err)}`,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    // #584 EP-009: meter the research run — attribute compute to tenant + task.
    // Best-effort and never throws; metering must not break the run.
    // Issue #3185 (stamp slice): the account tenant is resolved
    // from the run's login — a scheduled tick's service identity
    // holds no account row, so its rows stamp NULL (unattributed,
    // never invented), exactly as the #3182 rule requires.
    try {
      const { recordUsageEvent } = await import("../../services/scheduledReports");
      const { resolveAccountTenantId } = await import("../../services/accountTenant");
      const tenantId = await resolveAccountTenantId(deps.env, login);
      // Issue #6935 (slice 6, D9) — the D1 post needs env: the
      // row's D1 primary write runs first (it is the record), and
      // without env the row would reach D1 only via the sweep.
      // Metering is advisory, so the call is awaited but the row
      // is written regardless of whether the D1 post succeeds.
      await recordUsageEvent(deps.agentCtx.storage.sql, {
        userLogin: login,
        runId: report.runId,
        category: "research_run",
        detail: { trigger, ideas: report.ideas.length, taskId },
        tenantId,
      }, deps.env);
    } catch {
      // Metering is advisory; the published result stands either way.
    }
    return {
      success: true,
      reportId,
      created,
      // Issue #6416 — the full-publish leg returns the same full delivery
      // outcome as the deliver leg (spread, so nothing is dropped): the
      // analyze-only leg leaves every delivery field absent, and a run
      // that delivered carries slack / webhook / held / confirmation id
      // alongside `emailed`.
      ...(delivery ? { ...delivery } : { emailed: false }),
      artifacts,
      report,
      taskId,
      executionPath,
    };
  } finally {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
  }
}

/**
 * Issue #6798 (J1) — the engine execute seam for the scheduled
 * research dispatch: the analyze stage calls back into this with the
 * run's feed/enrich outputs, and the scheduled trigger runs the
 * publish through the same closure the manual route uses. Lives here
 * (next to runResearchAndPublish) so orchestrator.ts keeps no
 * research-trigger import — extraction #378.
 */
export function createScheduledResearchExecute<R>(
  publish: PublishEntry<R>,
  userLogin: string,
): (
  runCtx?: {
    runId: string;
    engineJobId: string;
    feed?: ResearchFeedStageOutput;
    enrich?: ResearchEnrichStageOutput;
    deferPublication?: boolean;
  },
) => Promise<R> {
  return (runCtx) =>
    runCtx
      ? runWithResearchRunId(runCtx.runId, () =>
          triggerScheduledResearch(
            publish,
            userLogin,
            runCtx.feed,
            runCtx.enrich,
            runCtx.deferPublication,
          ),
        )
      : triggerScheduledResearch(publish, userLogin);
}

/**
 * Issue #6416 — the full delivery outcome: which channels fired, which
 * did not and why, whether the run was HITL-held (with its confirmation
 * id), and whether the PDF was attached. The deliver leg returns this
 * whole object instead of `emailed` alone: the leg previously dropped
 * every channel except email, and the stage artifact could never say
 * whether Slack posted, the webhook dispatched, or delivery was held.
 */
export interface ResearchDeliveryOutcome {
  emailed: boolean;
  slack: boolean;
  webhook: boolean;
  held: boolean;
  /** The HITL confirmation id, present only when held. */
  confirmationId?: string;
  /** The configured email recipient, when the email leg read one. */
  emailTo?: string | null;
  /** Whether the run PDF was fetched and attached to a channel. */
  pdfAttached: boolean;
  /** Per-channel failure reasons, present only for channels that did not fire. */
  reasons?: { slack?: string; email?: string; webhook?: string };
}

/**
 * #336: dispatch a research run's report through the #308 delivery seams
 * (Slack, email, webhook), delivering the canonical stored copy — never a
 * regenerated one. Respects the #277 HITL setting; attaches the run PDF
 * where the channel supports files; flags pre-entry-refresh outcomes.
 * Best-effort: delivery never fails the run.
 */
export async function deliverResearchReport(
  // #6983: the composed pair leads every handler signature (see runResearchAndPublish).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ResearchPublishDeps,
  agent: { getResearchPdfByKey(k: string): Promise<{ bytes: Uint8Array; fileName: string } | null>; refreshIdeaQuotes(r: unknown, u?: string): Promise<Array<{ symbol: string; status: string; detail: string }>>; getResearchConfig(): Promise<{ autoEmail?: boolean; emailTo?: string }> },
  report: {
    runId: string;
    trigger: string;
    createdAt: string;
    summary: string;
    ideas: Array<{ rank: number; symbol: string; outlook: string; structure: string; score: number; thesis: string }>;
    watchlist: Array<{ symbol: string }>;
    rejected: Array<unknown>;
    userLogin?: string;
  },
  opts: { reportId: string | null; pdfKey: string | null; trigger: string; userLogin: string },
): Promise<ResearchDeliveryOutcome> {
  void execution;
  void universal;
  const result: ResearchDeliveryOutcome = { emailed: false, slack: false, webhook: false, held: false, pdfAttached: false };

  // Pre-entry refresh: flag ideas that moved or went stale.
  const refreshFlags = await agent.refreshIdeaQuotes(report as never, opts.userLogin);
  const flagLines = refreshFlags.map(
    (f) => `⚠ ${f.symbol}: ${f.detail}`
  );

  // Delivery text from the canonical report.
  const ideaLines = report.ideas.slice(0, 5).map(
    (i) => `• #${i.rank} ${i.symbol} (${i.outlook}, ${i.structure}, score ${i.score.toFixed(1)})`
  );
  const text = [
    `🔬 Options research — ${report.trigger} run ${report.runId}`,
    report.summary,
    "",
    `Qualified ideas (${report.ideas.length}):`,
    ...ideaLines,
    ...(report.watchlist.length > 0 ? ["", `Watchlist: ${report.watchlist.map((w) => w.symbol).join(", ")}`] : []),
    ...(flagLines.length > 0 ? ["", "Pre-entry refresh:", ...flagLines] : []),
    "",
    "Research only; no trades were placed.",
  ].join("\n");

  // #277 HITL: hold for approval instead of delivering.
  if (deps.getReportDispatchHitl()) {
    try {
      // Issue #6416 — keep the confirmation id: the deliver leg returns
      // it so the stage artifact can name the hold instead of recording
      // three silent not-sents.
      result.confirmationId = await deps.createReportConfirmation(
        "email",
        JSON.stringify({
          kind: "research",
          runId: report.runId,
          reportId: opts.reportId,
          pdfKey: opts.pdfKey,
          trigger: opts.trigger,
          userLogin: opts.userLogin,
        }),
        opts.reportId,
        opts.userLogin
      );
      result.held = true;
    } catch (err) {
      structuredLog.warn("researchPublish.research_hitl_hold_failed", {
        message: "[OrchestratorAgent] HITL hold failed:",
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return result;
  }

  const pdf = opts.pdfKey
    ? await agent.getResearchPdfByKey(opts.pdfKey).catch(() => null)
    : null;
  // Issue #6416 — whether a channel could attach the PDF at all.
  result.pdfAttached = pdf !== null;
  const reportUrl = `${deps.env.APP_BASE_URL || "https://agent.openaimp.com"}/api/research/report.pdf${opts.pdfKey ? `?key=${encodeURIComponent(opts.pdfKey)}` : ""}`;

  // 1. Slack via the gated dispatch (#3177): the tenant gate refuses a
  // disabled Slack before any sender is attempted; otherwise the master
  // sender tries A2A first and falls back to direct (previously nothing
  // was sent at all when cfpay was unconfigured).
  try {
    const delivery = await deliverGatedSlack(deps.env, {
      userLogin: opts.userLogin,
      text,
      ...(pdf
        ? {
            pdf: {
              ...pdf,
              title: `Options research — ${report.trigger} ${report.createdAt.slice(0, 10)}`,
              comment: text,
            },
          }
        : {}),
    });
    result.slack = delivery.ok;
    if (!delivery.ok) {
      // Issue #6416 — name why Slack did not fire; the ledger reads this.
      result.reasons = { ...result.reasons, slack: delivery.error ?? "slack delivery refused" };
      structuredLog.warn("researchPublish.research_slack_delivery_failed", {
        message: "[OrchestratorAgent] Research Slack delivery failed:",
        error: delivery.error,
      });
    }
  } catch (err) {
    result.reasons = {
      ...result.reasons,
      slack: err instanceof Error ? err.message : String(err),
    };
    structuredLog.warn("researchPublish.research_slack_delivery_failed", {
      message: "[OrchestratorAgent] Research Slack delivery failed:",
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // 2. Email (opt-in via research config), with PDF attachment.
  try {
    const cfg = await agent.getResearchConfig();
    // Issue #6416 — the recipient the email leg read, when it read one.
    result.emailTo = cfg.emailTo ?? null;
    if (!cfg.autoEmail) {
      result.reasons = { ...result.reasons, email: "email opt-in off" };
    } else if (!cfg.emailTo) {
      result.reasons = { ...result.reasons, email: "no recipient configured" };
    } else {
      const { validateEmailRecipient } = await import("../../security/webhookReplay");
      const check = validateEmailRecipient(cfg.emailTo, deps.env.EMAIL_TO_ALLOWED_DOMAINS);
      if (!check.ok) {
        result.reasons = { ...result.reasons, email: check.reason ?? "recipient rejected" };
      } else {
        const { getCfpayConfig, cfpaySendEmail, cfpaySendEmailWithAttachments } = await import("../../services/cfpayA2A");
        const cfpay = getCfpayConfig(deps.env);
        const subject = `🔬 Options research — ${report.ideas.length} qualified idea(s)${flagLines.length > 0 ? " (⚠ refresh flags)" : ""}`;
        let sent = false;
        if (cfpay) {
          let r;
          if (pdf) {
            let binary = "";
            for (let i = 0; i < pdf.bytes.length; i += 8192)
              binary += String.fromCharCode(...pdf.bytes.subarray(i, i + 8192));
            r = await cfpaySendEmailWithAttachments(cfpay, {
              to: cfg.emailTo,
              subject,
              body: `${text}\n\nPDF report: ${reportUrl}`,
              attachments: [{ filename: pdf.fileName, contentB64: btoa(binary), contentType: "application/pdf" }],
            });
          } else {
            r = await cfpaySendEmail(cfpay, cfg.emailTo, subject, `${text}\n\nPDF report: ${reportUrl}`);
          }
          sent = r.ok;
        }
        if (!sent) {
          const emailService = new ETradeEmailTradingService(deps.env, deps.getOrm(), opts.userLogin);
          sent = await emailService.sendOutboundEmail(
            cfg.emailTo,
            subject,
            `<p>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br/>")}</p>`,
            `${text}\n\nPDF report: ${reportUrl}`,
            pdf
              ? (() => {
                  let binary = "";
                  for (let i = 0; i < pdf.bytes.length; i += 8192)
                    binary += String.fromCharCode(...pdf.bytes.subarray(i, i + 8192));
                  return { fileName: pdf.fileName, contentType: "application/pdf", contentBase64: btoa(binary) };
                })()
              : undefined
          );
        }
        result.emailed = sent;
        // Issue #6416 — name why email did not fire; the ledger reads this.
        if (!sent) result.reasons = { ...result.reasons, email: "email send failed" };
      }
    }
  } catch (err) {
    result.reasons = {
      ...result.reasons,
      email: err instanceof Error ? err.message : String(err),
    };
    structuredLog.warn("researchPublish.research_email_delivery_failed", {
      message: "[OrchestratorAgent] Research email delivery failed:",
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // 3. Webhook.
  try {
    const webhookUrl = (deps.env as any).OUTBOUND_WEBHOOK_URL;
    if (webhookUrl) {
      const { ETradeWebhookService } = await import("../../services/tradingWebhooks");
      const webhook = new ETradeWebhookService(deps.getOrm(), deps.env, opts.userLogin);
      await webhook.dispatchOutboundWebhook("research.completed", {
        runId: report.runId,
        trigger: report.trigger,
        qualified: report.ideas.length,
        watchlist: report.watchlist.length,
        rejected: report.rejected.length,
        refreshFlags,
        reportUrl,
        reportId: opts.reportId,
      });
      result.webhook = true;
    } else {
      // Issue #6416 — "not configured" is a named outcome, not a silence.
      result.reasons = { ...result.reasons, webhook: "not configured" };
    }
  } catch (err) {
    result.reasons = {
      ...result.reasons,
      webhook: err instanceof Error ? err.message : String(err),
    };
    structuredLog.warn("researchPublish.research_webhook_delivery_failed", {
      message: "[OrchestratorAgent] Research webhook delivery failed:",
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return result;
}

/** Issue #319: opt-in email delivery of the stored research summary. */
export async function sendResearchSummaryEmail(
  // #6983: the composed pair leads every handler signature (see runResearchAndPublish).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ResearchPublishDeps,
  recipient: string,
  summary: string,
  ideaCount: number,
  reportId: string | null,
  userLogin: string,
): Promise<boolean> {
  void execution;
  void universal;
  const { validateEmailRecipient } = await import("../../security/webhookReplay");
  const check = validateEmailRecipient(recipient, deps.env.EMAIL_TO_ALLOWED_DOMAINS);
  if (!check.ok) return false;
  try {
    const emailService = new ETradeEmailTradingService(deps.env, deps.getOrm(), userLogin);
    return await emailService.sendOutboundEmail(
      recipient,
      `Options research report — ${ideaCount} qualified idea(s)`,
      `<p>${summary.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p><p>Full report${reportId ? ` (id ${reportId})` : ""} is available in the dashboard Reports tab. Research only; no trades were placed.</p>`,
      `${summary}\n\nFull report${reportId ? ` (id ${reportId})` : ""} is available in the dashboard Reports tab.\nResearch only; no trades were placed.`
    );
  } catch {
    return false;
  }
}

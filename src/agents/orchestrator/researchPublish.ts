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
import {
  evaluateResearchOutcome,
  type ResearchExecutionPath,
} from "../../services/researchTaskLedger";
import type { ResearchAgent } from "../research-agent";
import { deliverResearchReport, type ResearchDeliveryOutcome } from "../../services/researchDelivery";
export { deliverResearchReport };
export type { ResearchDeliverDeps, ResearchDeliveryOutcome } from "../../services/researchDelivery";
import type { ResearchReport } from "../../services/researchPipeline";
import type { ResearchFeedStageOutput } from "../../services/researchFeedHandoff";
import type { ResearchReportArtifactOutcome } from "../../trading";
import { resolveCopilotTradingSelection } from "../copilotTradingMode";
import { resolveTenantBroker } from "../../services/tenantProviders";
import {
  BROKER_ENVIRONMENT_SETTING_KEY,
  resolveSharedTradingEnvironment,
} from "../../server/routes/handlers/brokerEnvironment";
import type { SettingsReader } from "../../data/settingsReadPorts";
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
import {
  failedPublication,
  publicationFromGenerateStageOutput,
  type ResearchPublication,
} from "../../services/researchPublication";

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
  readSettingRaw?: SettingsReader;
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
  getReportDispatchHitl: () => Promise<boolean>;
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
  const jobId = `research:${report.runId}`;
  const { output } = await step({
    jobId,
    runId: report.runId,
    // Issue #7146 — the direct generate step's chain id is its
    // own job id (a research run is its own chain).
    chainId: jobId,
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
          // #7577: resolveSharedTradingEnvironment is sync, so it
          // receives a reader over the value already read (async)
          // above — passing the async reader itself would read as a
          // Promise and silently default every trade to paper.
          const storedEnv =
            typeof deps.readSettingRaw === "function"
              ? await deps.readSettingRaw(BROKER_ENVIRONMENT_SETTING_KEY)
              : null;
          const environment = resolveSharedTradingEnvironment(
            () => storedEnv,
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

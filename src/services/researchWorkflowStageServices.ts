/**
 * Issue #6892 — workflow-resident research stage services: the six
 * stage bodies (feed / enrich / analyze / generate / deliver /
 * evaluate) computed through D1 ports, with no ResearchAgent /
 * Orchestrator DO stub anywhere in the path.
 *
 * This is the D1 twin of `createAgentResearchStepDeps`
 * (`researchPipelineJobs.ts`, the ONE in-process builder): the same
 * pure pipeline functions (`runFeedStage`, `runEnrichStage`,
 * `runResearchPipeline`, `runResearchEvaluation`), the same SupraDoc
 * generate step, the same deliver leg — but every store read/write
 * goes through the D1 research ports (`createResearchStorePortsFromD1`),
 * the provider builds from the D1 provider-config / capture ports
 * (#2303), the PDF reads back from R2, and the HITL hold lands in
 * the D1 confirmations table (#7146).
 *
 * The task ledger lives on the D1 task port with the ledger's exact
 * key scheme (`task:<id>`, `idem:<key>`) and JSON shape: analyze
 * creates + begins, deliver completes with path "workflow"; a stage
 * throw fails the task. Ledger failures never break research — every
 * ledger call is warn-and-continue, exactly as the agent path.
 *
 * Honest degradation, carried over from the agent path:
 *  - provider deps that cannot resolve degrade to undefined
 *    (#1331: null technicals, empty universe) — never a direct
 *    fetch, never a throw;
 *  - the HITL toggle is DO-settings-backed with no D1 port yet, so
 *    workflow residency holds by the documented default ON (#1144)
 *    unless the factory is told otherwise;
 *  - usage-event metering is skipped (advisory; the agent path
 *    meters best-effort and the run never depends on it).
 */
import type { Env } from "../types";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";
import type { ResearchStepDeps } from "./researchPipelineJobs";
import {
  runEnrichStage as runEnrichStagePipeline,
  runFeedStage as runFeedStagePipeline,
  runResearchEvaluation,
  runResearchPipeline,
  type PipelineDeps,
  type ResearchDataProvider,
  type ResearchEvaluation,
  type ResearchReport,
  type ResearchRunOptions,
  type StoredIdeaRecord,
} from "./researchPipeline";
import type { ResearchFeedStageOutput } from "./researchFeedHandoff";
import type { ResearchEnrichStageOutput } from "./researchEnrichHandoff";
import { PlatformResearchDataProvider } from "./researchProviders";
import {
  resolveYahooHistoryDeps,
  type YahooHistoryDeps,
} from "../trading";
import {
  bindNasdaqUniverseDeps,
  nasdaqUniverseProviderFromRoute,
  nasdaqUniverseRouteBundle,
  type NasdaqUniverseDeps,
} from "../trading";
import { createProviderConfigAdapter } from "../data/createProviderConfigPorts";
import { createProviderCaptureAdapter } from "../data/createProviderCapturePorts";
import { buildTrackRecord } from "./researchTrackRecord";
import { loadResearchConfig } from "./researchConfig";
import { type ResearchDeliverDeps } from "@supra/pub/delivery";
import { deliverResearchReport } from "@supra/pub/delivery";
import { failedPublication, publicationFromGenerateStageOutput } from "@supra/pub/delivery";
import { createReportConfirmationAdapter } from "../data/createReportConfirmationPorts";
import { createReportConfirmationInD1 } from "../data/createReportConfirmationPorts";
import { REPORT_CONFIRMATION_TTL_MS_DEFAULT as REPORT_CONFIRMATION_TTL_MS } from "@supra/set";
import { getReportPdf, type BlobStorage } from "./reportBlobStore";
import { JobStepRegistry, directStepContextFields } from "../supra/supraflo/core/jobPipelineSteps";
import { GenerateJobRegistry } from "./generateJobs";
import {
  GENERATE_APPLY_STEP,
  registerSupraDocGenerateStep,
} from "@supra/doc";
import {
  IDEM_PREFIX,
  TASK_PREFIX,
  evaluateResearchOutcome,
  type ResearchTask,
} from "./researchTaskLedger";
import type { ResearchStorePortsAsync } from "../data/researchStoreD1Ports";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/researchWorkflowStageServices",
});

/** The retired default login — runs are never attributed to it (#2327). */
const RETIRED_DEFAULT_LOGIN = "default";

/**
 * Resolve a caller-supplied login to an acting identity, or null
 * when there is none. Returns the login verbatim — only its
 * presence is judged here, never rewritten. Mirrors the agent's
 * `explicitResearchLogin` (research-agent.ts); a service-local
 * copy so this module never imports the DO agent class.
 */
function explicitResearchLogin(value: string | undefined | null): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed === RETIRED_DEFAULT_LOGIN) return null;
  return value;
}

export interface WorkflowResearchStageServicesOptions {
  /** The D1 research stores (from `createResearchStorePortsFromD1`). */
  stores: ResearchStorePortsAsync;
  env: Env;
  /**
   * Test/embedding seam: a `ResearchDataProvider` to use instead of
   * building one from the D1 provider ports. Production callers
   * omit it; the D1 build runs.
   */
  provider?: ResearchDataProvider;
  /**
   * Report-dispatch HITL hold. Default true — the documented
   * default ON (#1144): the toggle lives in DO settings
   * (`mas_settings`) with no D1 port yet, so workflow residency
   * cannot read an explicit opt-out and holds. Pass false only
   * when the caller has established HITL is off.
   */
  reportDispatchHitl?: boolean;
}

/** The task statuses that count as active for idempotency dedup (the ledger's set). */
const ACTIVE_TASK_STATUSES: ReadonlySet<string> = new Set(["queued", "claimed", "running"]);

async function buildD1ResearchProvider(
  env: Env,
  userLogin: string,
  runId: string,
): Promise<ResearchDataProvider> {
  const configPort = createProviderConfigAdapter(env);
  const capturePort = createProviderCaptureAdapter(env);
  // Issue #1331: history resolution degrades to undefined deps
  // (honestly-null technicals) instead of failing the run.
  const historyDeps: YahooHistoryDeps | undefined = await resolveYahooHistoryDeps({
    env,
    userLogin,
    runId,
    ...(configPort ? { configPort } : {}),
    ...(capturePort ? { capturePort } : {}),
  });
  // Issue #1378: universe deps, bound the same way as historyDeps
  // above (route-resolved + capture; a bundle failure degrades to
  // undefined, and listings() then degrades to empty — never a
  // direct fetch). Decision D2: captures use a generated run id
  // (research has no caller run id) — in residency the run HAS an
  // id, so captures are attributed to it, not to a fresh uuid.
  let universeDeps: NasdaqUniverseDeps | undefined;
  try {
    const bundle = await nasdaqUniverseRouteBundle({
      env,
      userLogin,
      runId,
      ...(configPort ? { configPort } : {}),
      ...(capturePort ? { capturePort } : {}),
    });
    const universeProvider = nasdaqUniverseProviderFromRoute(
      bundle.registry,
      bundle.configs,
      bundle.routes,
    );
    universeDeps = bindNasdaqUniverseDeps(universeProvider, bundle.runContext);
  } catch (err) {
    structuredLog.warn("researchWorkflowStageServices.universe_deps_unavailable", {
      message: `[researchWorkflowStageServices] universe deps unavailable, listings degrade to empty: ${err instanceof Error ? err.message : String(err)}`,
      error: err instanceof Error ? err.message : String(err),
    });
  }
  return new PlatformResearchDataProvider(env, userLogin, historyDeps, universeDeps);
}

/**
 * Pre-entry quote refresh over the D1 provider — the agent's
 * `refreshIdeaQuotes` (research-agent.ts) with the DO sql/storage
 * replaced by the D1 provider build. Same flags, same detail
 * strings, same fail-soft contract.
 */
async function refreshIdeaQuotesD1(
  env: Env,
  getProvider: (userLogin: string, runId: string) => Promise<ResearchDataProvider>,
  report: ResearchReport,
  userLogin?: string,
): Promise<Array<{ symbol: string; status: "moved" | "stale"; detail: string }>> {
  const flags: Array<{ symbol: string; status: "moved" | "stale"; detail: string }> = [];
  // Issue #2327: the refresh reads under the caller's login or the
  // report's recorded owner — with neither, there is no identity to
  // attribute the provider reads to, so no refresh runs.
  const login =
    explicitResearchLogin(userLogin) ?? explicitResearchLogin(report.userLogin);
  if (!login) {
    structuredLog.warn("researchWorkflowStageServices.refresh_idea_quotes_skipped", {
      message: "[researchWorkflowStageServices] Pre-entry refresh skipped: no explicit userLogin and the report records no owner.",
    });
    return flags;
  }
  try {
    const provider = await getProvider(login, report.runId);
    for (const idea of (report.ideas ?? []).slice(0, 5)) {
      let quote: { price?: number | null } | null = null;
      try {
        quote = await provider.getQuote(idea.symbol);
      } catch {
        quote = null;
      }
      if (!quote || quote.price == null || !Number.isFinite(quote.price)) {
        flags.push({
          symbol: idea.symbol,
          status: "stale",
          detail: "No live quote at delivery time — entry price unverified.",
        });
        continue;
      }
      const entry = idea.entrySpot;
      if (entry > 0) {
        const movePct = ((quote.price - entry) / entry) * 100;
        if (Math.abs(movePct) >= 2) {
          flags.push({
            symbol: idea.symbol,
            status: "moved",
            detail: `Underlying moved ${movePct >= 0 ? "+" : ""}${movePct.toFixed(2)}% since entry reference $${entry.toFixed(2)} (now $${quote.price.toFixed(2)}).`,
          });
        }
      }
    }
  } catch (err) {
    structuredLog.warn("researchWorkflowStageServices.refresh_idea_quotes_failed", {
      message: "[researchWorkflowStageServices] Pre-entry refresh failed:",
      error: err instanceof Error ? err.message : String(err),
    });
  }
  return flags;
}

export function createWorkflowResearchStageServices(
  opts: WorkflowResearchStageServicesOptions,
): ResearchStepDeps {
  const { stores, env } = opts;
  const reportDispatchHitl = opts.reportDispatchHitl ?? true;

  // One provider per (login, run): the stages of one run share
  // the build (bootstrap + route bundle once), and captures are
  // attributed to the run's own id.
  const providerByRun = new Map<string, Promise<ResearchDataProvider>>();
  const getProvider = (
    userLogin: string,
    runId: string,
  ): Promise<ResearchDataProvider> => {
    if (opts.provider) return Promise.resolve(opts.provider);
    const key = `${userLogin}:${runId}`;
    const existing = providerByRun.get(key);
    if (existing) return existing;
    const built = buildD1ResearchProvider(env, userLogin, runId);
    providerByRun.set(key, built);
    return built;
  };

  const pipelineDeps = async (
    userLogin: string,
    runId: string,
  ): Promise<PipelineDeps> => ({
    provider: await getProvider(userLogin, runId),
  });

  // --- Task ledger over the D1 task port (the ledger's key scheme
  // and transition guards, async). Ledger failures never break
  // research — every call site below catches and warns. ---

  const loadTask = async (id: string): Promise<ResearchTask> => {
    const raw = await stores.tasks.get(TASK_PREFIX + id);
    if (!raw) throw new Error(`Research task ${id} not found`);
    return JSON.parse(raw) as ResearchTask;
  };
  const saveTask = async (task: ResearchTask): Promise<void> => {
    await stores.tasks.set(TASK_PREFIX + task.id, JSON.stringify(task));
  };
  const transitionTask = async (
    id: string,
    from: string[],
    to: ResearchTask["status"],
    note?: string,
  ): Promise<ResearchTask> => {
    const task = await loadTask(id);
    if (!from.includes(task.status)) {
      throw new Error(`Research task ${id} cannot move from ${task.status} to ${to}`);
    }
    const at = new Date().toISOString();
    task.status = to;
    task.updatedAt = at;
    task.heartbeatAt = at;
    task.history.push(note ? { status: to, at, note } : { status: to, at });
    await saveTask(task);
    return task;
  };
  const createTaskRecord = async (input: {
    trigger: "manual" | "scheduled";
    userLogin: string;
    idempotencyKey: string;
  }): Promise<{ task: ResearchTask; created: boolean }> => {
    const existingId = await stores.tasks.get(IDEM_PREFIX + input.idempotencyKey);
    if (existingId) {
      const raw = await stores.tasks.get(TASK_PREFIX + existingId);
      if (raw) {
        const existing = JSON.parse(raw) as ResearchTask;
        if (ACTIVE_TASK_STATUSES.has(existing.status)) {
          return { task: existing, created: false };
        }
      }
    }
    const at = new Date().toISOString();
    const task: ResearchTask = {
      id: `task-${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`}`,
      idempotencyKey: input.idempotencyKey,
      trigger: input.trigger,
      userLogin: input.userLogin,
      status: "queued",
      createdAt: at,
      updatedAt: at,
      heartbeatAt: at,
      history: [{ status: "queued", at }],
    };
    await saveTask(task);
    await stores.tasks.set(IDEM_PREFIX + input.idempotencyKey, task.id);
    return { task, created: true };
  };
  const beginTaskRecord = async (id: string): Promise<void> => {
    await transitionTask(id, ["queued"], "claimed");
    await transitionTask(id, ["claimed"], "running");
  };
  const completeTaskRecord = async (
    id: string,
    outcome: {
      report: ResearchReport;
      previousRunId: string | null;
      expectedTrigger: "manual" | "scheduled";
      expectedUserLogin: string;
    },
  ): Promise<void> => {
    const evaluation = evaluateResearchOutcome(
      {
        reportRunId: outcome.report.runId,
        previousRunId: outcome.previousRunId,
        expectedTrigger: outcome.expectedTrigger,
        expectedUserLogin: outcome.expectedUserLogin,
        reportTrigger: outcome.report.trigger,
        reportUserLogin: outcome.report.userLogin,
        summary: outcome.report.summary,
        ideas: outcome.report.ideas.length,
        watchlist: outcome.report.watchlist.length,
        rejected: outcome.report.rejected.length,
      },
      new Date().toISOString(),
    );
    const task = await transitionTask(id, ["running"], "completed");
    task.path = "workflow";
    task.reportRunId = outcome.report.runId;
    task.evaluation = evaluation;
    await saveTask(task);
  };
  const failTaskRecord = async (id: string, error: string): Promise<void> => {
    const task = await transitionTask(id, ["claimed", "running"], "failed", error);
    task.error = error;
    await saveTask(task);
  };

  /** The latest stored run id before this run (the idempotency predecessor). */
  const previousRunIdFor = async (runId: string): Promise<string | null> => {
    const values = await stores.runs.listReportJsonValues();
    for (const value of values) {
      if (typeof value !== "string") continue;
      try {
        const parsed = JSON.parse(value) as { runId?: unknown };
        if (typeof parsed.runId === "string" && parsed.runId !== runId) {
          return parsed.runId;
        }
      } catch {
        // Skip a corrupt row; the list is newest-first, so the
        // first parseable run is the latest predecessor.
      }
    }
    return null;
  };

  /**
   * Find the task analyze opened for this run: the exact
   * idempotency key first; if a concurrent run landed between
   * analyze and deliver (moving "latest"), the single running
   * task for this login + trigger. Null when neither finds it —
   * completion is then skipped honestly, never invented.
   */
  const findTaskForRun = async (input: {
    runId: string;
    userLogin: string;
    trigger: "manual" | "scheduled";
  }): Promise<ResearchTask | null> => {
    const previousRunId = await previousRunIdFor(input.runId);
    const key = `research:${input.trigger}:${input.userLogin}:${previousRunId ?? "none"}`;
    const id = await stores.tasks.get(IDEM_PREFIX + key);
    if (id) {
      try {
        return await loadTask(id);
      } catch {
        return null;
      }
    }
    const prefix = `research:${input.trigger}:${input.userLogin}:`;
    const rows = await stores.tasks.list("task:");
    const running: ResearchTask[] = [];
    for (const row of rows) {
      try {
        const task = JSON.parse(row.value) as ResearchTask;
        if (
          task.status === "running" &&
          task.idempotencyKey.startsWith(prefix)
        ) {
          running.push(task);
        }
      } catch {
        // Skip a corrupt record rather than failing the lookup.
      }
    }
    return running.length === 1 ? running[0] : null;
  };

  const runFeedStage = async (input: {
    runId: string;
    userLogin: string;
    trigger: "manual" | "scheduled";
    brokerId?: string;
    mode?: string;
  }): Promise<ResearchFeedStageOutput> => {
    const config = await loadResearchConfig(stores.settings);
    const deps = await pipelineDeps(input.userLogin, input.runId);
    const runOpts: ResearchRunOptions = {
      trigger: input.trigger,
      userLogin: input.userLogin,
      runId: input.runId,
      ...(input.brokerId ? { brokerId: input.brokerId } : {}),
      ...(input.mode ? { mode: input.mode } : {}),
    };
    return runFeedStagePipeline(deps, config, runOpts);
  };

  const runEnrichStage = async (input: {
    runId: string;
    userLogin: string;
    trigger: "manual" | "scheduled";
    feed: ResearchFeedStageOutput;
    brokerId?: string;
    mode?: string;
  }): Promise<ResearchEnrichStageOutput> => {
    const config = await loadResearchConfig(stores.settings);
    const deps = await pipelineDeps(input.userLogin, input.runId);
    const runOpts: ResearchRunOptions = {
      trigger: input.trigger,
      userLogin: input.userLogin,
      runId: input.runId,
      ...(input.brokerId ? { brokerId: input.brokerId } : {}),
      ...(input.mode ? { mode: input.mode } : {}),
    };
    return runEnrichStagePipeline(deps, config, input.feed, runOpts);
  };

  const runOodaAnalysis = async (input: {
    runId: string;
    userLogin: string;
    trigger: "manual" | "scheduled";
    datasetAsOf?: string | null;
    brokerId?: string;
    mode?: string;
    feed?: ResearchFeedStageOutput;
    enrich?: ResearchEnrichStageOutput;
    deferPublication?: boolean;
  }): Promise<ResearchReport | Record<string, unknown>> => {
    // Issue #577: durable task record for this run (mandate §6).
    // The ledger dedups the *record* for duplicate dispatches
    // after the same predecessor report; execution suppression is
    // deliberately not implied. Ledger failures never break
    // research — warn, continue.
    const previousRunId = await previousRunIdFor(input.runId).catch(() => null);
    let taskId: string | null = null;
    try {
      const created = await createTaskRecord({
        trigger: input.trigger,
        userLogin: input.userLogin,
        idempotencyKey: `research:${input.trigger}:${input.userLogin}:${previousRunId ?? "none"}`,
      });
      taskId = created.task.id;
      if (created.task.status === "queued") {
        await beginTaskRecord(taskId);
      }
    } catch (err) {
      structuredLog.warn("researchWorkflowStageServices.task_ledger_create_failed", {
        message: `[researchWorkflowStageServices] Research task ledger unavailable (create/begin): ${err instanceof Error ? err.message : String(err)}`,
        error: err instanceof Error ? err.message : String(err),
      });
      taskId = null;
    }
    try {
      const config = await loadResearchConfig(stores.settings);
      const provider = await getProvider(input.userLogin, input.runId);
      // Issue #773 (a) — read the evaluation history once, at run
      // start, from the D1 runs + evaluations tables.
      const reports: unknown[] = [];
      for (const value of await stores.runs.listReportJsonValues()) {
        if (typeof value !== "string") continue;
        try {
          reports.push(JSON.parse(value));
        } catch {
          // Skip a corrupt row; the builder skips non-objects too.
        }
      }
      const evaluations: unknown[] = [];
      for (const value of await stores.evaluations.listEvaluationJsonValues()) {
        if (typeof value !== "string") continue;
        try {
          evaluations.push(JSON.parse(value));
        } catch {
          // Skip a corrupt row.
        }
      }
      const trackRecord = buildTrackRecord(reports, evaluations);
      const deps: PipelineDeps = { provider, trackRecord };
      const runOpts: ResearchRunOptions = {
        trigger: input.trigger,
        userLogin: input.userLogin,
        runId: input.runId,
        ...(input.brokerId ? { brokerId: input.brokerId } : {}),
        ...(input.mode ? { mode: input.mode } : {}),
        ...(input.feed ? { feed: input.feed } : {}),
        ...(input.enrich ? { enrich: input.enrich } : {}),
      };
      const report = await runResearchPipeline(deps, config, runOpts);
      // Persist the report: the run record the evaluate stage and
      // the track record read back. Status mirrors the agent's
      // persistRun: published when an idea qualified, else
      // no_qualifying.
      await stores.runs.replaceRun({
        runId: report.runId,
        trigger: report.trigger,
        userLogin: report.userLogin,
        createdAt: report.createdAt,
        rulesVersion: report.rulesVersion,
        status: report.ideas.length > 0 ? "published" : "no_qualifying",
        ideasCount: report.ideas.length,
        reportJson: JSON.stringify(report),
      });
      return report;
    } catch (err) {
      if (taskId) {
        const failure = err instanceof Error ? err.message : String(err);
        await failTaskRecord(taskId, failure).catch(() => undefined);
      }
      throw err;
    }
  };

  const runGenerateStage = async (input: {
    runId: string;
    userLogin: string;
    trigger: "manual" | "scheduled";
    report: ResearchReport;
  }): Promise<unknown> => {
    // SupraDoc #7152 — invoke the generate.apply stage body for
    // the report and consume its output as the publication, exactly
    // as the publish leg does (runSupraDocResearchGenerate).
    // Generation runs in the SupraDoc stage body on Workers
    // (deterministic, zero DO), never in an agent turn.
    try {
      const registry = new JobStepRegistry();
      registerSupraDocGenerateStep(registry, {
        registry: new GenerateJobRegistry(),
        analyzedStore: null,
        writer: { env },
      });
      const step = registry.resolve(GENERATE_APPLY_STEP);
      const jobId = `research:${input.report.runId}`;
      const { output } = await step({
        jobId,
        runId: input.report.runId,
        // Issue #7146 — the direct generate step's chain id is
        // its own job id (a research run is its own chain).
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
          userLogin: input.userLogin,
        },
        input: input.report,
        now: new Date().toISOString(),
        trigger: input.trigger,
        runKind: "original",
        ...directStepContextFields(GENERATE_APPLY_STEP),
      });
      return publicationFromGenerateStageOutput(output);
    } catch (err) {
      // Throws only when the stage refuses outright (every
      // requested format failed) — the caller maps that to failed
      // artifacts, as the publish leg does.
      return failedPublication(err);
    }
  };

  const runDeliverStage = async (input: {
    runId: string;
    userLogin: string;
    trigger: "manual" | "scheduled";
    report: ResearchReport;
    publication: unknown;
  }): Promise<unknown> => {
    const publication = publicationFromGenerateStageOutput(input.publication);
    const confirmationStore = createReportConfirmationAdapter(env);
    const deliverDeps: ResearchDeliverDeps = {
      env,
      getReportDispatchHitl: async () => reportDispatchHitl,
      createReportConfirmation: async (kind, payloadJson, reportId, createdBy) => {
        if (!confirmationStore) {
          throw new Error("research_report_confirmation_d1_unbound");
        }
        return createReportConfirmationInD1(
          confirmationStore,
          REPORT_CONFIRMATION_TTL_MS,
          kind,
          payloadJson,
          reportId,
          createdBy,
        );
      },
    };
    // The deliver leg's agent surface, over D1 ports: config from
    // D1 settings, quotes from the D1 provider, the PDF back from
    // R2 (the DO storage read is skipped — the stub returns
    // undefined, so the leg takes its direct-R2 fallback).
    const noDoStorage = {
      get: async () => undefined,
    } as unknown as BlobStorage;
    const agentSurface = {
      getResearchPdfByKey: async (key: string) => {
        try {
          return await getReportPdf(env, noDoStorage, key);
        } catch {
          return null;
        }
      },
      refreshIdeaQuotes: (r: unknown, u?: string) =>
        refreshIdeaQuotesD1(env, getProvider, r as ResearchReport, u),
      getResearchConfig: async () => {
        const config = await loadResearchConfig(stores.settings);
        return { autoEmail: config.autoEmail, emailTo: config.emailTo };
      },
    };
    try {
      const outcome = await deliverResearchReport(
        undefined,
        undefined,
        deliverDeps,
        agentSurface,
        input.report,
        {
          reportId: publication.reportId,
          pdfKey: publication.artifacts.pdfKey ?? null,
          trigger: input.trigger,
          userLogin: input.userLogin,
        },
      );
      // Complete the task record with the run's deterministic
      // outcome evaluation. Best-effort: a ledger failure never
      // breaks delivery.
      try {
        const task = await findTaskForRun(input);
        if (task) {
          const previousRunId = await previousRunIdFor(input.runId).catch(() => null);
          await completeTaskRecord(task.id, {
            report: input.report,
            previousRunId,
            expectedTrigger: input.trigger,
            expectedUserLogin: input.userLogin,
          });
        } else {
          structuredLog.warn("researchWorkflowStageServices.task_complete_skipped", {
            message: `[researchWorkflowStageServices] No task record found for run ${input.runId}; completion skipped (the engine stage rows remain the record).`,
          });
        }
      } catch (err) {
        structuredLog.warn("researchWorkflowStageServices.task_ledger_complete_failed", {
          message: `[researchWorkflowStageServices] Research task ledger unavailable (complete): ${err instanceof Error ? err.message : String(err)}`,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      return outcome;
    } catch (err) {
      try {
        const task = await findTaskForRun(input);
        if (task) {
          await failTaskRecord(
            task.id,
            err instanceof Error ? err.message : String(err),
          ).catch(() => undefined);
        }
      } catch {
        // Ledger is best-effort; the throw below stands either way.
      }
      throw err;
    }
  };

  const runEvaluateStage = async (input: {
    runId: string;
    userLogin: string;
    evaluationStore?: unknown;
  }): Promise<ResearchEvaluation | null> => {
    void input.evaluationStore;
    const config = await loadResearchConfig(stores.settings);
    const raw = await stores.runs.getReportJsonValue(input.runId);
    if (typeof raw !== "string") return null;
    let report: ResearchReport;
    try {
      report = JSON.parse(raw) as ResearchReport;
    } catch {
      return null;
    }
    // Issue #2327: the evaluation is attributed to the caller when
    // it names one, else to the run's recorded owner — never to a
    // default identity. With neither, decline (null, this method's
    // failure value) before any provider work happens.
    const login =
      explicitResearchLogin(input.userLogin) ?? explicitResearchLogin(report.userLogin);
    if (!login) return null;
    const ideas: StoredIdeaRecord[] = (report.ideas ?? []).map((idea) => ({
      runId: report.runId,
      symbol: idea.symbol,
      structure: idea.structure,
      legs: idea.legs,
      economics: idea.economics,
      thesis: idea.thesis,
      invalidation: idea.invalidation,
      entrySpot: idea.entrySpot,
      quoteTimestamp: idea.quoteTimestamp,
      rulesVersion: report.rulesVersion,
      createdAt: report.createdAt,
      outlook: (idea as { outlook?: StoredIdeaRecord["outlook"] }).outlook,
    }));
    const provider = await getProvider(login, input.runId);
    const evaluation = await runResearchEvaluation(
      { provider },
      ideas,
      input.runId,
      config,
    );
    const id = `eval_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    await stores.evaluations.insertEvaluation({
      id,
      runId: input.runId,
      evaluatedAt: evaluation.evaluatedAt,
      evaluationJson: JSON.stringify(evaluation),
    });
    return evaluation;
  };

  return {
    requireStageInputs: true,
    runFeedStage,
    runEnrichStage,
    runOodaAnalysis,
    runGenerateStage,
    runDeliverStage,
    runEvaluateStage,
  };
}
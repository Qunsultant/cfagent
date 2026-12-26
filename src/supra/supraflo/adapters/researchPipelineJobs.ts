/**
 * Issue #5118 (#5109 Sub-issue 2: Services) — Research pipeline services on the
 * one J-stack engine:
 *   - Registers `analyze.ooda` alongside `analyze.apply` on `JobStepRegistry`.
 *   - Adds the `evaluate` stage (`evaluate.apply`) to the `jobs` family.
 *   - Defines `research:<runId>` (`buildResearchJobDefinition`) and its catalog entry.
 *   - Records ledger ownership: `workflowRuns` / `JobRunRecorder` is the single
 *     run recorder; `ResearchTaskLedger` reconciles onto it via
 *     `reconcileResearchTaskWithRunRecord` with no silent second recorder.
 */

import type { JobStepContext, JobStepRegistry } from "../core/jobPipelineSteps";
import type { StepExecutionConfig } from "../core/stepExecutionPolicy";
import type { ResearchEvaluation, ResearchReport } from "../../../services/researchTypes";
import { codedMessage } from "../../../outcomes/outcomeAspects";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import {
  DEFAULT_RESEARCH_JOB_CONFIG,
  DEFAULT_RESEARCH_STAGE_RETRY_BUCKETS,
  DEFAULT_RESEARCH_STAGE_TIMEOUTS_MS,
  RESEARCH_AOP_RULES,
  resolveResearchJobConfig,
  type ResearchJobConfig,
  type ResearchStageRetryBuckets,
  type ResearchStageTimeouts,
} from "../../../config/researchJobConfig";
import { RESEARCH_PIPELINE_STAGES, type ResearchPipelineStage } from "@supra/flo";
import {
  researchArtifactKey,
  researchEngineJobId,
  type ResearchEvaluationStorePort,
} from "../../../workflows/researchDataPorts";
import { jobDefinitionSpec } from "../seeds/jobDefinitionSpecs";
import { bindJobDefinitionParams } from "../core/jobDefinitionParamBinders";
import {
  buildJobConfigFromSpec,
  type JobDefinitionPerStage,
} from "../core/jobDefinitionSpecBuilder";
import { runWithResearchRunId, type PublishEntry } from "../../../services/researchTriggers";
import type { ResearchFeedStageOutput } from "../../../services/researchFeedHandoff";
import type { ResearchEnrichStageOutput } from "../../../services/researchEnrichHandoff";
import { oodaPlatformContextFor } from "@supra/res/doors";
import type { PlatformContext } from "@supra/set";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/researchPipelineJobs",
});

export const ANALYZE_OODA_STEP = "analyze.ooda";
export const EVALUATE_APPLY_STEP = "evaluate.apply";
export const RESEARCH_FEED_STEP = "research.feed";
export const RESEARCH_ENRICH_STEP = "research.enrich";
export const RESEARCH_GENERATE_STEP = "research.generate";
export const RESEARCH_DELIVER_STEP = "research.deliver";

export { RESEARCH_PIPELINE_STAGES, type ResearchPipelineStage };

/**
 * Ledger ownership record (Gap 3 reconciliation, #5118):
 * The J-stack `JobRunRecorder` / `workflowRuns` is the single authoritative run
 * recorder. `ResearchTaskLedger` is an execution-status projection reconciled
 * into `research:<runId>` via `reconcileResearchTaskWithRunRecord`.
 */
export const RESEARCH_LEDGER_OWNERSHIP = {
  authoritativeRecorder: "workflowRuns",
  ledgerRole: "projection",
  reconciliationFn: "reconcileResearchTaskWithRunRecord",
  jobIdPrefix: "research:",
} as const;

export interface ResearchPipelineCatalogEntry {
  id: "research";
  label: string;
  jobIdPrefix: "research:";
  stages: readonly ResearchPipelineStage[];
  analyzeStep: typeof ANALYZE_OODA_STEP;
  evaluateStep: typeof EVALUATE_APPLY_STEP;
}

export const RESEARCH_PIPELINE_CATALOG_ENTRY: ResearchPipelineCatalogEntry = {
  id: "research",
  label: "Nightly OODA Research",
  jobIdPrefix: "research:",
  stages: RESEARCH_PIPELINE_STAGES,
  analyzeStep: ANALYZE_OODA_STEP,
  evaluateStep: EVALUATE_APPLY_STEP,
};

/**
 * Issue #5781 / #6892 — the platform step context, forwarded by
 * `registerResearchSteps` into every stage input as optional
 * fields. Forward-only: the stage bodies do not branch on it yet
 * (the #7256 gap was that `ResearchStepDeps` inputs carried no
 * attempt/config/step fields at all and `registerResearchSteps`
 * never forwarded them). A stage that needs the attempt or its
 * resolved config reads it here; a caller that cannot supply it
 * omits the fields.
 */
export interface ResearchStepContextFields {
  /** The platform attempt (1-indexed count of platform attempts). */
  attempt?: number;
  /** The step's registered name. */
  stepName?: string;
  /** The job's step count. */
  stepCount?: number;
  /** The step's resolved execution config (SupraSet policy). */
  config?: StepExecutionConfig;
}

export interface ResearchStepDeps {
  /** Issue #6093 — workflow-resident runs must consume the persisted stage outputs. */
  requireStageInputs?: boolean;
  /** Issue #6063 — the feed stage: regime, universe and quotes. */
  runFeedStage?: (
    input: {
      runId: string;
      userLogin: string;
      trigger: "manual" | "scheduled";
      brokerId?: string;
      mode?: string;
    } & ResearchStepContextFields,
  ) => Promise<ResearchFeedStageOutput>;
  /** Issue #6064 — the enrich stage: technicals and catalysts for the feed symbols. */
  runEnrichStage?: (
    input: {
      runId: string;
      userLogin: string;
      trigger: "manual" | "scheduled";
      feed: ResearchFeedStageOutput;
      brokerId?: string;
      mode?: string;
    } & ResearchStepContextFields,
  ) => Promise<ResearchEnrichStageOutput>;
  /** Issue #6066 — the generate stage: the document set + canonical row. */
  runGenerateStage?: (
    input: {
      runId: string;
      userLogin: string;
      trigger: "manual" | "scheduled";
      report: ResearchReport;
    } & ResearchStepContextFields,
  ) => Promise<unknown>;
  /** Issue #6066 — the deliver stage: Slack/email/webhook for the stored report. */
  runDeliverStage?: (
    input: {
      runId: string;
      userLogin: string;
      trigger: "manual" | "scheduled";
      report: ResearchReport;
      publication: unknown;
    } & ResearchStepContextFields,
  ) => Promise<unknown>;
  /** Execute the OODA analysis loop and return the structured ResearchReport. */
  runOodaAnalysis: (
    input: {
      runId: string;
      userLogin: string;
      trigger: "manual" | "scheduled";
      datasetAsOf?: string | null;
      /** Issue #5912 — the venue/mode this run names, when it named one. */
      brokerId?: string;
      mode?: string;
      /** Issue #6063 — the persisted feed step output, when the feed stage ran. */
      feed?: ResearchFeedStageOutput;
      /** Issue #6064 — the persisted enrich step output, when the enrich stage ran. */
      enrich?: ResearchEnrichStageOutput;
      /** Issue #6066 — analyze stops at the report; generate/deliver own publication. */
      deferPublication?: boolean;
      /** #7743: the one PlatformContext + catalogue selection for this run. */
      platformContext?: PlatformContext;
      universeId?: string;
      sectorIds?: string[];
    } & ResearchStepContextFields,
  ) => Promise<ResearchReport | Record<string, unknown>>;
  /** Execute the §9 outcome evaluation pass for a run or due runs. */
  runEvaluateStage?: (
    input: {
      runId: string;
      userLogin: string;
      evaluationStore?: ResearchEvaluationStorePort;
    } & ResearchStepContextFields,
  ) => Promise<ResearchEvaluation | null>;
  evaluationStore?: ResearchEvaluationStorePort;
}

/** Issue #5781 / #6892 — the platform step context, forwarded into every stage input. */
function stepContextFields(ctx: JobStepContext): ResearchStepContextFields {
  return {
    attempt: ctx.attempt,
    stepName: ctx.stepName,
    stepCount: ctx.stepCount,
    config: ctx.config,
  };
}

/**
 * Register `analyze.ooda` and `evaluate.apply` on the shared `JobStepRegistry`
 * alongside `analyze.apply`.
 */
export function registerResearchSteps(
  registry: JobStepRegistry,
  deps: ResearchStepDeps,
): JobStepRegistry {
  registry.register(RESEARCH_FEED_STEP, async (ctx) => {
    const params = (ctx.params ?? {}) as {
      runId?: string;
      userLogin?: string;
      trigger?: "manual" | "scheduled";
      brokerId?: string;
      mode?: string;
    };
    const runId = params.runId || ctx.jobId.replace(/^research:/, "");
    const userLogin = params.userLogin || "";
    if (!userLogin || !deps.runFeedStage) {
      // A host that has not wired the stage runtime keeps the pre-#6063
      // behaviour: analyze fetches its own inputs. The engine output states
      // that honestly instead of claiming the feed ran.
      return {
        output: { stage: "feed", runId, status: "not_configured" },
        descriptor: researchArtifactKey(runId, "feed"),
      };
    }
    const output = await deps.runFeedStage({
      runId,
      userLogin,
      trigger: params.trigger === "scheduled" ? "scheduled" : "manual",
      ...(params.brokerId ? { brokerId: params.brokerId } : {}),
      ...(params.mode ? { mode: params.mode } : {}),
      ...stepContextFields(ctx),
    });
    return {
      output,
      descriptor: `${researchArtifactKey(runId, "feed")} (${output.quotesRetrieved}/${output.universeSize})`,
    };
  });

  registry.register(RESEARCH_ENRICH_STEP, async (ctx) => {
    const params = (ctx.params ?? {}) as {
      runId?: string;
      userLogin?: string;
      trigger?: "manual" | "scheduled";
      brokerId?: string;
      mode?: string;
    };
    const runId = params.runId || ctx.jobId.replace(/^research:/, "");
    const userLogin = params.userLogin || "";
    const input = ctx.input as ResearchFeedStageOutput | null;
    if (!userLogin || !deps.runEnrichStage || !input || !Array.isArray(input.quotes)) {
      return {
        output: { stage: "enrich", runId, status: "not_configured" },
        descriptor: researchArtifactKey(runId, "enrich"),
      };
    }
    const output = await deps.runEnrichStage({
      runId,
      userLogin,
      trigger: params.trigger === "scheduled" ? "scheduled" : "manual",
      feed: input,
      ...(params.brokerId ? { brokerId: params.brokerId } : {}),
      ...(params.mode ? { mode: params.mode } : {}),
      ...stepContextFields(ctx),
    });
    return {
      output,
      descriptor: `${researchArtifactKey(runId, "enrich")} (${Object.keys(output.bySymbol).length} symbols)`,
    };
  });

  registry.register(RESEARCH_GENERATE_STEP, async (ctx) => {
    const params = (ctx.params ?? {}) as {
      runId?: string;
      userLogin?: string;
      trigger?: "manual" | "scheduled";
    };
    const runId = params.runId || ctx.jobId.replace(/^research:/, "");
    const userLogin = params.userLogin || "";
    const report = ctx.input as ResearchReport | null;
    const usable =
      report && typeof report === "object" && Array.isArray((report as { ideas?: unknown }).ideas);
    if (!userLogin || !deps.runGenerateStage || !usable) {
      return {
        output: { stage: "generate", runId, status: "not_configured" },
        descriptor: researchArtifactKey(runId, "generate"),
      };
    }
    const publication = await deps.runGenerateStage({
      runId,
      userLogin,
      trigger: params.trigger === "scheduled" ? "scheduled" : "manual",
      report: report as ResearchReport,
      ...stepContextFields(ctx),
    });
    return {
      output: { report, publication },
      descriptor: `${researchArtifactKey(runId, "generate")} (${(publication as { reportId?: string | null })?.reportId ?? "no report"})`,
    };
  });

  registry.register(RESEARCH_DELIVER_STEP, async (ctx) => {
    const params = (ctx.params ?? {}) as {
      runId?: string;
      userLogin?: string;
      trigger?: "manual" | "scheduled";
    };
    const runId = params.runId || ctx.jobId.replace(/^research:/, "");
    const userLogin = params.userLogin || "";
    const input = ctx.input as { report?: ResearchReport; publication?: unknown } | null;
    if (!userLogin || !deps.runDeliverStage || !input?.report || input.publication === undefined) {
      return {
        output: { stage: "deliver", runId, status: "not_configured" },
        descriptor: researchArtifactKey(runId, "deliver"),
      };
    }
    const delivery = await deps.runDeliverStage({
      runId,
      userLogin,
      trigger: params.trigger === "scheduled" ? "scheduled" : "manual",
      report: input.report,
      publication: input.publication,
      ...stepContextFields(ctx),
    });
    return { output: delivery, descriptor: researchArtifactKey(runId, "deliver") };
  });

  registry.register(ANALYZE_OODA_STEP, async (ctx) => {
    const params = (ctx.params ?? {}) as {
      runId?: string;
      userLogin?: string;
      trigger?: "manual" | "scheduled";
      datasetAsOf?: string | null;
      /** Issue #5912 — the venue/mode this run names. */
      brokerId?: string;
      mode?: string;
      universeId?: string;
      sectorIds?: string[];
    };
    const runId = params.runId || ctx.jobId.replace(/^research:/, "");
    const userLogin = params.userLogin || "";
    if (!userLogin) {
      throw new Error(codedMessage("FAILURE_RESEARCH_OWNER_MISSING"));
    }
    // #7743: OODA consumes the one PlatformContext/catalogue
    // (SupraRes home); this step delegates only. Unknown
    // universe/sector/provider refuses named before analysis.
    const oodaSelection = oodaPlatformContextFor({
      userLogin,
      ...(params.universeId ? { universeId: params.universeId } : {}),
      ...(params.sectorIds ? { sectorIds: params.sectorIds } : {}),
    });
    const config = resolveResearchJobConfig();
    assertResearchAopCompliance(config, { userLogin });
    const trigger = params.trigger === "scheduled" ? "scheduled" : "manual";
    const inputFeed = (ctx.input as { feed?: ResearchFeedStageOutput } | null)?.feed;
    const feed =
      inputFeed && Array.isArray(inputFeed.quotes)
        ? inputFeed
        : ctx.input &&
            typeof ctx.input === "object" &&
            Array.isArray((ctx.input as { quotes?: unknown }).quotes)
          ? (ctx.input as ResearchFeedStageOutput)
          : undefined;
    const enrich =
      ctx.input &&
      typeof ctx.input === "object" &&
      (ctx.input as { bySymbol?: unknown }).bySymbol &&
      typeof (ctx.input as { bySymbol?: unknown }).bySymbol === "object"
        ? (ctx.input as ResearchEnrichStageOutput)
        : undefined;
    if (deps.requireStageInputs && (!feed || !enrich)) {
      throw new Error(
        "research_stage_input_missing: the workflow-resident analyze stage requires the persisted feed and enrich outputs.",
      );
    }
    structuredLog.info("researchPipelineJobs.analyze_ooda_started", {
      jobId: ctx.jobId,
      runId,
      trigger,
      oodaBudgetMs: config.oodaBudgetMs,
    });
    const report = await deps.runOodaAnalysis({
      runId,
      userLogin,
      trigger,
      datasetAsOf: params.datasetAsOf ?? null,
      ...(typeof params.brokerId === "string" && params.brokerId
        ? { brokerId: params.brokerId }
        : {}),
      ...(typeof params.mode === "string" && params.mode ? { mode: params.mode } : {}),
      ...(feed ? { feed } : {}),
      ...(enrich ? { enrich } : {}),
      ...(feed || enrich ? { deferPublication: true } : {}),
      platformContext: oodaSelection.platformContext,
      universeId: oodaSelection.universeId,
      sectorIds: oodaSelection.sectorIds,
      ...stepContextFields(ctx),
    });
    const ideaCount = Array.isArray((report as { ideas?: unknown[] }).ideas)
      ? (report as { ideas: unknown[] }).ideas.length
      : 0;
    return {
      output: report,
      descriptor: `${researchArtifactKey(runId, "analyze")} (${ideaCount} ideas)`,
    };
  });

  registry.register(EVALUATE_APPLY_STEP, async (ctx) => {
    const params = (ctx.params ?? {}) as {
      runId?: string;
      userLogin?: string;
      brokerId?: string;
      mode?: string;
    };
    const runId = params.runId || ctx.jobId.replace(/^research:/, "");
    const userLogin = params.userLogin || "";
    if (!userLogin) {
      throw new Error(codedMessage("FAILURE_RESEARCH_OWNER_MISSING"));
    }
    try {
      const evaluation = deps.runEvaluateStage
        ? await deps.runEvaluateStage({
            runId,
            userLogin,
            evaluationStore: deps.evaluationStore,
            ...stepContextFields(ctx),
          })
        : null;
      if (evaluation && deps.evaluationStore) {
        deps.evaluationStore.saveEvaluation(runId, JSON.stringify(evaluation));
      }
      return {
        output: evaluation,
        descriptor: `${researchArtifactKey(runId, "evaluate")} (${evaluation ? evaluation.aggregates.evaluated : 0} evaluated)`,
      };
    } catch (err) {
      structuredLog.error("researchPipelineJobs.evaluate_apply_failed", {
        jobId: ctx.jobId,
        runId,
        error: err instanceof Error ? err.message : String(err),
      });
      throw new Error(codedMessage("FAILURE_RESEARCH_EVALUATE_FAILED"));
    }
  });

  return registry;
}

/**
 * Issue #6040 — the ONE in-process builder for OODA's six stage bodies.
 *
 * OODA is a multi-stage process (feed, enrich, analyze, generate, deliver,
 * evaluate); the analyze-only seam was the legacy shape. This builder turns
 * the agent's own handles into the engine's ResearchStepDeps, so the j-stack
 * owns the sequence, the retries and the stage rows while each stage body runs
 * in-process — no door, no self-RPC, no literal receipt.
 */
export interface AgentResearchStepHandles {
  /** The per-login research agent (feed, enrich, evaluate). */
  getResearchExecutor?: (userLogin: string) => unknown;
  /** The publish leg (analyze, generate, deliver) the agent already owns. */
  runResearchAndPublish: PublishEntry<unknown>;
  /**
   * Issue #6926 — the trigger the generate/deliver legs stamp. The
   * manual route leaves it unset ("manual"); the scheduled engine
   * dispatch passes "scheduled" so a scheduled run is not published
   * as manual (the analyze leg already carries the run's own trigger
   * via ctx.trigger; generate/deliver hardcode it, so they need the
   * parameter).
   */
  trigger?: "manual" | "scheduled";
}

export function createAgentResearchStepDeps(handles: AgentResearchStepHandles): ResearchStepDeps {
  const agentFor = (userLogin: string): Record<string, any> | null => {
    const agent = handles.getResearchExecutor?.(userLogin);
    return (agent as Record<string, any> | null | undefined) ?? null;
  };
  const requireStage = (userLogin: string, method: string): Record<string, any> => {
    const agent = agentFor(userLogin);
    if (!agent || typeof agent[method] !== "function") {
      throw new Error(
        `research_stage_unavailable: the research agent is not configured for ${method}.`,
      );
    }
    return agent;
  };
  return {
    runFeedStage: (input) =>
      requireStage(input.userLogin, "runFeedStage").runFeedStage({
        trigger: input.trigger,
        userLogin: input.userLogin,
        runId: input.runId,
        ...(input.brokerId ? { brokerId: input.brokerId } : {}),
        ...(input.mode ? { mode: input.mode } : {}),
      }),
    runEnrichStage: (input) =>
      requireStage(input.userLogin, "runEnrichStage").runEnrichStage(input.feed, {
        trigger: input.trigger,
        userLogin: input.userLogin,
        runId: input.runId,
      }),
    // Issue #5911 — the run id the step already holds is THE id: the pipeline
    // must not mint a second one. Issue #6040 — the analyze leg carries the
    // run's own trigger and the persisted feed/enrich outputs the step handed
    // it, so a scheduled run is not published as manual and the analyze stage
    // consumes the engine's stage outputs instead of re-fetching them.
    runOodaAnalysis: (ctx) =>
      runWithResearchRunId(ctx.runId, () =>
        handles.runResearchAndPublish(ctx.trigger, ctx.userLogin, {
          runId: ctx.runId,
          ...(ctx.brokerId ? { brokerId: ctx.brokerId } : {}),
          ...(ctx.mode ? { mode: ctx.mode } : {}),
          ...(ctx.feed ? { feed: ctx.feed } : {}),
          ...(ctx.enrich ? { enrich: ctx.enrich } : {}),
          ...(ctx.deferPublication ? { stage: "analyze" as const } : {}),
        }),
      ) as never,
    runGenerateStage: (input) =>
      handles.runResearchAndPublish(handles.trigger ?? "manual", input.userLogin, {
        runId: input.runId,
        stage: "generate",
        report: input.report,
      }) as never,
    runDeliverStage: (input) =>
      handles.runResearchAndPublish(handles.trigger ?? "manual", input.userLogin, {
        runId: input.runId,
        stage: "deliver",
        report: input.report,
        publication: input.publication,
      }) as never,
    runEvaluateStage: async (ctx) => {
      const agent = agentFor(ctx.userLogin);
      if (!agent || typeof agent.evaluateRun !== "function") return null;
      return (await agent.evaluateRun(ctx.runId, ctx.userLogin)) as never;
    },
  };
}

/**
 * Default production `ResearchStepDeps` factory (#5237) for host and workflow
 * residencies. Allows overriding `runOodaAnalysis`, `runEvaluateStage`, or
 * `evaluationStore` while ensuring `analyze.ooda` and `evaluate.apply` are
 * always registered in `createPipelineStepRegistry`.
 */
export function createDefaultResearchStepDeps(
  overrides: Partial<ResearchStepDeps> & { allowTestStub?: boolean } = {},
): ResearchStepDeps {
  return {
    runOodaAnalysis:
      overrides.runOodaAnalysis ??
      (async (ctx) => {
        if (!overrides.allowTestStub) {
          throw new Error(
            `FAILURE_RESEARCH_DEPS_MISSING: analyze.ooda for ${ctx.runId} requires explicit production researchDeps.`,
          );
        }
        return {
          ok: true,
          runId: ctx.runId,
          userLogin: ctx.userLogin,
          trigger: ctx.trigger,
        };
      }),
    ...(overrides.runEvaluateStage ? { runEvaluateStage: overrides.runEvaluateStage } : {}),
    ...(overrides.evaluationStore ? { evaluationStore: overrides.evaluationStore } : {}),
  };
}

/**
 * Programme §10 AOP guard for research job execution (#5119):
 * enforces externalized config bounds, owner-scoped identity, and rule flags.
 */
export function assertResearchAopCompliance(
  config: ResearchJobConfig = DEFAULT_RESEARCH_JOB_CONFIG,
  ctx: { userLogin?: string },
): void {
  if (!ctx.userLogin?.trim()) {
    throw new Error(codedMessage("FAILURE_RESEARCH_OWNER_MISSING"));
  }
  if (
    !RESEARCH_AOP_RULES.storedDataOnly ||
    !RESEARCH_AOP_RULES.durableResumableStages ||
    !RESEARCH_AOP_RULES.ownerScopedReads ||
    !RESEARCH_AOP_RULES.cappedParallel ||
    !RESEARCH_AOP_RULES.fullProvenance
  ) {
    throw new Error("Research AOP invariants violated");
  }
  if (config.oodaBudgetMs <= 0 || config.maxParallelCandidates < 1) {
    throw new Error("Invalid externalized ResearchJobConfig bounds");
  }
}

export interface ResearchJobDefinitionConfig {
  /** Issue #5912 — the venue/mode this run names (carried to analyze.ooda). */
  brokerId?: string;
  mode?: string;
  /** Issue #5916 — per-stage execution-mode overrides (config-driven). */
  stageModes?: import("../../../config/researchJobConfig").ResearchStageModes;
  /** Issue #5109, Fix 2 — per-stage timeout overrides (config-driven). */
  stageTimeouts?: ResearchStageTimeouts;
  /** Issue #5109, Fix 2 — per-stage retry-bucket overrides (config-driven). */
  stageRetryBuckets?: ResearchStageRetryBuckets;
  userLogin: string;
  trigger: "manual" | "scheduled";
  sourceId?: string;
  dataset?: string;
  cron?: string;
}

/**
 * Build the declarative `research:<runId>` engine job definition across the
 * 6-stage `jobs` family (`feed`, `enrich`, `analyze`, `generate`, `deliver`, `evaluate`).
 */
export function buildResearchJobDefinition(runId: string, config: ResearchJobDefinitionConfig) {
  const spec = jobDefinitionSpec("research");
  const bound = bindJobDefinitionParams(
    spec,
    {
      runId,
      ...(config.sourceId !== undefined ? { sourceId: config.sourceId } : {}),
      ...(config.dataset !== undefined ? { dataset: config.dataset } : {}),
      trigger: config.trigger,
      ...(config.cron !== undefined ? { cron: config.cron } : {}),
    },
    config.userLogin,
  );
  const jobId = researchEngineJobId(runId);
  const sourceId = String(bound.sourceId ?? "primary-feed");
  const dataset = String(bound.dataset ?? "quotes");
  // Issue #5109, Fix 2 — the resilient per-stage deadlines and retry
  // buckets ride the builder's existing `perStage` carrier. Absent
  // overrides run the recorded defaults, so the stage re-run path
  // (which names no overrides) gets the same modes as the dispatch.
  const perStage: JobDefinitionPerStage = {
    timeouts: { ...DEFAULT_RESEARCH_STAGE_TIMEOUTS_MS, ...(config.stageTimeouts ?? {}) },
    retryBuckets: {
      ...DEFAULT_RESEARCH_STAGE_RETRY_BUCKETS,
      ...(config.stageRetryBuckets ?? {}),
    },
  };
  const built = buildJobConfigFromSpec(spec, jobId, bound, perStage);
  const rawRoot = built.root as Record<string, unknown> & {
    children?: Array<Record<string, unknown>>;
  };
  // Issue #5916 — a stage's own mode wins over the job's, per axis.
  const stageModes = config.stageModes ?? {};
  const withStageMode = <T extends Record<string, unknown>>(node: T): T => {
    const override = stageModes[node.kind as keyof typeof stageModes];
    if (!override) return node;
    const existing = (node.executionMode ?? {}) as Record<string, unknown>;
    return { ...node, executionMode: { ...existing, ...override } };
  };
  // Issue #7214 item 4 — the catalogue declares the real steps, so the
  // builder no longer rewrites them: buildJobConfigFromSpec already built
  // each child with its registered step and the merged params (userLogin,
  // trigger, runId, sourceId, dataset — #6355). This map only adds what
  // the spec cannot carry: feed/enrich inputs and the per-stage mode
  // overrides (#5916). Analyze keeps its brokerId/mode params (#5912).
  const children = (rawRoot.children ?? []).map((child) => {
    if (child.kind === "feed" || child.kind === "enrich") {
      return withStageMode({
        ...child,
        inputs: { sources: [sourceId], datasets: [dataset] },
      });
    }
    if (child.kind === "analyze") {
      // Issue #5912 — the venue/mode ride this stage's params: it is the
      // stage that runs the research loop, so the run it names is its own.
      const analyze = child as Record<string, unknown> & {
        steps?: Array<Record<string, unknown>>;
      };
      const steps = Array.isArray(analyze.steps) ? analyze.steps : [];
      const [first, ...rest] = steps;
      const stepParams = {
        ...((first?.params ?? {}) as Record<string, unknown>),
        ...(config.brokerId ? { brokerId: config.brokerId } : {}),
        ...(config.mode ? { mode: config.mode } : {}),
      };
      return withStageMode({ ...analyze, steps: [{ ...first, params: stepParams }, ...rest] });
    }
    return withStageMode(child);
  });

  return {
    jobId: built.jobId,
    name: `Nightly OODA Research (${runId})`,
    root: {
      ...rawRoot,
      inputs: { sources: [sourceId], datasets: [dataset] },
      steps: [{ step: "noop" }],
      schedule: bound.cron ? { enabled: true, cron: String(bound.cron) } : { enabled: false },
      children,
    },
  };
}

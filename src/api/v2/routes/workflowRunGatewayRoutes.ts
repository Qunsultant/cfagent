/**
 * Issue #7523 — the Workflows run gateway (owner, 2026-12-11: "One run
 * place: Workflows... Add a button and the filter on the run ledger
 * page for feeds... We don't need another page.").
 *
 * Two strict routes beside `GET /api/workflow-runs`, both thin
 * adapters over machinery that already exists — no second dispatch
 * mechanism:
 *
 * - `GET /api/workflow-runs/catalogue` — every definition the one
 *   pipeline control holds (`listPipelineJobs`, which ensures every
 *   family from its file catalogue first: feeds, enrich, analyze,
 *   generate, deliver, chains, and the seeding job). Feeds are a
 *   filter value (`family: "feed"`), never a separate list: the
 *   feed facts (provider, dataset, declared run inputs) come from
 *   the ONE seed file (`FEED_JOB_SEEDS`), and the universe options
 *   from the one vocabulary axis. A job whose spec declares no run
 *   inputs carries none — inputs are never invented.
 * - `POST /api/workflow-runs/run` — run one catalogue definition
 *   through THE dispatch gateway, `runPipelineJob`
 *   (src/supra/supraflo/core/scheduledTasksPipeline.ts, reached through the
 *   Worker-side pipeline dispatcher): the same gateway the MCP/chat
 *   `run_feed_job` command, the per-family API action routes, and
 *   the SupraTik tick dispatch through, with run inputs bound by
 *   the one #6682 carrier inside the gateway. Field-level Zod, no raw
 *   JSON. The seeding job runs from the catalogue like any other
 *   job; its access policy travels with it (platform/tenant admins
 *   only, SupraWho) — a policy on the job, not a second button.
 */
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { getPipelineDispatcher } from "../../../supra/supraflo/core/pipelineDispatcher";
import { universeValues } from "../../../supra/supraflo/seeds/vocabulary";
import { sortByLogicalSequence } from "../../../supra/supraflo/core/jobSequence";
import { resolveStuckRunAlertThresholdMs } from "../../../config/stuckRunAlert";
import { authenticateWorkerApiRequest } from "../../../server/routes/workerApiDispatch";
import { resolveScheduleControlCaller } from "@supra/tik";
import type { Env } from "../../../types";
import type { PipelineChainSurfaceView } from "../../../supra/supraflo/adapters/chainPipelineJobs";
import { FEED_JOB_SEEDS } from "@supra/tap/seeds";
import { SEEDING_JOB_ID } from "@supra/flo";
import { canTriggerReseed, seedingAccessRefusal } from "@supra/who";
import { CLEAN_RESEED_CONFIRMATION, CLEAN_RESEED_JOB_ID } from "@supra/reg";
import type { DomainHonoEnv } from "./domainBridge";

const TAG = "Schedules, jobs & runs";

const RunInputFieldSchema = z.object({
  name: z.enum(["universe", "symbols", "minDte", "maxDte"]),
  label: z.string(),
  type: z.enum(["select", "text", "number"]),
  options: z.array(z.string()),
});

const CatalogueEntrySchema = z.object({
  jobId: z.string(),
  name: z.string(),
  /** "feed" for the seeded feed jobs; otherwise the definition's root kind. */
  family: z.string(),
  providerId: z.string().nullable(),
  dataset: z.string().nullable(),
  runInputs: z.array(RunInputFieldSchema),
  consumers: z.array(z.string()),
  universeLabel: z.string().nullable(),
  /** Uniform status for every job (#7523 lossless): never-ran jobs are rows too. */
  state: z.string(),
  stuck: z.boolean(),
  runStartedAt: z.string().nullable(),
  currentRunId: z.string().nullable(),
  lastRun: z
    .object({
      status: z.string(),
      finishedAt: z.string().nullable(),
      requested: z.number().nullable(),
      received: z.number().nullable(),
      codedError: z.string().nullable(),
      descriptor: z.string().nullable(),
    })
    .nullable(),
  output: z
    .object({
      rowsPersisted: z.number().nullable(),
      asOf: z.string().nullable(),
      ageSeconds: z.number().nullable(),
      stale: z.boolean().nullable(),
    })
    .nullable(),
  schedule: z
    .object({
      enabled: z.boolean(),
      interval: z.string().nullable(),
      cron: z.string().nullable(),
    })
    .nullable(),
  nextScheduledRun: z.string().nullable(),
  /**
   * The feedsrc chain roll-up (#3540), carried losslessly from the
   * retired Data Providers chain card (#7523): per-stage states,
   * the frontier (also for a never-run chain, from its stage jobs'
   * own runs), frontier/chain errors, and the last run's trigger
   * and kind. Null for every job that is not a composed chain —
   * the same nullable-block shape as `output`.
   */
  chain: z
    .object({
      label: z.string(),
      stages: z.array(
        z.object({
          stage: z.string(),
          jobId: z.string(),
          status: z.string(),
          error: z.string().nullable(),
        }),
      ),
      frontier: z.string().nullable(),
      lastError: z.string().nullable(),
      lastRunTrigger: z.string().nullable(),
      lastRunKind: z.string().nullable(),
    })
    .nullable(),
});

const CatalogueResponseSchema = z.object({
  count: z.number(),
  jobs: z.array(CatalogueEntrySchema),
});

const RunBodySchema = z.object({
  jobId: z.string().min(1),
  /** #8436 — explicit destructive confirmation, clean+reseed only. */
  confirmation: z.string().min(1).optional(),
  runInputs: z
    .object({
      universe: z.string().min(1).optional(),
      symbols: z.array(z.string().min(1)).optional(),
      minDte: z.number().min(0).optional(),
      maxDte: z.number().min(0).optional(),
    })
    .strict()
    .optional(),
});

const RunResponseSchema = z.object({
  jobId: z.string(),
  runId: z.string(),
  state: z.string(),
  error: z.string().nullable(),
});

const ErrorSchema = z.object({ error: z.string() });

type RunInputField = z.infer<typeof RunInputFieldSchema>;

/** The common dataset-status shape every family surface view carries. */
interface DatasetBlock {
  sourceId?: string;
  dataset?: string;
  universeLabel?: string;
  state?: string;
  lastRun?: {
    status?: string;
    finishedAt?: string;
    requested?: number;
    received?: number;
    codedError?: string | null;
  } | null;
  snapshot?: {
    rowsPersisted?: number;
    asOf?: string;
    ageSeconds?: number;
    stale?: boolean;
  } | null;
}

/**
 * The run inputs one catalogue job declares, from the seed file:
 * a parameterized feed job declares `universe` (the vocabulary
 * axis), a quotes job `symbols`, an options-chains job the DTE
 * window — exactly the feed spec's parameters the #6682 carrier
 * binds. Every other job declares none.
 */
export function declaredRunInputs(jobId: string): RunInputField[] {
  const seed = FEED_JOB_SEEDS.find((s) => s.jobId === jobId);
  if (!seed) return [];
  const fields: RunInputField[] = [];
  if (seed.parameterizedUniverse) {
    fields.push({
      name: "universe",
      label: "Universe",
      type: "select",
      options: universeValues()
        .filter((e) => e.indexList)
        .map((e) => e.id),
    });
  }
  if (seed.dataset === "quotes") {
    fields.push({ name: "symbols", label: "Symbols (comma-separated)", type: "text", options: [] });
  }
  if (seed.dataset === "options-chains") {
    fields.push({ name: "minDte", label: "Minimum DTE", type: "number", options: [] });
    fields.push({ name: "maxDte", label: "Maximum DTE", type: "number", options: [] });
  }
  return fields;
}

export function registerWorkflowRunGatewayRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  app.openapi(
    createRoute({
      method: "get",
      path: "/api/workflow-runs/catalogue",
      tags: [TAG],
      summary: "List every runnable seeded definition (the Workflows run catalogue)",
      description:
        'Every definition the one pipeline control holds, ensured from the file catalogues first — feeds are the family filter value "feed", the seeding job is an ordinary entry. Run inputs are declared per job from the seed file; a job that declares none carries none.',
      responses: {
        200: {
          description: "The run catalogue",
          content: { "application/json": { schema: CatalogueResponseSchema } },
        },
        401: {
          description: "Unauthorized",
          content: { "application/json": { schema: ErrorSchema } },
        },
      },
    }),
    async (c) => {
      const env: Env = c.env;
      const auth = await authenticateWorkerApiRequest(
        c.req.raw,
        env,
        new URL(c.req.url),
        "/api/workflow-runs/catalogue",
      );
      if (!auth.ok) {
        return c.json({ error: "Unauthorized: a signed-in session is required." }, 401);
      }
      const dispatcher = getPipelineDispatcher(env);
      const definitions = await dispatcher.listPipelineJobs();
      // Dataset blocks from the family surface reads that already
      // exist (feed/enrich/analyze/generate/deliver), fail-soft per
      // family: a failed family read leaves its jobs with pipeline
      // status only, never an empty catalogue.
      const datasetByJob = new Map<string, DatasetBlock>();
      const nextByJob = new Map<string, string | null>();
      const collect = (views: unknown[], key: string) => {
        for (const view of views as Array<Record<string, unknown>>) {
          const block = view[key] as DatasetBlock | null;
          if (block) datasetByJob.set(String(view.jobId), block);
          nextByJob.set(String(view.jobId), (view.nextScheduledRun as string | null) ?? null);
        }
      };
      for (const [read, key] of [
        [() => dispatcher.listFeedJobSurfaceStatuses(), "feed"],
        [() => dispatcher.listEnrichJobSurfaceStatuses(), "enrich"],
        [() => dispatcher.listAnalyzeJobSurfaceStatuses(), "analyze"],
        [() => dispatcher.listGenerateJobSurfaceStatuses(), "generate"],
        [() => dispatcher.listDeliverJobSurfaceStatuses(), "deliver"],
      ] as const) {
        try {
          collect(await read(), key);
        } catch {
          /* named by absence, see above */
        }
      }
      // The feedsrc chains are NOT dataset blocks: their surface
      // view is top-level (stages + frontier, #3540), so folding it
      // through `collect` under a "chain" key dropped everything
      // but the next run (#7523 pin-failure RCA). Read it as itself,
      // fail-soft the same way: a failed read leaves chain rows
      // with pipeline status only, never an empty catalogue.
      const chainByJob = new Map<string, PipelineChainSurfaceView>();
      try {
        for (const view of await dispatcher.listPipelineChainSurfaceStatuses()) {
          chainByJob.set(view.jobId, view);
          nextByJob.set(view.jobId, view.nextScheduledRun);
        }
      } catch {
        /* named by absence, see above */
      }
      const thresholdMs = resolveStuckRunAlertThresholdMs(env);
      const jobs = [];
      for (const definition of definitions) {
        const seed = FEED_JOB_SEEDS.find((x) => x.jobId === definition.jobId);
        const dataset = datasetByJob.get(definition.jobId) ?? null;
        const chain = chainByJob.get(definition.jobId) ?? null;
        let status = null;
        try {
          status = await dispatcher.getPipelineJobStatus(definition.jobId);
        } catch {
          status = null;
        }
        const instance = status?.instance ?? null;
        const state =
          instance?.state ??
          (dataset?.state === "never-run" || !status?.latestRun ? "never-run" : "idle");
        const startedMs = instance?.runStartedAt ? Date.parse(instance.runStartedAt) : Number.NaN;
        const schedule = definition.config.schedule;
        jobs.push({
          jobId: definition.jobId,
          name: definition.name,
          family: seed ? "feed" : definition.root.kind,
          providerId: seed?.sourceId ?? dataset?.sourceId ?? chain?.sourceId ?? null,
          dataset: seed?.dataset ?? dataset?.dataset ?? chain?.dataset ?? null,
          runInputs: declaredRunInputs(definition.jobId),
          consumers: [...(seed?.consumers ?? [])],
          universeLabel: dataset?.universeLabel ?? null,
          state,
          // Stuck, generalized (#6722): running past the one
          // stuck-alert threshold. State stays "running" so Cancel
          // keeps gating on it.
          stuck:
            state === "running" &&
            thresholdMs > 0 &&
            !Number.isNaN(startedMs) &&
            Date.now() - startedMs >= thresholdMs,
          runStartedAt: instance?.runStartedAt ?? null,
          currentRunId: instance?.currentRunId ?? null,
          lastRun:
            dataset?.lastRun || status?.latestRun
              ? {
                  status: dataset?.lastRun?.status ?? status?.latestRun?.outcome ?? "unknown",
                  finishedAt: dataset?.lastRun?.finishedAt ?? status?.latestRun?.finished ?? null,
                  requested: dataset?.lastRun?.requested ?? null,
                  received: dataset?.lastRun?.received ?? null,
                  codedError: dataset?.lastRun?.codedError ?? status?.latestRun?.error ?? null,
                  descriptor: status?.latestRun?.descriptor ?? null,
                }
              : null,
          output: dataset?.snapshot
            ? {
                rowsPersisted: dataset.snapshot.rowsPersisted ?? null,
                asOf: dataset.snapshot.asOf ?? null,
                ageSeconds: dataset.snapshot.ageSeconds ?? null,
                stale: dataset.snapshot.stale ?? null,
              }
            : null,
          schedule: schedule
            ? {
                enabled: schedule.enabled,
                interval: schedule.interval ?? null,
                cron: schedule.cron ?? null,
              }
            : null,
          nextScheduledRun: nextByJob.get(definition.jobId) ?? null,
          chain: chain
            ? {
                label: chain.label,
                stages: chain.stages.map((s) => ({
                  stage: s.stage,
                  jobId: s.jobId,
                  status: s.status,
                  error: s.error,
                })),
                frontier: chain.frontier,
                lastError: chain.pipeline?.lastError ?? null,
                lastRunTrigger: chain.pipeline?.lastRunTrigger ?? null,
                lastRunKind: chain.pipeline?.lastRunKind ?? null,
              }
            : null,
        });
      }
      // #7654 — logical pipeline sequence, not alphabetical:
      // migrate -> seed -> feed -> enrich -> analyze -> generate
      // -> evaluate -> deliver -> store -> serve, then the rest.
      return c.json({ count: jobs.length, jobs: sortByLogicalSequence(jobs) }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/api/workflow-runs/run",
      tags: [TAG],
      summary: "Run one catalogue definition through the one dispatch gateway",
      description:
        "Dispatches the named seeded definition through runPipelineJob — the same gateway MCP/chat, the per-family API routes, and SupraTik use — with run inputs bound by the one run-input carrier. The settled outcome returns; the run's ledger row is read on the same page. The seeding job is admin-only (its access policy travels with the job).",
      request: {
        body: { content: { "application/json": { schema: RunBodySchema } } },
      },
      responses: {
        200: {
          description: "Run settled",
          content: { "application/json": { schema: RunResponseSchema } },
        },
        401: {
          description: "Unauthorized",
          content: { "application/json": { schema: ErrorSchema } },
        },
        403: {
          description: "Forbidden — the seeding job is admin-only",
          content: { "application/json": { schema: ErrorSchema } },
        },
        409: {
          description: "The gateway refused the dispatch by name",
          content: { "application/json": { schema: ErrorSchema } },
        },
      },
    }),
    async (c) => {
      const env: Env = c.env;
      const auth = await authenticateWorkerApiRequest(
        c.req.raw,
        env,
        new URL(c.req.url),
        "/api/workflow-runs/run",
      );
      if (!auth.ok || !auth.userLogin) {
        return c.json(
          { error: "Unauthorized: a signed-in session is required to run a job." },
          401,
        );
      }
      const body = c.req.valid("json");
      // #8436 — clean+reseed is destructive: platform-admin only
      // (stricter than seeding's platform/tenant admin) plus the
      // explicit confirmation, both refused by name before any
      // dispatch, so zero tables drop on refusal. The role the
      // clean step guard reads is stamped here, after this check
      // — never caller-supplied.
      let cleanReseedRunParams: Record<string, string> | undefined;
      if (body.jobId === CLEAN_RESEED_JOB_ID) {
        const caller = await resolveScheduleControlCaller(auth.normalizedRequest, {
          env,
          getScreenerExecutionContext: async () => ({ userLogin: auth.userLogin }),
        });
        if (caller.kind !== "platform-admin") {
          return c.json(
            {
              error:
                "CLEAN_RESEED_PLATFORM_ADMIN_ONLY: clean and reseed requires a platform admin.",
            },
            403,
          );
        }
        if (body.confirmation !== CLEAN_RESEED_CONFIRMATION) {
          return c.json(
            {
              error: `CLEAN_RESEED_CONFIRMATION_REQUIRED: pass confirmation="${CLEAN_RESEED_CONFIRMATION}" to run clean and reseed.`,
            },
            409,
          );
        }
        cleanReseedRunParams = {
          confirmation: CLEAN_RESEED_CONFIRMATION,
          role: "platform-admin",
        };
      }
      if (body.jobId === SEEDING_JOB_ID) {
        const caller = await resolveScheduleControlCaller(auth.normalizedRequest, {
          env,
          getScreenerExecutionContext: async () => ({ userLogin: auth.userLogin }),
        });
        if (
          !canTriggerReseed({
            isPlatformAdmin: caller.kind === "platform-admin",
            isTenantAdmin: caller.kind === "tenant-admin",
          })
        ) {
          return c.json({ error: seedingAccessRefusal() }, 403);
        }
      }
      try {
        const outcome = await getPipelineDispatcher(env).runPipelineJob(body.jobId, {
          userLogin: auth.userLogin,
          ...(body.runInputs ? { runInputs: { ...body.runInputs } } : {}),
          ...(cleanReseedRunParams
            ? { trigger: "manual" as const, runParams: cleanReseedRunParams }
            : {}),
        });
        return c.json(
          {
            jobId: outcome.jobId,
            runId: outcome.runId,
            state: outcome.state,
            error: outcome.error ?? null,
          },
          200,
        );
      } catch (error) {
        return c.json({ error: error instanceof Error ? error.message : String(error) }, 409);
      }
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/api/workflow-runs/control",
      tags: [TAG],
      summary: "Pause / resume / cancel / retry one catalogue job, or one feedsrc chain stage",
      description:
        "The control-plane verbs of the same pipeline dispatcher the run gateway uses — row controls for every job, not per-family routes. The stage verbs (stage_pause / stage_resume / stage_cancel, stage named in the body) stop, resume, or cancel ONE stage inside a feedsrc chain run through the dispatcher stage operations the retired chain card used (#3540, re-homed #7523); unknown chains and stages refuse by name. Schedule controls are NOT here: SupraTik is the one scheduler.",
      request: {
        body: {
          content: {
            "application/json": {
              schema: z.object({
                jobId: z.string().min(1),
                action: z.enum([
                  "pause",
                  "resume",
                  "cancel",
                  "retry",
                  "stage_pause",
                  "stage_resume",
                  "stage_cancel",
                ]),
                stage: z.string().min(1).optional(),
              }),
            },
          },
        },
      },
      responses: {
        200: {
          description: "Control applied",
          content: {
            "application/json": {
              schema: z.object({
                jobId: z.string(),
                action: z.string(),
                state: z.string(),
                runId: z.string().nullable(),
              }),
            },
          },
        },
        401: {
          description: "Unauthorized",
          content: { "application/json": { schema: ErrorSchema } },
        },
        400: {
          description: "A stage verb without its stage",
          content: { "application/json": { schema: ErrorSchema } },
        },
        409: {
          description: "Refused by name",
          content: { "application/json": { schema: ErrorSchema } },
        },
      },
    }),
    async (c) => {
      const env: Env = c.env;
      const auth = await authenticateWorkerApiRequest(
        c.req.raw,
        env,
        new URL(c.req.url),
        "/api/workflow-runs/control",
      );
      if (!auth.ok || !auth.userLogin) {
        return c.json({ error: "Unauthorized: a signed-in session is required." }, 401);
      }
      const { jobId, action, stage } = c.req.valid("json");
      if (action.startsWith("stage_") && !stage) {
        return c.json(
          {
            error: `The ${action} action on feedsrc chain "${jobId}" requires a stage in the request body (feed, enrich, analyze, generate, or deliver).`,
          },
          400,
        );
      }
      const dispatcher = getPipelineDispatcher(env);
      try {
        if (action === "stage_pause" || action === "stage_cancel") {
          const instance =
            action === "stage_pause"
              ? await dispatcher.stopPipelineChainStage(jobId, stage!)
              : await dispatcher.cancelPipelineChainStage(jobId, stage!);
          return c.json(
            { jobId, action, state: instance.state, runId: instance.currentRunId ?? null },
            200,
          );
        }
        if (action === "stage_resume") {
          const outcome = await dispatcher.resumePipelineChainStage(jobId, stage!, {
            userLogin: auth.userLogin,
          });
          return c.json({ jobId, action, state: outcome.state, runId: outcome.runId }, 200);
        }
        if (action === "pause" || action === "cancel") {
          const instance =
            action === "pause"
              ? await dispatcher.pausePipelineJob(jobId)
              : await dispatcher.cancelPipelineJob(jobId);
          return c.json(
            { jobId, action, state: instance.state, runId: instance.currentRunId ?? null },
            200,
          );
        }
        const outcome =
          action === "resume"
            ? await dispatcher.resumePipelineJob(jobId, { userLogin: auth.userLogin })
            : await dispatcher.retryPipelineJob(jobId, { userLogin: auth.userLogin });
        return c.json({ jobId, action, state: outcome.state, runId: outcome.runId }, 200);
      } catch (error) {
        return c.json({ error: error instanceof Error ? error.message : String(error) }, 409);
      }
    },
  );
}

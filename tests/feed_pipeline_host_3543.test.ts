/**
 * Issue #3543 — the pipeline's host wiring.
 *
 * The ScheduledAgent manages/controls the pipeline (decided on
 * #3543); the OrchestratorAgent is only the invoking surface.
 * This suite pins the host-side pieces:
 * - the pipeline schedule specs: every ensured feed job
 *   (and, since #3536, every enrich job — the spec set is
 *   the whole plane: 7 feed + 5 enrich) with an enabled schedule
 *   becomes a spec named
 *   `pipeline-job:<jobId>` whose firing dispatches the job — a
 *   feed job to workflow residency (#4171), any other job to
 *   workflow residency by default (#6796) or on the host's own
 *   control plane when PIPELINE_JOB_RESIDENCY=host (a run record
 *   lands even when the run itself refuses — here no R2 capture
 *   bucket is bound, so the firing's run fails
 *   FEED_JOB_NOT_CONFIGURED BY NAME). The specs used to be
 *   Think declarations (#6796: the Worker-side tick fires from
 *   the same set instead);
 * - a host without AGENT_DB declares nothing (never crashes);
 * - the workflow start path: the injected seam wins; otherwise
 *   the JOB_PIPELINE_WORKFLOW binding + AGENT_DB are required by
 *   name (job_pipeline_workflow_not_configured);
 * - the completion inbox the JOB_PIPELINE_EVENTS consumer routes
 *   into (capped, newest first, per-job filter);
 * - the queue consumer itself: terminal job events route to the
 *   host, other job.* events ack as the live stream, foreign
 *   types dead-letter, a routing failure retries — and its
 *   config is pinned against wrangler.jsonc (the #2544 rule);
 * - the jobs stage family declared for stageMessage (#3543's
 *   host step): the five stage kinds address as stages, while
 *   node-path claim addressing ("job:0") is unchanged.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  collectPipelineScheduleSpecs,
  pipelineScheduleTaskId,
  dispatchScheduledPipelineJob,
  startPipelineJobWorkflow,
  recordPipelineCompletion,
  listPipelineCompletions,
  pipelineAnalyzeJobIds,
  pipelineChainJobIds,
  pipelineDeliverJobIds,
  pipelineGenerateJobIds,
  pipelineEnrichJobIds,
  pipelineJobIds,
  PIPELINE_TASK_ID_PREFIX,
  type ScheduledTasksPipelineDeps,
} from "../src/supra/supraflo/core/scheduledTasksPipeline";
import { createD1JobRunRecordDb, D1JobRunRecordStore } from "../src/data/d1JobRunRecordAdapter";
import {
  createJobPipelineEventsHandler,
  extractJobPipelineCompletion,
  JOB_PIPELINE_EVENTS_CONSUMER_CONFIG,
} from "@supra/que/consumers";
import type { MessageEnvelope } from "@supra/que";
import {
  stageMessage,
  stageIdempotencyKey,
  STAGE_IDS_BY_FAMILY,
} from "../src/supra/supraflo/core/stageMessage";
import type { Env } from "../src/types";
import { createJobPipelineWorkflowDeps } from "../src/supra/supraflo/adapters/jobPipelineWorkflow";
import { runJobPipelineWorkflowFlow } from "../src/supra/supraflo/adapters/jobPipelineWorkflowFlow";
import { loadFeedJobConfigSnapshotOrDefaults } from "@supra/tap";
import { MockD1Database } from "./mock-d1";

/** The node:sqlite DO-storage double (tests/job_pipeline_3534 idiom). */
class SqliteTestStorage {
  readonly sqlite = new DatabaseSync(":memory:");
  exec(query: string, ...params: unknown[]): unknown[] {
    const stmt = this.sqlite.prepare(query);
    if (/^\s*(SELECT|PRAGMA)/i.test(query)) {
      return stmt.all(...(params as never[])) as unknown[];
    }
    stmt.run(...(params as never[]));
    return [];
  }
}

function makeHostContext(env: Partial<Env> = {}) {
  const sql = new SqliteTestStorage();
  const d1 = new MockD1Database();
  const kv = new Map<string, unknown>();
  const agentCtx = {
    storage: {
      sql,
      get: async (key: string) => kv.get(key),
      put: async (key: string, value: unknown) => {
        kv.set(key, value);
      },
    },
  };
  const ctx = {
    env: { AGENT_DB: d1 as unknown as Env["AGENT_DB"], ...env } as Env,
    agentCtx: agentCtx as unknown as ScheduledTasksPipelineDeps["agentCtx"],
  } satisfies ScheduledTasksPipelineDeps;
  return { ctx, sql, kv, d1 };
}

function jobEvent(type: string, data: Record<string, unknown>): MessageEnvelope {
  return {
    specversion: "1.0",
    id: `evt-${type}`,
    source: "cfagent/job-pipeline",
    type,
    time: new Date().toISOString(),
    subject: String(data.jobId ?? ""),
    data,
  };
}

// Same string-aware stripper as the #2544 pin test.
function stripJsonc(src: string): string {
  let out = "";
  let inStr = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      out += c;
      if (c === "\\") out += src[++i] ?? "";
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') {
      inStr = true;
      out += c;
      continue;
    }
    if (c === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    out += c;
  }
  return out.replace(/,(\s*[}\]])/g, "$1");
}

describe("pipeline host wiring (#3543)", () => {
  it("collects one schedule spec per pipeline job, named pipeline-job:<jobId>", async () => {
    const { ctx } = makeHostContext();
    const specs = await collectPipelineScheduleSpecs(undefined, undefined, ctx);
    // #6796 pin update (§7): the Think declarations are gone —
    // the Worker-side tick fires from the same spec set, so the
    // spec collection carries the pin now (one spec per job,
    // same cadences, same task ids).
    // #3536 pin update (§7): the declaration set is the whole
    // plane — pipelineJobIds() stays the feed jobs (7 at #3536,
    // 8 since #3876), and the
    // enrich jobs declare alongside them under the same prefix.
    // #3537 pin update (§7): the analyze jobs join the set too.
    // #3538 pin update (§7): the generate jobs join the set too.
    // #3539 pin update (§7): the deliver jobs join the set too.
    // #3540 pin update (§7): the composed pipeline chains join
    // the set too — one declaration per chain root (the chain's
    // stages carry no schedules of their own inside the chain).
    // #3876 pin update (S7): the S&P 500 Yahoo quotes job joins
    // the plane - every stage family gains its sp500 member.
    // #3905 pin update (§7): the Dow Yahoo quotes job joins
    // the plane - every stage family gains its dow member.
    // #3931 pin update (§7): the parameterized Yahoo technicals
    // job joins the plane — one job per data type, parameterized
    // by universe, never per-universe copies.
    // #4065 pin update (§7): the three options-chains jobs join
    // the plane — one per optionsChains-serving source.
    // #4193 pin update (§7): the S&P 400 Yahoo quotes job joins
    // the plane - every stage family gains its sp400 member.
    // #4216 pin update (§7): the four GICS sector Yahoo quotes jobs
    // join the plane - every stage family gains its four sector members.
    // #4225 pin update (§7): the next four GICS sector Yahoo quotes jobs
    // join the plane - every stage family gains its four sector members.
    // #4250 pin update (§7): the last three GICS sector Yahoo quotes jobs
    // join the plane - every stage family gains its three sector members.
    expect(pipelineJobIds()).toHaveLength(13); // #7523: 13 parameterized feed jobs
    expect(pipelineEnrichJobIds()).toHaveLength(4); // #7523: 19 -> 4
    expect(pipelineAnalyzeJobIds()).toHaveLength(4); // #7523: 19 -> 4
    expect(pipelineGenerateJobIds()).toHaveLength(4); // #7523: 19 -> 4
    expect(pipelineDeliverJobIds()).toHaveLength(4); // #7523: 19 -> 4
    expect(pipelineChainJobIds()).toHaveLength(4); // #7523: 19 -> 4
    const ids = [
      "supraflo-seeding", // #7523 permanent seeding job
      ...pipelineJobIds(),
      ...pipelineEnrichJobIds(),
      ...pipelineAnalyzeJobIds(),
      ...pipelineGenerateJobIds(),
      ...pipelineDeliverJobIds(),
      ...pipelineChainJobIds(),
    ];
    expect(specs.map((s) => pipelineScheduleTaskId(s)).sort()).toEqual(
      ids.map((id) => `${PIPELINE_TASK_ID_PREFIX}${id}`).sort(),
    );
    // #4306 S1 pin update: the feed jobs and the chains (whose
    // cadence derives from the head feed job's cadence) declare the
    // monthly interval; the enrich/analyze/generate/deliver families
    // keep their own 60-minute defaults, untouched by S1.
    const monthlyIds = new Set(["supraflo-seeding", ...pipelineJobIds(), ...pipelineChainJobIds()]);
    // #6799: the three group universe jobs keep their own refresh
    // cadences (wikipedia weekly, holdings daily, listings weekly),
    // not the monthly dataset cadence.
    // #7523 owner monthly-default: universe jobs monthly too.
    const universeIntervals = new Map<string, string>();
    for (const id of ids) {
      const spec = specs.find((s) => s.jobId === id);
      expect(spec).toBeDefined();
      expect(spec!.cron ?? spec!.interval).toBe(
        universeIntervals.get(id) ??
          (monthlyIds.has(id) ? "every 43200 minutes" : "every 60 minutes"),
      );
    }
  });

  it("a feed firing starts workflow residency — a run record lands", async () => {
    const { ctx, d1 } = makeHostContext();
    const starts: Array<{ jobId: string; opts: Record<string, unknown> }> = [];
    const seamCtx: ScheduledTasksPipelineDeps = {
      ...ctx,
      startWorkflow: async (jobId, opts) => {
        starts.push({ jobId, opts: { ...opts } });
        // The workflow residency executes the dispatch: run the
        // real flow over the workflow deps, as the binding would.
        // #7422 — the deps are built the way JobPipelineWorkflow.run
        // builds them (resolved config + the switch flag for a
        // non-screen run): the host ensure seeds the file-first
        // definitions into memory, never D1, so D1-built deps
        // would refuse job_not_found before any provider is reached.
        const feedJobConfig = await loadFeedJobConfigSnapshotOrDefaults(ctx.env);
        void runJobPipelineWorkflowFlow(
          createJobPipelineWorkflowDeps(ctx.env, {
            feedJobConfig,
            applyDefinitionsSwitch: true,
          }),
          {
            do: async (_name, configOrFn, maybeFn) =>
              typeof configOrFn === "function"
                ? configOrFn()
                : maybeFn({
                    step: { name: _name, count: 1 },
                    attempt: 1,
                    config: configOrFn,
                  }),
          },
          { jobId, ...opts },
          { workflowInstanceId: "wf-firing-1" },
        ).catch(() => undefined);
        return { instanceId: "wf-firing-1" };
      },
    };
    const specs = await collectPipelineScheduleSpecs(undefined, undefined, seamCtx);
    const feedSpec = specs.find((s) => s.jobId === "yahoo-quotes");
    expect(feedSpec).toBeDefined();
    // #6796: the Think handler is gone — the Worker tick fires
    // the same dispatch the handler used to (same job, same
    // task id as scheduleId).
    await dispatchScheduledPipelineJob(
      undefined,
      undefined,
      seamCtx,
      "yahoo-quotes",
      feedSpec!.nodePath,
      pipelineScheduleTaskId(feedSpec!),
    );
    expect(starts).toEqual([
      {
        jobId: "yahoo-quotes",
        opts: {
          trigger: "scheduled",
          scheduleId: `${PIPELINE_TASK_ID_PREFIX}yahoo-quotes`,
          userLogin: "svc-background",
          operation: "run",
        },
      },
    ]);
    const store = new D1JobRunRecordStore(createD1JobRunRecordDb(d1 as never));
    let records = await store.listByJob("yahoo-quotes", 5);
    for (let i = 0; i < 40 && records.length === 0; i++) {
      await new Promise((r) => setTimeout(r, 50));
      records = await store.listByJob("yahoo-quotes", 5);
    }
    expect(records).toHaveLength(1);
    expect(records[0].system).toBe("job-pipeline");
    // D1 is bound but no R2 capture bucket is, so the provider
    // cannot be capture-wired and the run refuses BY NAME
    // (never a silent fetch).
    expect(records[0].outcome).toBe("failure");
    expect(records[0].error ?? "").toContain("FEED_JOB_NOT_CONFIGURED");
  });

  it("a host without AGENT_DB collects nothing and does not throw", async () => {
    const ctx = {
      env: {} as Env,
      agentCtx: {
        storage: {},
      } as unknown as ScheduledTasksPipelineDeps["agentCtx"],
    } satisfies ScheduledTasksPipelineDeps;
    // #6796: the spec collection replaces the declaration —
    // the no-D1 host collects no specs instead of declaring
    // no tasks.
    await expect(collectPipelineScheduleSpecs(undefined, undefined, ctx)).resolves.toEqual([]);
  });

  it("the workflow start path prefers the injected seam", async () => {
    const { ctx } = makeHostContext();
    const calls: Array<{ jobId: string; trigger: string }> = [];
    const seamCtx: ScheduledTasksPipelineDeps = {
      ...ctx,
      startWorkflow: async (jobId, opts) => {
        calls.push({ jobId, trigger: opts.trigger });
        return { instanceId: "wf-seam-1" };
      },
    };
    await expect(
      startPipelineJobWorkflow(undefined, undefined, seamCtx, "yahoo-quotes", {
        trigger: "manual",
      }),
    ).resolves.toEqual({ instanceId: "wf-seam-1" });
    expect(calls).toEqual([{ jobId: "yahoo-quotes", trigger: "manual" }]);
  });

  it("the workflow start path refuses BY NAME without binding or AGENT_DB", async () => {
    const { ctx } = makeHostContext();
    await expect(
      startPipelineJobWorkflow(undefined, undefined, ctx, "yahoo-quotes", {
        trigger: "manual",
      }),
    ).rejects.toThrow(/job_pipeline_workflow_not_configured/);
    const withBinding = makeHostContext({
      AGENT_DB: undefined,
      JOB_PIPELINE_WORKFLOW: {
        create: async () => ({ id: "wf-1" }),
      } as unknown as Env["JOB_PIPELINE_WORKFLOW"],
    } as unknown as Partial<Env>);
    await expect(
      startPipelineJobWorkflow(undefined, undefined, withBinding.ctx, "yahoo-quotes", {
        trigger: "manual",
      }),
    ).rejects.toThrow(/job_pipeline_workflow_not_configured/);
  });

  it("the completion inbox round-trips, filters per job, and caps", async () => {
    const { ctx } = makeHostContext();
    await recordPipelineCompletion(undefined, undefined, ctx, {
      jobId: "yahoo-quotes",
      runId: "run-1",
      state: "completed",
      artifactKeys: ["feed-datasets/yahoo/quotes/a"],
      at: "2026-11-06T12:00:00.000Z",
    });
    await recordPipelineCompletion(undefined, undefined, ctx, {
      jobId: "alpaca-quotes",
      runId: "run-2",
      state: "failed",
      artifactKeys: [],
      at: "2026-11-06T12:01:00.000Z",
    });
    const all = await listPipelineCompletions(undefined, undefined, ctx);
    expect(all.map((n) => n.runId)).toEqual(["run-2", "run-1"]);
    const yahooOnly = await listPipelineCompletions(undefined, undefined, ctx, "yahoo-quotes");
    expect(yahooOnly.map((n) => n.runId)).toEqual(["run-1"]);
    for (let i = 0; i < 105; i++) {
      await recordPipelineCompletion(undefined, undefined, ctx, {
        jobId: "yahoo-quotes",
        runId: `run-x${i}`,
        state: "completed",
        artifactKeys: [],
        at: "2026-11-06T12:02:00.000Z",
      });
    }
    expect(await listPipelineCompletions(undefined, undefined, ctx)).toHaveLength(100);
  });

  it("extractJobPipelineCompletion reads terminal events only", () => {
    expect(
      extractJobPipelineCompletion(
        jobEvent("job.completed", {
          jobId: "yahoo-quotes",
          runId: "run-9",
          state: "completed",
          artifactKeys: ["k"],
        }),
      ),
    ).toEqual({
      jobId: "yahoo-quotes",
      runId: "run-9",
      state: "completed",
      artifactKeys: ["k"],
      at: expect.any(String),
    });
    expect(
      extractJobPipelineCompletion(
        jobEvent("job.running", { jobId: "j", runId: "r", state: "running" }),
      ),
    ).toBeNull();
  });

  it("the consumer routes completions, acks the stream, dead-letters foreign types, retries route failures", async () => {
    const routed: Array<{ jobId: string; runId: string }> = [];
    const dead: unknown[] = [];
    const handler = createJobPipelineEventsHandler({
      routeCompletion: async (note) => {
        routed.push(note);
      },
      onDeadLetter: {
        record: async (record: unknown) => {
          dead.push(record);
        },
      },
    });
    await expect(
      handler(
        jobEvent("job.completed", {
          jobId: "j1",
          runId: "r1",
          state: "completed",
          artifactKeys: [],
        }),
      ),
    ).resolves.toBe("processed");
    expect(routed).toHaveLength(1);
    await expect(
      handler(jobEvent("job.running", { jobId: "j1", runId: "r1", state: "running" })),
    ).resolves.toBe("processed");
    expect(routed).toHaveLength(1);
    await expect(handler(jobEvent("screener.completed", { jobId: "x" }))).resolves.toBe("drop");
    expect(dead).toHaveLength(1);

    const failing = createJobPipelineEventsHandler({
      routeCompletion: async () => {
        throw new Error("host unreachable");
      },
    });
    await expect(
      failing(
        jobEvent("job.failed", {
          jobId: "j1",
          runId: "r2",
          state: "failed",
          artifactKeys: [],
        }),
      ),
    ).resolves.toBe("retry");
  });

  it("the consumer config is pinned against wrangler.jsonc (#2544 rule)", () => {
    const cfg = JSON.parse(stripJsonc(readFileSync("wrangler.jsonc", "utf8"))) as {
      queues: {
        producers?: Array<{ binding: string; queue: string }>;
        consumers?: Array<Record<string, unknown>>;
      };
    };
    const consumer = cfg.queues.consumers?.find((c) => c.queue === "job-pipeline-events");
    expect(consumer).toBeDefined();
    expect(consumer!.max_batch_size).toBe(JOB_PIPELINE_EVENTS_CONSUMER_CONFIG.maxBatchSize);
    expect(consumer!.max_batch_timeout).toBe(
      JOB_PIPELINE_EVENTS_CONSUMER_CONFIG.maxBatchTimeoutSeconds,
    );
    expect(consumer!.max_retries).toBe(JOB_PIPELINE_EVENTS_CONSUMER_CONFIG.maxRetries);
    expect(consumer!.max_concurrency).toBe(JOB_PIPELINE_EVENTS_CONSUMER_CONFIG.maxConcurrency);
    expect(consumer!.dead_letter_queue).toBe(JOB_PIPELINE_EVENTS_CONSUMER_CONFIG.deadLetterQueue);
    expect(
      cfg.queues.producers?.some(
        (p) => p.binding === "JOB_PIPELINE_EVENTS_DLQ" && p.queue === "job-pipeline-events-dlq",
      ),
    ).toBe(true);
  });

  it("stageMessage addresses the jobs family kinds; node-path claims are unchanged", () => {
    expect(STAGE_IDS_BY_FAMILY.jobs).toEqual(["feed", "enrich", "analyze", "generate", "deliver"]);
    const msg = stageMessage({
      runId: "run-1",
      family: "jobs",
      stageId: "feed",
      artifactKeys: ["feed-datasets/yahoo/quotes/a"],
      userLogin: "owner",
    });
    expect(msg.idempotencyKey).toBe("run-1::jobs::feed");
    expect(() =>
      stageMessage({
        runId: "run-1",
        family: "jobs",
        stageId: "job:0",
        artifactKeys: ["k"],
        userLogin: "owner",
      }),
    ).toThrow();
    // The pipeline's own claim addressing (job node paths) keeps
    // its shape — the family declaration did not move it.
    expect(stageIdempotencyKey("run-1", "job:0", "jobs")).toBe("run-1::jobs::job:0");
  });
});

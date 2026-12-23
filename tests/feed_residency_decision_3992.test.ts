// @vitest-environment node
/**
 * Issue #3992 PR-5 — the feed-run residency decision is pinned, not
 * just written down. Amended by #4171, which activated workflow
 * residency for feed runs, and by #6715, which made residency
 * configuration-driven with workflow/R2 the preferred default.
 *
 * The decision doc (docs/architecture/scheduling/feed-run-residency-and-scheduled-
 * silence-3992.md) records: feed jobs execute in workflow residency
 * by default, dispatched by the Worker-side pipeline dispatcher
 * as control plane; host/R1 and in-memory/R3 are selectable through
 * FEED_JOB_RESIDENCY; non-feed pipeline jobs and chains execute in
 * workflow residency by default since #6796, selectable through
 * PIPELINE_JOB_RESIDENCY.
 *
 * Pins, in the fleet's doc-pin idiom (cf. platform_decoupling_doc,
 * neutrality_live_docs_3525, alarm_inventory_3026's src walk):
 *  (a) the doc exists with its five section headings;
 *  (b) the doc names the activation, the FEED_DEADLINE_EXCEEDED code,
 *      and #4002's orphan settlement;
 *  (c) CODE INVARIANT: the workflow start path's holders stay its
 *      definition file (src/supra/supraflo/core/scheduledTasksPipeline.ts), the
 *      Durable Object door that delegates to it
 *      (src/agents/scheduled-agent.ts), and the Worker-side
 *      dispatcher that calls it (src/supra/supraflo/doors/pipelineDispatcher.ts)
 *      — #6796 moved the dispatch off the DO, not the start path's
 *      ownership;
 *  (d) CODE INVARIANT: settleOrphanedPipelineRuns remains wired from
 *      ScheduledAgent.onStart;
 *  (e) CODE INVARIANT: the feed dispatch routes through
 *      dispatchFeedJob (the configured-residency dispatch), and
 *      the workflow deps carry the feed run-settled observer.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const DOC = join(
  process.cwd(),
  "docs/architecture/scheduling/feed-run-residency-and-scheduled-silence-3992.md",
);

const read = (p: string) => readFileSync(p, "utf8");

/** Every .ts file under src/, repo-relative with forward slashes. */
function srcFiles(): string[] {
  const found: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(path);
        continue;
      }
      if (entry.name.endsWith(".ts")) found.push(path.replace(/\\/g, "/"));
    }
  };
  walk("src");
  return found.sort();
}

describe("#3992 PR-5 — residency decision doc", () => {
  it("(a) exists with the five decision sections", () => {
    expect(existsSync(DOC)).toBe(true);
    const doc = read(DOC);
    expect(doc).toContain(
      "# Feed-run residency and scheduled-silence decision (#3992 PR-5)",
    );
    expect(doc).toContain("## Decision");
    expect(doc).toContain("## Evidence");
    expect(doc).toContain("## Why not move");
    expect(doc).toContain("## Scheduled silence — mechanism");
    expect(doc).toContain("## Consequences");
  });

  it("(b) names the activation, the deadline code, and the #4002 orphan settlement", () => {
    const doc = read(DOC);
    expect(doc).toContain("Feed jobs execute in workflow residency by default");
    expect(doc).toContain("FEED_JOB_RESIDENCY");
    expect(doc).toContain("#6715");
    expect(doc).toContain("FEED_DEADLINE_EXCEEDED");
    expect(doc).toContain("settleOrphanedPipelineRuns");
    expect(doc).toContain("#4002");
    expect(doc).toContain("#4171");
    expect(doc).toContain("Workflow-residency activation for pipeline runs");
  });
});

describe("#3992 PR-5 — residency code invariants", () => {
  it("(c) the workflow start path stays owned by its definition, its DO door, and the Worker-side dispatcher", () => {
    const ALLOWED = new Set([
      "src/supra/supraflo/core/scheduledTasksPipeline.ts",
      "src/supra/supratik/doors/pipeline.ts",
      // #7606: the host port declares the surface signature.
      "src/supra/supratik/ports/host.ts",
      "src/supra/supraflo/doors/pipelineDispatcher.ts",
    ]);
    const holders = srcFiles().filter((file) =>
      read(file).includes("startPipelineJobWorkflow"),
    );
    // The scan must actually see the known holders — a scan that
    // finds nothing proves nothing.
    expect(holders).toContain("src/supra/supraflo/core/scheduledTasksPipeline.ts");
    expect(holders).toContain("src/supra/supratik/doors/pipeline.ts");
    // #6796 pin update (§7): the Worker-side dispatcher is the
    // third holder — it calls the same start path the DO door
    // delegates to, over the same D1 stores.
    expect(holders).toContain("src/supra/supraflo/doors/pipelineDispatcher.ts");
    expect(holders.filter((file) => !ALLOWED.has(file))).toEqual([]);
  });

  it("(d) orphan settlement stays wired from ScheduledAgent service triggers", () => {
    // #7894: service triggers live in the SupraTik core service.
    const agent = read("src/supra/supratik/core/serviceTriggers.ts");
    expect(agent).toContain("settleOrphanedPipelineRuns");
    const onStartAt = agent.indexOf("async runServiceTriggers(");
    expect(onStartAt).toBeGreaterThanOrEqual(0);
    // The settle call must live inside runServiceTriggers body — the next
    // door method (runPipelineJob) is the boundary marker.
    const doorAt = agent.length;
    expect(doorAt).toBeGreaterThan(onStartAt);
    expect(
      agent.slice(onStartAt, doorAt),
    ).toContain("settleOrphanedPipelineRuns(undefined, undefined, this.pipelineContext())");
    // And the helper still delegates to the engine's settle.
    const host = read("src/supra/supraflo/core/scheduledTasksPipeline.ts");
    expect(host).toContain("control.settleOrphanedRuns()");
  });

  it("(e) feed dispatch routes through the configured-residency dispatch and the workflow deps carry the observer", () => {
    // #6796 pin update (§7): the DO no longer calls
    // dispatchFeedJob directly — its runPipelineJob delegates to
    // the module runPipelineJob, which routes feed jobs through
    // dispatchFeedJob; the dispatcher exposes that same verb.
    // #7606: the pipeline delegate lives in the SupraTik doors.
    const agent = read("src/supra/supratik/doors/pipeline.ts");
    expect(agent).toContain("runPipelineJob(undefined, undefined, this.pipelineContext(), jobId, opts)");
    const host = read("src/supra/supraflo/core/scheduledTasksPipeline.ts");
    expect(host).toContain("export async function dispatchFeedJob");
    expect(host).toContain("export async function runPipelineJob");
    expect(host).toContain("await dispatchFeedJob(execution, universal, deps, dispatchJobId");
    expect(host).toContain("resolveFeedJobResidency");
    const dispatcher = read("src/supra/supraflo/doors/pipelineDispatcher.ts");
    // #7422 pin update (§7): the dispatcher verbs are wrapped so
    // each awaits the feed-job config snapshot first — the switch
    // engages on MCP/REST paths. The verb is still exposed as
    // runPipelineJob and still delegates with (undefined, undefined, ctx).
    expect(dispatcher).toContain("runPipelineJob: withFeedJobConfig(runPipelineJob)");
    const workflow = read("src/supra/supraflo/adapters/jobPipelineWorkflow.ts");
    expect(workflow).toContain("runSettledObserver: feedRunSettledObserverForEnv(env)");
  });
});

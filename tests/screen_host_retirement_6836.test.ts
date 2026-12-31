// @vitest-environment node
/**
 * Issue #6836 — screens dispatch through JobPipelineWorkflow; the
 * bespoke screener workflow host is retired.
 *
 * - Manual dispatch defines the per-run screener job in the D1
 *   stores, persists the command as a D1 artifact (claim-check:
 *   the workflow payload carries ids only), and starts the generic
 *   host with the JobPipelineWorkflowPayload shape.
 * - The generic flow tail still announces + collates + records the
 *   parent row exactly once (manual/scheduled/goal parity through
 *   the one dispatch seam).
 * - ND admission + head run at dispatch: a refused interpretation
 *   writes the Failed collation parent record and starts NO
 *   workflow instance.
 * - Zero references to the retired host class/binding remain in
 *   src/ or wrangler.jsonc (history/docs/changelog excluded).
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { CfWorkflowAdapter } from "../src/supra/supraflo/adapters/cfWorkflowAdapter";
import { InMemoryWorkflowAdapter } from "../src/supra/supraflo/adapters/inMemoryWorkflowAdapter";
import { createInMemoryJobPipelineStores   } from "@supra/flo/data/adapters/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore   } from "@supra/flo/data/adapters/inMemoryJobRunRecordAdapter";
import { InMemoryMessagingAdapter } from "../src/messaging/inMemoryMessagingAdapter";
import { InMemoryShardJobAdapter   } from "@supra/flo/data/adapters/inMemoryShardJobAdapter";
import { jobRunRecorderFromStore } from "../src/supra/supraflo/core/jobPipelineEngine";
import { createJobPipelineControl } from "../src/supra/supraflo/core/jobPipelineControlFactory";
import { createBuiltinStepRegistry } from "../src/supra/supraflo/core/jobPipelineSteps";
import {
  prepareScreenDispatch,
  type ScreenerEngineDispatchDeps,
} from "../src/workflows/screenDispatch";
import {
  SCREENER_COMMAND_ARTIFACT_KEY,
} from "../src/workflows/screenerCollation";
import type {
  ParentScreenReportInput,
  WorkflowJobCommand,
} from "../src/supra/supraflo/ports/workflowPorts";

const T0 = Date.parse("2026-11-29T00:00:00.000Z");

function marketCommand(over: Partial<WorkflowJobCommand> = {}): WorkflowJobCommand {
  return {
    jobId: "screen-6836",
    type: "run-screen",
    source: "manual",
    trigger: "manual",
    userLogin: "owner@example.com",
    tenantId: "owner@example.com",
    shards: [{ shardId: "s0", universe: "nasdaq100", symbols: [{ symbol: "AAPL" }] }],
    role: "parent",
    ...over,
  };
}

function dispatchDeps(over: Partial<ScreenerEngineDispatchDeps> = {}) {
  const stores = createInMemoryJobPipelineStores();
  const control = createJobPipelineControl({
    stores,
    runRecorder: jobRunRecorderFromStore(new InMemoryJobRunRecordStore()),
    publisher: new InMemoryMessagingAdapter(),
    steps: createBuiltinStepRegistry(),
    now: () => new Date(T0),
  });
  const parentStored: ParentScreenReportInput[] = [];
  const deps: ScreenerEngineDispatchDeps = {
    control,
    stores,
    shardStore: new InMemoryShardJobAdapter(),
    storeParentReport: async (input) => {
      parentStored.push(input);
      return { stored: true, reportId: "parent-6836" };
    },
    nowMs: () => T0,
    ...over,
  };
  return { deps, stores, parentStored };
}

function captureBinding() {
  const creates: Array<{ id: string; params: Record<string, unknown> }> = [];
  const binding = {
    create: async (options: { id: string; params: Record<string, unknown> }) => {
      creates.push(options);
      return { id: options.id };
    },
    get: async (id: string) => {
      throw new Error(`no instance ${id}`);
    },
  };
  return { binding, creates };
}

describe("#6836 dispatch through the generic host", () => {
  it("defines NO per-run job in D1 stores and starts JOB_PIPELINE_WORKFLOW with an ids-only payload", async () => {
    const { deps, stores } = dispatchDeps();
    const { binding, creates } = captureBinding();
    const adapter = new CfWorkflowAdapter(binding as never, async (command) =>
      prepareScreenDispatch(deps, command),
    );
    const handle = await adapter.start(marketCommand());

    expect(handle.jobId).toBe("screen-6836");
    // Issue #7146 — dispatch defines no per-run job: the stable
    // definition (`screener`) comes from the seed, so the chain
    // id has no definition row. The run's shards/mode/params
    // ride the dispatch as run inputs instead.
    const definition = await stores.definitions.getDefinition("screen-6836");
    expect(definition).toBeNull();
    // The command rides a D1 artifact keyed by jobId (claim-check).
    const artifact = await stores.artifacts.getArtifact(
      "screen-6836",
      SCREENER_COMMAND_ARTIFACT_KEY,
    );
    expect(artifact).toMatchObject({ jobId: "screen-6836", type: "run-screen" });
    // The instance start carries the generic payload only.
    expect(creates).toHaveLength(1);
    const params = creates[0].params;
    expect(params.jobId).toBe("screen-6836");
    expect(params.trigger).toBe("manual");
    expect(params.userLogin).toBe("owner@example.com");
    // Plain WorkflowEntrypoint host: no AgentWorkflow stamp.
    expect(params.__workflowName).toBeUndefined();
    expect(params.__agentBinding).toBeUndefined();
    expect(params.__agentName).toBeUndefined();
    expect(params.shards).toBeUndefined();
    expect(params.type).toBeUndefined();
  });

  it("ND refusal at dispatch writes the Failed parent record and starts no workflow", async () => {
    const audit = vi.fn(async () => undefined);
    const { deps, parentStored } = dispatchDeps({
      ndModeEnabled: true,
      intentInterpreter: {
        interpret: async () => ({ nonsense: true }) as never,
      },
      auditInterpretation: audit,
    });
    const { binding, creates } = captureBinding();
    const adapter = new CfWorkflowAdapter(binding as never, async (command) =>
      prepareScreenDispatch(deps, command),
    );
    const handle = await adapter.start(
      marketCommand({ screenMode: "non-deterministic", screenIntent: "cheap growth" }),
    );
    expect(creates).toHaveLength(0);
    expect(handle.status).toBe("complete");
    expect(audit).toHaveBeenCalledTimes(1);
    expect(parentStored).toHaveLength(1);
    expect(parentStored[0].collation.lifecycle).toBe("Failed");
    expect(parentStored[0].collation.screenMode).toBe("non-deterministic");
  });

  it("ND admission refuses at dispatch when the gate is closed (no workflow, no parent record)", async () => {
    const { deps, parentStored } = dispatchDeps({ ndModeEnabled: false });
    const { binding, creates } = captureBinding();
    const adapter = new CfWorkflowAdapter(binding as never, async (command) =>
      prepareScreenDispatch(deps, command),
    );
    await expect(
      adapter.start(
        marketCommand({ screenMode: "non-deterministic", screenIntent: "cheap growth" }),
      ),
    ).rejects.toThrow(/SCREENER_ND_MODE gate is closed/);
    expect(creates).toHaveLength(0);
    expect(parentStored).toHaveLength(0);
  });

  it("generic flow tail records the parent row once for a completed screen (in-memory host)", async () => {
    const parentStored: ParentScreenReportInput[] = [];
    const adapter = new InMemoryWorkflowAdapter({
      screenRunner: {
        runScreen: async () => ({
          success: true,
          timestamp: new Date(T0).toISOString(),
          totalScanned: 1,
          expectedCount: 1,
          matchedCount: 1,
          stored: true,
          delivered: true,
        }),
      },
      shardStore: new InMemoryShardJobAdapter(),
      storeReport: async () => "child-6836",
      storeParentReport: async (input) => {
        parentStored.push(input);
        return { stored: true, reportId: "parent-6836" };
      },
      deliverOutcome: async () => undefined,
      nowMs: () => T0,
    });
    const handle = await adapter.start(marketCommand({ deliver: true }));
    expect(handle.status).toBe("complete");
    expect(parentStored).toHaveLength(1);
    expect(parentStored[0].collation.lifecycle).toBe("ReportGenerated");
    expect(parentStored[0].collation.shards[0].status).toBe("completed");
  });

  it("zero retired-host references remain in src/ and wrangler.jsonc", () => {
    const root = join(__dirname, "..");
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx|jsonc)$/.test(entry)) {
          const text = readFileSync(path, "utf8");
          if (/ScreenerScreenWorkflow|SCREENER_WORKFLOW/.test(text)) hits.push(path);
        }
      }
    };
    walk(join(root, "src"));
    const wrangler = readFileSync(join(root, "wrangler.jsonc"), "utf8");
    if (/ScreenerScreenWorkflow|SCREENER_WORKFLOW/.test(wrangler)) hits.push("wrangler.jsonc");
    expect(hits).toEqual([]);
  });
});

// @vitest-environment node
/**
 * Issue #4362 ([Stage visibility] stock stage control surface) — one stage
 * of one stock run, from chat and from Workflow Runs.
 *
 * Pins:
 *  - 4362-P01 POST /api/jobs/:id/stages/:stage/:op drives the stage and
 *    returns the engine's answer; a refusal is a 409 naming the reason.
 *  - 4362-P02 the surface refuses by name when no control door is wired
 *    (never a pretend success).
 *  - 4362-P03 the chat tool requires the acting identity and returns the
 *    engine's result through the same door.
 *  - 4362-P04 the Workflow Runs row carries per-stage buttons for engine
 *    stages only, addressed by the stage's engine job id.
 *  - 4362-P05 the tool is registered, gated as a write, and drawn from the
 *    one engine control plane (no second control path).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { handleJobStatusRoutes } from "../src/server/routes/handlers/jobStatus";
import { controlPipelineStageViaGateway } from "../src/supra/supraflo/core/pipelineGatewayOperations";
import { stockCopilotStageControlOperation } from "@supra/flo/operations";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

function controlCtx(result: unknown, error?: string) {
  return {
    readJobStatus: async () => null,
    controlJobStage: async () => {
      if (error) throw new Error(error);
      return result as never;
    },
  };
}

const RESULT = {
  jobId: "screen-4362",
  stageId: "job:0",
  nodePath: "0",
  operation: "rerun",
  state: "running",
  runId: "run-2",
};

function fakeEnv(over: Record<string, unknown> = {}) {
  // Issue #6796 — the stage-control door reaches the pipeline through
  // the Worker-side dispatcher, not the ScheduledAgent DO stub: the
  // same stub plane is injected through the PIPELINE_DISPATCHER_SEAMS
  // dispatcher override (the *_job_tools idiom). Without it the
  // dispatcher builds a Worker-side control that needs AGENT_DB,
  // which this env does not bind.
  const stub = {
    controlPipelineStage: async () => RESULT,
    ...over,
  };
  return {
    SCHEDULED_AGENT: {
      idFromName: (name: string) => name,
      get: () => stub,
    },
    PIPELINE_DISPATCHER_SEAMS: { dispatcher: stub },
  };
}

describe("4362-P01 the stage-control route", () => {
  it("returns the engine's result for a stage operation", async () => {
    const res = await handleJobStatusRoutes(
      undefined,
      undefined,
      controlCtx(RESULT) as never,
      new Request("https://x/api/jobs/screen-4362/stages/enrich/rerun", {
        method: "POST",
      }),
      new URL("https://x/api/jobs/screen-4362/stages/enrich/rerun"),
      "/api/jobs/screen-4362/stages/enrich/rerun",
    );
    expect(res!.status).toBe(200);
    expect(await res!.json()).toEqual(RESULT);
  });

  it("maps an engine refusal to a 409 that names the reason", async () => {
    const res = await handleJobStatusRoutes(
      undefined,
      undefined,
      controlCtx(
        null,
        'Stage "publish" is not part of job "screen-4362". Its stages are: job:root.',
      ) as never,
      new Request("https://x/api/jobs/screen-4362/stages/publish/stop", {
        method: "POST",
      }),
      new URL("https://x/api/jobs/screen-4362/stages/publish/stop"),
      "/api/jobs/screen-4362/stages/publish/stop",
    );
    expect(res!.status).toBe(409);
    const body = (await res!.json()) as any;
    expect(body.error).toContain("publish");
    expect(body.error).toContain("job:root");
  });

  it("ignores a POST that is not a stage operation", async () => {
    const res = await handleJobStatusRoutes(
      undefined,
      undefined,
      controlCtx(RESULT) as never,
      new Request("https://x/api/jobs/abc/status", { method: "POST" }),
      new URL("https://x/api/jobs/abc/status"),
      "/api/jobs/abc/status",
    );
    expect(res).toBeNull();
  });
});

describe("4362-P02 no control door means a named refusal", () => {
  it("refuses with 503 instead of pretending", async () => {
    const res = await handleJobStatusRoutes(
      undefined,
      undefined,
      { readJobStatus: async () => null } as never,
      new Request("https://x/api/jobs/screen-4362/stages/feed/run", {
        method: "POST",
      }),
      new URL("https://x/api/jobs/screen-4362/stages/feed/run"),
      "/api/jobs/screen-4362/stages/feed/run",
    );
    expect(res!.status).toBe(503);
    expect(((await res!.json()) as any).error).toContain("no control door");
  });
});

describe("4362-P03 the chat tool", () => {
  it("requires the acting identity (the operator gate)", async () => {
    await expect(
      controlPipelineStageViaGateway(
        fakeEnv() as never,
        undefined,
        "screen-4362",
        "enrich",
        "rerun",
      ),
    ).rejects.toThrow(/identity/i);
  });

  it("returns the engine's result through the door", async () => {
    const result = await stockCopilotStageControlOperation.run(
      { jobId: "screen-4362", stage: "enrich", operation: "rerun" },
      { env: fakeEnv(), actingLogin: () => "owner", audit: () => {} } as never,
    );
    expect(result).toEqual(RESULT);
  });
});

describe("4362-P04 Workflow Runs carries the per-stage buttons", () => {
  it("renders the three controls only for engine stages, addressed by engine job id", () => {
    const panel = readFileSync(join(root, "src/client/WorkflowRunsPanel.tsx"), "utf8");
    expect(panel).toContain('header: "Actions"');
    expect(panel).toContain("stage.engineJobId ? (");
    expect(panel).toContain("controlJobStage(stage.engineJobId, stage.key, operation)");
    for (const label of ["Re-run", "Stop", "Resume"])
      expect(panel).toMatch(new RegExp(`>\\s*${label}\\s*<`));
    const api = readFileSync(join(root, "src/client/jobsApi.ts"), "utf8");
    expect(api).toContain("export async function controlJobStage(");
    expect(api).toContain("/stages/${encodeURIComponent(stage)}/${operation}");
  });

  it("stamps the engine job id on the projected stages", () => {
    const runs = readFileSync(join(root, "src/supra/supraflo/core/workflowRuns.ts"), "utf8");
    expect(runs).toContain("engineJobId?: string | null;");
    expect(runs).toContain("stagesFromEngineViews(engineStages, engineJobId ?? null)");
    expect(runs).toContain("stagesFromEngineViews(engineStages, record.jobId)");
  });
});

describe("4362-P05 one engine control plane", () => {
  it("is registered, gated as a write, synchronous, and drives the engine's own ops", () => {
    // #7793: generated SupraFlo definition, no platform command.
    const ops = readFileSync(join(root, "src/supra/supraflo/operations.ts"), "utf8");
    expect(ops).toContain("stockCopilotStageControlOperation");
    const perms = readFileSync(
      join(root, "src/supra/suprasec/core/authz/mcpPermissionPorts.ts"),
      "utf8",
    );
    expect(perms).toContain('mcp_flo_stock_copilot_stage_control: "mcp:write"');
    const modes = readFileSync(join(root, "src/supra/supraflo/core/asyncJobModes.ts"), "utf8");
    expect(modes).toContain('"mcp_flo_stock_copilot_stage_control"');
    const agent = readFileSync(join(root, "src/supra/supratik/doors/pipeline.ts"), "utf8");
    expect(agent).toContain("async controlPipelineStage(");
    expect(agent).toContain("control.controlPipelineStage".replace("control.", ""));
    // Issue #6796 — the DO method is a 1-line delegation; the five stage
    // ops live in the one module control-plane function, which the
    // dispatcher calls (and the DO delegates to).
    const controlPlane = readFileSync(
      join(root, "src/supra/supraflo/core/scheduledTasksPipeline.ts"),
      "utf8",
    );
    for (const op of ["runStage", "rerunStage", "stopStage", "resumeStage", "cancelStage"]) {
      expect(controlPlane).toContain(`control.${op}(`);
    }
  });
});

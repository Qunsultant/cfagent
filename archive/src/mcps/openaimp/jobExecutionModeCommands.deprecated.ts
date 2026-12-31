// superseded-by: src/supra/supraflo/operations.ts
/**
 * @deprecated Superseded by the SupraFlo one-definition JOB
 * operations (src/supra/supraflo/operations.ts, #7793): the JOB
 * operations are generated api_flo_<operation> /
 * mcp_flo_<operation> through the one Hono gateway — no
 * platform command remains. Archived path-mirrored with
 * content preserved (gitops §22).
 */
/**
 * Issue #4363 ([Stage visibility] execution-mode control) — the MCP surface
 * for a job's execution mode.
 *
 * `set_job_execution_mode` sets the mode a job's NEXT run uses. The mode is
 * fixed at start, so a live run refuses by name with the next-run-only rule;
 * an idle/terminal job takes the new mode as a new definition version. The
 * mode axes are the engine's own (`concurrency`, `pacing`, `delivery`,
 * `shape`), validated by the engine's resolver — `online + sync` is refused
 * there, never downgraded here.
 */
import { z } from "zod";
import type { IMcpToolCommand, McpToolContext } from "../../patterns/interfaces";
import { setPipelineJobExecutionModeViaGateway } from "../../supra/supraflo/core/pipelineGatewayOperations";

export interface SetJobExecutionModeInput {
  jobId: string;
  executionMode: {
    concurrency?: "sequential" | "parallel";
    pacing?: "batch" | "online";
    delivery?: "sync" | "async";
    shape?: "monolith" | "sharded";
  };
}

export class SetJobExecutionModeCommand implements IMcpToolCommand<SetJobExecutionModeInput> {
  readonly name = "set_job_execution_mode";
  readonly description =
    "Set a workflow job's execution mode for its NEXT run: concurrency (sequential|parallel), pacing (batch|online), delivery (sync|async), shape (monolith|sharded). A live run refuses with the next-run-only rule — the mode is fixed at start; online+sync is refused. Requires the turn's acting identity.";
  readonly zodSchema = z.object({
    jobId: z.string().min(1).describe("The workflow job id"),
    executionMode: z
      .object({
        concurrency: z.enum(["sequential", "parallel"]).optional(),
        pacing: z.enum(["batch", "online"]).optional(),
        delivery: z.enum(["sync", "async"]).optional(),
        shape: z.enum(["monolith", "sharded"]).optional(),
      })
      .describe("The axes to set; omitted axes keep the family default"),
  });

  async execute(input: SetJobExecutionModeInput, context: McpToolContext) {
    const actingLogin = context.actingLogin?.();
    const result = await setPipelineJobExecutionModeViaGateway(
      context.env,
      actingLogin,
      input.jobId,
      input.executionMode,
    );
    context.audit("set_job_execution_mode", "mcp", {
      actingLogin: actingLogin ?? null,
      jobId: result.jobId,
      executionMode: result.executionMode,
      appliedTo: result.appliedTo,
    });
    return result;
  }
}

/**
 * SupraTap acquisition run operation (#7683 slice C): ONE
 * parameterized run definition generating both surfaces, identical
 * remainder:
 *
 *   api_tap_acquisition_run  (Hono/OpenAPI route)
 *   mcp_tap_acquisition_run  (MCP tool)
 *
 * This is the operation the manual DataHub tabs invoke for a manual
 * run (Yahoo-only = primary source with no gap-fill; Broker + Yahoo
 * = broker primary with Yahoo gap-fill — the same implementation,
 * parameterized) and the identical operation SupraTik schedules.
 * No scheduling control lives here: SupraTik owns when, SupraFlo
 * executes the one acquisition job, ExpHub renders. Parameters are
 * the declared acquisition parameters (universe, dataset, primary
 * and gap-fill source, freshness budget, shard size, sequential or
 * parallel shards, parallel cap, universe dependency) — nothing is
 * fixed in code and no cadence is served. Execution is on SupraFlo:
 * the host binds the executor seam to the acquisition job dispatch;
 * unbound execution refuses named, never a silent inline substitute.
 */
import { z } from "zod";
import {
  defineOperation,
  type AnyOperationDeclaration,
} from "@supra/via/gateway";
import type { Env } from "../../../types";
import { UNIVERSE_DEFINITIONS } from "../seeds/universes";
import { PROVIDER_DEFINITIONS } from "../seeds/providers";
import { FEED_JOB_SEEDS } from "../seeds/feedJobs";
import {
  SUPRATAP_OPERATIONS_SOURCE,
  SUPRATAP_SLUG,
  SUPRATAP_SURFACE_PERMISSION,
  tapApiNameFor,
  tapMcpNameFor,
  tapPathFor,
} from "./operationIdentity";

export const acquisitionRunInputSchema = z
  .object({
    /** Universe definition id (seeds/universes), e.g. a stored index. */
    universe: z.string().min(1),
    /** Dataset id from the feed definitions, e.g. quotes. */
    dataset: z.string().min(1),
    /** Primary source id (seeds/providers): broker or Yahoo. */
    primarySource: z.string().min(1),
    /** Gap-fill source id completing missing rows, or null (single source). */
    gapFillSource: z.string().min(1).nullable().optional(),
    /** Maximum acceptable age of delivered values, milliseconds. */
    freshnessBudgetMs: z.number().int().positive(),
    /** Symbols per shard. */
    shardSize: z.number().int().positive(),
    /** Shard execution: one at a time, or parallel up to maxParallel. */
    concurrency: z.enum(["sequential", "parallel"]),
    /** Parallel shard cap; sequential execution runs one shard at a time. */
    maxParallel: z.number().int().positive().max(64),
    /** Missing/stale universe artifact: refuse, or dispatch hydration. */
    universeDependency: z.enum(["refuse", "dispatch-and-wait"]),
  })
  .strict();
export type AcquisitionRunInput = z.infer<typeof acquisitionRunInputSchema>;

export const acquisitionRunOutputSchema = z.object({
  operation: z.string(),
  apiName: z.string(),
  mcpName: z.string(),
  accepted: z.boolean(),
  parameters: acquisitionRunInputSchema,
  error: z.object({ code: z.string(), message: z.string() }).nullable(),
  data: z.unknown(),
});
export type AcquisitionRunOutput = z.infer<typeof acquisitionRunOutputSchema>;

/**
 * Execution seam: the host injects SupraFlo dispatch for the one
 * acquisition job once. Manual invocation and SupraTik scheduling
 * reach this same seam under the identical operation name.
 */
export type AcquisitionRunExecutor = (
  env: Env,
  input: AcquisitionRunInput,
) => Promise<unknown>;

let executor: AcquisitionRunExecutor | undefined;
export function configureAcquisitionRunExecutor(
  next: AcquisitionRunExecutor,
): void {
  executor = next;
}

function validateAgainstDefinitions(
  input: AcquisitionRunInput,
): { code: string; message: string } | null {
  if (!UNIVERSE_DEFINITIONS.some((u) => u.id === input.universe)) {
    return {
      code: "FAILURE_ACQUISITION_UNKNOWN_UNIVERSE",
      message: `Universe "${input.universe}" is not a SupraTap universe definition.`,
    };
  }
  if (!FEED_JOB_SEEDS.some((j) => j.dataset === input.dataset)) {
    return {
      code: "FAILURE_ACQUISITION_UNKNOWN_DATASET",
      message: `Dataset "${input.dataset}" is not a SupraTap feed dataset.`,
    };
  }
  for (const sourceId of [input.primarySource, input.gapFillSource]) {
    if (sourceId == null) continue;
    if (!PROVIDER_DEFINITIONS.some((p) => p.id === sourceId)) {
      return {
        code: "FAILURE_ACQUISITION_UNKNOWN_SOURCE",
        message: `Source "${sourceId}" is not a SupraTap provider definition.`,
      };
    }
  }
  if (
    input.gapFillSource != null &&
    input.gapFillSource === input.primarySource
  ) {
    return {
      code: "FAILURE_ACQUISITION_GAP_FILL_EQUALS_PRIMARY",
      message: "Gap-fill source must differ from the primary source.",
    };
  }
  return null;
}

async function execute(
  env: Env,
  input: AcquisitionRunInput,
): Promise<AcquisitionRunOutput> {
  const envelope = (
    accepted: boolean,
    error: { code: string; message: string } | null,
    data: unknown,
  ): AcquisitionRunOutput => ({
    operation: "acquisition_run",
    apiName: tapApiNameFor("acquisition_run"),
    mcpName: tapMcpNameFor("acquisition_run"),
    accepted,
    parameters: input,
    error,
    data,
  });
  const invalid = validateAgainstDefinitions(input);
  if (invalid) return envelope(false, invalid, null);
  if (!executor) {
    return envelope(
      false,
      {
        code: "FAILURE_ACQUISITION_EXECUTOR_UNBOUND",
        message:
          "Acquisition run execution is not bound on this host; the SupraFlo acquisition job remains the execution path.",
      },
      null,
    );
  }
  return envelope(true, null, await executor(env, input));
}

export const ACQUISITION_RUN_OPERATION = defineOperation({
  capability: "supratap",
  slug: SUPRATAP_SLUG,
  operation: "acquisition_run",
  method: "post",
  path: tapPathFor("acquisition_run"),
  description:
    "Run one parameterized SupraTap acquisition (universe, dataset, primary and gap-fill source, freshness budget, shard size, sequential/parallel) on SupraFlo; the manual tabs invoke it and SupraTik schedules the identical operation",
  schema: {
    input: { body: acquisitionRunInputSchema },
    output: acquisitionRunOutputSchema,
  },
  permission: {
    scope: "mcp:write",
    mode: "session",
    hitl: "none",
    ...SUPRATAP_SURFACE_PERMISSION,
  },
  service: {
    name: "supraTapService.acquisitionRun",
    execute: (input: AcquisitionRunInput, context: { env: Env }) =>
      execute(context.env, input),
  },
  execution: "supraflo",
  audit: { event: "supratap.acquisition_run" },
  limits: { rateLimit: { max: 60, windowMs: 60_000 } },
  source: SUPRATAP_OPERATIONS_SOURCE,
}) as AnyOperationDeclaration;

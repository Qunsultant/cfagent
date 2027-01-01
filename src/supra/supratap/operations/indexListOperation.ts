/**
 * #8045 — SupraTap index-list operation: ONE definition generating
 * both surfaces, identical remainder (naming programme #7843):
 *
 *   api_tap_index_list_refresh  (Hono/OpenAPI route)
 *   mcp_tap_index_list_refresh  (MCP tool)
 *
 * Input schema = operation / indices / provider parameters.
 * Parameters default from seed definitions (seeds/feedJobs.ts
 * FeedJobSeed universe rows, seeded to D1): the operation names
 * the seed row, indices default to the row's group. Execution is
 * on SupraFlo: the host binds the executor seam to the existing
 * feed universe job dispatch; unbound execution refuses named,
 * never a silent inline substitute. No command layer.
 */
import { z } from "zod";
import {
  defineOperation,
  type AnyOperationDeclaration,
} from "@supra/via/gateway";
import type { Env } from "../../../types";
import { INDEX_LIST_ADAPTER_KINDS } from "../ports/indexListStrategy";
import { indicesForRefreshOperation } from "../core/indexListJob";
import {
  SUPRATAP_OPERATIONS_SOURCE,
  SUPRATAP_SLUG,
  SUPRATAP_SURFACE_PERMISSION,
  tapApiNameFor,
  tapMcpNameFor,
  tapPathFor,
} from "./operationIdentity";

export { SUPRATAP_SLUG, tapApiNameFor, tapMcpNameFor };

export const indexListRefreshInputSchema = z
  .object({
    operation: z.enum([
      "index.refresh_wikipedia",
      "index.refresh_holdings",
      "index.refresh_listings",
    ]),
    /** Absent ⇒ the seed row's index group for the operation. */
    indices: z.array(z.string().min(1)).min(1).optional(),
    /** Provider parameter: seed adapterKind override, factory-resolved. */
    adapterKind: z.enum(INDEX_LIST_ADAPTER_KINDS).optional(),
  })
  .strict();
export type IndexListRefreshInput = z.infer<typeof indexListRefreshInputSchema>;

export const indexListRefreshOutputSchema = z.object({
  operation: z.string(),
  apiName: z.string(),
  mcpName: z.string(),
  data: z.unknown(),
});
export type IndexListRefreshOutput = z.infer<
  typeof indexListRefreshOutputSchema
>;

/** Seed job row per operation — definitions/data only (seeds/feedJobs.ts). */
export const INDEX_LIST_SEED_JOB_BY_OPERATION = {
  "index.refresh_wikipedia": "wikipedia-universe",
  "index.refresh_holdings": "holdings-universe",
  "index.refresh_listings": "listings-universe",
} as const;

/**
 * Execution seam: the host injects SupraFlo dispatch for the seed
 * job once. Input indices default to the operation's seed group.
 */
export type IndexListOperationExecutor = (
  env: Env,
  input: Required<Pick<IndexListRefreshInput, "operation" | "indices">> &
    Pick<IndexListRefreshInput, "adapterKind"> & { seedJobId: string },
) => Promise<unknown>;

let executor: IndexListOperationExecutor | undefined;
export function configureIndexListOperationExecutor(
  next: IndexListOperationExecutor,
): void {
  executor = next;
}

async function execute(
  env: Env,
  input: IndexListRefreshInput,
): Promise<IndexListRefreshOutput> {
  const envelope = (data: unknown): IndexListRefreshOutput => ({
    operation: "index_list_refresh",
    apiName: tapApiNameFor("index_list_refresh"),
    mcpName: tapMcpNameFor("index_list_refresh"),
    data,
  });
  if (!executor) {
    return envelope({
      error: "FAILURE_INDEX_LIST_EXECUTOR_UNBOUND",
      message:
        "Index-list refresh execution is not bound on this host; the scheduled SupraFlo feed universe job remains the execution path.",
    });
  }
  const indices = input.indices ?? indicesForRefreshOperation(input.operation);
  return envelope(
    await executor(env, {
      operation: input.operation,
      indices,
      adapterKind: input.adapterKind,
      seedJobId: INDEX_LIST_SEED_JOB_BY_OPERATION[input.operation],
    }),
  );
}

export const INDEX_LIST_REFRESH_OPERATION = defineOperation({
  capability: "supratap",
  slug: SUPRATAP_SLUG,
  operation: "index_list_refresh",
  method: "post",
  path: tapPathFor("index_list_refresh"),
  description:
    "Refresh stored index lists (Wikipedia/holdings/listings groups) through the one parameterized SupraTap job on SupraFlo",
  schema: {
    input: { body: indexListRefreshInputSchema },
    output: indexListRefreshOutputSchema,
  },
  permission: {
    scope: "mcp:write",
    mode: "session",
    hitl: "none",
    ...SUPRATAP_SURFACE_PERMISSION,
  },
  service: {
    name: "supraTapService.indexListRefresh",
    execute: (input: IndexListRefreshInput, context: { env: Env }) =>
      execute(context.env, input),
  },
  execution: "sync",
  audit: { event: "supratap.index_list_refresh" },
  limits: { rateLimit: { max: 60, windowMs: 60_000 } },
  source: SUPRATAP_OPERATIONS_SOURCE,
}) as AnyOperationDeclaration;

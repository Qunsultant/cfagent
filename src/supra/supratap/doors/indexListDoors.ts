/**
 * #8045 — SupraTap index-list door: ONE Zod definition generating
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
import { declareToolScope } from "@supra/sec/authz/mcpPermissionPorts";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Env } from "../../../types";
import { INDEX_LIST_ADAPTER_KINDS } from "../ports/indexListStrategy";
import { indicesForRefreshOperation } from "../core/indexListJob";

export const SUPRATAP_SLUG = "tap" as const;
export const tapApiNameFor = (operation: string) => "api_tap_" + operation;
export const tapMcpNameFor = (operation: string) => "mcp_tap_" + operation;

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
export type IndexListRefreshOutput = z.infer<typeof indexListRefreshOutputSchema>;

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
export type IndexListDoorExecutor = (
  env: Env,
  input: Required<Pick<IndexListRefreshInput, "operation" | "indices">> &
    Pick<IndexListRefreshInput, "adapterKind"> & { seedJobId: string },
) => Promise<unknown>;

let executor: IndexListDoorExecutor | undefined;
export function configureIndexListDoorExecutor(next: IndexListDoorExecutor): void {
  executor = next;
}

async function execute(env: Env, input: IndexListRefreshInput): Promise<IndexListRefreshOutput> {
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

export interface TapDoorOperation {
  // Uniform operation-definition fields (#7793): declared once here
  // in the capability door home so scripts/generate-operations.mjs
  // reads this definition directly and generates API/MCP/OpenAPI/
  // client/SupraReg registration with parity — a new operation is
  // never indexed into the shrink-only legacy census.
  capability: string;
  slug: string;
  source: string;
  operation: string;
  apiName: string;
  mcpName: string;
  description: string;
  scope: "read" | "write";
  method: "get" | "post" | "put" | "delete";
  path: string;
  inputSchema: typeof indexListRefreshInputSchema;
  outputSchema: typeof indexListRefreshOutputSchema;
  handler: (env: Env, input: IndexListRefreshInput) => Promise<IndexListRefreshOutput>;
}

export const SUPRATAP_DOOR_OPERATIONS: TapDoorOperation[] = [
  {
    capability: "supratap",
    slug: SUPRATAP_SLUG,
    source: "supratap/doors/indexListDoors.ts:SUPRATAP_DOOR_OPERATIONS",
    operation: "index_list_refresh",
    apiName: tapApiNameFor("index_list_refresh"),
    mcpName: tapMcpNameFor("index_list_refresh"),
    description:
      "Refresh stored index lists (Wikipedia/holdings/listings groups) through the one parameterized SupraTap job on SupraFlo",
    scope: "write",
    method: "post",
    path: "/api/v2/tap/" + tapApiNameFor("index_list_refresh"),
    inputSchema: indexListRefreshInputSchema,
    outputSchema: indexListRefreshOutputSchema,
    handler: execute,
  },
];

export const SUPRATAP_DOOR_CATALOGUE = SUPRATAP_DOOR_OPERATIONS.map((op) => ({
  operation: op.operation,
  apiName: op.apiName,
  mcpName: op.mcpName,
  method: op.method,
  path: op.path,
  scope: op.scope,
  description: op.description,
}));

export const SUPRATAP_MCP_TOOL_METADATA = SUPRATAP_DOOR_OPERATIONS.map((op) => ({
  name: op.mcpName,
  scope: (op.scope === "write" ? "mcp:write" : "mcp:read") as "mcp:read" | "mcp:write",
  executionMode: "sync" as const,
  description: op.description,
}));

export function registerSupraTapMcpTools(server: McpServer, env: Env): void {
  for (const op of SUPRATAP_DOOR_OPERATIONS) {
    declareToolScope(op.mcpName, op.scope === "write" ? "mcp:write" : "mcp:read");
    server.registerTool(
      op.mcpName,
      { description: op.description, inputSchema: op.inputSchema },
      async (args: unknown) => {
        const input = op.inputSchema.parse(args ?? {});
        const output = op.outputSchema.parse(await op.handler(env, input));
        return { content: [{ type: "text" as const, text: JSON.stringify(output) }] };
      },
    );
  }
}

/**
 * SupraSoc one-schema door registry (#7793 BIZ/TENANT slice).
 * SSOT for both doors: api_soc_<operation> (Hono/OpenAPI, generated
 * in src/api/v2/routes/suprasocRoutes.ts) and mcp_soc_<operation>
 * (MCP tool, registerSupraSocMcpTools called by src/mcps/v2/server.ts
 * and dispatched directly by the openaimp MCP server) share the
 * identical remainder, generated from this one operations array —
 * the SupraTik operations precedent. No command registry, no
 * SupraFlo, no commands layer between an MCP client and the tool:
 * each operation calls the SupraSoc core service directly.
 *
 * Slug justification: SupraSoc is the BizHub capability owning
 * referrals/growth surfaces (docs/supra/suprasoc.md); SupraSub is
 * FinHub billing servicing and no "biz" home exists. Slug: soc.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { declareToolScope, resolveToolScope, type McpScope } from "@supra/sec/authz/mcpPermissionPorts";
import type { Env } from "../../../types";
import {
  GetRevenueSummaryInputSchema,
  ManageCategoriesInputSchema,
  ManageExternalAdsInputSchema,
  ManageReferralsInputSchema,
  ManageTenantsInputSchema,
  getRevenueSummary,
  manageCategories,
  manageExternalAds,
  manageReferrals,
  manageTenants,
  type SocDoorDeps,
} from "../core/bizService";

export const SUPRASOC_SLUG = "soc" as const;
export const socApiNameFor = (operation: string) => "api_soc_" + operation;
export const socMcpNameFor = (operation: string) => "mcp_soc_" + operation;

export const socOutputSchema = z.object({
  operation: z.string(),
  apiName: z.string(),
  mcpName: z.string(),
  data: z.unknown(),
});
export type SocOutput = z.infer<typeof socOutputSchema>;

export interface SocDoorOperation {
  /** Uniform operation definition fields (#8394 generator). */
  capability: "suprasoc";
  slug: "soc";
  operation: string;
  apiName: string;
  mcpName: string;
  source: "suprasoc/doors/operations.ts:SUPRASOC_DOOR_OPERATIONS";
  description: string;
  /** Generator scope vocabulary (read/write/trade axis); admin maps to write. */
  scope: "mcp:read" | "mcp:write" | "mcp:trade";
  /** Permission scope declared for the MCP tool (legacy parity). */
  permissionScope: McpScope;
  method: "post";
  path: string;
  inputSchema: z.ZodTypeAny;
  outputSchema: typeof socOutputSchema;
  handler: (input: Record<string, unknown>, context: SocDoorDeps) => Promise<SocOutput>;
}

const envelope = (operation: string, data: unknown): SocOutput => ({
  operation,
  apiName: socApiNameFor(operation),
  mcpName: socMcpNameFor(operation),
  data,
});

function define(
  operation: string,
  description: string,
  scope: McpScope,
  inputSchema: z.ZodTypeAny,
  run: (input: any, context: SocDoorDeps) => Promise<unknown>,
): SocDoorOperation {
  return {
    capability: "suprasoc",
    slug: "soc",
    operation,
    apiName: socApiNameFor(operation),
    mcpName: socMcpNameFor(operation),
    source: "suprasoc/doors/operations.ts:SUPRASOC_DOOR_OPERATIONS",
    description,
    scope: scope === "mcp:admin" || scope === "mcp:execute" || scope === "mcp:payments" ? "mcp:write" : scope,
    permissionScope: scope,
    method: "post",
    path: "/api/v2/soc/" + socApiNameFor(operation),
    inputSchema,
    outputSchema: socOutputSchema,
    handler: async (input, context) => envelope(operation, await run(input, context)),
  };
}

export const SUPRASOC_DOOR_OPERATIONS: SocDoorOperation[] = [
  define(
    "manage_categories",
    "Full CRUD management for referral categories taxonomy in mas_categories via DatabaseORM.",
    "mcp:write",
    ManageCategoriesInputSchema,
    (input, context) => manageCategories(input, context),
  ),
  define(
    "manage_referrals",
    "Manage developer referral links and track click attribution in mas_referrals via DatabaseORM.",
    "mcp:write",
    ManageReferralsInputSchema,
    (input, context) => manageReferrals(input, context),
  ),
  define(
    "manage_external_ads",
    "Manage external ad placements (EthicalAds, Carbon Ads, AdSense, Direct) and record CPM/CPC revenue monetization.",
    "mcp:write",
    ManageExternalAdsInputSchema,
    (input, context) => manageExternalAds(input, context),
  ),
  define(
    "get_revenue_summary",
    "Compute platform financial analytics across ad networks (CPM/CPC), marketplace direct ads, payment transaction fees, referral payouts, and net profit.",
    "mcp:admin",
    GetRevenueSummaryInputSchema,
    (_input, context) => getRevenueSummary(context),
  ),
  define(
    "manage_tenants",
    "Tenant administration through BizCopilot chat — list, create, detail, settings read/update; membership writes are read-only and refused — via the Tenants page's own routes, with the same store-operator gate, session-scoped identity, and audit as the page path. Every action except list needs a tenant id: ask the user for it when it is missing. Report the outcome with the Tenants page link from the result.",
    "mcp:admin",
    ManageTenantsInputSchema,
    (input, context) => manageTenants(input, context),
  ),
];


/** MCP metadata derived from the registry (v2 scope vocabulary). */
export const SUPRASOC_BIZ_MCP_TOOL_METADATA = SUPRASOC_DOOR_OPERATIONS.map((op) => ({
  name: op.mcpName,
  scope: op.scope,
  executionMode: "sync" as const,
  description: op.description,
}));

/** Declare every soc tool scope once (legacy scope parity). */
export function declareSupraSocToolScopes(): void {
  for (const op of SUPRASOC_DOOR_OPERATIONS) {
    if (!resolveToolScope(op.mcpName)) declareToolScope(op.mcpName, op.permissionScope);
  }
}

export interface SocMcpCaller {
  userLogin: string;
  principalKind: string;
}

/**
 * Register every SupraSoc MCP tool directly from the capability
 * home — the one registration path on the v2 MCP server.
 */
export function registerSupraSocBizMcpTools(
  server: McpServer,
  env: Env,
  caller: SocMcpCaller,
): void {
  declareSupraSocToolScopes();
  for (const op of SUPRASOC_DOOR_OPERATIONS) {
    server.registerTool(
      op.mcpName,
      { description: op.description, inputSchema: op.inputSchema },
      async (args: unknown) => {
        const input = op.inputSchema.parse(args ?? {}) as Record<string, unknown>;
        const { createWorkerAuditFn } = await import(
          "../../../server/routes/workerApiDispatch"
        );
        const output = op.outputSchema.parse(
          await op.handler(input, {
            env,
            sessionId: caller.userLogin,
            actingLogin: () => caller.userLogin,
            audit: createWorkerAuditFn(env, caller.userLogin),
          }),
        );
        return { content: [{ type: "text" as const, text: JSON.stringify(output) }] };
      },
    );
  }
}

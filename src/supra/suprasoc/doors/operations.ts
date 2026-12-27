/**
 * SupraSoc operations — the ONE definition (#7793 BIZ/TENANT
 * slice, #8008 reconformed on current main).
 *
 * Each of the five operations is declared ONCE with defineDoor:
 * schema (one field-level Zod per direction, from the SupraSoc
 * core), permission (SupraSec scope preserved exactly from the
 * legacy tools: write x3, admin x2), named service, execution,
 * audit. Everything else is a derived projection, never a
 * second declaration: SUPRASOC_DOOR_OPERATIONS (uniform fields
 * for the single existing generator + gateway registrar),
 * SUPRASOC_BIZ_MCP_TOOL_METADATA (doorMcpToolMetadata).
 *
 * REST registers through registerGatewayOperations in this
 * capability home, MCP through
 * registerDoors — SupraSec gate, audit-once, OTEL owned once
 * by SupraVia; no hand registerTool, no hand route loop.
 * Copilot reaches mcp_soc_* only as MCP client -> MCP server
 * over MCP protocol, never in-process, no NLQ/direct service
 * call, no command registry.
 *
 * Slug: soc (SupraSoc, BizHub, owns referrals/growth;
 * SupraSub is FinHub billing servicing, no "biz" home).
 * Generated names api_soc_<operation> / mcp_soc_<operation>
 * share the identical remainder.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  defineOperation,
  operationMcpToolMetadata,
  registerApiOperations,
  registerMcpOperations,
  type AnyOperationDeclaration,
  type OperationDefinition,
} from "@supra/via/gateway";
import { readDoorInput } from "../../supravia/core/doorInput";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { V2HonoEnv } from "@supra/sec";
import type { McpScope } from "@supra/sec/authz/mcpPermissionPorts";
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

/**
 * Invocation context the surfaces supply. MCP (registerDoors)
 * carries env + sessionId/actingLogin/audit; REST (gateway
 * registrar) carries env + verified caller and the projection
 * builds the audit sink once. Identity only, never credential.
 */
export interface SupraSocDoorContext {
  env: Env;
  sessionId?: string;
  actingLogin?: () => string | undefined;
  audit?: SocDoorDeps["audit"];
  orm?: SocDoorDeps["orm"];
  scopedModes?: SocDoorDeps["scopedModes"];
  caller?: { userLogin: string; principalKind?: string } | null;
}

const SOURCE = "suprasoc/doors/operations.ts:SUPRASOC_DOOR_OPERATIONS" as const;

async function socDeps(context: SupraSocDoorContext): Promise<SocDoorDeps> {
  const userLogin = context.caller?.userLogin ?? context.sessionId ?? "";
  let audit = context.audit;
  if (!audit) {
    const { createWorkerAuditFn } = await import("../../../server/routes/workerApiDispatch");
    audit = createWorkerAuditFn(context.env, userLogin);
  }
  return {
    env: context.env,
    orm: context.orm,
    scopedModes: context.scopedModes,
    sessionId: userLogin,
    actingLogin: context.actingLogin ?? (() => userLogin || undefined),
    audit,
  };
}

function defineSupraSocOperation(args: {
  operation: string;
  description: string;
  scope: McpScope;
  input: z.ZodTypeAny;
  serviceName: string;
  run: (input: any, deps: SocDoorDeps) => Promise<unknown>;
}): OperationDefinition<unknown, SocOutput, SupraSocDoorContext> {
  return defineOperation({
    capability: "suprasoc",
    slug: "soc",
    operation: args.operation,
    method: "post",
    path: "/api/v2/soc/" + socApiNameFor(args.operation),
    description: args.description,
    schema: { input: { body: args.input }, output: socOutputSchema },
    permission: { scope: args.scope, mode: "session", hitl: "none" },
    service: {
      name: args.serviceName,
      execute: async (input, context) => {
        const parsed = args.input.parse(input ?? {});
        const data = await args.run(parsed, await socDeps(context));
        return socOutputSchema.parse({
          operation: args.operation,
          apiName: socApiNameFor(args.operation),
          mcpName: socMcpNameFor(args.operation),
          data,
        });
      },
    },
    execution: "sync",
    audit: { event: socMcpNameFor(args.operation) },
    source: SOURCE,
  }) as OperationDefinition<unknown, SocOutput, SupraSocDoorContext>;
}

/** The five SupraSoc operations, each defined ONCE (#7793). */
export const SUPRASOC_DOOR_DEFINITIONS: readonly DoorDeclaration<
  unknown,
  SocOutput,
  SupraSocDoorContext
>[] = [
  defineSupraSocOperation({
    operation: "manage_categories",
    description:
      "Full CRUD management for referral categories taxonomy in mas_categories via DatabaseORM.",
    scope: "mcp:write",
    input: ManageCategoriesInputSchema,
    serviceName: "suprasoc.manageCategories",
    run: (input, deps) => manageCategories(input, deps),
  }),
  defineSupraSocOperation({
    operation: "manage_referrals",
    description:
      "Manage developer referral links and track click attribution in mas_referrals via DatabaseORM.",
    scope: "mcp:write",
    input: ManageReferralsInputSchema,
    serviceName: "suprasoc.manageReferrals",
    run: (input, deps) => manageReferrals(input, deps),
  }),
  defineSupraSocOperation({
    operation: "manage_external_ads",
    description:
      "Manage external ad placements (EthicalAds, Carbon Ads, AdSense, Direct) and record CPM/CPC revenue monetization.",
    scope: "mcp:write",
    input: ManageExternalAdsInputSchema,
    serviceName: "suprasoc.manageExternalAds",
    run: (input, deps) => manageExternalAds(input, deps),
  }),
  defineSupraSocOperation({
    operation: "get_revenue_summary",
    description:
      "Compute platform financial analytics across ad networks (CPM/CPC), marketplace direct ads, payment transaction fees, referral payouts, and net profit.",
    scope: "mcp:admin",
    input: GetRevenueSummaryInputSchema,
    serviceName: "suprasoc.getRevenueSummary",
    run: (_input, deps) => getRevenueSummary(deps),
  }),
  defineSupraSocOperation({
    operation: "manage_tenants",
    description:
      "Tenant administration through BizCopilot chat — list, create, detail, settings read/update; membership writes are read-only and refused — via the Tenants page's own routes, with the same store-operator gate, session-scoped identity, and audit as the page path. Every action except list needs a tenant id: ask the user for it when it is missing. Report the outcome with the Tenants page link from the result.",
    scope: "mcp:admin",
    input: ManageTenantsInputSchema,
    serviceName: "suprasoc.manageTenants",
    run: (input, deps) => manageTenants(input, deps),
  }),
];

/**
 * Derived projection for the single existing generator and the
 * gateway registrar — computed from the definitions by the
 * SupraVia definition home, never declared here.
 */
export type SocDoorOperation = OperationDefinition<unknown, SocOutput, SupraSocDoorContext> & {
  permissionScope: string;
  definition: OperationDefinition<unknown, SocOutput, SupraSocDoorContext>;
};

export const SUPRASOC_DOOR_OPERATIONS: readonly SocDoorOperation[] = SUPRASOC_DOOR_DEFINITIONS.map(
  (definition) => ({
    ...definition,
    permissionScope: "scope" in definition.permission ? definition.permission.scope : "mcp:write",
    definition,
  }),
);

/**
 * REST surface registration in the capability home (#8716
 * residency): the API app supplies only its error schema port;
 * route construction, caller refusal, input reading, and error
 * shaping are owned once by the gateway registrar.
 */
export function registerV2SupraSocRoutes(
  app: OpenAPIHono<V2HonoEnv>,
  errorSchema: z.ZodTypeAny,
): void {
  registerApiOperations(app, SUPRASOC_DOOR_DEFINITIONS as readonly AnyOperationDeclaration[], {
    tags: ["SupraSoc"],
    errorSchema,
    readInput: readDoorInput,
  });
}

/** MCP metadata derived from the definitions (v2 scope axis). */
export const SUPRASOC_BIZ_MCP_TOOL_METADATA = operationMcpToolMetadata(
  SUPRASOC_DOOR_DEFINITIONS as readonly AnyOperationDeclaration[],
);

export interface SocMcpCaller {
  userLogin: string;
  principalKind?: string;
}

/**
 * Register every SupraSoc MCP tool through the one framework
 * wrapper (registerDoors): SupraSec gate against static
 * scopes, audit-once, OTEL — owned once by SupraVia.
 */
export function registerSupraSocBizMcpTools(
  server: McpServer,
  env: Env,
  caller: SocMcpCaller,
): void {
  registerMcpOperations(
    server,
    env,
    { userLogin: caller.userLogin, principalKind: caller.principalKind },
    SUPRASOC_DOOR_DEFINITIONS as readonly AnyOperationDeclaration[],
  );
}

export function isSupraSocBizTool(name: string): boolean {
  return SUPRASOC_DOOR_DEFINITIONS.some((op) => op.mcpName === name);
}

/**
 * Direct dispatch for the openaimp catalog/chat path
 * (executeMCPTool): caller -> generated definition -> core.
 * Scope authorization is the caller's gate
 * (authorizeMcpToolCall with the static declaration), exactly
 * as for catalog tools. Returns the envelope data so chat
 * consumers keep the legacy tool result shape.
 */
export async function executeSupraSocBizTool(
  name: string,
  input: unknown,
  context: SupraSocDoorContext,
): Promise<unknown> {
  const op = SUPRASOC_DOOR_DEFINITIONS.find((o) => o.mcpName === name);
  if (!op) return `Error: unknown SupraSoc tool: ${name}`;
  const output = await op.service.execute(input ?? {}, context);
  return output.data;
}

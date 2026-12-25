/**
 * SupraPub door operations registry (#7579 slice 4, owner
 * challenge 2026-12-16): the ONE definition of every SupraPub
 * door operation. Each operation carries one strict field-level
 * Zod input schema and one strict output schema; the REST route
 * + OpenAPI (src/api/v2/routes/suprapubRoutes.ts) and the MCP
 * tool registration + inputSchema (registerSupraPubMcpTools,
 * called by src/mcps/v2/server.ts) are both generated from this
 * registry, and the door catalogue is derived from it — no
 * hand-registered pub_* tools, no hand-listed doors array.
 * Short capability slug standard (owner ruling 2026-12-12):
 * REST `/api/v2/pub/*`, MCP `pub_*`.
 *
 * Adding an operation = one registry entry here; both surfaces
 * and the catalogue follow. Pinned by
 * tests/suprapub_door_registry_7647.test.ts.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { SUPRAPUB_CHANNELS } from "../core/channels";
import {
  SUPRAPUB_EMAIL_DOOR,
  SupraPubEmailChannelSchema,
  supraPubEmailChannel,
  type SupraPubEmailChannelEnv,
} from "./emailDoors";
import {
  SUPRAPUB_SEND_DOOR,
  SupraPubSendInputSchema,
  SupraPubSendOutputSchema,
  supraPubSend,
  type SupraPubDoorCaller,
  type SupraPubSendInput,
} from "./sendDoors";
import {
  SUPRAPUB_SOCIAL_DOOR,
  SupraPubSocialChannelSchema,
  supraPubSocialChannel,
  type SupraPubSocialChannelEnv,
} from "./socialDoors";
import {
  SupraPubDoorError,
  type SupraPubDoorDeps,
} from "./doorError";
import {
  SupraPubSocialApprovalDecideInputSchema,
  SupraPubSocialApprovalDecideOutputSchema,
  SupraPubSocialApprovalsOutputSchema,
  SupraPubSocialBriefReadOutputSchema,
  SupraPubSocialBriefWriteInputSchema,
  SupraPubSocialBriefWriteOutputSchema,
  SupraPubSocialDateInputSchema,
  SupraPubSocialPostsOutputSchema,
  SupraPubSocialTokenHealthOutputSchema,
  supraPubSocialApprovalDecide,
  supraPubSocialApprovals,
  supraPubSocialBriefRead,
  supraPubSocialBriefWrite,
  supraPubSocialPosts,
  supraPubSocialTokenHealth,
} from "./socialOps";
import {
  SupraPubSlackTransactionSnapInputSchema,
  SupraPubSlackTransactionSnapOutputSchema,
  supraPubSlackTransactionSnap,
} from "./slackOps";
import {
  SupraPubManagedWebhookInputSchema,
  SupraPubManagedWebhookOutputSchema,
  SupraPubScheduleWebhookInputSchema,
  SupraPubScheduleWebhookOutputSchema,
  supraPubManagedWebhookIngress,
  supraPubScheduleWebhookFollowup,
} from "./webhookOps";

/** Strict empty input: descriptor operations take no arguments. */
export const SupraPubEmptyInputSchema = z.object({}).strict();

/**
 * One catalogue operation (#7889 slice D): the registry entry
 * projected for schema-driven UI. `inputSchema` is the JSON
 * Schema derived server-side from the operation's registry Zod
 * input schema (`z.toJSONSchema`) — the same one schema that
 * generates REST + MCP + OpenAPI also generates the panel form,
 * so the UI cannot drift from the doors and a new operation is
 * operable with zero UI code.
 */
export const SupraPubCatalogueOperationSchema = z
  .object({
    name: z.string(),
    description: z.string(),
    method: z.enum(["get", "post"]),
    path: z.string(),
    scope: z.enum(["mcp:read", "mcp:write", "mcp:trade"]),
    inputLocation: z.enum(["body", "query", "none"]),
    ingressPath: z.string().optional(),
    inputSchema: z.record(z.string(), z.unknown()),
  })
  .strict();

export type SupraPubCatalogueOperation = z.infer<
  typeof SupraPubCatalogueOperationSchema
>;

export const SupraPubDoorCatalogueSchema = z
  .object({
    ok: z.literal(true),
    capability: z.literal("SupraPub"),
    channels: z.array(z.enum(["slack", "email", "webhook", "social"])),
    doors: z.array(
      z
        .object({
          name: z.string(),
          surface: z.enum(["api", "mcp", "edge"]),
          path: z.string(),
          description: z.string(),
        })
        .strict(),
    ),
    operations: z.array(SupraPubCatalogueOperationSchema),
  })
  .strict();

export type SupraPubDoorCatalogue = z.infer<
  typeof SupraPubDoorCatalogueSchema
>;

/** One door operation: one schema pair generating REST + MCP. */
export interface SupraPubDoorOperation {
  /** Uniform operation declaration fields (#8394 generator): capability home. */
  capability: "suprapub";
  slug: "pub";
  /** Operation remainder (name without pub_ prefix). */
  operation: string;
  /** Actual API door name. */
  apiName: string;
  /** Actual MCP tool name. */
  mcpName: string;
  source: "suprapub/doors/operations.ts:SUPRAPUB_DOOR_OPERATIONS";
  /** MCP tool name (pub_* short slug). */
  name: string;
  description: string;
  scope: "mcp:read" | "mcp:write" | "mcp:trade";
  method: "get" | "post";
  /** REST path (/api/v2/pub/* short slug). */
  path: string;
  /** Where REST reads the input: JSON body (default) or query. */
  inputLocation?: "body" | "query";
  /**
   * Feature flag gating this operation on every surface
   * (legacy route gate preserved, #7884). Enforced by both
   * generators before the handler runs.
   */
  featureFlag?: string;
  /**
   * External HMAC callback URL that must stay; the thin
   * ingress adapter delegates it to this operation's handler.
   * Catalogue edge entries derive from this field.
   */
  ingressPath?: string;
  inputSchema: z.ZodTypeAny;
  outputSchema: z.ZodTypeAny;
  handler: (
    env: unknown,
    input: unknown,
    caller?: SupraPubDoorCaller | null,
    context?: SupraPubDoorDeps,
  ) => unknown;
}

export const SUPRAPUB_DOOR_OPERATIONS: readonly SupraPubDoorOperation[] = [
  {
    name: "pub_door_catalogue",
    capability: "suprapub",
    slug: "pub",
    operation: "door_catalogue",
    apiName: "pub_door_catalogue",
    mcpName: "pub_door_catalogue",
    source: "suprapub/doors/operations.ts:SUPRAPUB_DOOR_OPERATIONS",
    description:
      "SupraPub delivery door catalogue (channels, API + MCP surfaces).",
    scope: "mcp:read",
    method: "get",
    path: "/api/v2/pub/door",
    inputSchema: SupraPubEmptyInputSchema,
    outputSchema: SupraPubDoorCatalogueSchema,
    handler: () => supraPubDoorCatalogue(),
  },
  {
    name: SUPRAPUB_EMAIL_DOOR.name,
    capability: "suprapub",
    slug: "pub",
    operation: "email_channel",
    apiName: "pub_email_channel",
    mcpName: "pub_email_channel",
    source: "suprapub/doors/operations.ts:SUPRAPUB_DOOR_OPERATIONS",
    description: SUPRAPUB_EMAIL_DOOR.description,
    scope: "mcp:read",
    method: "get",
    path: SUPRAPUB_EMAIL_DOOR.path,
    inputSchema: SupraPubEmptyInputSchema,
    outputSchema: SupraPubEmailChannelSchema,
    handler: (env) =>
      supraPubEmailChannel(env as SupraPubEmailChannelEnv | undefined),
  },
  {
    name: SUPRAPUB_SOCIAL_DOOR.name,
    capability: "suprapub",
    slug: "pub",
    operation: "social_channel",
    apiName: "pub_social_channel",
    mcpName: "pub_social_channel",
    source: "suprapub/doors/operations.ts:SUPRAPUB_DOOR_OPERATIONS",
    description: SUPRAPUB_SOCIAL_DOOR.description,
    scope: "mcp:read",
    method: "get",
    path: SUPRAPUB_SOCIAL_DOOR.path,
    inputSchema: SupraPubEmptyInputSchema,
    outputSchema: SupraPubSocialChannelSchema,
    handler: (env) =>
      supraPubSocialChannel(env as SupraPubSocialChannelEnv | undefined),
  },
  {
    name: SUPRAPUB_SEND_DOOR.name,
    capability: "suprapub",
    slug: "pub",
    operation: "send",
    apiName: "pub_send",
    mcpName: "pub_send",
    source: "suprapub/doors/operations.ts:SUPRAPUB_DOOR_OPERATIONS",
    description: SUPRAPUB_SEND_DOOR.description,
    scope: "mcp:write",
    method: "post",
    path: SUPRAPUB_SEND_DOOR.path,
    inputSchema: SupraPubSendInputSchema,
    outputSchema: SupraPubSendOutputSchema,
    handler: (env, input, caller) =>
      supraPubSend(env, input as SupraPubSendInput, caller),
  },
  {
    name: "pub_social_brief_read",
    capability: "suprapub",
    slug: "pub",
    operation: "social_brief_read",
    apiName: "pub_social_brief_read",
    mcpName: "pub_social_brief_read",
    source: "suprapub/doors/operations.ts:SUPRAPUB_DOOR_OPERATIONS",
    description: "Read the social media brief for a date (default today, America/New_York).",
    scope: "mcp:read",
    method: "get",
    path: "/api/v2/pub/social-briefs",
    inputLocation: "query",
    inputSchema: SupraPubSocialDateInputSchema,
    outputSchema: SupraPubSocialBriefReadOutputSchema,
    handler: (env, input, caller) =>
      supraPubSocialBriefRead(env, input as never, caller),
  },
  {
    name: "pub_social_brief_write",
    capability: "suprapub",
    slug: "pub",
    operation: "social_brief_write",
    apiName: "pub_social_brief_write",
    mcpName: "pub_social_brief_write",
    source: "suprapub/doors/operations.ts:SUPRAPUB_DOOR_OPERATIONS",
    description: "Provision the social media brief for a date (overwrite; never auto-posted).",
    scope: "mcp:write",
    method: "post",
    path: "/api/v2/pub/social-briefs",
    inputSchema: SupraPubSocialBriefWriteInputSchema,
    outputSchema: SupraPubSocialBriefWriteOutputSchema,
    handler: (env, input, caller) =>
      supraPubSocialBriefWrite(env, input as never, caller),
  },
  {
    name: "pub_social_approval_decide",
    capability: "suprapub",
    slug: "pub",
    operation: "social_approval_decide",
    apiName: "pub_social_approval_decide",
    mcpName: "pub_social_approval_decide",
    source: "suprapub/doors/operations.ts:SUPRAPUB_DOOR_OPERATIONS",
    description: "Approve (publish promptly) or reject a pending social draft.",
    scope: "mcp:write",
    method: "post",
    path: "/api/v2/pub/social-approvals",
    inputSchema: SupraPubSocialApprovalDecideInputSchema,
    outputSchema: SupraPubSocialApprovalDecideOutputSchema,
    handler: (env, input, caller) =>
      supraPubSocialApprovalDecide(env, input as never, caller),
  },
  {
    name: "pub_social_approvals",
    capability: "suprapub",
    slug: "pub",
    operation: "social_approvals",
    apiName: "pub_social_approvals",
    mcpName: "pub_social_approvals",
    source: "suprapub/doors/operations.ts:SUPRAPUB_DOOR_OPERATIONS",
    description: "List pending social approvals for a date, with draft text.",
    scope: "mcp:read",
    method: "get",
    path: "/api/v2/pub/social-approvals",
    inputLocation: "query",
    inputSchema: SupraPubSocialDateInputSchema,
    outputSchema: SupraPubSocialApprovalsOutputSchema,
    handler: (env, input, caller) =>
      supraPubSocialApprovals(env, input as never, caller),
  },
  {
    name: "pub_social_posts",
    capability: "suprapub",
    slug: "pub",
    operation: "social_posts",
    apiName: "pub_social_posts",
    mcpName: "pub_social_posts",
    source: "suprapub/doors/operations.ts:SUPRAPUB_DOOR_OPERATIONS",
    description: "List social posts/drafts for a date, including platform URLs.",
    scope: "mcp:read",
    method: "get",
    path: "/api/v2/pub/social-posts",
    inputLocation: "query",
    inputSchema: SupraPubSocialDateInputSchema,
    outputSchema: SupraPubSocialPostsOutputSchema,
    handler: (env, input, caller) =>
      supraPubSocialPosts(env, input as never, caller),
  },
  {
    name: "pub_social_token_health",
    capability: "suprapub",
    slug: "pub",
    operation: "social_token_health",
    apiName: "pub_social_token_health",
    mcpName: "pub_social_token_health",
    source: "suprapub/doors/operations.ts:SUPRAPUB_DOOR_OPERATIONS",
    description: "Social channel token presence/validity status (never a token value).",
    scope: "mcp:read",
    method: "get",
    path: "/api/v2/pub/social-tokens/health",
    inputSchema: SupraPubEmptyInputSchema,
    outputSchema: SupraPubSocialTokenHealthOutputSchema,
    handler: (env, input, caller) =>
      supraPubSocialTokenHealth(env, input as never, caller),
  },
  {
    name: "pub_slack_transaction_snap",
    capability: "suprapub",
    slug: "pub",
    operation: "slack_transaction_snap",
    apiName: "pub_slack_transaction_snap",
    mcpName: "pub_slack_transaction_snap",
    source: "suprapub/doors/operations.ts:SUPRAPUB_DOOR_OPERATIONS",
    description:
      "Dispatch a transaction snap to the configured Slack destination. Accepts no webhook URL; a not-delivered outcome is reported as such.",
    scope: "mcp:write",
    method: "post",
    path: "/api/v2/pub/slack-transaction-snaps",
    inputSchema: SupraPubSlackTransactionSnapInputSchema,
    outputSchema: SupraPubSlackTransactionSnapOutputSchema,
    handler: (env, input, caller) =>
      supraPubSlackTransactionSnap(env, input as never, caller),
  },
  {
    name: "pub_managed_webhook_ingress",
    capability: "suprapub",
    slug: "pub",
    operation: "managed_webhook_ingress",
    apiName: "pub_managed_webhook_ingress",
    mcpName: "pub_managed_webhook_ingress",
    source: "suprapub/doors/operations.ts:SUPRAPUB_DOOR_OPERATIONS",
    description:
      "Managed webhook ingress (HMAC credential, SupraVia core). External callback /api/webhooks/:endpointId delegates here.",
    scope: "mcp:write",
    method: "post",
    path: "/api/v2/pub/webhooks/managed",
    ingressPath: "/api/webhooks/:endpointId",
    inputSchema: SupraPubManagedWebhookInputSchema,
    outputSchema: SupraPubManagedWebhookOutputSchema,
    handler: (env, input, caller, context) =>
      supraPubManagedWebhookIngress(env, input as never, caller, context),
  },
  {
    name: "pub_schedule_webhook_followup",
    capability: "suprapub",
    slug: "pub",
    operation: "schedule_webhook_followup",
    apiName: "pub_schedule_webhook_followup",
    mcpName: "pub_schedule_webhook_followup",
    source: "suprapub/doors/operations.ts:SUPRAPUB_DOOR_OPERATIONS",
    description:
      "Schedule webhook followup ingress (HMAC credential). External callback /api/schedules/webhook/followup delegates here.",
    scope: "mcp:write",
    method: "post",
    path: "/api/v2/pub/webhooks/schedule-followup",
    featureFlag: "schedules",
    ingressPath: "/api/schedules/webhook/followup",
    inputSchema: SupraPubScheduleWebhookInputSchema,
    outputSchema: SupraPubScheduleWebhookOutputSchema,
    handler: (env, input, caller, context) =>
      supraPubScheduleWebhookFollowup(env, input as never, caller, context),
  },
];

/**
 * The one JSON Schema derivation (#7889): registry Zod input
 * schema → JSON Schema for the catalogue/UI. `$schema` is
 * dropped (dialect noise for a form renderer; the commercial
 * schema precedent in src/api/commercialSchemas.ts). No second
 * derivation anywhere — OpenAPI, MCP, and the panel form all
 * trace back to the same Zod schema.
 */
export function supraPubOperationInputJsonSchema(
  op: SupraPubDoorOperation,
): Record<string, unknown> {
  const { $schema: _dialect, ...jsonSchema } = z.toJSONSchema(
    op.inputSchema,
  ) as Record<string, unknown>;
  return jsonSchema;
}

/** Catalogue derived from the registry — never hand-listed. */
export function supraPubDoorCatalogue(): SupraPubDoorCatalogue {
  return SupraPubDoorCatalogueSchema.parse({
    ok: true,
    capability: "SupraPub",
    channels: [...SUPRAPUB_CHANNELS],
    operations: SUPRAPUB_DOOR_OPERATIONS.map((op) => ({
      name: op.name,
      description: op.description,
      method: op.method,
      path: op.path,
      scope: op.scope,
      inputLocation:
        op.method === "post"
          ? ("body" as const)
          : op.inputLocation === "query"
            ? ("query" as const)
            : ("none" as const),
      ...(op.ingressPath ? { ingressPath: op.ingressPath } : {}),
      inputSchema: supraPubOperationInputJsonSchema(op),
    })),
    doors: [
      ...SUPRAPUB_DOOR_OPERATIONS.flatMap((op) => [
        {
          name: op.name,
          surface: "api" as const,
          path: op.path,
          description: op.description,
        },
        {
          name: op.name,
          surface: "mcp" as const,
          path: "/mcp/v2",
          description: op.description,
        },
      ]),
      ...SUPRAPUB_DOOR_OPERATIONS.filter((op) => op.ingressPath).map(
        (op) => ({
          name: op.name,
          surface: "edge" as const,
          path: op.ingressPath as string,
          description: op.description,
        }),
      ),
    ],
  });
}

/** MCP tool metadata derived from the registry. */
export const SUPRAPUB_MCP_TOOL_METADATA = SUPRAPUB_DOOR_OPERATIONS.map(
  (op) => ({
    name: op.name,
    scope: op.scope,
    executionMode: "sync" as const,
    description: op.description,
  }),
);

/**
 * SupraReg operation registrations (#7889, CPO coordination
 * 2026-12-18): every SupraPub operation registered mechanically
 * from the one registry — name, REST door, MCP tool, scope, and
 * the generated surface that renders it. The consumption
 * contract is register operation/surface in SupraReg, then the
 * SupraExp generated section renders it; no second generator.
 * Capability entry: SUPRAPUB_REGISTRY_ENTRY
 * (src/supra/supravia/doorCatalogue.ts).
 */
export const SUPRAPUB_GENERATED_SURFACE = {
  id: "platform-admin:suprapub",
  kind: "generated",
  renderer: "@supra/exp GeneratedFormSection",
} as const;

export const SUPRAPUB_OPERATION_REGISTRATIONS = SUPRAPUB_DOOR_OPERATIONS.map(
  (op) => ({
    name: op.name,
    capability: "suprapub",
    alias: "@supra/pub",
    method: op.method,
    path: op.path,
    mcpTool: op.name,
    scope: op.scope,
    surface: SUPRAPUB_GENERATED_SURFACE.id,
  }),
);

/**
 * Gateway-ready generated definitions (#8523/#8524 CFO stack,
 * #8531 SupraVia Hono gateway plan): derived projection of the
 * one registry — never a second declaration. Each definition
 * carries operation + schema + permission + service, the exact
 * inputs the one Hono middleware gateway consumes to generate
 * API+MCP (validation/user/tenant/broker/limits/rate/audit/
 * error once in middleware; SupraSec owns permission verdict,
 * SupraAud audit). Until the gateway lands (CFO/CTO, SupraTik
 * first proving slice) the existing Hono OpenAPI routes +
 * registerSupraPubMcpTools generate both surfaces from these
 * same definitions. No new hand-built doors; Copilot reaches
 * pub_* only as MCP client -> MCP server over MCP protocol,
 * never in-process, no NLQ/direct service call.
 * operationId is immutable; api_/mcp_ share the exact remainder.
 */
export const SUPRAPUB_GENERATED_DEFINITIONS = SUPRAPUB_DOOR_OPERATIONS.map(
  (op) => ({
    operationId: op.name,
    capability: op.capability,
    slug: op.slug,
    operation: op.operation,
    apiName: `api_${op.slug}_${op.operation}`,
    mcpName: `mcp_${op.slug}_${op.operation}`,
    method: op.method,
    path: op.path,
    description: op.description,
    schema: { input: op.inputSchema, output: op.outputSchema },
    permission: op.scope,
    service: op.handler,
    source: op.source,
  }),
);

/**
 * Register every SupraPub MCP tool from the registry — the one
 * registration path (src/mcps/v2/server.ts hand-registers no
 * pub_* tool). Input is validated by the operation's own strict
 * schema before the handler runs; output is parsed by its
 * output schema so REST and MCP cannot drift.
 */
/**
 * Feature gate shared by both generators: a disabled feature
 * refuses before the handler runs (legacy route gate, #7884).
 * Lazy import keeps the doors barrel light.
 */
export async function supraPubFeatureEnabled(
  env: unknown,
  op: SupraPubDoorOperation,
  caller?: SupraPubDoorCaller | null,
): Promise<boolean> {
  if (!op.featureFlag) return true;
  const { isFeatureEnabled } = await import(
    "../../../config/featureFlags"
  );
  return isFeatureEnabled(env as never, op.featureFlag, {
    userLogin: caller?.userLogin,
  });
}

export function registerSupraPubMcpTools(
  server: McpServer,
  env: unknown,
  caller?: SupraPubDoorCaller | null,
): void {
  for (const op of SUPRAPUB_DOOR_OPERATIONS) {
    server.registerTool(
      op.name,
      { description: op.description, inputSchema: op.inputSchema },
      async (args: unknown) => {
        try {
          if (!(await supraPubFeatureEnabled(env, op, caller))) {
            throw new SupraPubDoorError(
              404,
              "FEATURE_DISABLED",
              `Feature '${op.featureFlag}' is disabled.`,
            );
          }
          const input = op.inputSchema.parse(args ?? {});
          const output = op.outputSchema.parse(
            await op.handler(env, input, caller),
          );
          return {
            content: [
              { type: "text" as const, text: JSON.stringify(output) },
            ],
          };
        } catch (err) {
          if (err instanceof SupraPubDoorError) {
            return {
              isError: true,
              content: [
                {
                  type: "text" as const,
                  text: JSON.stringify({
                    ok: false,
                    code: err.code,
                    error: err.message,
                    status: err.status,
                  }),
                },
              ],
            };
          }
          throw err;
        }
      },
    );
  }
}

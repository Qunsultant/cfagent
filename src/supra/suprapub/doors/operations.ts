/**
 * SupraPub operations — the ONE definition (#8741; CFO
 * #8523/#8524 gateway plan, CFO #8695/#8696 capability
 * definition standard, CTO #8578 one operation definition).
 * Each operation is declared ONCE with defineDoor: schema
 * (input body/query + output, one strict field-level Zod per
 * direction), permission (SupraSec scope + HITL from the one
 * access declaration in ../core/operationAccess.ts, which SupraSec
 * static scopes also derive from), named service, execution,
 * audit. The definition is frozen; retired spellings
 * (scope/inputSchema/outputSchema/handler) are refused at load
 * by defineDoor itself.
 *
 * Everything else is a derived projection of the definitions,
 * never a second declaration: SUPRAPUB_DOOR_OPERATIONS (REST
 * route/OpenAPI + catalogue + SupraReg uniform fields),
 * SUPRAPUB_MCP_TOOL_METADATA, SUPRAPUB_OPERATION_REGISTRATIONS,
 * the door catalogue. MCP registration goes through
 * registerDoors — SupraSec gate, audit-once, OTEL span owned
 * once by SupraVia; no hand server.registerTool here. Copilot
 * reaches pub_* only as MCP client -> MCP server over MCP
 * protocol, never in-process, no NLQ/direct service call.
 * Names are grandfathered pub_* recorded once in the
 * definition (renaming a live tool is a separate slice);
 * REST /api/v2/pub/* short slug unchanged.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  defineDoor,
  DoorDeclarationError,
  doorMcpToolMetadata,
  registerDoors,
  type AnyDoorDeclaration,
  type DoorDeclaration,
} from "@supra/via/doors";
import { SUPRAPUB_CHANNELS } from "../core/channels";
import {
  SUPRAPUB_OPERATION_ACCESS,
  supraPubMcpToolName,
} from "../core/operationAccess";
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
import { SupraPubDoorError, type SupraPubDoorDeps } from "./doorError";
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

export type SupraPubDoorCatalogue = z.infer<typeof SupraPubDoorCatalogueSchema>;

/**
 * Invocation context the surfaces supply. REST/projection calls
 * carry env + verified caller + ingress deps; registerDoors
 * (MCP) carries env + actingLogin/audit. The service entry
 * normalizes once here — identity only, never a credential.
 */
export interface SupraPubDoorContext {
  env?: unknown;
  caller?: SupraPubDoorCaller | null;
  deps?: SupraPubDoorDeps;
  actingLogin?: () => string;
}

type SupraPubService = (
  env: unknown,
  input: never,
  caller?: SupraPubDoorCaller | null,
  deps?: SupraPubDoorDeps,
) => unknown;

/** Transport residue not yet in the definition shape (#8578):
 * feature gate + external HMAC ingress path, keyed by operation. */
const SUPRAPUB_OPERATION_TRANSPORT: Readonly<
  Record<string, { featureFlag?: string; ingressPath?: string }>
> = {
  managed_webhook_ingress: { ingressPath: "/api/webhooks/:endpointId" },
  schedule_webhook_followup: {
    featureFlag: "schedules",
    ingressPath: "/api/schedules/webhook/followup",
  },
};

const SOURCE = "suprapub/doors/operations.ts:SUPRAPUB_DOOR_OPERATIONS" as const;

function defineSupraPubOperation(args: {
  operation: string;
  description: string;
  method: "get" | "post";
  path: string;
  inputLocation?: "body" | "query";
  input: z.ZodTypeAny;
  output: z.ZodTypeAny;
  serviceName: string;
  service: SupraPubService;
}): DoorDeclaration<unknown, unknown, SupraPubDoorContext> {
  const access = SUPRAPUB_OPERATION_ACCESS[args.operation];
  if (!access) {
    throw new DoorDeclarationError(
      `suprapub operation ${args.operation}: no access declaration in operationAccess.ts`,
    );
  }
  const transport = SUPRAPUB_OPERATION_TRANSPORT[args.operation];
  return defineDoor<unknown, unknown, SupraPubDoorContext>({
    capability: "suprapub",
    slug: "pub",
    operation: args.operation,
    apiName: supraPubMcpToolName(args.operation),
    mcpName: supraPubMcpToolName(args.operation),
    method: args.method,
    path: args.path,
    description: args.description,
    schema: {
      input:
        args.inputLocation === "query"
          ? { query: args.input }
          : args.method === "post"
            ? { body: args.input }
            : {},
      output: args.output,
    },
    permission: { scope: access.scope, mode: "session", hitl: access.hitl },
    service: {
      name: args.serviceName,
      execute: async (input, context) => {
        const caller =
          context.caller ??
          (context.actingLogin
            ? { userLogin: context.actingLogin(), principalKind: "session" }
            : null);
        if (
          transport?.featureFlag &&
          !(await supraPubFeatureEnabled(
            context.env,
            { featureFlag: transport.featureFlag },
            caller,
          ))
        ) {
          throw new SupraPubDoorError(
            404,
            "FEATURE_DISABLED",
            `Feature '${transport.featureFlag}' is disabled.`,
          );
        }
        const parsed = args.input.parse(input ?? {});
        return args.output.parse(
          await args.service(
            context.env,
            parsed as never,
            caller,
            context.deps,
          ),
        );
      },
    },
    execution: "sync",
    audit: { event: supraPubMcpToolName(args.operation) },
    source: SOURCE,
  });
}

/** The 13 SupraPub operations, each defined ONCE (#8741). */
export const SUPRAPUB_DOOR_DEFINITIONS: readonly DoorDeclaration<
  unknown,
  unknown,
  SupraPubDoorContext
>[] = [
  defineSupraPubOperation({
    operation: "door_catalogue",
    description:
      "SupraPub delivery door catalogue (channels, API + MCP surfaces).",
    method: "get",
    path: "/api/v2/pub/door",
    input: SupraPubEmptyInputSchema,
    output: SupraPubDoorCatalogueSchema,
    serviceName: "suprapub.doorCatalogue",
    service: () => supraPubDoorCatalogue(),
  }),
  defineSupraPubOperation({
    operation: "email_channel",
    description: SUPRAPUB_EMAIL_DOOR.description,
    method: "get",
    path: SUPRAPUB_EMAIL_DOOR.path,
    input: SupraPubEmptyInputSchema,
    output: SupraPubEmailChannelSchema,
    serviceName: "suprapub.emailChannel",
    service: (env) =>
      supraPubEmailChannel(env as SupraPubEmailChannelEnv | undefined),
  }),
  defineSupraPubOperation({
    operation: "social_channel",
    description: SUPRAPUB_SOCIAL_DOOR.description,
    method: "get",
    path: SUPRAPUB_SOCIAL_DOOR.path,
    input: SupraPubEmptyInputSchema,
    output: SupraPubSocialChannelSchema,
    serviceName: "suprapub.socialChannel",
    service: (env) =>
      supraPubSocialChannel(env as SupraPubSocialChannelEnv | undefined),
  }),
  defineSupraPubOperation({
    operation: "send",
    description: SUPRAPUB_SEND_DOOR.description,
    method: "post",
    path: SUPRAPUB_SEND_DOOR.path,
    input: SupraPubSendInputSchema,
    output: SupraPubSendOutputSchema,
    serviceName: "suprapub.send",
    service: (env, input, caller) =>
      supraPubSend(env, input as SupraPubSendInput, caller),
  }),
  defineSupraPubOperation({
    operation: "social_brief_read",
    description:
      "Read the social media brief for a date (default today, America/New_York).",
    method: "get",
    path: "/api/v2/pub/social-briefs",
    inputLocation: "query",
    input: SupraPubSocialDateInputSchema,
    output: SupraPubSocialBriefReadOutputSchema,
    serviceName: "suprapub.socialBriefRead",
    service: (env, input, caller) =>
      supraPubSocialBriefRead(env, input, caller),
  }),
  defineSupraPubOperation({
    operation: "social_brief_write",
    description:
      "Provision the social media brief for a date (overwrite; never auto-posted).",
    method: "post",
    path: "/api/v2/pub/social-briefs",
    input: SupraPubSocialBriefWriteInputSchema,
    output: SupraPubSocialBriefWriteOutputSchema,
    serviceName: "suprapub.socialBriefWrite",
    service: (env, input, caller) =>
      supraPubSocialBriefWrite(env, input, caller),
  }),
  defineSupraPubOperation({
    operation: "social_approval_decide",
    description: "Approve (publish promptly) or reject a pending social draft.",
    method: "post",
    path: "/api/v2/pub/social-approvals",
    input: SupraPubSocialApprovalDecideInputSchema,
    output: SupraPubSocialApprovalDecideOutputSchema,
    serviceName: "suprapub.socialApprovalDecide",
    service: (env, input, caller) =>
      supraPubSocialApprovalDecide(env, input, caller),
  }),
  defineSupraPubOperation({
    operation: "social_approvals",
    description: "List pending social approvals for a date, with draft text.",
    method: "get",
    path: "/api/v2/pub/social-approvals",
    inputLocation: "query",
    input: SupraPubSocialDateInputSchema,
    output: SupraPubSocialApprovalsOutputSchema,
    serviceName: "suprapub.socialApprovals",
    service: (env, input, caller) =>
      supraPubSocialApprovals(env, input, caller),
  }),
  defineSupraPubOperation({
    operation: "social_posts",
    description:
      "List social posts/drafts for a date, including platform URLs.",
    method: "get",
    path: "/api/v2/pub/social-posts",
    inputLocation: "query",
    input: SupraPubSocialDateInputSchema,
    output: SupraPubSocialPostsOutputSchema,
    serviceName: "suprapub.socialPosts",
    service: (env, input, caller) => supraPubSocialPosts(env, input, caller),
  }),
  defineSupraPubOperation({
    operation: "social_token_health",
    description:
      "Social channel token presence/validity status (never a token value).",
    method: "get",
    path: "/api/v2/pub/social-tokens/health",
    input: SupraPubEmptyInputSchema,
    output: SupraPubSocialTokenHealthOutputSchema,
    serviceName: "suprapub.socialTokenHealth",
    service: (env, input, caller) =>
      supraPubSocialTokenHealth(env, input, caller),
  }),
  defineSupraPubOperation({
    operation: "slack_transaction_snap",
    description:
      "Dispatch a transaction snap to the configured Slack destination. Accepts no webhook URL; a not-delivered outcome is reported as such.",
    method: "post",
    path: "/api/v2/pub/slack-transaction-snaps",
    input: SupraPubSlackTransactionSnapInputSchema,
    output: SupraPubSlackTransactionSnapOutputSchema,
    serviceName: "suprapub.slackTransactionSnap",
    service: (env, input, caller) =>
      supraPubSlackTransactionSnap(env, input, caller),
  }),
  defineSupraPubOperation({
    operation: "managed_webhook_ingress",
    description:
      "Managed webhook ingress (HMAC credential, SupraVia core). External callback /api/webhooks/:endpointId delegates here.",
    method: "post",
    path: "/api/v2/pub/webhooks/managed",
    input: SupraPubManagedWebhookInputSchema,
    output: SupraPubManagedWebhookOutputSchema,
    serviceName: "suprapub.managedWebhookIngress",
    service: (env, input, caller, deps) =>
      supraPubManagedWebhookIngress(env, input, caller, deps),
  }),
  defineSupraPubOperation({
    operation: "schedule_webhook_followup",
    description:
      "Schedule webhook followup ingress (HMAC credential). External callback /api/schedules/webhook/followup delegates here.",
    method: "post",
    path: "/api/v2/pub/webhooks/schedule-followup",
    input: SupraPubScheduleWebhookInputSchema,
    output: SupraPubScheduleWebhookOutputSchema,
    serviceName: "suprapub.scheduleWebhookFollowup",
    service: (env, input, caller, deps) =>
      supraPubScheduleWebhookFollowup(env, input, caller, deps),
  }),
];

/**
 * Derived projection for existing REST/catalogue/SupraReg
 * consumers — computed from the definitions, never declared.
 * `scope` is the permission scope; `handler` adapts the named
 * service entry to the projection call shape.
 */
export interface SupraPubDoorOperation {
  capability: "suprapub";
  slug: "pub";
  operation: string;
  apiName: string;
  mcpName: string;
  source: typeof SOURCE;
  name: string;
  description: string;
  scope: "mcp:read" | "mcp:write" | "mcp:trade";
  method: "get" | "post";
  path: string;
  inputLocation?: "body" | "query";
  featureFlag?: string;
  ingressPath?: string;
  inputSchema: z.ZodTypeAny;
  outputSchema: z.ZodTypeAny;
  handler: (
    env: unknown,
    input: unknown,
    caller?: SupraPubDoorCaller | null,
    deps?: SupraPubDoorDeps,
  ) => Promise<unknown>;
  definition: DoorDeclaration<unknown, unknown, SupraPubDoorContext>;
}

export const SUPRAPUB_DOOR_OPERATIONS: readonly SupraPubDoorOperation[] =
  SUPRAPUB_DOOR_DEFINITIONS.map((definition) => {
    const transport = SUPRAPUB_OPERATION_TRANSPORT[definition.operation];
    const inputLocation = definition.schema.input.query
      ? ("query" as const)
      : definition.method === "post"
        ? ("body" as const)
        : undefined;
    return {
      capability: "suprapub" as const,
      slug: "pub" as const,
      operation: definition.operation,
      apiName: definition.apiName,
      mcpName: definition.mcpName,
      source: SOURCE,
      name: definition.mcpName,
      description: definition.description,
      scope: SUPRAPUB_OPERATION_ACCESS[definition.operation].scope,
      method: definition.method as "get" | "post",
      path: definition.path,
      ...(inputLocation ? { inputLocation } : {}),
      ...(transport?.featureFlag ? { featureFlag: transport.featureFlag } : {}),
      ...(transport?.ingressPath ? { ingressPath: transport.ingressPath } : {}),
      inputSchema: definition.inputSchema,
      outputSchema: definition.outputSchema as z.ZodTypeAny,
      handler: (env, input, caller, deps) =>
        definition.service.execute(input, { env, caller, deps }),
      definition,
    };
  });

/**
 * The one JSON Schema derivation (#7889): definition Zod input
 * schema -> JSON Schema for the catalogue/UI. `$schema` is
 * dropped (dialect noise for a form renderer). No second
 * derivation anywhere — OpenAPI, MCP, and the panel form all
 * trace back to the same Zod schema in the definition.
 */
export function supraPubOperationInputJsonSchema(
  op: SupraPubDoorOperation,
): Record<string, unknown> {
  const { $schema: _dialect, ...jsonSchema } = z.toJSONSchema(
    op.inputSchema,
  ) as Record<string, unknown>;
  return jsonSchema;
}

/** Catalogue derived from the definitions — never hand-listed. */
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
      ...SUPRAPUB_DOOR_OPERATIONS.filter((op) => op.ingressPath).map((op) => ({
        name: op.name,
        surface: "edge" as const,
        path: op.ingressPath as string,
        description: op.description,
      })),
    ],
  });
}

/** MCP tool metadata derived from the definitions. */
export const SUPRAPUB_MCP_TOOL_METADATA = doorMcpToolMetadata(
  SUPRAPUB_DOOR_DEFINITIONS as readonly AnyDoorDeclaration[],
).map((meta, i) => ({
  ...meta,
  scope: SUPRAPUB_DOOR_OPERATIONS[i].scope,
}));

/**
 * SupraReg operation registrations: derived mechanically from
 * the definitions — name, REST door, MCP tool, scope, and the
 * generated surface that renders it. No second generator.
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
 * The gateway definitions ARE the one definitions (#8741) —
 * not a projection with invented api_/mcp_ names. The one Hono
 * middleware gateway / registerDoors consume schema +
 * permission + service exactly as declared.
 */
export const SUPRAPUB_GENERATED_DEFINITIONS = SUPRAPUB_DOOR_DEFINITIONS;

/**
 * Feature gate shared by both surfaces: a disabled feature
 * refuses before the service runs (legacy route gate, #7884).
 * Lazy import keeps the doors barrel light.
 */
export async function supraPubFeatureEnabled(
  env: unknown,
  op: { featureFlag?: string },
  caller?: SupraPubDoorCaller | null,
): Promise<boolean> {
  if (!op.featureFlag) return true;
  const { isFeatureEnabled } = await import("../../../config/featureFlags");
  return isFeatureEnabled(env as never, op.featureFlag, {
    userLogin: caller?.userLogin,
  });
}

/**
 * Register every SupraPub MCP tool through the one framework
 * wrapper (registerDoors): SupraSec gate against the derived
 * static scopes, audit-once, OTEL span — owned once by
 * SupraVia, never hand-rolled here.
 */
export function registerSupraPubMcpTools(
  server: McpServer,
  env: unknown,
  caller?: SupraPubDoorCaller | null,
): void {
  registerDoors(
    server,
    env as never,
    {
      userLogin: caller?.userLogin ?? "",
      principalKind: caller?.principalKind,
    },
    SUPRAPUB_DOOR_DEFINITIONS as readonly AnyDoorDeclaration[],
  );
}

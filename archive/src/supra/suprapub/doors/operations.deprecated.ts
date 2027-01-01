// @deprecated superseded-by: src/supra/suprakit/generators/operations/generate-operations.mjs (superseded delta from #8072 preserved path-mirrored zero-live, #7793)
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

/** Strict empty input: descriptor operations take no arguments. */
export const SupraPubEmptyInputSchema = z.object({}).strict();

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
  })
  .strict();

export type SupraPubDoorCatalogue = z.infer<
  typeof SupraPubDoorCatalogueSchema
>;

/** One door operation: one schema pair generating REST + MCP. */
export interface SupraPubDoorOperation {
  capability: "suprapub";
  slug: "pub";
  /** Operation remainder; surface names are pub_<operation>. */
  operation: string;
  /** MCP tool name (pub_* short slug). */
  name: string;
  apiName: string;
  mcpName: string;
  description: string;
  scope: "read" | "write";
  source: string;
  method: "get" | "post";
  /** REST path (/api/v2/pub/* short slug). */
  path: string;
  inputSchema: z.ZodTypeAny;
  outputSchema: z.ZodTypeAny;
  handler: (
    env: unknown,
    input: unknown,
    caller?: SupraPubDoorCaller | null,
  ) => unknown;
}

/** Edge (webhook ingress) doors: catalogue-listed, not REST/MCP ops. */
const SUPRAPUB_EDGE_DOORS = [
  {
    name: "managed_webhook_ingress",
    surface: "edge" as const,
    path: "/api/webhooks/:endpointId",
    description: "Managed webhook ingress door (HMAC credential, SupraVia core).",
  },
  {
    name: "schedule_webhook_followup",
    surface: "edge" as const,
    path: "/api/schedules/webhook/followup",
    description: "Schedule webhook followup ingress door (HMAC credential).",
  },
] as const;

type SupraPubDoorOperationInput = Omit<
  SupraPubDoorOperation,
  "capability" | "slug" | "operation" | "apiName" | "mcpName" | "source"
>;

const SUPRAPUB_DOOR_OPERATION_INPUTS: readonly SupraPubDoorOperationInput[] = [
  {
    name: "pub_door_catalogue",
    description:
      "SupraPub delivery door catalogue (channels, API + MCP surfaces).",
    scope: "read",
    method: "get",
    path: "/api/v2/pub/door",
    inputSchema: SupraPubEmptyInputSchema,
    outputSchema: SupraPubDoorCatalogueSchema,
    handler: () => supraPubDoorCatalogue(),
  },
  {
    name: SUPRAPUB_EMAIL_DOOR.name,
    description: SUPRAPUB_EMAIL_DOOR.description,
    scope: "read",
    method: "get",
    path: SUPRAPUB_EMAIL_DOOR.path,
    inputSchema: SupraPubEmptyInputSchema,
    outputSchema: SupraPubEmailChannelSchema,
    handler: (env) =>
      supraPubEmailChannel(env as SupraPubEmailChannelEnv | undefined),
  },
  {
    name: SUPRAPUB_SOCIAL_DOOR.name,
    description: SUPRAPUB_SOCIAL_DOOR.description,
    scope: "read",
    method: "get",
    path: SUPRAPUB_SOCIAL_DOOR.path,
    inputSchema: SupraPubEmptyInputSchema,
    outputSchema: SupraPubSocialChannelSchema,
    handler: (env) =>
      supraPubSocialChannel(env as SupraPubSocialChannelEnv | undefined),
  },
  {
    name: SUPRAPUB_SEND_DOOR.name,
    description: SUPRAPUB_SEND_DOOR.description,
    scope: "write",
    method: "post",
    path: SUPRAPUB_SEND_DOOR.path,
    inputSchema: SupraPubSendInputSchema,
    outputSchema: SupraPubSendOutputSchema,
    handler: (env, input, caller) =>
      supraPubSend(env, input as SupraPubSendInput, caller),
  },
];

/**
 * The one definitions, uniform fields derived in-home at
 * construction (#7793): scripts/generate-operations.mjs reads
 * SUPRAPUB_DOOR_OPERATIONS directly — no catalogue file, no
 * declaration aggregation, no adapter.
 */
export const SUPRAPUB_DOOR_OPERATIONS: readonly SupraPubDoorOperation[] =
  SUPRAPUB_DOOR_OPERATION_INPUTS.map((op) => ({
    ...op,
    capability: "suprapub" as const,
    slug: "pub" as const,
    operation: op.name.replace(/^pub_/, ""),
    apiName: op.name,
    mcpName: op.name,
    source: "suprapub/doors/operations.ts:SUPRAPUB_DOOR_OPERATIONS",
  }));

/** Door list derived from the registry — never hand-listed. */
export function supraPubDoorCatalogue(): SupraPubDoorCatalogue {
  return SupraPubDoorCatalogueSchema.parse({
    ok: true,
    capability: "SupraPub",
    channels: [...SUPRAPUB_CHANNELS],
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
      ...SUPRAPUB_EDGE_DOORS,
    ],
  });
}

/** MCP tool metadata derived from the registry. */
export const SUPRAPUB_MCP_TOOL_METADATA = SUPRAPUB_DOOR_OPERATIONS.map(
  (op) => ({
    name: op.name,
    scope: (op.scope === "write" ? "mcp:write" : "mcp:read") as
      | "mcp:read"
      | "mcp:write",
    executionMode: "sync" as const,
    description: op.description,
  }),
);

/**
 * Register every SupraPub MCP tool from the registry — the one
 * registration path (src/mcps/v2/server.ts hand-registers no
 * pub_* tool). Input is validated by the operation's own strict
 * schema before the handler runs; output is parsed by its
 * output schema so REST and MCP cannot drift.
 */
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
        const input = op.inputSchema.parse(args ?? {});
        const output = op.outputSchema.parse(
          await op.handler(env, input, caller),
        );
        return {
          content: [{ type: "text" as const, text: JSON.stringify(output) }],
        };
      },
    );
  }
}


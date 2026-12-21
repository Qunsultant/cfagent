/**
 * Issue #7466 (BizCopilot out of Orchestrator, parent #7456) — SupraSoc
 * capability-service MCP doors for account (#4742) and channel (#4743)
 * administration through BizCopilot chat.
 *
 * These tools are NOT platform commands: no McpToolFactory /
 * PlatformCommandRegistry registration (#7793 shrink-only pin — new
 * operations land in their capability service with direct
 * server.registerTool doors, the SupraPub/SupraTik/SupraRes pattern).
 * One operations registry below generates every surface:
 *  - /mcp/v2: registerSupraSocMcpTools (server.registerTool per op),
 *    metadata spread into V2_MCP_TOOL_METADATA;
 *  - openaimp catalog/chat discovery: MCP_TOOLS in mcps/openaimp/index
 *    derives definitions from this registry and executeMCPTool
 *    dispatches here directly;
 *  - scope mcp:admin (static declaration in SupraSec
 *    mcpPermissionPorts, same as manage_tenants) and synchronous
 *    declaration in config/asyncJobModes.
 *
 * The deterministic account/channel branches in the Orchestrator turn
 * are deleted; the LLM calls these tools instead. Each tool builds the
 * same intent object from validated arguments and calls the same
 * executor, so route calls, the store-operator gate, session-scoped
 * identity, and audit are reused verbatim. No new server capability,
 * no second copilot, no gate/audit/route changes.
 *
 * Identity: the acting login comes ONLY from the call context
 * (actingLogin carrier on the chat/catalog path, verified caller on
 * /mcp/v2). Unset login reaches the executor as "" and the routes
 * answer the 401 outcome — fail closed.
 *
 * The `needs-identifier` outcome is NOT a tool action: the schemas
 * require `userId` / `tenantId` for every action, so the model asks
 * for the identifier instead of denying the capability exists.
 */
import { z } from "zod";
import {
  executeBizCopilotAccountIntent,
  type BizCopilotAccountIntent,
} from "../../../services/bizCopilotAccounts";
import {
  executeBizCopilotChannelIntent,
  type BizCopilotChannelIntent,
} from "../../../services/bizCopilotChannels";
import type { TenantChannelId, TenantChannelStore } from "../../../data/tenantChannelPorts";
import type { TenantDirectory } from "../../../data/tenantDirectoryPorts";
import type { StoreOperators } from "../../../data/storeOperatorsPorts";
import type { AuditStore } from "@supra/sec/audit/iaaaAudit";
import type { McpToolContext } from "../../../patterns/interfaces";
import type { Env } from "../../../types";
import {
  authorizeMcpToolCall,
  createProductionMcpPermissionPort,
} from "@supra/sec/authz/mcpPermissionPorts";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";

export const BIZCOPILOT_ACCOUNT_TOOL_ACTIONS = [
  "lookup",
  "grant-subscription",
  "grant-unlimited-free",
  "revoke-unlimited-free",
  "grant-free-access",
  "revoke-free-access",
  "grant-history",
  "move-current-pricing",
] as const;

export type BizCopilotAccountToolAction =
  (typeof BIZCOPILOT_ACCOUNT_TOOL_ACTIONS)[number];

export const ManageAccountsInputSchema = z.object({
  action: z
    .enum(BIZCOPILOT_ACCOUNT_TOOL_ACTIONS)
    .describe("Account administration operation (the eight BizCopilot account activities)"),
  userId: z
    .string()
    .describe(
      "Account login — required for every action. When it is missing, ask the user for it instead of calling without it.",
    ),
  planRef: z
    .string()
    .optional()
    .describe("Grant-subscription: plan name or id. An unknown or ambiguous name refuses by name."),
  kind: z
    .enum(["lifetime", "limited"])
    .optional()
    .describe("Grant-free-access: lifetime or limited."),
  reason: z
    .string()
    .optional()
    .describe("Grant/move reason, exactly as the operator stated it. Never invent a reason."),
  expiresRaw: z
    .string()
    .optional()
    .describe("Grant expiry date as the operator stated it (e.g. 2027-01-31)."),
}).superRefine((input, ctx) => {
  if (!input.userId.trim()) {
    ctx.addIssue({ code: "custom", path: ["userId"], message: `userId is required for action '${input.action}'` });
  }
  if (input.action === "grant-subscription" && !input.planRef?.trim()) {
    ctx.addIssue({ code: "custom", path: ["planRef"], message: "planRef is required for action 'grant-subscription'" });
  }
  if (input.action === "grant-free-access" && !input.kind) {
    ctx.addIssue({ code: "custom", path: ["kind"], message: "kind is required for action 'grant-free-access'" });
  }
});

type ManageAccountsInput = z.infer<typeof ManageAccountsInputSchema>;

/** Exported for tests — a pure function. */
export function buildAccountIntent(input: ManageAccountsInput): BizCopilotAccountIntent {
  const userId = input.userId.trim();
  switch (input.action) {
    case "lookup":
      return { action: "lookup", userId };
    case "grant-subscription": {
      return { action: "grant-subscription", userId, planRef: (input.planRef ?? "").trim() };
    }
    case "grant-unlimited-free":
      return {
        action: "grant-unlimited-free",
        userId,
        reason: input.reason?.trim() ? input.reason.trim() : null,
        expiresRaw: input.expiresRaw?.trim() ? input.expiresRaw.trim() : null,
      };
    case "revoke-unlimited-free":
      return { action: "revoke-unlimited-free", userId };
    case "grant-free-access": {
      return {
        action: "grant-free-access",
        userId,
        kind: input.kind as "lifetime" | "limited", // schema superRefine requires kind
        reason: input.reason?.trim() ? input.reason.trim() : null,
        expiresRaw: input.expiresRaw?.trim() ? input.expiresRaw.trim() : null,
      };
    }
    case "revoke-free-access":
      return { action: "revoke-free-access", userId };
    case "grant-history":
      return { action: "grant-history", userId };
    case "move-current-pricing":
      return {
        action: "move-current-pricing",
        userId,
        reason: input.reason?.trim() ? input.reason.trim() : null,
      };
  }
}

export class ManageAccountsCommand implements IMcpToolCommand<ManageAccountsInput, string> {
  readonly name = "manage_accounts";
  readonly description =
    "Account administration through BizCopilot chat — lookup, subscription grant, unlimited-free and free-access grant/revoke, grant history, move to current pricing — via the Accounts page's own routes, with the same store-operator gate, session-scoped identity, and audit as the page path. Every action needs the account login: ask the user for it when it is missing. Never invent a grant reason or expiry. Report the outcome with the Accounts page link from the result.";
  readonly zodSchema = ManageAccountsInputSchema as unknown as z.ZodType<ManageAccountsInput>;

  async execute(input: unknown, context: McpToolContext): Promise<string> {
    const parsed = ManageAccountsInputSchema.parse(input ?? {});
    const intent = buildAccountIntent(parsed);
    const userLogin = context.actingLogin?.()?.trim() ?? "";
    try {
      const outcome = await executeBizCopilotAccountIntent(intent, {
        env: context.env,
        userLogin,
        getOrm: () => context.orm,
        audit: (type, payload) => context.audit(type, "orchestrator", payload),
      });
      context.audit("bizcopilot.account_action_executed", "orchestrator", {
        action: intent.action,
        userId: intent.userId,
        via: "mcp_tool",
      });
      return outcome;
    } catch (error) {
      context.audit("bizcopilot.account_action_failed", "orchestrator", {
        action: intent.action,
        userId: intent.userId,
        via: "mcp_tool",
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }
}

export const BIZCOPILOT_CHANNEL_TOOL_ACTIONS = [
  "show",
  "enforcement",
  "enable",
  "disable",
] as const;

export type BizCopilotChannelToolAction =
  (typeof BIZCOPILOT_CHANNEL_TOOL_ACTIONS)[number];

const CHANNEL_IDS = ["email", "slack", "webhook", "copilot", "docs"] as const;

export const ManageChannelsInputSchema = z.object({
  action: z
    .enum(BIZCOPILOT_CHANNEL_TOOL_ACTIONS)
    .describe("Channel administration operation: show, enforcement state, enable, or disable"),
  tenantId: z
    .string()
    .describe(
      "Tenant id — required for every action. When it is missing, ask the user for it instead of calling without it.",
    ),
  channel: z
    .enum(CHANNEL_IDS)
    .optional()
    .describe("Channel id — required for enable/disable, optional for enforcement. 'copilot' is the Copilot card."),
}).superRefine((input, ctx) => {
  if (!input.tenantId.trim()) {
    ctx.addIssue({ code: "custom", path: ["tenantId"], message: `tenantId is required for action '${input.action}'` });
  }
  if ((input.action === "enable" || input.action === "disable") && !input.channel) {
    ctx.addIssue({ code: "custom", path: ["channel"], message: `channel is required for action '${input.action}'` });
  }
});

type ManageChannelsInput = z.infer<typeof ManageChannelsInputSchema>;

/** Test seams forwarded to the executor; production constructs with no args. */
export interface ManageChannelsCommandSeams {
  auditStore?: AuditStore | null;
  channels?: TenantChannelStore | null;
  directory?: TenantDirectory | null;
  operators?: Pick<StoreOperators, "listOperators"> | null;
}

/** Exported for tests — a pure function. */
export function buildChannelIntent(input: ManageChannelsInput): BizCopilotChannelIntent {
  const tenantId = input.tenantId.trim();
  const channel = input.channel as TenantChannelId | undefined;
  switch (input.action) {
    case "show":
      return { action: "show", tenantId };
    case "enforcement":
      return channel
        ? { action: "enforcement", tenantId, channel }
        : { action: "enforcement", tenantId };
    case "enable":
    case "disable":
      // schema superRefine requires channel for enable/disable
      return { action: input.action, tenantId, channel: channel as TenantChannelId };
  }
}

export class ManageChannelsCommand implements IMcpToolCommand<ManageChannelsInput, string> {
  readonly name = "manage_channels";
  readonly description =
    "Tenant channel administration through BizCopilot chat — show channel config, enforcement state, enable/disable a channel (email, slack, webhook, copilot card, docs) — via the Channels page's own routes, with the same store-operator gate, session-scoped identity, and audit as the page path. Every action needs a tenant id: ask the user for it when it is missing. Copilot card and Docs flags are configuration only, no dispatch exists — never imply a message was sent. Report the outcome with the Channels page link from the result.";
  readonly zodSchema = ManageChannelsInputSchema as unknown as z.ZodType<ManageChannelsInput>;

  constructor(private readonly seams: ManageChannelsCommandSeams = {}) {}

  async execute(input: unknown, context: McpToolContext): Promise<string> {
    const parsed = ManageChannelsInputSchema.parse(input ?? {});
    const intent = buildChannelIntent(parsed);
    const userLogin = context.actingLogin?.()?.trim() ?? "";
    try {
      const outcome = await executeBizCopilotChannelIntent(intent, {
        env: context.env,
        userLogin,
        audit: (type, payload) => context.audit(type, "orchestrator", payload),
        auditStore: this.seams.auditStore,
        channels: this.seams.channels,
        directory: this.seams.directory,
        operators: this.seams.operators,
      });
      context.audit("bizcopilot.channel_action_executed", "orchestrator", {
        action: intent.action,
        tenantId: intent.tenantId,
        ...("channel" in intent && intent.channel ? { channel: intent.channel } : {}),
        via: "mcp_tool",
      });
      return outcome;
    } catch (error) {
      context.audit("bizcopilot.channel_action_failed", "orchestrator", {
        action: intent.action,
        tenantId: intent.tenantId,
        ...("channel" in intent && intent.channel ? { channel: intent.channel } : {}),
        via: "mcp_tool",
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }
}

/** One registry entry per SupraSoc BizCopilot MCP operation. */
export interface SupraSocBizCopilotOperation {
  name: "manage_accounts" | "manage_channels";
  description: string;
  scope: "mcp:admin";
  executionMode: "sync";
  inputSchema: z.ZodType;
  execute: (input: unknown, context: McpToolContext) => Promise<string>;
}

export const SUPRASOC_BIZCOPILOT_OPERATIONS: readonly SupraSocBizCopilotOperation[] = [
  {
    name: "manage_accounts",
    description: new ManageAccountsCommand().description,
    scope: "mcp:admin",
    executionMode: "sync",
    inputSchema: ManageAccountsInputSchema as unknown as z.ZodType,
    execute: (input, context) => new ManageAccountsCommand().execute(input, context),
  },
  {
    name: "manage_channels",
    description: new ManageChannelsCommand().description,
    scope: "mcp:admin",
    executionMode: "sync",
    inputSchema: ManageChannelsInputSchema as unknown as z.ZodType,
    execute: (input, context) => new ManageChannelsCommand().execute(input, context),
  },
];

/** Catalogue metadata derived from the operations registry. */
export const SUPRASOC_MCP_TOOL_METADATA = SUPRASOC_BIZCOPILOT_OPERATIONS.map((op) => ({
  name: op.name,
  scope: "mcp:write" as const,
  executionMode: op.executionMode,
  description: op.description,
}));

export function isSupraSocBizCopilotTool(name: string): boolean {
  return SUPRASOC_BIZCOPILOT_OPERATIONS.some((op) => op.name === name);
}

/**
 * Direct dispatch for the openaimp catalog/chat path (executeMCPTool):
 * caller -> SupraSoc door -> executor. Scope authorization is the
 * caller's gate (authorizeMcpToolCall with the static mcp:admin
 * declaration), exactly as for factory commands.
 */
export async function executeSupraSocBizCopilotTool(
  name: string,
  input: unknown,
  context: McpToolContext,
): Promise<string> {
  const op = SUPRASOC_BIZCOPILOT_OPERATIONS.find((o) => o.name === name);
  if (!op) throw new Error(`unknown SupraSoc BizCopilot tool: ${name}`);
  return op.execute(input, context);
}

/**
 * Register the SupraSoc BizCopilot tools directly on the v2 MCP
 * server (server.registerTool per operation — the desired end state
 * under #7793). Identity is the verified caller only; audit events
 * keep the bizcopilot.*_action_* parity of the chat path.
 */
export function registerSupraSocMcpTools(
  server: {
    registerTool: (
      name: string,
      config: { description: string; inputSchema: z.ZodType },
      handler: (args: Record<string, unknown>) => Promise<{
        content: Array<{ type: "text"; text: string }>;
      }>,
    ) => unknown;
  },
  env: Env,
  caller: { userLogin: string; principalKind?: string },
): void {
  for (const op of SUPRASOC_BIZCOPILOT_OPERATIONS) {
    server.registerTool(
      op.name,
      { description: op.description, inputSchema: op.inputSchema },
      async (args) => {
        // Same mcp:admin scope gate as the catalog/chat path — the
        // direct door never bypasses SupraSec authorization.
        await authorizeMcpToolCall(
          createProductionMcpPermissionPort(),
          {
            kind: caller.principalKind === "session" ? ("session" as const) : ("api-key" as const),
            login: caller.userLogin,
          },
          op.name,
          {
            sessionId: caller.userLogin,
            audit: () => {},
            decisionSink: createObservabilitySink(env),
          },
        );
        const text = await op.execute(args ?? {}, {
          env,
          actingLogin: () => caller.userLogin,
          audit: () => {},
        } as McpToolContext);
        return { content: [{ type: "text" as const, text }] };
      },
    );
  }
}

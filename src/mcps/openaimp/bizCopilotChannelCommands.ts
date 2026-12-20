/**
 * Issue #7466 (BizCopilot out of Orchestrator, parent #7456) — MCP tool
 * for tenant channel administration through BizCopilot chat. This is
 * the verified-missing piece (#4743): the deterministic channel
 * branch in the Orchestrator turn is deleted, and the LLM calls this
 * tool instead. The tool builds the same intent object from validated
 * arguments and calls the same executor, so the route calls,
 * store-operator gate, session-scoped identity, and audit are reused
 * verbatim. No new server capability, no second copilot.
 *
 * Identity: the acting login comes ONLY from `context.actingLogin`.
 * Unset login reaches the executor as "" and it answers the 401
 * outcome — fail closed.
 *
 * The `needs-identifier` outcome is NOT a tool action: the schema
 * requires `tenantId` for every action, so the model asks for the id
 * instead of denying the capability exists.
 *
 * Scope: `mcp:admin`, synchronous — same as manage_tenants.
 */
import { z } from "zod";
import {
  executeBizCopilotChannelIntent,
  type BizCopilotChannelIntent,
} from "../../services/bizCopilotChannels";
import type { TenantChannelId, TenantChannelStore } from "../../data/tenantChannelPorts";
import type { TenantDirectory } from "../../data/tenantDirectoryPorts";
import type { StoreOperators } from "../../data/storeOperatorsPorts";
import type { AuditStore } from "@supra/sec/audit/iaaaAudit";
import type { IMcpToolCommand, McpToolContext } from "../../patterns/interfaces";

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

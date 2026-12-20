/**
 * Issue #7466 (BizCopilot out of Orchestrator, parent #7456) — MCP tool
 * for account administration through BizCopilot chat. This is the
 * verified-missing piece (#4742): the deterministic account branch in
 * the Orchestrator turn is deleted, and the LLM calls this tool
 * instead. The executor is separable from the deleted regex parser:
 * the tool builds the same intent object from validated arguments and
 * calls the same executor, so the route calls, store-operator gate,
 * session-scoped identity, and audit are reused verbatim. No new
 * server capability, no second copilot, no gate/audit/route changes.
 *
 * Identity: the acting login comes ONLY from `context.actingLogin`.
 * Unset login reaches the executor as "" and the Accounts routes
 * answer the 401 outcome — fail closed.
 *
 * The `needs-identifier` outcome is NOT a tool action: the schema
 * requires `userId` for every action (field description + steering +
 * the execute-time validation error below), so the model asks for
 * the login instead of denying the capability exists.
 *
 * Scope: `mcp:admin`, synchronous — same as manage_tenants.
 */
import { z } from "zod";
import {
  executeBizCopilotAccountIntent,
  type BizCopilotAccountIntent,
} from "../../services/bizCopilotAccounts";
import type { IMcpToolCommand, McpToolContext } from "../../patterns/interfaces";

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

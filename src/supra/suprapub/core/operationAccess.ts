/**
 * SupraPub operation access (#8741, CFO #8523/#8695, CTO #8578):
 * the ONE permission declaration per SupraPub operation, in a
 * light module with no handler imports (screener precedent,
 * suprares/doors/screenerNames.ts). The one definition
 * (operations.ts defineOperation) consumes it as permission{scope,
 * mode, hitl}; SupraSec static MCP scopes derive from it
 * (suprasec/core/authz/mcpPermissionPorts.ts) — never hand-listed
 * in a second place, so the gate cannot drift from the
 * definition. Names are grandfathered pub_* (renaming a live
 * tool is a separate slice, #8578).
 */
import type { OperationHitl } from "@supra/via/gateway";

export interface SupraPubOperationAccess {
  /** SupraSec MCP scope the gate enforces. */
  scope: "mcp:read" | "mcp:write" | "mcp:trade";
  /** Human-in-the-loop mode, preserved verbatim by generation. */
  hitl: OperationHitl;
}

/** Permission per operation remainder — declared once, doors derive it. */
export const SUPRAPUB_OPERATION_ACCESS: Readonly<Record<string, SupraPubOperationAccess>> = {
  door_catalogue: { scope: "mcp:read", hitl: "none" },
  email_channel: { scope: "mcp:read", hitl: "none" },
  social_channel: { scope: "mcp:read", hitl: "none" },
  send: { scope: "mcp:write", hitl: "none" },
  social_brief_read: { scope: "mcp:read", hitl: "none" },
  social_brief_write: { scope: "mcp:write", hitl: "none" },
  social_approval_decide: { scope: "mcp:write", hitl: "none" },
  social_approvals: { scope: "mcp:read", hitl: "none" },
  social_posts: { scope: "mcp:read", hitl: "none" },
  social_token_health: { scope: "mcp:read", hitl: "none" },
  slack_transaction_snap: { scope: "mcp:write", hitl: "none" },
  managed_webhook_ingress: { scope: "mcp:write", hitl: "none" },
  schedule_webhook_followup: { scope: "mcp:write", hitl: "none" },
};

/** Canonical MCP tool name: mcp_pub_<operation> (#7843). */
export function supraPubMcpToolName(operation: string): string {
  return `mcp_pub_${operation}`;
}

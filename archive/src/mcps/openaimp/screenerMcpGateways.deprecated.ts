/**
 * @deprecated Superseded by the generated screener tools in src/mcps/openaimp/index.ts + registerScreenerMcpTools (src/supra/suprares/gateway/screenerRoutes.ts), executing the SupraRes service directly via executeScreenerInput (#7949 merge reconciliation,
 * 2026-12-18). Archived path-mirrored per gitops §22; zero callers
 * in src at archive time; never imported, never built.
 */
/**
 * Issue #7949 — generated screener MCP gateway.
 *
 * All 12 MCP tools are generated from the one screener
 * definition (SCREENER_OPERATIONS in SupraRes gateway): name
 * mcp_<remainder>, input schema, persona/audience/scope all
 * derive from the definition — no hand-written command class,
 * no hardcoded universe list (the schema's universe enum comes
 * from the registry in screenerSchemas.ts).
 *
 * Execution is the same implementation as REST: each tool
 * translates its input to the typed service input and executes
 * through executeScreenerInput (#7838 direct consumption), so
 * PDP persona/audience check, audit, service and projection
 * are identical on both gateway — no fabricated Request, no mesh
 * intermediary. The screen-run tool carries executionMode /
 * receiptEmail / presetId through to the service, which
 * enqueues the durable workflow run for async delivery.
 */
import type { IMcpToolCommand, McpToolContext } from "../../patterns/interfaces";
import {
  SCREENER_OPERATIONS,
  executeScreenerInput,
  mcpInputToScreenerInput,
  type ScreenerOperation,
} from "../../supra/suprares/gateway/screenerRoutes";
import { requireActingLogin } from "../../agents/orchestrator/meshGateways";

async function executeScreenerMcpGateway(
  op: ScreenerOperation,
  input: Record<string, unknown>,
  context: McpToolContext,
): Promise<unknown> {
  // Execution-layer identity contract (#2496): refuse by throwing
  // the coded identity_required gateway error, never a soft result.
  const actingLogin = requireActingLogin(context.actingLogin?.());
  const response = await executeScreenerInput(
    op.id,
    mcpInputToScreenerInput(op.id, input),
    context.env,
    undefined,
    // Queued/chat execution runs as the system principal acting
    // for the login: user-scoped, no admin claim (consumer).
    { userLogin: actingLogin, principalKind: "system" },
  );
  context.audit(op.mcpTool, "mcp", {
    actingLogin,
    operation: op.id,
    httpStatus: response.status,
    scope: op.access.scope,
  });
  if (op.binary) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return {
      ok: response.ok,
      httpStatus: response.status,
      contentType: response.headers.get("content-type"),
      contentDisposition: response.headers.get("content-disposition"),
      bytesBase64: btoa(binary),
    };
  }
  const text = await response.text();
  try {
    const body = JSON.parse(text) as Record<string, unknown>;
    return { httpStatus: response.status, ...body };
  } catch {
    return { ok: response.ok, httpStatus: response.status, body: text };
  }
}

/** The 12 generated screener MCP gateway, from the one definition. */
export function screenerMcpGateways(): IMcpToolCommand[] {
  return SCREENER_OPERATIONS.map((op) => ({
    name: op.mcpTool,
    description:
      `${op.summary}. Persona ${op.access.persona}; scope ${op.access.scope}; same implementation as ${op.method.toUpperCase()} ${op.path}${op.resource.view ? `?view=${op.resource.view}` : ""}. Requires the acting identity.` +
      (op.name === "screener_screen_run"
        ? ' With executionMode delivery:"async" the call returns promptly with a dispatch receipt (run id and status link) instead of waiting for the screen to finish (#5921). When monetization is on and no receipt email is known, ask the user for it in the chat turn instead of calling without it; pass the address as receiptEmail (#4435).'
        : ""),
    zodSchema: op.mcpInputSchema,
    execute: (input: Record<string, unknown>, context: McpToolContext) =>
      executeScreenerMcpGateway(op, input ?? {}, context),
  }));
}

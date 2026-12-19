/**
 * Issue #7949 — generated screener MCP doors.
 *
 * All 12 MCP tools are generated from the one screener
 * definition (SCREENER_OPERATIONS in SupraRes doors): name
 * mcp_<remainder>, input schema, persona/audience/scope all
 * derive from the definition — no hand-written command class,
 * no hardcoded universe list (the schema's universe enum comes
 * from the registry in screenerSchemas.ts).
 *
 * Execution is the same implementation as REST: each tool
 * dispatches its operation through dispatchScreenerOperation
 * with the boundary-resolved acting identity carried in-process
 * (callerCarrier), so auth, PDP audience check, audit, handler
 * and projection are identical on both doors. The screen-run
 * tool keeps the mesh execution service (durable workflow run
 * with read-back, paid branch) that the chat turn consumes —
 * generated here from the definition, not a hand class.
 */
import type { IMcpToolCommand, McpToolContext } from "../../patterns/interfaces";
import {
  SCREENER_OPERATIONS,
  dispatchScreenerOperation,
  type ScreenerOperation,
} from "../../supra/suprares/doors/screenerRoutes";
import { carryResolvedCaller } from "@supra/sec/doors/callerCarrier";
import { requireActingLogin } from "../../agents/orchestrator/meshDoors";
import {
  meshScreenDoorContextFromMcp,
  runStockScreenViaDoor,
  type MeshScreenDoorInput,
} from "../../agents/orchestrator/meshScreenDoor";

function operationRequest(
  op: ScreenerOperation,
  input: Record<string, unknown>,
): Request {
  let path = op.path;
  const rest = { ...input };
  if (path.includes("{id}")) {
    path = path.replace("{id}", encodeURIComponent(String(rest.id ?? "")));
    delete rest.id;
  }
  const url = new URL(path, "https://worker.internal");
  if (op.resource.view) url.searchParams.set("view", op.resource.view);
  const hasBody = op.method === "post" && op.requestBody;
  if (!hasBody) {
    for (const [key, value] of Object.entries(rest)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
  }
  return new Request(url, {
    method: op.method.toUpperCase(),
    headers: hasBody ? { "Content-Type": "application/json" } : undefined,
    body: hasBody ? JSON.stringify(rest) : undefined,
  });
}

async function executeScreenerMcpDoor(
  op: ScreenerOperation,
  input: Record<string, unknown>,
  context: McpToolContext,
): Promise<unknown> {
  // Execution-layer identity contract (#2496): refuse by throwing
  // the coded identity_required door error, never a soft result.
  const actingLogin = requireActingLogin(context.actingLogin?.());
  if (op.name === "screener_screen_run") {
    const result = await runStockScreenViaDoor(
      undefined,
      undefined,
      meshScreenDoorContextFromMcp(context),
      actingLogin,
      input as MeshScreenDoorInput,
      context.sessionId,
      context.asyncJobId,
    );
    context.audit(op.mcpTool, "mcp", {
      actingLogin,
      universe: result.universe,
      success: result.success,
      matchedCount: result.matchedCount,
      totalScanned: result.totalScanned,
      ...(result.receiptEmailSource
        ? { receiptEmailSource: result.receiptEmailSource }
        : {}),
    });
    return result;
  }
  const request = operationRequest(op, input);
  carryResolvedCaller(request, {
    userLogin: actingLogin,
    principalKind: "session",
    session: null,
  });
  const response = await dispatchScreenerOperation(op.id, request, context.env);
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

/** The 12 generated screener MCP doors, from the one definition. */
export function screenerMcpDoors(): IMcpToolCommand[] {
  return SCREENER_OPERATIONS.map((op) => ({
    name: op.mcpTool,
    description:
      `${op.summary}. Persona ${op.access.persona}; scope ${op.access.scope}; same implementation as ${op.method.toUpperCase()} ${op.path}${op.resource.view ? `?view=${op.resource.view}` : ""}. Requires the acting identity.` +
      (op.name === "screener_screen_run"
        ? ' With executionMode delivery:"async" the call returns promptly with a dispatch receipt (run id and status link) instead of waiting for the screen to finish (#5921). When monetization is on and no receipt email is known, ask the user for it in the chat turn instead of calling without it; pass the address as receiptEmail (#4435).'
        : ""),
    zodSchema: op.mcpInputSchema,
    execute: (input: Record<string, unknown>, context: McpToolContext) =>
      executeScreenerMcpDoor(op, input ?? {}, context),
  }));
}

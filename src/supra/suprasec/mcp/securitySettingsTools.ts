/**
 * #7577/#7780/#7877 — SupraSec MCP tools, generated from the one
 * operations registry (doors/operations.ts): CFO-standard tool
 * name (`mcp_sec_<operation>`, identical remainder to the API
 * door name) + one zod input schema per operation.
 *
 * Service operations call their direct service handler. Route
 * operations (#7877) call the same direct in-process door
 * handler as the API registrar — never REST over HTTP, no
 * command/intermediary. The boundary-resolved caller is carried
 * on the synthesized Request (doors/callerCarrier.ts) so every
 * handler gate runs live and identical to the API surface;
 * principal kinds with no HTTP-equivalent resolution
 * (api-key/bearer-jwt) fail closed in resolveApiCaller.
 * No hand-registered mcp_sec_* tool.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { V2CallerState } from "@supra/sec/doors/callerMiddleware";
import type { Env } from "../../../types";
import { carryResolvedCaller } from "../doors/callerCarrier";
import {
  SUPRASEC_DOOR_OPERATIONS,
  deriveSupraSecApiPath,
  deriveSupraSecMcpToolName,
  type SupraSecOperation,
} from "../doors/operations";

// Dynamic import: callerMiddleware's graph reaches the job pipeline
// config, which imports SupraSet through its barrel — a static
// import would cycle at load time.
async function isV2PlatformAdmin(
  env: Env,
  internalUserId: string | undefined,
): Promise<boolean> {
  const mod = await import("@supra/sec/doors/callerMiddleware");
  return mod.isV2PlatformAdmin(env, internalUserId);
}

function jsonToolResult(payload: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload) }],
  };
}

const FORBIDDEN = {
  ok: false as const,
  code: "forbidden",
  error: "This operation requires platform-admin membership.",
};

function schemaKeys(schema: unknown): string[] {
  const shape = (schema as { shape?: Record<string, unknown> } | undefined)
    ?.shape;
  return shape ? Object.keys(shape) : [];
}

/** Invoke a route operation's door handler in-process (#7877). */
async function invokeRouteOperation(
  op: SupraSecOperation,
  env: Env,
  caller: V2CallerState,
  args: Record<string, unknown>,
): Promise<unknown> {
  const input = { ...args };
  let path = deriveSupraSecApiPath(op.name);
  for (const key of schemaKeys(op.apiRequest?.params)) {
    path = path.replace(`{${key}}`, encodeURIComponent(String(input[key] ?? "")));
    delete input[key];
  }
  const url = new URL(path, "https://worker.internal");
  for (const key of schemaKeys(op.apiRequest?.query)) {
    if (input[key] !== undefined) {
      url.searchParams.set(key, String(input[key]));
    }
    delete input[key];
  }
  const hasBody = op.method === "post" && op.apiRequest?.body;
  const request = new Request(url, {
    method: op.method.toUpperCase(),
    headers: hasBody ? { "Content-Type": "application/json" } : undefined,
    body: hasBody ? JSON.stringify(input) : undefined,
  });
  carryResolvedCaller(request, {
    userLogin: caller.userLogin,
    principalKind: caller.principalKind,
    session: caller.session,
  });
  const { supraSecDoorHandlerFor } = await import(
    "../doors/operationHandlers"
  );
  const handler = supraSecDoorHandlerFor(op.handlerRef!);
  const response = await handler(request, env, url, url.pathname);
  if (!response) {
    return {
      ok: false,
      code: "not_found",
      error: "Operation handler did not claim the request.",
      httpStatus: 404,
    };
  }
  const text = await response.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // Non-JSON (e.g. OAuth redirect): surface status + location.
    const location = response.headers.get("Location");
    return {
      ok: response.status < 400,
      httpStatus: response.status,
      ...(location ? { location } : {}),
      ...(text ? { body: text } : {}),
    };
  }
  if (body && typeof body === "object" && !Array.isArray(body)) {
    return { httpStatus: response.status, ...(body as object) };
  }
  return { httpStatus: response.status, body };
}

export function registerSupraSecMcpTools(
  server: McpServer,
  env: Env,
  caller: V2CallerState,
): void {
  for (const op of SUPRASEC_DOOR_OPERATIONS) {
    server.registerTool(
      deriveSupraSecMcpToolName(op.name),
      {
        description: `${op.description}.`,
        inputSchema: op.inputSchema,
      },
      async (args: unknown) => {
        if (!op.handler) {
          return jsonToolResult(
            await invokeRouteOperation(
              op,
              env,
              caller,
              (args ?? {}) as Record<string, unknown>,
            ),
          );
        }
        if (
          op.access === "platform-admin" &&
          !(await isV2PlatformAdmin(env, caller.session?.internalUserId))
        ) {
          return jsonToolResult(FORBIDDEN);
        }
        const result = await op.handler(env, args ?? {});
        if (!result.ok) {
          return jsonToolResult({
            ok: false,
            code: result.code,
            error: result.error,
          });
        }
        // Door catalogue historically carries ok:true on MCP.
        const value =
          op.operationId === "suprasec:op:door-catalogue"
            ? { ok: true, ...(result.value as Record<string, unknown>) }
            : result.value;
        return jsonToolResult(value);
      },
    );
  }
}

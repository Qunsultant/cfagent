// @vitest-environment node
/**
 * Issue #6173 (slice 3) & #6771: the route-shell pin: POST /mcp resolves
 * the call's validated ExecutionContext ONCE at the Worker entry
 * (`handleWorkerOpenaimpMcpRequest`) and carries it into the handler,
 * with the role-derived gate port bound to it.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const establishMock = vi.hoisted(() => vi.fn());
vi.mock("../src/supra/suprasec/doors/mcpToolContext", () => ({
  establishMcpToolContext: establishMock,
}));

const handleMock = vi.hoisted(() => vi.fn());
vi.mock("../src/mcps/openaimp/handler", () => ({
  handleOpenaimpMcpHttpRequest: handleMock,
}));

import { handleWorkerOpenaimpMcpRequest } from "../src/mcps/openaimp/workerHandler";
import type { ExecutionContext } from "../src/supra/suprasec/doors/executionContext";
import type { Env } from "../src/types";

function fakeMcpContext(): ExecutionContext {
  return {
    tenantId: "tenant-mcp",
    principalId: "user-mcp",
    principalType: "user",
    initiatingPrincipalId: "user-mcp",
    taskId: "mcp:trace-1",
    serviceId: "mcp",
    environment: "sandbox",
    policyVersion: "iaaa-authorization-2",
    correlationId: "trace-1",
    sessionId: "sess",
    traceId: "trace-1",
    dispatchMode: "manual",
    execMode: "sync",
  };
}

const mcpReq = (headers?: Record<string, string>) =>
  new Request("https://agent.test/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "mcp_screener_screen_run", arguments: {} },
    }),
  });

describe("POST /mcp route shell carries the validated context (#6173)", () => {
  beforeEach(() => {
    establishMock.mockReset();
    handleMock.mockReset();
    handleMock.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
  });

  it("passes the resolved context + the role-derived port into the handler", async () => {
    const context = fakeMcpContext();
    const resolveRoles = vi.fn(async () => ["member"] as const);
    establishMock.mockResolvedValue({
      outcome: { outcome: "resolved", context },
      refusal: null,
      resolveRoles,
    });
    const res = await handleWorkerOpenaimpMcpRequest({
      request: mcpReq(),
      env: {} as Env,
      userLogin: "venus",
      principalKind: "session",
    });
    expect(res.status).toBe(200);
    expect(establishMock).toHaveBeenCalledTimes(1);
    const [input] = establishMock.mock.calls[0];
    expect(input.principal).toEqual({ login: "venus", kind: "session" });
    expect(input.sessionId).toBe("venus");
    expect(handleMock).toHaveBeenCalledTimes(1);
    const [, handlerContext] = handleMock.mock.calls[0];
    expect(handlerContext.executionContext).toBe(context);
    expect(handlerContext.permissionPort).toBeDefined();
    expect(
      await handlerContext.permissionPort.scopesFor({ login: "venus", kind: "session" }),
    ).toEqual(["mcp:read", "mcp:write"]);
    expect(resolveRoles).toHaveBeenCalled();
  });

  it("returns an enforce-mode refusal before the handler runs", async () => {
    const refusal = Response.json({ error: "denied", code: "NO_PRINCIPAL" }, { status: 403 });
    establishMock.mockResolvedValue({
      outcome: { outcome: "denied", code: "NO_PRINCIPAL", error: "denied" },
      refusal,
    });
    const res = await handleWorkerOpenaimpMcpRequest({
      request: mcpReq(),
      env: {} as Env,
      userLogin: "venus",
      principalKind: "session",
    });
    expect(res.status).toBe(403);
    expect(handleMock).not.toHaveBeenCalled();
  });

  it("absent context (no login) reaches the handler with no context and no port — today's defaults", async () => {
    establishMock.mockResolvedValue({
      outcome: { outcome: "absent" },
      refusal: null,
    });
    const res = await handleWorkerOpenaimpMcpRequest({
      request: mcpReq(),
      env: {} as Env,
      userLogin: "venus",
      principalKind: "session",
    });
    expect(res.status).toBe(200);
    expect(handleMock).toHaveBeenCalledTimes(1);
    const [, handlerContext] = handleMock.mock.calls[0];
    expect(handlerContext.executionContext).toBeUndefined();
    expect(handlerContext.permissionPort).toBeUndefined();
  });
});

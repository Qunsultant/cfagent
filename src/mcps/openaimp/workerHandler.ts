/**
 * Issue #6770 (Epic #6765, Slice 3 — FS-5 MCP endpoints):
 * Stateless Worker HTTP handler for `/mcp` and `/api/mcp`.
 *
 * Replaces Durable Object (`ORCHESTRATOR_AGENT`) dispatch with direct
 * Worker execution backed by D1 (`agent_mcp_settings`, `agent_mcp_jobs`)
 * via `D1McpStore` and `ctx.waitUntil(...)`.
 *
 * Security & parity preserved 100% losslessly:
 * - Same session-cookie / `cfk_` API-key authentication at `handlePlatformMcpRoutes`.
 * - Same `establishMcpToolContext` + `createProductionMcpPermissionPort` gate.
 * - Same `MCP_SERVER_INFO`, `MCP_TOOLS`, `MCP_RESOURCES`, `MCP_PROMPTS` discovery.
 * - Same JSON-RPC 2.0 protocol framing via `handleOpenaimpMcpHttpRequest`.
 */
import type { Env } from "../../types";
import { resolveEnvironmentConfig } from "../../config/environment";
import { createD1McpStore, MCP_GLOBAL_SCOPE_ID } from "../../data/d1McpStore";
import { auditEventPort } from "../../data/createAuditEventPorts";
import { createObservabilitySink } from "../../observability/createObservabilityPorts";
import { createStructuredLogger } from "../../observability/structuredLogger";
import { traceIdOfTraceparent } from "../../observability/meshTrace";
import { establishMcpToolContext } from "@supra/sec/doors/mcpToolContext";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";
import { newAsyncJobId } from "../../services/executionTreeIds";
import {
  getSupraFloMcpJob,
  listSupraFloMcpJobs,
  submitSupraFloMcpJob,
} from "../../supra/supraflo/doors/supraFloJobs";
import {
  MCP_PROMPTS,
  MCP_RESOURCES,
  MCP_SERVER_INFO,
  MCP_TOOLS,
  executeMCPTool,
} from "./index";
import { handleOpenaimpMcpHttpRequest } from "./handler";
import {
  createProductionMcpPermissionPort,
  type McpPrincipal,
} from "@supra/sec/authz/mcpPermissionPorts";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "mcps/openaimp/workerHandler",
});

export interface WorkerMcpDispatchInput {
  request: Request;
  env: Env;
  userLogin: string;
  principalKind: "session" | "api-key";
  executionWaiter?: (promise: Promise<unknown>) => void;
}

function recordWorkerAuditBestEffort(
  env: Env,
  sessionId: string,
  type: string,
  agent: string,
  payload: Record<string, unknown>,
  executionWaiter?: (promise: Promise<unknown>) => void,
): void {
  const work = (async () => {
    try {
      const port = await auditEventPort(env as unknown as { AGENT_DB?: unknown });
      if (!port) return;
      await port.create({
        id: crypto.randomUUID(),
        sessionId,
        type,
        agent: agent as any,
        payload,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      structuredLog.warn("worker_mcp.audit_failed", {
        type,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  })();
  if (executionWaiter) {
    executionWaiter(work);
  }
}

export async function handleWorkerOpenaimpMcpRequest(
  input: WorkerMcpDispatchInput,
): Promise<Response> {
  const { request, env, userLogin, principalKind, executionWaiter } = input;

  if (request.method === "GET") {
    return Response.json({
      server: MCP_SERVER_INFO,
      tools: MCP_TOOLS,
      resources: MCP_RESOURCES,
      prompts: MCP_PROMPTS,
      endpoints: {
        jsonrpc: "/api/mcp",
        protocol: "MCP JSON-RPC 2.0",
      },
    });
  }

  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  const tenantId = resolveIaaaTenant(env) || MCP_GLOBAL_SCOPE_ID;
  const mcpDefaults = resolveEnvironmentConfig(env).workerSettings.mcp;
  const store = env.AGENT_DB ? createD1McpStore(env.AGENT_DB) : null;
  const runtimeFlags = store
    ? await store.getRuntimeFlags(tenantId, mcpDefaults)
    : {
        mcpEnabled: mcpDefaults.enabled,
        paperMode: mcpDefaults.paperMode,
        liveTradingEnabled: mcpDefaults.liveTradingEnabled,
        killSwitchEnabled: mcpDefaults.killSwitchEnabled,
      };

  if (!runtimeFlags.mcpEnabled) {
    return Response.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32000,
          message: "MCP endpoint is disabled by runtime configuration.",
        },
      },
      { status: 503 },
    );
  }

  const headerTraceparent = request.headers.get("traceparent") ?? undefined;
  const principal: McpPrincipal = {
    kind: principalKind,
    login: userLogin,
  };

  const { outcome, refusal, resolveRoles } = await establishMcpToolContext(
    {
      principal,
      sessionId: userLogin,
      traceId: traceIdOfTraceparent(headerTraceparent) ?? undefined,
    },
    env,
  );
  if (refusal) return refusal;

  const executionContext =
    outcome.outcome === "resolved" ? outcome.context : undefined;
  const permissionPort = resolveRoles
    ? createProductionMcpPermissionPort({ resolveRoles })
    : undefined;
  const permissionDecisionSink = createObservabilitySink(env);
  const audit = (type: string, agent: any, payload: Record<string, unknown>) => {
    recordWorkerAuditBestEffort(
      env,
      userLogin,
      type,
      typeof agent === "string" ? agent : "orchestrator",
      payload,
      executionWaiter,
    );
  };

  try {
    return await handleOpenaimpMcpHttpRequest(request, {
      env,
      orm: undefined,
      sessionId: userLogin,
      principal,
      ...(executionContext ? { executionContext } : {}),
      ...(permissionPort ? { permissionPort } : {}),
      actingLogin: () => userLogin,
      traceparent: () => headerTraceparent,
      permissionDecisionSink,
      deliveryModeRun: request.headers.get("x-delivery-mode"),
      audit,
      submitJob: env.AGENT_DB
        ? async (job) => {
            const jobId = newAsyncJobId();
            const jobPayload = (job.payload ?? {}) as Record<string, unknown>;
            const toolName =
              typeof jobPayload.toolName === "string"
                ? jobPayload.toolName
                : job.capability;
            const args =
              (jobPayload.arguments as Record<string, unknown> | undefined) ??
              {};
            return submitSupraFloMcpJob({
              env,
              jobId,
              ownerLogin: userLogin,
              tenantId,
              capability: job.capability,
              toolName,
              payload: jobPayload,
              traceparent: headerTraceparent ?? null,
              executionWaiter,
              runner: () =>
                executeMCPTool(toolName, args, {
                  env,
                  orm: undefined,
                  sessionId: userLogin,
                  principal,
                  actingLogin: () => userLogin,
                  traceparent: () => headerTraceparent,
                  ...(executionContext ? { executionContext } : {}),
                  ...(permissionPort ? { permissionPort } : {}),
                  permissionDecisionSink,
                  asyncJobId: jobId,
                  audit,
                }),
            });
          }
        : undefined,
      getJob: env.AGENT_DB
        ? async (jobId: string) => getSupraFloMcpJob(env, { jobId, ownerLogin: userLogin })
        : undefined,
      listJobs: env.AGENT_DB
        ? async () => {
            const jobs = await listSupraFloMcpJobs(env, { ownerLogin: userLogin });
            return jobs.map(({ result: _result, ...rest }) => rest);
          }
        : undefined,
    });
  } catch (err) {
    return Response.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32603,
          message: err instanceof Error ? err.message : "Internal error",
        },
      },
      { status: 500 },
    );
  }
}

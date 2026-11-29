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
import { establishMcpToolContext } from "../../security/mcpToolContext";
import { resolveIaaaTenant } from "../../security/iaaaGithubEndToEnd";
import { newAsyncJobId } from "../../services/executionTreeIds";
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
} from "./mcpPermissionPorts";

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
      submitJob: store
        ? async (job) => {
            const jobId = newAsyncJobId();
            const jobPayload = (job.payload ?? {}) as Record<string, unknown>;
            const toolName =
              typeof jobPayload.toolName === "string"
                ? jobPayload.toolName
                : job.capability;
            await store.submitJob({
              id: jobId,
              ownerLogin: userLogin,
              tenantId,
              capability: job.capability,
              toolName,
              payload: jobPayload,
              traceparent: headerTraceparent ?? null,
            });
            const runWork = (async () => {
              await store.markRunning(jobId);
              try {
                const args =
                  (jobPayload.arguments as Record<string, unknown> | undefined) ??
                  {};
                const result = await executeMCPTool(toolName, args, {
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
                });
                await store.completeJob(jobId, result);
              } catch (err) {
                await store.failJob(
                  jobId,
                  err instanceof Error ? err.message : String(err),
                );
              }
            })();
            if (executionWaiter) {
              executionWaiter(runWork);
            }
            return {
              jobId,
              status: "queued" as const,
              statusUrl: `/api/jobs/${jobId}`,
            };
          }
        : undefined,
      getJob: store
        ? async (jobId: string) => store.getJobForOwner(jobId, userLogin)
        : undefined,
      listJobs: store
        ? async () => {
            const jobs = await store.listJobsForOwner(userLogin);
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

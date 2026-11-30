/**
 * Issue #6879 (Epic #6853) — Worker + D1 router for Ops / Audit /
 * WorkflowRuns / Memory / Schema / IdResolve `/api/*` endpoints.
 *
 * Executes statelessly in the Worker using D1 (`env.AGENT_DB`) with zero
 * Durable Object forwarding.
 */
import type { AgentName, Env } from "../../types";
import { handleAuditRoutes } from "../../agents/routes/audit";
import { handleIdResolveRoutes } from "../../agents/routes/idResolve";
import { handleWorkflowRunsRoutes } from "../../agents/routes/workflowRuns";
import { handleMemoryResetRoutes } from "../../agents/routes/memoryReset";
import { handleSchemaRoutes } from "../../agents/routes/schema";
import { auditEventPort } from "../../data/createAuditEventPorts";
import { authenticateWorkerApiRequest, createWorkerAuditFn } from "./workerApiDispatch";

function isOpsAuditWorkerPath(path: string): boolean {
  return (
    path === "/api/audit" ||
    path.startsWith("/api/audit/") ||
    path === "/api/ids/resolve" ||
    path === "/api/workflow-runs" ||
    path === "/api/memory" ||
    path === "/api/schema/tables" ||
    path === "/api/schema/query"
  );
}

/**
 * Handles `/api/audit*`, `/api/ids/resolve`, `/api/workflow-runs`,
 * `/api/memory`, and `/api/schema/*` in the Worker + D1.
 */
export async function handleOpsAuditWorkerRoutes(
  request: Request,
  env: Env,
  url: URL,
  path: string,
): Promise<Response | null> {
  if (!isOpsAuditWorkerPath(path)) return null;

  const auth = await authenticateWorkerApiRequest(request, env, url, path);
  if (!auth.ok) return auth.response;

  const { userLogin, subPath, normalizedRequest } = auth;
  const sessionId = userLogin;
  const normalizedUrl = new URL(normalizedRequest.url);
  const auditFn = createWorkerAuditFn(env, sessionId);

  const recordAudit = async (
    type: string,
    agent: AgentName | "judge" | "nlq" | "orchestrator",
    payload: Record<string, unknown>,
  ) => {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const port = await auditEventPort(env as unknown as { AGENT_DB?: unknown });
    if (port) {
      await port.create({
        id,
        sessionId,
        type,
        agent,
        payload: payload ?? {},
        createdAt,
      });
    }
    return {
      id,
      type,
      agent,
      payload: payload ?? {},
      created_at: createdAt,
    };
  };

  if (subPath === "/audit" || subPath.startsWith("/audit/")) {
    const res = await handleAuditRoutes(normalizedRequest, normalizedUrl, subPath, sessionId, {
      env: env as unknown as Record<string, unknown>,
      audit: auditFn,
      recordAudit,
    });
    if (res) return res;
  }

  if (subPath === "/ids/resolve") {
    const res = await handleIdResolveRoutes(normalizedRequest, normalizedUrl, subPath, sessionId, {
      db: (env as unknown as { AGENT_DB?: D1Database }).AGENT_DB,
    });
    if (res) return res;
  }

  if (subPath === "/workflow-runs") {
    const res = await handleWorkflowRunsRoutes(normalizedRequest, normalizedUrl, subPath, sessionId, {
      userLogin,
      env,
    });
    if (res) return res;
  }

  if (subPath === "/memory") {
    const res = await handleMemoryResetRoutes(normalizedRequest, normalizedUrl, subPath, sessionId, {
      env: env as unknown as { MEMORY_READ_MODE?: unknown; AGENT_DB?: unknown },
      audit: auditFn,
      abortAllRequests: () => {},
      resetTurnState: () => {},
      clearConversationMessages: async () => {},
    });
    if (res) return res;
  }

  if (subPath === "/schema/tables" || subPath === "/schema/query") {
    const res = await handleSchemaRoutes(normalizedRequest, normalizedUrl, subPath, sessionId, {
      env,
      audit: auditFn,
    });
    if (res) return res;
  }

  return null;
}

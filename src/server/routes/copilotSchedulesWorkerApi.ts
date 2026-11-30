/**
 * Issue #6885 (Epic #6853) — Worker + D1 router for Reports, Schedules,
 * KnowledgeCorpus, StockCopilot, CopilotChannels, Autopilot, Chat/NLQ,
 * and SearchHub `/api/*` endpoints.
 *
 * Executes statelessly in the Worker using D1 (`env.AGENT_DB`) with zero
 * Durable Object forwarding.
 */
import type { Env } from "../../types";
import { handleReportsRoutes } from "../../agents/routes/reports";
import { handleSchedulesRoutes } from "../../agents/routes/schedules";
import { handleKnowledgeCorpusRoutes } from "../../agents/routes/knowledgeCorpus";
import { handleStockCopilotRoutes } from "../../agents/routes/stockCopilot";
import { handleCopilotChannelsRoutes } from "../../agents/routes/copilotChannels";
import { handleAutopilotRoutes } from "../../agents/routes/autopilot";
import { handleMcpChatNlqRoutes } from "../../agents/routes/mcpChatNlq";
import { handleSearchHubRoutes } from "../../agents/routes/searchHub";
import { authenticateWorkerApiRequest, createWorkerAuditFn } from "./workerApiDispatch";

const COPILOT_SCHEDULES_PREFIXES = [
  "/api/reports",
  "/api/schedules",
  "/api/knowledge",
  "/api/copilot",
  "/api/copilot-channels",
  "/api/voice",
  "/api/stock-copilot",
  "/api/autopilot",
  "/api/nlq",
  "/api/mcp",
  "/api/search",
  "/api/tenant",
] as const;

function isCopilotSchedulesWorkerPath(path: string): boolean {
  return COPILOT_SCHEDULES_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

/**
 * Handles `/api/reports*`, `/api/schedules*`, `/api/knowledge*`,
 * `/api/copilot*`, `/api/stock-copilot*`, `/api/autopilot*`,
 * `/api/chat*`, `/api/nlq*`, `/api/mcp*`, and `/api/search*` in the Worker + D1.
 */
export async function handleCopilotSchedulesWorkerRoutes(
  request: Request,
  env: Env,
  url: URL,
  path: string,
): Promise<Response | null> {
  if (!isCopilotSchedulesWorkerPath(path)) return null;

  const auth = await authenticateWorkerApiRequest(request, env, url, path);
  if (!auth.ok) return auth.response;

  const { userLogin, subPath, normalizedRequest } = auth;
  const sessionId = userLogin;
  const normalizedUrl = new URL(normalizedRequest.url);
  const auditFn = createWorkerAuditFn(env, sessionId);

  if (
    subPath === "/reports" ||
    subPath.startsWith("/reports/") ||
    subPath === "/tenant" ||
    subPath.startsWith("/tenant/")
  ) {
    const res = await handleReportsRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      {
        env,
        userLogin,
        audit: auditFn,
      } as never,
    );
    if (res) return res;
  }

  if (subPath === "/schedules" || subPath.startsWith("/schedules/")) {
    const res = await handleSchedulesRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      {
        env,
        audit: auditFn,
      } as never,
    );
    if (res) return res;
  }

  if (subPath === "/knowledge" || subPath.startsWith("/knowledge/")) {
    const res = await handleKnowledgeCorpusRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      {
        env,
        userLogin,
        audit: auditFn,
      } as never,
    );
    if (res) return res;
  }

  if (subPath === "/stock-copilot" || subPath.startsWith("/stock-copilot/")) {
    const res = await handleStockCopilotRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      {
        env,
        getScreenerExecutionContext: async () => ({ userLogin }),
        readSettingRaw: () => null,
        audit: auditFn,
      } as never,
    );
    if (res) return res;
  }

  if (
    subPath === "/copilot" ||
    subPath.startsWith("/copilot/") ||
    subPath === "/copilot-channels" ||
    subPath.startsWith("/copilot-channels/") ||
    subPath === "/voice" ||
    subPath.startsWith("/voice/")
  ) {
    const res = await handleCopilotChannelsRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      {
        env,
        getScreenerExecutionContext: async () => ({ userLogin }),
        readSettingRaw: () => null,
        audit: auditFn,
      },
    );
    if (res) return res;
  }

  if (subPath === "/autopilot" || subPath.startsWith("/autopilot/")) {
    const res = await handleAutopilotRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      {
        env,
        audit: auditFn,
      } as never,
    );
    if (res) return res;
  }

  if (subPath === "/search" || subPath.startsWith("/search/")) {
    const res = await handleSearchHubRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      {
        env,
        audit: auditFn,
      },
    );
    if (res) return res;
  }

  if (
    subPath === "/nlq" ||
    subPath.startsWith("/nlq/") ||
    subPath === "/mcp" ||
    subPath.startsWith("/mcp/")
  ) {
    const res = await handleMcpChatNlqRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      {
        env,
        audit: auditFn,
      } as never,
    );
    if (res) return res;
  }

  return null;
}

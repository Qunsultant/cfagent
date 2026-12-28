/**
 * Issue #6885 (Epic #6853) — Worker + D1 router for Reports, Schedules,
 * KnowledgeCorpus, StockCopilot, CopilotChannels, Autopilot, Chat/NLQ,
 * and SearchHub `/api/*` endpoints.
 *
 * Executes statelessly in the Worker using D1 (`env.AGENT_DB`) with zero
 * Durable Object forwarding.
 */
import type { Env } from "../../types";
import { createD1AgentScheduleLoopSettingsAdapter } from "@supra/tik";
import { handleReportsRoutes } from "./handlers/reports";
import { handleKnowledgeCorpusRoutes } from "./handlers/knowledgeCorpus";
import { handleStockCopilotRoutes } from "./handlers/stockCopilot";
import { handleCopilotChannelsRoutes } from "./handlers/copilotChannels";
import { handleAutopilotRoutes } from "./handlers/autopilot";
import {
  AUTOPILOT_STATE_KEY,
  getAutopilotState,
  writeAutopilotState,
} from "../../services/autopilotPolicy";
import { handleMcpChatNlqRoutes } from "./handlers/mcpChatNlq";
import { createWorkerChatContext } from "./handlers/workerChatContext";
import { handleSearchHubRoutes } from "./handlers/searchHub";
import { authenticateWorkerApiRequest, createWorkerAuditFn } from "./workerApiDispatch";
import { createWorkerSchedulesRouteContext } from "./workerSchedulesContext";

const COPILOT_SCHEDULES_PREFIXES = [
  "/api/reports",
  "/api/runs",
  "/api/trading/reports",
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
    subPath === "/runs" ||
    subPath.startsWith("/runs/") ||
    subPath === "/trading/reports" ||
    subPath.startsWith("/trading/reports/") ||
    subPath === "/tenant" ||
    subPath.startsWith("/tenant/")
  ) {
    // Issue #7131 — the reports read surface is D1-backed (/runs,
    // /tenant/*), so the Worker passes only `{ env, audit }`: the
    // DO/store-bound deps are optional on the handler (mount-provided)
    // and every route that needs one guards for its absence with a
    // coded 503. No `as never` stub. (userLogin is not a handler dep —
    // the routes read it from the verified session header.)
    // Issue #7146 (Gap 4a) — /api/runs and /api/runs/details ride
    // this dispatch too: without the /runs leg the prefix match
    // above admitted the path but no branch served it, so the
    // Reports list 404'd.
    // Issue #7146 (Gap 4b) — /api/trading/reports/* rides this
    // dispatch too (narrow prefix, not /api/trading: the
    // unauthenticated /api/trading/* webhooks — email inbound,
    // slack, voice — must never hit this function's auth gate).
    // The D1 confirmation store rides along so the pending queue
    // and the per-report confirmations read from D1 (migration
    // 0106) with no DO sql handle.
    const { createReportConfirmationAdapter } =
      await import("../../data/createReportConfirmationPorts");
    const res = await handleReportsRoutes(
      undefined,
      undefined,
      {
        env,
        audit: auditFn,
        reportConfirmationStore: createReportConfirmationAdapter(env),
      },
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
    );
    if (res) return res;
  }

  if (subPath === "/knowledge" || subPath.startsWith("/knowledge/")) {
    const res = await handleKnowledgeCorpusRoutes(
      undefined,
      undefined,
      {
        env,
        userLogin,
        audit: auditFn,
      } as never,
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
    );
    if (res) return res;
  }

  if (subPath === "/stock-copilot" || subPath.startsWith("/stock-copilot/")) {
    const res = await handleStockCopilotRoutes(
      undefined,
      undefined,
      {
        env,
        getScreenerExecutionContext: async () => ({ userLogin }),
        readSettingRaw: () => null,
        audit: auditFn,
      } as never,
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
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
      undefined,
      undefined,
      {
        env,
        getScreenerExecutionContext: async () => ({ userLogin }),
        readSettingRaw: () => null,
        // Issue #7481 — the D1-backed async deps for the agentic-loop
        // settings entry (one row per login in
        // `agent_schedule_loop_settings`). The key is ignored: the
        // entry has exactly one stored key and the table holds one
        // row per login. Only supplied when AGENT_DB is bound — when
        // it is not, the handler fails the D1 entry closed by name
        // (503) instead of falling back to a DO store.
        ...(env.AGENT_DB
          ? {
              readSettingRawAsync: async () =>
                createD1AgentScheduleLoopSettingsAdapter({
                  d1: env.AGENT_DB,
                }).getRaw(userLogin),
              writeSettingAsync: async (_key: string, value: string) => {
                await createD1AgentScheduleLoopSettingsAdapter({
                  d1: env.AGENT_DB,
                }).setRaw(userLogin, value);
              },
            }
          : {}),
        audit: auditFn,
      },
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
    );
    if (res) return res;
  }

  if (subPath === "/autopilot" || subPath.startsWith("/autopilot/")) {
    const res = await handleAutopilotRoutes(
      undefined,
      undefined,
      {
        env,
        audit: auditFn,
        getAutopilotState: () =>
          getAutopilotState(undefined, undefined, { env, audit: auditFn }, AUTOPILOT_STATE_KEY),
        writeAutopilotState: (patch: Record<string, unknown>) =>
          writeAutopilotState(
            undefined,
            undefined,
            { env, audit: auditFn },
            AUTOPILOT_STATE_KEY,
            patch,
          ),
      } as never,
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
    );
    if (res) return res;
  }

  if (subPath === "/search" || subPath.startsWith("/search/")) {
    const res = await handleSearchHubRoutes(
      undefined,
      undefined,
      {
        env,
        audit: auditFn,
      },
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
    );
    if (res) return res;
  }

  if (
    subPath === "/nlq" ||
    subPath.startsWith("/nlq/") ||
    subPath === "/mcp" ||
    subPath.startsWith("/mcp/")
  ) {
    // Issue #8480: full Worker chat/NLQ deps (D1 transcript,
    // scheduling/social ports) — no stub, no DO dispatch.
    const res = await handleMcpChatNlqRoutes(
      undefined,
      undefined,
      createWorkerChatContext(env, userLogin).mcpChatNlqDeps,
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
    );
    if (res) return res;
  }

  return null;
}

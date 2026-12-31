/**
 * Unified OpenAPIHono Agents, Chat, Search & Enrichment routes
 * (Domain #7 of docs/architecture/domains/application/api-domains.md; #7347 / #7352 Wave 3B).
 *
 * #7388 slice 4: every route carries strict per-field z.object request
 * and response schemas from src/api/v2/domainSchemas.ts (responses
 * strict + `.catchall(z.unknown())`), derived from the handlers.
 * Request bodies are `.partial()` at the route site (the slice-1
 * auth-first rule — schemas document field names/types, the handlers
 * enforce presence with their own statuses/messages).
 *
 * Dead declarations kept (slice-2 precedent — deletion is a later
 * slice's decision): POST /a2a/rpc and GET /api/mcp/servers +
 * GET /api/mcp/tools have no handler branch anywhere in src/ and stay
 * declared with PassthroughResponseSchema and no requestBody.
 */
import { OpenAPIHono, z } from "@hono/zod-openapi";
import { resolveApiCaller } from "@supra/sec/gateway/resolveApiCaller";
import { unauthorizedJson } from "../../../server/routes/apiRefusals";
import { handleCopilotSchedulesWorkerRoutes } from "../../../server/routes/copilotSchedulesWorkerApi";
import { handleEnrichmentWorkerRoutes } from "../../../server/routes/enrichmentWorkerApi";
import { handlePrivacyChainsRoutes } from "../../../server/routes/privacy";
import { handleSearchCopilotWorkerRoutes } from "../../../server/routes/searchCopilotWorkerApi";
import { createWorkerChatContext } from "../../../server/routes/handlers/workerChatContext";
import { handleMcpChatNlqRoutes } from "../../../server/routes/handlers/mcpChatNlq";
import type { Env } from "../../../types";
import {
  AgentCardsResponseSchema,
  AiSearchAgentBodySchema,
  AiSearchAgentResponseSchema,
  AiSearchQueryResponseSchema,
  ChatBodySchema,
  ChatHistoryResponseSchema,
  ChatResponseSchema,
  EnrichmentCalibrationResponseSchema,
  EnrichmentKillswitchBodySchema,
  EnrichmentKillswitchResponseSchema,
  EnrichmentRunBodySchema,
  EnrichmentRunDetailResponseSchema,
  EnrichmentRunIdParamsSchema,
  EnrichmentRunResponseSchema,
  EnrichmentRunsQuerySchema,
  EnrichmentRunsResponseSchema,
  EnrichmentStatusResponseSchema,
  KnowledgeSearchBodySchema,
  KnowledgeSearchResponseSchema,
  MeshRegistryResponseSchema,
  NlqBodySchema,
  NlqResponseSchema,
  PassthroughResponseSchema,
  SearchAgentBodySchema,
} from "../domainSchemas";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "./domainBridge";

const TAG = "MCP, agents & chat";

const wrapCopilot: DomainHandlerFn = (req, env, url, path) =>
  handleCopilotSchedulesWorkerRoutes(req, env, url, path);

const wrapEnrichment: DomainHandlerFn = (req, env, url, path) =>
  handleEnrichmentWorkerRoutes(req, env, url, path);

const wrapA2A: DomainHandlerFn = async (req, env) => {
  const { handleA2A } = await import("../../../a2a");
  return handleA2A(req, env as never);
};

// Issue #8480: POST /api/chat runs the direct Worker turn — D1
// transcript keyed by the verified login, shared ChatTurnContext
// hooks, AgentChatTurnRunner. No Durable Object dispatch; the
// durable Think submission is lost (disclosed in the PR).
const wrapAgentChat: DomainHandlerFn = async (req, env, url) => {
  const caller = await resolveApiCaller(req, env);
  if (!caller) return unauthorizedJson();
  const targetUrl = new URL("/chat" + url.search, "https://agent.internal");
  const forwardReq = new Request(targetUrl, req);
  forwardReq.headers.delete("x-user-login");
  forwardReq.headers.delete("x-principal-kind");
  forwardReq.headers.set("x-user-login", caller.userLogin);
  forwardReq.headers.set("x-principal-kind", caller.principalKind);
  const workerChat = createWorkerChatContext(env, caller.userLogin);
  const res = await handleMcpChatNlqRoutes(
    undefined,
    undefined,
    workerChat.mcpChatNlqDeps,
    forwardReq,
    targetUrl,
    "/chat",
    caller.userLogin,
  );
  return res ?? Response.json({ error: "Chat handler unavailable" }, { status: 500 });
};

// Issue #8480: GET /api/chat/history — the caller's D1 transcript
// (sessionKey = login). The chat tab loads this on mount; live
// turns arrive over the permanent Worker WebSocket.
const wrapChatHistory: DomainHandlerFn = async (req, env) => {
  const caller = await resolveApiCaller(req, env);
  if (!caller) return unauthorizedJson();
  const workerChat = createWorkerChatContext(env, caller.userLogin);
  return Response.json({ messages: await workerChat.history() });
};

export function registerAgentsChatRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  const routes: Array<{
    method: "get" | "post";
    path: string;
    summary: string;
    handler: DomainHandlerFn;
    requestParams?: z.ZodTypeAny;
    requestQuery?: z.ZodTypeAny;
    requestBody?: z.ZodTypeAny;
    responseSchema: z.ZodTypeAny;
  }> = [
    {
      method: "get",
      path: "/.well-known/agent.json",
      summary: "A2A AgentCard discovery document",
      handler: wrapA2A,
      responseSchema: AgentCardsResponseSchema,
    },
    // Dead declaration (slice-2 precedent): no agent named "rpc"
    // exists in the A2A dispatch map, so the edge answers 404
    // "Unknown agent: rpc". Kept declared with the passthrough
    // response and no requestBody; deletion is a later decision.
    {
      method: "post",
      path: "/a2a/rpc",
      summary: "A2A JSON-RPC agent endpoint",
      handler: wrapA2A,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/api/agents/registry",
      summary: "List registered mesh agents",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
      responseSchema: MeshRegistryResponseSchema,
    },
    {
      method: "post",
      path: "/api/chat",
      summary: "Run conversational orchestrator turn",
      handler: wrapAgentChat,
      // Auth-first (.partial()): the handler 400s a body with no
      // user-text message and 401s a missing login with its own
      // messages (mcpChatNlq.ts).
      requestBody: ChatBodySchema.partial(),
      responseSchema: ChatResponseSchema,
    },
    {
      method: "get",
      path: "/api/chat/history",
      summary: "Read caller chat transcript history",
      handler: wrapChatHistory,
      responseSchema: ChatHistoryResponseSchema,
    },
    {
      method: "post",
      path: "/api/nlq",
      summary: "Execute natural language screener/query command",
      handler: wrapCopilot,
      // Auth-first (.partial()): the handler 400s a missing/blank
      // query and 401s a missing login with its own messages
      // (mcpChatNlq.ts).
      requestBody: NlqBodySchema.partial(),
      responseSchema: NlqResponseSchema,
    },
    // Dead declarations (slice-2 precedent): no handler branch
    // serves either path anywhere in src/ (the chat/NLQ handler
    // returns null for them). Kept declared with the passthrough
    // response and no requestBody; deletion is a later decision.
    {
      method: "get",
      path: "/api/mcp/servers",
      summary: "List configured external MCP servers",
      handler: wrapCopilot,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/api/mcp/tools",
      summary: "List discovered MCP server tools",
      handler: wrapCopilot,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "post",
      path: "/api/search/agent",
      summary: "Search agent index",
      handler: (req, env, url, path) => handleSearchCopilotWorkerRoutes(req, env, url, path),
      // Auth-first (.partial()): the handler 400s a missing/blank
      // query and 401s a missing login with its own messages
      // (searchHub.ts).
      requestBody: SearchAgentBodySchema.partial(),
      responseSchema: AiSearchQueryResponseSchema,
    },
    {
      method: "post",
      path: "/api/search/knowledge",
      summary: "Search knowledge base",
      handler: (req, env, url, path) => handleSearchCopilotWorkerRoutes(req, env, url, path),
      // Auth-first (.partial()): the handler 400s a missing/blank
      // query and 401s a missing login with its own messages
      // (searchHub.ts).
      requestBody: KnowledgeSearchBodySchema.partial(),
      responseSchema: KnowledgeSearchResponseSchema,
    },
    {
      method: "post",
      path: "/api/search/ai-agent",
      summary: "Run AI agent search turn",
      handler: (req, env, url, path) => handleSearchCopilotWorkerRoutes(req, env, url, path),
      // Auth-first (.partial()): the handler 400s a missing/blank
      // query and 401s a missing login with its own messages
      // (searchHub.ts).
      requestBody: AiSearchAgentBodySchema.partial(),
      responseSchema: AiSearchAgentResponseSchema,
    },
    {
      method: "get",
      path: "/api/enrichment/status",
      summary: "Read enrichment pipeline status",
      handler: wrapEnrichment,
      responseSchema: EnrichmentStatusResponseSchema,
    },
    {
      method: "get",
      path: "/api/enrichment/runs",
      summary: "List enrichment runs",
      handler: wrapEnrichment,
      requestQuery: EnrichmentRunsQuerySchema,
      responseSchema: EnrichmentRunsResponseSchema,
    },
    {
      method: "get",
      path: "/api/enrichment/runs/{id}",
      summary: "Get enrichment run by ID",
      handler: wrapEnrichment,
      requestParams: EnrichmentRunIdParamsSchema,
      responseSchema: EnrichmentRunDetailResponseSchema,
    },
    {
      method: "post",
      path: "/api/enrichment/run",
      summary: "Trigger enrichment run",
      handler: wrapEnrichment,
      // Auth-first (.partial()): the handler 400s a missing jobId
      // and a missing/empty symbols array with its own messages
      // (enrichment.ts).
      requestBody: EnrichmentRunBodySchema.partial(),
      responseSchema: EnrichmentRunResponseSchema,
    },
    {
      method: "post",
      path: "/api/enrichment/killswitch",
      summary: "Toggle enrichment killswitch",
      handler: wrapEnrichment,
      // Auth-first (.partial()): the handler 400s a missing body
      // and a state other than "halted" / "clear" with its own
      // messages (enrichment.ts).
      requestBody: EnrichmentKillswitchBodySchema.partial(),
      responseSchema: EnrichmentKillswitchResponseSchema,
    },
    {
      method: "get",
      path: "/api/enrichment/calibration",
      summary: "Read enrichment calibration snapshot",
      handler: wrapEnrichment,
      responseSchema: EnrichmentCalibrationResponseSchema,
    },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG, responseSchema: r.responseSchema });
  }
}

const agentsChatApp = createDomainOpenApiApp();
registerAgentsChatRoutes(agentsChatApp);

export async function handleUnifiedAgentsChatRoutes(
  request: Request,
  env: Env,
  _url: URL,
  _path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  return dispatchOpenApiDomainApp(agentsChatApp, request, env, ctx);
}

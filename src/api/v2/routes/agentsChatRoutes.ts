/**
 * Unified OpenAPIHono Agents, Chat, Search & Enrichment routes
 * (Domain #7 of docs/architecture/application/api-domains.md; #7347 / #7352 Wave 3B).
 */
import { OpenAPIHono, z } from "@hono/zod-openapi";
import { resolveApiCaller } from "../../../server/resolveApiCaller";
import { actorGateway } from "../../../services/cloudflareActorGateway";
import { unauthorizedJson } from "../../../server/routes/apiRefusals";
import { handleCopilotSchedulesWorkerRoutes } from "../../../server/routes/copilotSchedulesWorkerApi";
import { handleEnrichmentWorkerRoutes } from "../../../server/routes/enrichmentWorkerApi";
import { handlePrivacyChainsRoutes } from "../../../server/routes/privacy";
import { handleSearchCopilotWorkerRoutes } from "../../../server/routes/searchCopilotWorkerApi";
import type { Env } from "../../../types";
import { GenericDomainRecordSchema, GenericDomainRequestSchema } from "../domainSchemas";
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

const wrapAgentChat: DomainHandlerFn = async (req, env, url) => {
  const caller = await resolveApiCaller(req, env);
  if (!caller) return unauthorizedJson();
  const targetUrl = new URL("/chat" + url.search, "https://agent.internal");
  const forwardReq = new Request(targetUrl, req);
  forwardReq.headers.delete("x-user-login");
  forwardReq.headers.delete("x-principal-kind");
  forwardReq.headers.set("x-user-login", caller.userLogin);
  forwardReq.headers.set("x-principal-kind", caller.principalKind);
  return actorGateway.dispatch(env.ORCHESTRATOR_AGENT, caller.userLogin, forwardReq);
};

export function registerAgentsChatRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  const routes: Array<{
    method: "get" | "post";
    path: string;
    summary: string;
    handler: DomainHandlerFn;
    requestBody?: z.ZodTypeAny;
  }> = [
    { method: "get", path: "/.well-known/agent.json", summary: "A2A AgentCard discovery document", handler: wrapA2A },
    { method: "post", path: "/a2a/rpc", summary: "A2A JSON-RPC agent endpoint", handler: wrapA2A, requestBody: GenericDomainRequestSchema },
    {
      method: "get",
      path: "/api/agents/registry",
      summary: "List registered mesh agents",
      handler: (req, env, url, path) => handlePrivacyChainsRoutes(req, env, url, path),
    },
    {
      method: "post",
      path: "/api/chat",
      summary: "Run conversational orchestrator turn",
      handler: wrapAgentChat,
      requestBody: GenericDomainRequestSchema,
    },
    { method: "post", path: "/api/nlq", summary: "Execute natural language screener/query command", handler: wrapCopilot, requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/api/mcp/servers", summary: "List configured external MCP servers", handler: wrapCopilot },
    { method: "get", path: "/api/mcp/tools", summary: "List discovered MCP server tools", handler: wrapCopilot },
    {
      method: "post",
      path: "/api/search/agent",
      summary: "Search agent index",
      handler: (req, env, url, path) => handleSearchCopilotWorkerRoutes(req, env, url, path),
      requestBody: GenericDomainRequestSchema,
    },
    {
      method: "post",
      path: "/api/search/knowledge",
      summary: "Search knowledge base",
      handler: (req, env, url, path) => handleSearchCopilotWorkerRoutes(req, env, url, path),
      requestBody: GenericDomainRequestSchema,
    },
    {
      method: "post",
      path: "/api/search/ai-agent",
      summary: "Run AI agent search turn",
      handler: (req, env, url, path) => handleSearchCopilotWorkerRoutes(req, env, url, path),
      requestBody: GenericDomainRequestSchema,
    },
    { method: "get", path: "/api/enrichment/status", summary: "Read enrichment pipeline status", handler: wrapEnrichment },
    { method: "get", path: "/api/enrichment/runs", summary: "List enrichment runs", handler: wrapEnrichment },
    { method: "get", path: "/api/enrichment/runs/{id}", summary: "Get enrichment run by ID", handler: wrapEnrichment },
    { method: "post", path: "/api/enrichment/run", summary: "Trigger enrichment run", handler: wrapEnrichment, requestBody: GenericDomainRequestSchema },
    { method: "post", path: "/api/enrichment/killswitch", summary: "Toggle enrichment killswitch", handler: wrapEnrichment, requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/api/enrichment/calibration", summary: "Read enrichment calibration snapshot", handler: wrapEnrichment },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG, responseSchema: GenericDomainRecordSchema });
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

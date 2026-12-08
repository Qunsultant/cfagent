/**
 * Unified OpenAPIHono Messaging & Social routes
 * (Domain #9 of docs/architecture/application/api-domains.md; #7347 / #7352 Wave 3B).
 */
import { OpenAPIHono, z } from "@hono/zod-openapi";
import { createIngressThrottle } from "../../ingress";
import {
  handleMessagingSagaRoutes,
  handleMessagingSlackRoutes,
  handleMessagingSocialRoutes,
} from "../../../server/routes/messaging";
import type { Env } from "../../../types";
import { GenericDomainRecordSchema, GenericDomainRequestSchema } from "../domainSchemas";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "./domainBridge";

const TAG = "Messaging & social";

const wrapSocial: DomainHandlerFn = (req, env, url, path) =>
  handleMessagingSocialRoutes(req, env, url, path);

const wrapSlack: DomainHandlerFn = (req, env, url, path) =>
  handleMessagingSlackRoutes(req, env, url, path);

const wrapNlqWebhook: DomainHandlerFn = (req, env, url, path) =>
  handleMessagingSagaRoutes(req, env, url, path, createIngressThrottle(req));

export function registerMessagingSocialRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  const routes: Array<{
    method: "get" | "post";
    path: string;
    summary: string;
    handler: DomainHandlerFn;
    requestBody?: z.ZodTypeAny;
  }> = [
    { method: "get", path: "/api/social/brief", summary: "Read latest social media brief", handler: wrapSocial },
    { method: "post", path: "/api/social/brief", summary: "Generate social media brief", handler: wrapSocial, requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/api/social/approval", summary: "Read pending social post approval", handler: wrapSocial },
    { method: "post", path: "/api/social/approval", summary: "Submit social approval decision", handler: wrapSocial, requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/api/social/approvals", summary: "List social approvals", handler: wrapSocial },
    { method: "get", path: "/api/social/posts", summary: "List published social posts", handler: wrapSocial },
    { method: "get", path: "/api/social/token-health", summary: "Check OAuth social token health", handler: wrapSocial },
    { method: "post", path: "/slack/commands", summary: "Handle Slack slash commands", handler: wrapSlack },
    { method: "post", path: "/slack/slash", summary: "Handle Slack slash alias", handler: wrapSlack },
    { method: "post", path: "/slack", summary: "Handle Slack webhook", handler: wrapSlack },
    { method: "post", path: "/slack/events", summary: "Handle Slack Events API callback", handler: wrapSlack },
    { method: "post", path: "/slack/interactions", summary: "Handle Slack interactive payload", handler: wrapSlack },
    { method: "get", path: "/slack/install", summary: "Begin Slack OAuth app install", handler: wrapSlack },
    { method: "get", path: "/slack/oauth_callback", summary: "Complete Slack OAuth app callback", handler: wrapSlack },
    { method: "post", path: "/nlq/webhook", summary: "Handle signed NLQ webhook (bare alias)", handler: wrapNlqWebhook },
    { method: "post", path: "/api/nlq/webhook", summary: "Handle signed NLQ webhook", handler: wrapNlqWebhook },
    { method: "post", path: "/api/trading/nlq/webhook", summary: "Handle signed trading NLQ webhook", handler: wrapNlqWebhook },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG, responseSchema: GenericDomainRecordSchema });
  }
}

const messagingSocialApp = createDomainOpenApiApp();
registerMessagingSocialRoutes(messagingSocialApp);

export async function handleUnifiedMessagingSocialRoutes(
  request: Request,
  env: Env,
  _url: URL,
  _path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  return dispatchOpenApiDomainApp(messagingSocialApp, request, env, ctx);
}

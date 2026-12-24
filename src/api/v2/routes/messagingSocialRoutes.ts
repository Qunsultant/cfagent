/**
 * Unified OpenAPIHono Messaging & Social routes
 * (Domain #9 of docs/architecture/domains/application/api-domains.md; #7347 / #7352 Wave 3B).
 */
import { OpenAPIHono, z } from "@hono/zod-openapi";
import { createIngressThrottle } from "../../ingress";
import { nlqWebhookBodySchema } from "../../ingressSchemas";
import {
  handleMessagingSagaRoutes,
  handleMessagingSlackRoutes,
  handleMessagingSocialRoutes,
} from "../../../server/routes/messaging";
import type { Env } from "../../../types";
import {
  NlqWebhookResponseSchema,
  PassthroughResponseSchema,
  SlackInteractionResponseSchema,
  SlackUrlVerificationResponseSchema,
  SocialApprovalBodySchema,
  SocialApprovalResponseSchema,
  SocialApprovalsResponseSchema,
  SocialBriefBodySchema,
  SocialBriefCreateResponseSchema,
  SocialBriefResponseSchema,
  SocialDateQuerySchema,
  SocialPostsResponseSchema,
  SocialTokenHealthResponseSchema,
} from "../domainSchemas";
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
  // #7388 slice 1: strict per-field schemas. Slack commands/slash
  // dispatch opaquely to the orchestrator agent (DO), so they carry
  // the passthrough response. Slack install / oauth_callback redirect
  // (302). GET /api/social/approval answers 405 (POST only). NLQ
  // reuses the handler's own nlqWebhookBodySchema (REST+MCP parity:
  // the same Zod input the handler validates with).
  const routes: Array<{
    method: "get" | "post";
    path: string;
    summary: string;
    handler: DomainHandlerFn;
    requestQuery?: z.ZodTypeAny;
    requestBody?: z.ZodTypeAny;
    responseSchema: z.ZodTypeAny;
  }> = [
    { method: "get", path: "/api/social/brief", summary: "Read latest social media brief", handler: wrapSocial, requestQuery: SocialDateQuerySchema, responseSchema: SocialBriefResponseSchema },
    { method: "post", path: "/api/social/brief", summary: "Generate social media brief", handler: wrapSocial, requestBody: SocialBriefBodySchema, responseSchema: SocialBriefCreateResponseSchema },
    { method: "get", path: "/api/social/approval", summary: "Read pending social post approval", handler: wrapSocial, responseSchema: PassthroughResponseSchema },
    { method: "post", path: "/api/social/approval", summary: "Submit social approval decision", handler: wrapSocial, requestBody: SocialApprovalBodySchema, responseSchema: SocialApprovalResponseSchema },
    { method: "get", path: "/api/social/approvals", summary: "List social approvals", handler: wrapSocial, requestQuery: SocialDateQuerySchema, responseSchema: SocialApprovalsResponseSchema },
    { method: "get", path: "/api/social/posts", summary: "List published social posts", handler: wrapSocial, requestQuery: SocialDateQuerySchema, responseSchema: SocialPostsResponseSchema },
    { method: "get", path: "/api/social/token-health", summary: "Check OAuth social token health", handler: wrapSocial, responseSchema: SocialTokenHealthResponseSchema },
    { method: "post", path: "/slack/commands", summary: "Handle Slack slash commands", handler: wrapSlack, responseSchema: PassthroughResponseSchema },
    { method: "post", path: "/slack/slash", summary: "Handle Slack slash alias", handler: wrapSlack, responseSchema: PassthroughResponseSchema },
    { method: "post", path: "/slack", summary: "Handle Slack webhook", handler: wrapSlack, responseSchema: SlackUrlVerificationResponseSchema },
    { method: "post", path: "/slack/events", summary: "Handle Slack Events API callback", handler: wrapSlack, responseSchema: SlackUrlVerificationResponseSchema },
    { method: "post", path: "/slack/interactions", summary: "Handle Slack interactive payload", handler: wrapSlack, responseSchema: SlackInteractionResponseSchema },
    { method: "get", path: "/slack/install", summary: "Begin Slack OAuth app install", handler: wrapSlack, responseSchema: PassthroughResponseSchema },
    { method: "get", path: "/slack/oauth_callback", summary: "Complete Slack OAuth app callback", handler: wrapSlack, responseSchema: PassthroughResponseSchema },
    // NLQ webhook bodies use the handler schema with all fields optional
    // (#7388 slice 1): the handler verifies the HMAC signature (401)
    // BEFORE its own safeParse, which maps a missing/invalid timestamp
    // to 401 and a missing query to 400 with the handler's exact messages.
    // A strict route schema would newly 400 both cases with a ZodError
    // body. The handler's own nlqWebhookBodySchema (src/api/ingressSchemas.ts)
    // still enforces presence/shape; the route schema only documents it.
    { method: "post", path: "/nlq/webhook", summary: "Handle signed NLQ webhook (bare alias)", handler: wrapNlqWebhook, requestBody: nlqWebhookBodySchema.partial(), responseSchema: NlqWebhookResponseSchema },
    { method: "post", path: "/api/nlq/webhook", summary: "Handle signed NLQ webhook", handler: wrapNlqWebhook, requestBody: nlqWebhookBodySchema.partial(), responseSchema: NlqWebhookResponseSchema },
    { method: "post", path: "/api/trading/nlq/webhook", summary: "Handle signed trading NLQ webhook", handler: wrapNlqWebhook, requestBody: nlqWebhookBodySchema.partial(), responseSchema: NlqWebhookResponseSchema },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG });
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

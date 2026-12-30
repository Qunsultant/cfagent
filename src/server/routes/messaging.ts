/**
 * Messaging & social branches for the Worker entry (src/server.ts).
 *
 * Slice 6 of Qunsultant/cfagent#2902 — moves only. Each handler below is a
 * verbatim block moved out of handleFetch, in its original position in the
 * dispatch chain; it returns null when no branch matches so handleFetch
 * falls through to the next delegation exactly as the inline chain did.
 * Branch lines keep their original indentation on purpose: re-indenting
 * would shift lines inside template literals and change response bytes.
 *
 * Handler signatures take the handleFetch locals the branches used
 * (request, env, url, path); shared auth comes from ../auth. The saga
 * handler additionally takes the handleFetch ingress `throttle`, which
 * the NLQ webhook branch passes to handleNlqWebhookRequest.
 */

import type { Env } from "../../types";
import { unauthorizedJson } from "./apiRefusals";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";
import { handleBrowserHttpRequest } from "../../agents/browserA2aDispatch";
import { handleSlackHttpRequest, handleSlackTradingIngress } from "@supra/pub";
import { handleSandboxHttpRequest } from "../../agents/sandboxA2aDispatch";
import { isFeatureEnabled, createFeatureDisabledResponse, matchFeatureForRoute } from "../../config/featureFlags";
import { timingSafeEqual, gateSlackRequest } from "@supra/sec/throttle/webhookSecurity";
import { createIngressThrottle, pickWebhookSignature } from "../../api/ingress";
import { handleCoreHealthRoutes } from "../../server/routes/core";
import { isAllowedOrigin, requireAuth } from "@supra/sec/doors/auth";
import { handleSocialSlackInteraction, parseSocialAction } from "@supra/pub/delivery";
import {
  buildSocialEnv,
  createMemoryDryRunSink,
  ETradeWebhookService,
} from "@supra/pub";
import { createSocialStoresFromEnv } from "@supra/pub";
import { createWorkerChatContext } from "./handlers/workerChatContext";
import { handleMcpChatNlqRoutes } from "./handlers/mcpChatNlq";
import { ETradeSlackTradingService, resolvePrincipal, slackPrincipalLinkStoreFromEnv, ETradeEmailTradingService } from "../../trading";
import { sanitizeInboundText } from "@supra/sec/throttle/promptInjectionSanitize";
import { nlqWebhookBodySchema } from "../../api/ingressSchemas";
import { deriveNlqNonce, sharedMemoryReplayStore, validateEmailRecipient } from "@supra/sec/throttle/webhookReplay";

import { createStructuredLogger } from "../../supra/supraobs/core/structuredLogger";
import { createObservabilitySink } from "../../supra/supraobs/ports/createObservabilityPorts";

/**
 * Slice 6 of Qunsultant/cfagent#2902 (Messaging & social) — moves only.
 * The NLQ inbound webhook's single-owner handler and its service
 * identity, moved with this slice per contract §2.5 (its only caller
 * is the NLQ webhook branches in handleMessagingSagaRoutes below).
 * Verbatim from src/server.ts, in its original position relative to
 * the moved branches: module level, before handleFetch.
 */
/**
 * Issue #2412 (Agent Mesh S13, G10): the NLQ webhook channel's service
 * identity. The webhook caller is authenticated by HMAC as a SYSTEM
 * caller, not as a user: when the caller asserts a well-formed userId,
 * the run is attributed to the namespaced principal
 * `nlq_webhook_<userId>`; when it asserts none, the run lands on this
 * named service identity — the channel's own instance, not a person's
 * login and not a shared user account. The value is the historical
 * instance name (renaming it would orphan the instance's existing
 * NLQ state); S13's change is to name the posture in code and in the
 * mesh channel registry (src/agents/registry.ts), not to move state.
 */
const NLQ_WEBHOOK_SERVICE_LOGIN = "nlq_webhook";

/**
 * Issue #313: single-owner handler for the NLQ inbound webhook.
 * All three advertised spellings — /nlq/webhook, /api/trading/nlq/webhook,
 * /api/nlq/webhook — delegate here so the logic (throttle, signature
 * verification, replay protection, forwarding) exists exactly once and
 * behaves byte-identically for every spelling.
 */
async function handleNlqWebhookRequest(
  request: Request,
  env: Env,
  throttle: (route: string, maxRequests: number, windowMs: number) => Response | null
): Promise<Response> {
  // Issue #241: this route fans out to the NLQ planner + optional email —
  // throttle per source IP before touching the body.
  const limited = throttle("nlq_webhook", 30, 60_000);
  if (limited) return limited;
  if (!env.INBOUND_NLQ_WEBHOOK_SECRET) {
    return Response.json({ error: "INBOUND_NLQ_WEBHOOK_SECRET is not configured." }, { status: 503 });
  }
  const rawBody = await request.text();
  if (rawBody.length > 128_000) return Response.json({ error: "Webhook payload exceeds 128 KB." }, { status: 413 });
  const verifier = new ETradeWebhookService(undefined, env, NLQ_WEBHOOK_SERVICE_LOGIN);
  // #1768: unified webhook signature header lookup — the same secret
  // and HMAC verification, accepting any known carrier spelling
  // (X-Signature-256 first, then the x-hub/x-signature aliases).
  const pickedSignature = pickWebhookSignature(request.headers);
  const isValid = await verifier.verifySignature(
    rawBody,
    pickedSignature?.value ?? null,
    env.INBOUND_NLQ_WEBHOOK_SECRET,
  );
  if (!isValid) return Response.json({ error: "Invalid NLQ webhook signature." }, { status: 401 });

  let body: { query?: unknown; emailTo?: unknown; userId?: unknown; timestamp?: unknown };
  try {
    body = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  // #1768 (F-39): zod shape validation replaces manual property
  // parsing for the ingress body. Messages/statuses below are
  // unchanged — the schema only rejects wrong-typed fields and
  // non-object bodies (which previously threw on body.query and
  // surfaced as a 500) with the handler's existing messages.
  const shaped = nlqWebhookBodySchema.safeParse(body);
  if (!shaped.success) {
    const field = shaped.error.issues[0]?.path[0];
    if (field === "timestamp") {
      return Response.json({ error: "Webhook timestamp is missing, invalid, or expired." }, { status: 401 });
    }
    if (field === "emailTo") {
      return Response.json({ error: "emailTo must be a valid email address." }, { status: 400 });
    }
    return Response.json({ error: "A non-empty query string is required." }, { status: 400 });
  }
  body = shaped.data;
  if (typeof body.query !== "string" || !body.query.trim()) {
    return Response.json({ error: "A non-empty query string is required." }, { status: 400 });
  }
  // #1763 (SEC-005): sanitize the webhook query at entry — marker
  // defuse + control-strip — before the nonce, the forward, and any
  // prompt assembly downstream. Legitimate queries pass verbatim.
  // (Local const, not a re-read of body.query: the declared type
  // is unknown, so downstream uses must go through this variable.)
  const sanitizedQuery = sanitizeInboundText((body.query as string).trim());
  body.query = sanitizedQuery;
  if (typeof body.timestamp !== "string" || !Number.isFinite(Date.parse(body.timestamp)) ||
    Math.abs(Date.now() - Date.parse(body.timestamp)) > 5 * 60 * 1000) {
    return Response.json({ error: "Webhook timestamp is missing, invalid, or expired." }, { status: 401 });
  }
  if (sanitizedQuery.length > 4_000) return Response.json({ error: "Query must be 4,000 characters or fewer." }, { status: 413 });
  if (body.emailTo !== undefined &&
    (typeof body.emailTo !== "string" || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(body.emailTo.trim()))) {
    return Response.json({ error: "emailTo must be a valid email address." }, { status: 400 });
  }
  // Issue #143 P0: emailTo domain allowlist. When
  // EMAIL_TO_ALLOWED_DOMAINS is configured, only listed domains are
  // accepted; otherwise behavior is unchanged (format check only).
  if (typeof body.emailTo === "string" && body.emailTo.trim()) {
    const emailCheck = validateEmailRecipient(body.emailTo, env.EMAIL_TO_ALLOWED_DOMAINS);
    if (!emailCheck.ok) return Response.json({ error: emailCheck.reason }, { status: 400 });
  }
  // Issue #143 P0: replay protection. This edge route has no ORM, so
  // the nonce claim uses the isolate-scoped fallback store; HMAC +
  // the 5-minute timestamp window above remain the primary controls.
  const nlqNonce = await deriveNlqNonce(
    sanitizedQuery,
    typeof body.emailTo === "string" ? body.emailTo.trim() : undefined,
    body.timestamp
  );
  if (await sharedMemoryReplayStore().claim(nlqNonce, "nlq")) {
    return Response.json({ error: "Duplicate NLQ webhook event rejected (replay protection)." }, { status: 409 });
  }
  const userLogin = typeof body.userId === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(body.userId)
    ? `nlq_webhook_${body.userId}`
    : NLQ_WEBHOOK_SERVICE_LOGIN;
  const target = new URL("/nlq", "https://agent.internal");
  const forwarded = new Request(target, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-user-login": userLogin,
      "x-nlq-source": "webhook",
    },
    body: JSON.stringify({ query: sanitizedQuery }),
  });
  // Issue #8480: NLQ webhook executes in the Worker via
  // handleMcpChatNlqRoutes (sessionKey = the webhook principal);
  // no Durable Object dispatch.
  const workerChat = createWorkerChatContext(env, userLogin);
  const response =
    (await handleMcpChatNlqRoutes(
      undefined,
      undefined,
      workerChat.mcpChatNlqDeps,
      forwarded,
      target,
      "/nlq",
      userLogin,
    )) ?? Response.json({ error: "NLQ handler unavailable" }, { status: 500 });
  if (!response.ok) return response;
  const result = await response.json() as Record<string, unknown>;

  if (typeof body.emailTo === "string" && body.emailTo.trim()) {
    const plan = result.plan as { operation?: string; domain?: string; tradingData?: { action?: string }; scheduleData?: { action?: string }; agenticPaymentsData?: { action?: string } } | undefined;
    const action = plan?.tradingData?.action || plan?.scheduleData?.action || plan?.agenticPaymentsData?.action;
    const emailAllowed = plan?.domain !== "agentic_payments" &&
      !["preview_order", "execute_order", "watchlist_save", "create", "cancel", "paid_scan", "paid_research"].includes(action || "");
    if (!emailAllowed) return Response.json({ ...result, emailDelivery: "not sent for an action request" });
    const recipient = body.emailTo.trim();
    const emailAgent = new ETradeEmailTradingService(env, undefined, userLogin);
    const summary = typeof result.summary === "string" ? result.summary : "NLQ request processed.";
    const rows = Array.isArray(result.rows) ? result.rows : [];
    const text = `${summary}\n\n${JSON.stringify(rows, null, 2)}`;
    const safeText = text.replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
    })[character] || character);
    const sent = await emailAgent.sendOutboundEmail(
      recipient,
      "NLQ webhook response",
      `<h2>NLQ response</h2><pre>${safeText}</pre>`,
      text,
    );
    if (!sent) return Response.json({ error: "NLQ succeeded, but email delivery failed." }, { status: 502 });
  }
  return Response.json(result);
}

/**
 * Slice 6 of Qunsultant/cfagent#2902 (Messaging & social) — moves only.
 * The saga / NLQ / QA / memory family of handleFetch, verbatim and in
 * original order: /api/saga/journey-gates, /api/saga/journey-decision,
 * /api/saga/start, /api/saga/<id>/status, /nlq/webhook,
 * /api/trading/nlq/webhook, /api/nlq/webhook (all three spellings
 * delegate to handleNlqWebhookRequest, moved with this slice),
 * /api/qa/investigate, /api/memory/search. Returns null when no branch
 * matches, so handleFetch falls through to the next delegation exactly
 * as the inline chain did. The `throttle` parameter is the handleFetch
 * ingress throttle the NLQ branch passes to handleNlqWebhookRequest.
 */
export async function handleMessagingSagaRoutes(request: Request, env: Env, url: URL, path: string, throttle: (route: string, maxRequests: number, windowMs: number) => Response | null): Promise<Response | null> {
    // Issue #3515 S3 batch 6, #5587 — env-wired logger: the sink is built
    // from the request's env so events reach the Analytics Engine
    // `observability` dataset; a module-level logger built with an empty
    // env is console-only (the binding is construction-time).
    const structuredLog = createStructuredLogger(createObservabilitySink(env), {
      component: "server/routes/messaging",
    });
    // Issue #2041 S2: saga journey-gate routes (panel + chat
    // surfaces). Session login comes from requireAuth; the
    // handler 401s when absent (never a synthetic identity).
    if (path === "/api/saga/journey-gates" || path === "/api/saga/journey-decision") {
      const { handleSagaJourneyRoutes } = await import("./handlers/sagaJourney");
      const session = await requireAuth(request, env).catch(() => null);
      const sagaJourneyResponse = await handleSagaJourneyRoutes(
        request,
        url,
        path,
        env,
        session?.githubLogin ?? null,
      );
      if (sagaJourneyResponse) return sagaJourneyResponse;
    }

    // Issue #2041 S4: saga entry + status routes. Same placement
    // as the journey branch (before the feature gate): the entry
    // route enforces its own monetization flag (403 when OFF),
    // and the status route is deliberately NOT flag-gated (a read
    // path for one's own sagas must survive a flag flip).
    if (path === "/api/saga/start" || /^\/api\/saga\/[^/]+\/status$/.test(path)) {
      const { handleSagaEntryRoutes } = await import("./handlers/sagaEntry");
      const { handleSagaStatusRoutes } = await import("./handlers/sagaStatus");
      const session = await requireAuth(request, env).catch(() => null);
      const login = session?.githubLogin ?? null;
      const sagaEntryResponse = await handleSagaEntryRoutes(
        request,
        url,
        path,
        env,
        login,
      );
      if (sagaEntryResponse) return sagaEntryResponse;
      const sagaStatusResponse = await handleSagaStatusRoutes(
        request,
        url,
        path,
        env,
        login,
      );
      if (sagaStatusResponse) return sagaStatusResponse;
    }

    // Issue #1806: Server-side feature flag enforcement (default-closed, fail-closed).
    // An endpoint for a disabled feature is completely unreachable (HTTP 404 FEATURE_DISABLED).
    const gatedFeature = matchFeatureForRoute(path);
    if (gatedFeature) {
      const session = await requireAuth(request, env).catch(() => null);
      const isEnabled = await isFeatureEnabled(env, gatedFeature, {
        userLogin: session?.githubLogin,
      });
      if (!isEnabled) {
        return createFeatureDisabledResponse(gatedFeature, 404);
      }
    }

    if ((path === "/nlq/webhook" || path === "/api/trading/nlq/webhook" || path === "/api/nlq/webhook") && request.method === "POST") {
      // Issue #313: advertised /api spelling — same handler, no forked logic.
      return handleNlqWebhookRequest(request, env, throttle);
    }

    // Issue #8143 — Browser/Slack/Sandbox DO classes retired (v21);
    // their HTTP surfaces are Worker-served at the same SDK-routed
    // path shape, behind the same session gate the SDK routing
    // applied. No WebSocket chat existed on them.
    const workerAgentHttp = path.match(/^\/agents\/(browser-agent|slack-agent|sandbox-agent)\//);
    if (workerAgentHttp) {
      const session = await requireAuth(request, env);
      if (!session) return unauthorizedJson();
      if (workerAgentHttp[1] === "browser-agent") return handleBrowserHttpRequest(env, request);
      if (workerAgentHttp[1] === "slack-agent") return handleSlackHttpRequest(env, request);
      return handleSandboxHttpRequest(env, request);
    }

    // Issue #8480: permanent Worker WebSocket chat — replaces
    // Agents SDK routeAgentRequest dispatch to the per-login DO.
    // Paths: /api/chat/ws (the chat tab) and the legacy
    // /agents/orchestrator-agent/<login> shape, Worker-served with
    // the same CSWSH origin check + session gate routeAgentRequest
    // applied; a legacy-path login must equal the session login.
    const legacyChatWs = path.match(/^\/agents\/orchestrator-agent\/([^/]+)\/?$/);
    if (path === "/api/chat/ws" || legacyChatWs) {
      if (!isAllowedOrigin(request, env)) {
        return new Response("Forbidden: Invalid Origin", { status: 403 });
      }
      const session = await requireAuth(request, env);
      if (!session) return unauthorizedJson();
      if (legacyChatWs && decodeURIComponent(legacyChatWs[1]) !== session.githubLogin) {
        return new Response("Forbidden: chat instance is not the session login", { status: 403 });
      }
      if (request.headers.get("Upgrade") !== "websocket") {
        return Response.json(
          { error: "Chat WebSocket upgrade required; history is GET /api/chat/history" },
          { status: 426 },
        );
      }
      return createWorkerChatContext(env, session.githubLogin).acceptWebSocket(request);
    }
    // #7780: login/public/etrade doors dispatch once via the
    // unified auth-public domain app; no second call here.
    // Slice 2 (#2902): /health + /api/health moved to src/server/routes/core.ts.
    const healthResponse = await handleCoreHealthRoutes(request, env, url, path);
    if (healthResponse) return healthResponse;

    // Issue #162 — QA self-healing: LLM investigation of a post-deploy failure.
    // Called by scripts/qa/smoke/qa-smoke.mjs after filing the GitHub issue; the
    // returned diagnosis is posted as an issue comment for human supervision.
    // #1754 gate-coverage audit: this route was reachable with NO
    // authentication at all — any caller could spend LLM inference with
    // arbitrary input. It now requires a valid app session OR the
    // dedicated service token QA_INVESTIGATE_TOKEN (Bearer, timing-safe
    // compare, fail-closed when unset). The token is deliberately NOT
    // the A2A invocation token: QA diagnostics and agent dispatch are
    // different trust domains and must not share a credential. The
    // token is platform-set (owner action); it is never
    // user/session/run-configurable, so no caller can disable their
    // own gate. The gate runs before body parsing, so an unauthenticated
    // caller triggers no LLM work at all.
    if (path === "/api/qa/investigate" && request.method === "POST") {
      const session = await requireAuth(request, env).catch(() => null);
      if (!session) {
        const expected = (env as any).QA_INVESTIGATE_TOKEN as string | undefined;
        const authHeader = request.headers.get("authorization") ?? "";
        const presented = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
        if (!expected || !presented || !timingSafeEqual(presented, expected)) {
          structuredLog.warn("messaging.qa_investigate_denied", { message: "[qa-investigate] denied: no session and no valid service token" });
          return Response.json({ error: "Unauthorized: a valid session or service token is required." }, { status: 401 });
        }
      }
      const body = (await request.json().catch(() => null)) as {
        operation?: unknown;
        errorClass?: unknown;
        detail?: unknown;
        runLink?: unknown;
      } | null;
      const operation = typeof body?.operation === "string" ? body.operation.slice(0, 200) : "";
      const errorClass = typeof body?.errorClass === "string" ? body.errorClass.slice(0, 200) : "";
      const detail = typeof body?.detail === "string" ? body.detail.slice(0, 8000) : "";
      const runLink = typeof body?.runLink === "string" ? body.runLink.slice(0, 500) : undefined;
      if (!operation || !errorClass || !detail) {
        return Response.json(
          { error: "operation, errorClass, and detail are required." },
          { status: 400 }
        );
      }
      const { investigateQAFailure } = await import("../../supra/supraops/qa/investigate");
      const investigation = await investigateQAFailure(env as any, {
        operation,
        errorClass,
        detail,
        runLink,
      });
      return Response.json({ ok: true, investigation });
    }

    // Issue #164 — VectorMemory browser: semantic search over past outcomes.
    // Also serves as the live-accumulation check: non-empty results prove
    // vectors are landing in the index.
    if (path === "/api/memory/search" && request.method === "POST") {
      // #1754 gate-coverage audit: this route was reachable with NO
      // authentication — only a per-caller throttle stood between an
      // anonymous caller and stored vector-memory outcomes. The only
      // in-app caller (src/client/memoryApi.ts) runs same-origin and
      // already sends the session cookie, so a session gate closes the
      // route without changing any legitimate call path.
      const session = await requireAuth(request, env);
      if (!session) return Response.json({ error: "Unauthorized: Please log in." }, { status: 401 });
      // Issue #241: vector search is billed per query — throttle per caller.
      // #1768: the bucket key uses the server-verified session login
      // (never the caller header), so distinct users behind one IP
      // keep separate buckets and a fake login mints nothing.
      const limited = createIngressThrottle(request, { verifiedLogin: session.githubLogin })(
        "memory_search",
        60,
        60_000,
      );
      if (limited) return limited;
      const body = (await request.json().catch(() => null)) as {
        query?: unknown;
        topK?: unknown;
        operationFilter?: unknown;
      } | null;
      const query = typeof body?.query === "string" ? body.query.slice(0, 1000) : "";
      const topK = typeof body?.topK === "number" ? body.topK : 10;
      const operationFilter =
        typeof body?.operationFilter === "string" && body.operationFilter
          ? body.operationFilter.slice(0, 120)
          : undefined;
      if (!query) {
        return Response.json({ error: "query is required." }, { status: 400 });
      }
      if (!env.AI || !env.VECTOR_MEMORY) {
        return Response.json({ error: "Vector memory is not configured." }, { status: 503 });
      }
      const { vectorMemoryForEnv } = await import("../../memory/vector-memory");
      const vm = vectorMemoryForEnv(env, env.VECTOR_MEMORY);
      const chunks = await vm.recallForPlan(query, operationFilter, topK);
      // Issue #1740 (Hybrid RAG): additive graph expansion. The
      // dense leg above is unchanged; when AgentDB is bound, the
      // same query gains graph-adjacent market context. Unbound
      // or failed graph means chunks-only, exactly as before.
      let graph: unknown[] = [];
      let graphDegraded = false;
      if ((env as any).AGENT_DB) {
        try {
          const { createMarketGraphAdapter, ensureMarketGraphTables } =
            await import("../../retrieval/createRetrievalPorts");
          const { expandGraphContext } = await import("../../retrieval/hybridRetrieval");
          const adapter = createMarketGraphAdapter(env as any);
          if (adapter) {
            await ensureMarketGraphTables(adapter);
            const expanded = await expandGraphContext(
              adapter,
              resolveIaaaTenant(env),
              query,
              chunks.map((c) => c.summary),
              { graphTopK: 12 },
            );
            graph = expanded.rows;
            graphDegraded = expanded.degraded;
          }
        } catch (err) {
          structuredLog.warn("messaging.retrieval_graph_expansion_failed", {
            message: "[retrieval] memory_search graph expansion failed, dense-only:",
            error: err instanceof Error ? err.message : String(err),
          });
          graphDegraded = true;
        }
      }
      // Issue #1742: consume #1740's retrieval.completed hook —
      // fold this retrieval's counts into the telemetry summary.
      // Best-effort, swallowed: telemetry never fails a search.
      try {
        const { toRetrievalCompletedEnvelope } = await import("../../retrieval/hybridRetrieval");
        const { ingestRetrievalCompleted } = await import("../../supra/supraobs/core/retrievalStats");
        ingestRetrievalCompleted(
          toRetrievalCompletedEnvelope({
            denseCount: chunks.length,
            graphCount: graph.length,
            degraded: graphDegraded,
          }),
        );
      } catch (err) {
        structuredLog.warn("messaging.telemetry_retrieval_completed_ingestion_failed", {
          message: "[telemetry] retrieval.completed ingestion failed (ignored):",
          error: err instanceof Error ? err.message : String(err),
        });
      }
      return Response.json({ ok: true, chunks, graph, graphDegraded });
    }
  return null;
}

/**
 * Slice 6 of Qunsultant/cfagent#2902 (Messaging & social) — moves only.
 * The Slack family of handleFetch, verbatim and in original order:
 * /slack/commands, /slack/slash, /slack, /slack/events,
 * /slack/interactions, /slack/install, /slack/oauth_callback. Returns
 * null when no branch matches, so handleFetch falls through to the
 * next delegation exactly as the inline chain did.
 */
export async function handleMessagingSlackRoutes(request: Request, env: Env, url: URL, path: string): Promise<Response | null> {
    // --- Omnichannel Trading Agent: Slack Slash Commands (/snap, /trade, /quote, /screen, etc.) ---
    if ((path === "/slack/commands" || path === "/slack/slash") && request.method === "POST") {
      // Issue #147: signature verification is mandatory — unconfigured
      // is a loud 503, never a silent pass-through (see gateSlackRequest).
      const gate = await gateSlackRequest(request, env.SLACK_SIGNING_SECRET);
      if (!gate.ok) return gate.response;
      const rawBody = gate.rawBody;

      const params = new URLSearchParams(rawBody);
      const teamId = params.get("team_id") || "default_workspace";
      // DO-exit: Worker-served ingress (D1), session identity
      // `slack_<teamId>` preserved; no OrchestratorAgent dispatch.
      return handleSlackTradingIngress(env, "/trading/slack/command", rawBody, "application/x-www-form-urlencoded", `slack_${teamId}`);
    }

    // --- Omnichannel Trading Agent: Slack Events Webhook ---
    if ((path === "/slack" || path === "/slack/events") && request.method === "POST") {
      // Issue #147: signature verification is mandatory — unconfigured
      // is a loud 503, never a silent pass-through (see gateSlackRequest).
      const gate = await gateSlackRequest(request, env.SLACK_SIGNING_SECRET);
      if (!gate.ok) return gate.response;
      const rawBody = gate.rawBody;

      let parsed: any;
      try {
        parsed = JSON.parse(rawBody);
      } catch {
        return new Response("Invalid JSON", { status: 400 });
      }

      if (parsed.type === "url_verification") {
        return Response.json({ challenge: parsed.challenge });
      }

      // Multi-tenant: Route to workspace DO or fallback receiver
      const teamId = parsed.team_id || "default_workspace";
      return handleSlackTradingIngress(env, "/trading/slack/event", rawBody, "application/json", `slack_${teamId}`);
    }

    // --- Omnichannel Trading Agent: Slack Interactive Component Actions ---
    if (path === "/slack/interactions" && request.method === "POST") {
      // Issue #147: signature verification is mandatory — unconfigured
      // is a loud 503, never a silent pass-through (see gateSlackRequest).
      const gate = await gateSlackRequest(request, env.SLACK_SIGNING_SECRET);
      if (!gate.ok) return gate.response;
      const rawBody = gate.rawBody;

      const params = new URLSearchParams(rawBody);
      const payloadRaw = params.get("payload");
      if (!payloadRaw) {
        return new Response("Missing payload", { status: 400 });
      }

      let payload: any;
      try {
        payload = JSON.parse(payloadRaw);
      } catch {
        return new Response("Invalid payload JSON", { status: 400 });
      }

      // #1077 Phase 5b slice 3: social approval cards are answered
      // here, AFTER the #147 gate above and BEFORE the trading
      // forward. A social action_id (social_approve/social_reject)
      // never reaches trading; any other action_id falls through to
      // trading exactly as before. The handler verifies the card's
      // draftId against the pending record, so a stale card cannot
      // approve a rebuilt draft. Production passes no live transport
      // (the Phase 5a gap): live publish-on-approve fails honestly
      // here exactly as the goal path does; dry-run works end to end.
      const socialParsed = parseSocialAction(payload);
      if (socialParsed.kind !== "other") {
        const socialStores = createSocialStoresFromEnv(env);
        if (!socialStores) {
          return new Response("Social stores unavailable", { status: 500 });
        }
        const rawEnv = env as unknown as Record<string, string | undefined>;
        // Issue #1262 Phase 2 (social convergence): a social APPROVE
        // requires a resolved principal — the clicker's Slack identity
        // linked to a trading login (Phase 1 link store). Unlinked
        // clickers get a refusal with a link hint; REJECT stays open
        // to any clicker (fail-safe: rejecting only prevents
        // publication). The handler stamps the resolved login as the
        // approver when one exists, else the legacy slack:<userId>.
        const clickerPrincipal = await resolvePrincipal(
          env,
          {
            channel: "slack",
            channelUserId: payload.user?.id ?? "",
            channelScopeId: payload.team?.id ?? "",
            text: "",
          },
          { slackLinks: slackPrincipalLinkStoreFromEnv(env) }
        );
        const outcome = await handleSocialSlackInteraction({
          payload,
          principal: clickerPrincipal,
          // Phase 3 (#6550): rendered from environment.config.json
          // via buildSocialEnv; a still-set env var wins.
          env: buildSocialEnv(rawEnv),
          tokens: {
            X_ACCESS_TOKEN: rawEnv.X_ACCESS_TOKEN,
            THREADS_ACCESS_TOKEN: rawEnv.THREADS_ACCESS_TOKEN,
            FACEBOOK_PAGE_ACCESS_TOKEN: rawEnv.FACEBOOK_PAGE_ACCESS_TOKEN,
            INSTAGRAM_ACCESS_TOKEN: rawEnv.INSTAGRAM_ACCESS_TOKEN,
            LINKEDIN_ACCESS_TOKEN: rawEnv.LINKEDIN_ACCESS_TOKEN,
            LINKEDIN_AUTHOR_URN: rawEnv.LINKEDIN_AUTHOR_URN,
          },
          store: socialStores.ledger,
          approvals: socialStores.approvals,
          transport: undefined,
          dryRunSink: createMemoryDryRunSink(),
          nowMs: Date.now(),
        });
        if (outcome.handled) {
          return Response.json({
            response_type: "in_channel",
            replace_original: true,
            text: outcome.message,
            blocks: outcome.blocks,
          });
        }
      }

      const teamId = payload.team?.id || "default_workspace";
      return handleSlackTradingIngress(env, "/trading/slack/interaction", JSON.stringify(payload), "application/json", `slack_${teamId}`);
    }

    // --- Omnichannel Trading Agent: Slack OAuth Install & Callback ---
    if (path === "/slack/install") {
      const clientId = env.SLACK_CLIENT_ID;
      if (!clientId) {
        return new Response("SLACK_CLIENT_ID is not configured in environment.", { status: 500 });
      }
      const redirectUri = `${env.APP_BASE_URL || "https://agent.openaimp.com"}/slack/oauth_callback`;
      const installUrl = ETradeSlackTradingService.getInstallUrl(clientId, redirectUri);
      return Response.redirect(installUrl, 302);
    }

    if (path === "/slack/oauth_callback") {
      const code = url.searchParams.get("code");
      if (!code) {
        return Response.redirect("/?tab=trading&error=missing_slack_code", 302);
      }
      const clientId = env.SLACK_CLIENT_ID || "";
      const clientSecret = env.SLACK_CLIENT_SECRET || "";
      const redirectUri = `${env.APP_BASE_URL || "https://agent.openaimp.com"}/slack/oauth_callback`;
      try {
        const tokens = await ETradeSlackTradingService.exchangeOAuthCode(code, clientId, clientSecret, redirectUri);
        // Issue #329: the team token used to be written to KV under
        // `slack_token_{teamId}`, but nothing in the Worker ever read it back —
        // pure write-quota spend. Posting goes through the Slack service itself.
        return Response.redirect(`/?tab=trading&slack=connected&team=${encodeURIComponent(tokens.teamName)}`, 302);
      } catch (err: any) {
        return Response.redirect(`/?tab=trading&error=${encodeURIComponent(err.message || "slack_oauth_failed")}`, 302);
      }
    }
  return null;
}

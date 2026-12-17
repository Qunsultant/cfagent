import {
  handleScheduleWebhookRoutes,
  handleManagedWebhookRoutes,
} from "@supra/pub/edge";
import { createCloudflareWsUpgradePort } from "./supra/supravia/wsUpgradeCloudflareAdapter";
import type { Env } from "./types";

import { createIngressApp } from "./api/v2/app";
import { establishApiRequestContext, requestExecutionContext } from "@supra/sec/doors/apiRequestContext";

import { withRequestObservability } from "./observability/aspects";

import { serveStaticAsset } from "@supra/sec/doors/staticAssets";
import { withErrorBoundary } from "@supra/sec/doors/workerErrorBoundary";

import { handleCloudflareEmailMessage } from "./trading";
import { routeAgentChannelEmail } from "./actors/agentEmailRouting";

import {
  checkPublicRestThrottle,
  createIngressThrottle
} from "./api/ingress";

import { dispatchWsUpgrade } from "./api/wsRoutes";
import {
  levelsForApiIngressMode,
  resolveApiIngressMode,
} from "./config/apiIngressModes";

import { handleVoiceWebSocketConnection, createOrchestratorVoiceTurnForwarder } from "./trading";
import { acceptMarketQuotesWebSocket } from "./services/marketStream";

import { registerServerPortBuilders } from "./data/registerServerPortBuilders";
import { aspectTransactionRunner } from "./data/transactionRunner";
import { registerTransactionRunner } from "./data/transactionRunnerProvider";
import { resolveJobPipelineControlObservers } from "./observability/otelJobPipelineObservers";
import { setJobPipelineControlOtelResolver } from "./services/jobPipelineControlFactory";

registerServerPortBuilders();

// #2337 (#1976 step 2): register the transaction runner for
// the options/discovery adapters' withTransaction wraps — the
// adapters resolve it through transactionRunnerProvider.ts
// because their module graph is client-bundle-reachable and
// the aspect (node:async_hooks) is server-only.
registerTransactionRunner(aspectTransactionRunner);

// Issue #6250: register the env → OTel-observer resolver for the
// ONE Job Pipeline Control factory — the factory resolves it
// through this registration because its module graph is
// client-bundle-reachable and the OTel providers are server-only
// (the tracing provider imports the Node-only
// @opentelemetry/context-async-hooks, node:async_hooks — the vite
// browser bundle cannot include it; CI Fast gates + Test & Build
// red on PR #6261). Where no resolver is registered (the browser
// bundle) an `env` control is bare.
setJobPipelineControlOtelResolver(resolveJobPipelineControlObservers);

import { requireAuth } from "@supra/sec/doors/auth";
import { proxySechubPathIfStandalone } from "@supra/sec/doors/sechubClient";
import { handleCoreEarlyRoutes, handleCoreLateRoutes, ensureBreakerDurability } from "./server/routes/core";
import { handleNavRoutes } from "./server/routes/nav";
import { handlePrivacyRoutes, handlePrivacyChainsRoutes, handlePrivacyReportsRoutes } from "./server/routes/privacy";
import { handleLedgerGraphqlRoutes } from "./server/routes/ledgerGraphql";
import { handleTradingScheduleRoutes, handleTradingOmniRoutes, handleTradingQuotesRoutes, handleTradingApproveRoutes } from "./server/routes/trading";
import { handleMessagingSagaRoutes, handleMessagingSocialRoutes, handleMessagingSlackRoutes } from "./server/routes/messaging";
import { handlePlatformTelemetryRoutes, handlePlatformRetrievalRoutes, handlePlatformMcpRoutes, handlePlatformPaymentsRoutes, handlePlatformBrowserRoutes } from "./server/routes/platform";
import { handleOtelRoutes } from "./server/routes/otel";
import { handleOtelArchiveRoutes } from "./server/routes/otelArchive";
import { handleOtelConfigRoutes } from "./server/routes/otelConfig";
import { handleSloRoutes } from "./server/routes/otelSlo";
import { handleScheduledEvent, handleQueueBatch } from "./server/routes/queue";
import { createStructuredLogger } from "./observability/structuredLogger";
import { createObservabilitySink } from "./observability/createObservabilityPorts";
import { recordServerApiRequest } from "./observability/serverMetrics";
import { startupGateResponse, startupJobsTriggerResponse, runStartupJobsOnce, isStartupGateLivenessPath } from "./supra/supraflo/core/startupGate";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "server",
});
// Slice 9 (#2902): the agent/DO/workflow exports live in
// src/server/exports.ts (per-class justifications there); server.ts
// re-exports them because wrangler requires every bound DO class to
// be exported from the entrypoint (Q3, contract §8.3).
export { OrchestratorAgent } from "./server/exports";
export { TickerAgent, TICKER_INSTANCE_NAME } from "./server/exports";
export { BrowserAgent } from "./server/exports";
export { SlackAgent } from "./server/exports";
export { AiSearchAgent } from "./server/exports";
export { SandboxAgent } from "./server/exports";
export { PaymentsAgent } from "./server/exports";
export { ScheduledAgent } from "./server/exports";
export { ResearchAgent } from "./server/exports";
export { TradingAgent } from "./server/exports";
export { TradingTradeWorkflow } from "./server/exports";
export { PaymentWorkflow } from "./server/exports";
export { CrossDomainSagaWorkflow } from "./server/exports";
export { JobPipelineWorkflow } from "./server/exports";
export { DiscreteJobWorkflow } from "./server/exports";
// Slice 8 (#2902): ensureBreakerDurability moved to src/server/routes/core.ts
// (contract §2.5 Core prelude); imported below and called by handleFetch.

async function handleFetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    // #7916 liveness first: no breaker/static/CSRF/throttle/context
    // work before health — a poll must allocate ~nothing.
    const earlyPath = new URL(request.url).pathname;
    if (request.method === "GET" && isStartupGateLivenessPath(earlyPath)) {
      return Response.json({ ok: true, service: "SupraHub v2 Unified API", version: "2.0.0", runtime: "cloudflare-workers", timestampIso: new Date().toISOString() }, { status: 200 });
    }
    // Phase 5 Slice 2 (#2000) — durable breaker production path.
    // Configures the shared registry's store + trip subscriber once
    // per isolate, before any breaker use in this request (the
    // registry is created lazily on first use; configuration must
    // precede it, which entry-point ordering guarantees). Unbound
    // AGENT_DB leaves the in-memory registry in place — exactly
    // today's behavior, no lockout.
    ensureBreakerDurability(env);
    const url = new URL(request.url);
    const path = url.pathname;
    // #7882 zero coupling: trigger runs jobs once; readiness reads state.
    const jobsResponse = await startupJobsTriggerResponse(request, env as unknown as Record<string, unknown>);
    if (jobsResponse) return jobsResponse;
    const gateResponse = await startupGateResponse(path, env as unknown as Record<string, unknown>);
    if (gateResponse) return gateResponse;

    // Issue #329: static assets never need a session, but `run_worker_first`
    // routes them through this handler anyway — so serve them from the ASSETS
    // binding before `requireAuth` can spend a session-store read on them.
    const staticAsset = await serveStaticAsset(request, path, env);
    if (staticAsset) return staticAsset;

    // #7781: SECHUB_MODE=standalone proxies sec paths to SecHub
    // (fail-closed 503; in-process default returns null).
    const sechubResponse = await proxySechubPathIfStandalone(request, env as never);
    if (sechubResponse) return sechubResponse;

    // Issue #7387: ONE CSRF mechanism — Hono's built-in `csrf`
    // middleware, applied once by the ingress app (the front door,
    // `createIngressApp` in src/api/v2/app.ts). The ingress app runs
    // the framework gate, then delegates to `dispatchAfterCsrf` below.
    // Order preserved: static assets → CSRF → throttle → execution
    // context → route dispatch, exactly as the retired custom gate did.
    return ingressApp.fetch(request, env, ctx);
}

/**
 * Issue #7387 — the legacy route dispatcher: everything `handleFetch`
 * did after the retired custom CSRF gate, verbatim and in original
 * order. Reached only through the ingress app, after the framework
 * gate passes.
 */
async function dispatchAfterCsrf(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    // Issue #241: abuse throttling on expensive ingress routes.
    // `null` = allowed, otherwise a 429 Response to return immediately.
    // #1768: uniform throttle from src/api/ingress.ts — the bucket key
    // is the connecting IP, never the caller-supplied x-user-login
    // (which let any unauthenticated caller mint a fresh bucket per
    // fake login and evade the throttle). Session-gated call sites
    // pass the server-verified login separately (memory_search below).
    const throttle = createIngressThrottle(request);
    // #1768: WS burst-cap mode, admin/platform-controlled via env
    // only — never from request input (see apiIngressModes.ts guard).
    const apiIngressMode = resolveApiIngressMode(
      levelsForApiIngressMode(undefined, undefined, undefined, env.API_INGRESS_MODE),
    ).mode;
    // #1774 (parent #1717, F-55): public-REST burst cap — unified
    // mode only, per-IP, /api/* paths only (see src/api/ingress.ts).
    // Legacy mode keeps the current uncapped behavior; production
    // activation is an owner action (API_INGRESS_MODE env value).
    if (path.startsWith("/api/")) {
      const restLimited = checkPublicRestThrottle(request, { mode: apiIngressMode });
      if (restLimited) return restLimited;
    }

    // Issue #6172 (slice 2 of the universal execution context):
    // resolve the request's validated execution context ONCE, at
    // the boundary, and carry it on the request for every handler.
    // Runs after the static-asset, CSRF, and throttle gates and
    // before any route dispatch; a refusal in enforce mode stops
    // the request before any route work, while observe mode (the
    // default) audits a denial and proceeds unattributed.
    const { refusal } = await establishApiRequestContext(request, env);
    if (refusal) return refusal;

    // Slice 2 (#2902): Core early branches moved to src/server/routes/core.ts
    // (/.well-known metadata, /a2a/*, /api/features).
    const coreEarlyResponse = await handleCoreEarlyRoutes(request, env, url, path);
    if (coreEarlyResponse) return coreEarlyResponse;
    // Slice 4 (#2902): privacy family moved to src/server/routes/privacy.ts —
    // /api/privacy/status, /api/privacy/preferences, /api/privacy/export, /api/privacy/erasure.
    const privacyResponse = await handlePrivacyRoutes(request, env, url, path);
    if (privacyResponse) return privacyResponse;
    // Issue #7146 — the read-only GraphQL surface over the run
    // ledger and the job definitions (POST /api/ledger/graphql).
    const ledgerGraphqlResponse = await handleLedgerGraphqlRoutes(request, env, url, path);
    if (ledgerGraphqlResponse) return ledgerGraphqlResponse;
    // Slice 6 (#2902): saga/NLQ/QA/memory moved to src/server/routes/messaging.ts —
    // /api/saga/*, /nlq/webhook + /api/trading/nlq/webhook + /api/nlq/webhook,
    // /api/qa/investigate, /api/memory/search.
    const messagingSagaResponse = await handleMessagingSagaRoutes(request, env, url, path, throttle);
    if (messagingSagaResponse) return messagingSagaResponse;
    // Issue #3311: schedule webhook ingress — POST /api/schedules/webhook/followup
    // (HMAC edge + DO mint). Runs right after the saga/NLQ webhook family:
    // same ingress shape, separate handler module.
    const scheduleWebhookResponse = await handleScheduleWebhookRoutes(request, env, url, path, throttle);
    if (scheduleWebhookResponse) return scheduleWebhookResponse;
    // Issue #7156: managed webhook ingress — POST /api/webhooks/:endpointId.
    const managedWebhookResponse = await handleManagedWebhookRoutes(request, env, url, path, throttle);
    if (managedWebhookResponse) return managedWebhookResponse;
    // Slice 5 (#2902): /api/schedule/* moved to src/server/routes/trading.ts —
    // goals, operations, ticks, runs, systems.
    const tradingScheduleResponse = await handleTradingScheduleRoutes(request, env, url, path);
    if (tradingScheduleResponse) return tradingScheduleResponse;
    // Slice 6 (#2902): social family moved to src/server/routes/messaging.ts —
    // /api/social/brief, /api/social/approval, /api/social/approvals,
    // /api/social/posts, /api/social/token-health.
    const messagingSocialResponse = await handleMessagingSocialRoutes(request, env, url, path);
    if (messagingSocialResponse) return messagingSocialResponse;
    // #7780: SupraSec doors dispatch once, in the unified domain
    // apps (core-early handleV2HttpRequest); no second auth-handler
    // call in this chain.
    // #6151 S1: the nav-availability endpoint — GET
    // /api/platform/nav-availability, the first consumer of the one
    // shared platform-context resolution.
    const navResponse = await handleNavRoutes(request, env, url, path);
    if (navResponse) return navResponse;
    // Slice 4 (#2902): chains/jobs/traces/registry/catalog/reconcile/retention
    // moved to src/server/routes/privacy.ts — /api/chains/*, /api/jobs/*,
    // /api/traces, /api/agents/registry, /api/products/catalog, /api/retention/purge.
    const privacyChainsResponse = await handlePrivacyChainsRoutes(request, env, url, path);
    if (privacyChainsResponse) return privacyChainsResponse;
    // Slice 7 (#2902): telemetry & calibration moved to src/server/routes/platform.ts —
    // /api/telemetry/summary, /api/telemetry/decisions, /api/telemetry/reconcile,
    // /api/telemetry/decisions/:id/(decide|apply|supersede|expire).
    const platformTelemetryResponse = await handlePlatformTelemetryRoutes(request, env, url, path);
    if (platformTelemetryResponse) return platformTelemetryResponse;
    // Issue #5081 (S1, observability program #5080): the OTLP
    // ingestion route (POST /api/otel/v1/logs) — the real HTTP
    // endpoint for external OTLP senders. The Worker-side SDK
    // uses the same handler in-process (no HTTP self-fetch).
    // The route is disabled (404) unless OTEL_INGEST_TOKEN is set.
    const otelResponse = await handleOtelRoutes(request, env, url, path);
    if (otelResponse) return otelResponse;
    // Issue #5169 (observability program #5080): the OTel R2
    // archive read routes (GET /api/otel/v1/archive + /object) —
    // the interim file browser over the archive S1/S2 write.
    // Authenticated + platform-admin gated, audited, fail-closed.
    const otelArchiveResponse = await handleOtelArchiveRoutes(request, env, url, path);
    if (otelArchiveResponse) return otelArchiveResponse;
    // Issue #5086 (S7, observability program #5080): the OTel
    // config routes (GET/POST/DELETE /api/otel/v1/config) — the
    // admin surface for the message catalog + the runtime
    // config port. Authenticated + platform-admin gated,
    // audited, fail-closed.
    const otelConfigResponse = await handleOtelConfigRoutes(request, env, url, path);
    if (otelConfigResponse) return otelConfigResponse;
    // Issue #5425 (#3515 S5): the SLO read route (GET
    // /api/otel/v1/slo) — the evaluation trigger for the API
    // SLOs. Authenticated + platform-admin gated, audited,
    // fail-closed (the OTel archive/config read precedent).
    const sloResponse = await handleSloRoutes(request, env, url, path);
    if (sloResponse) return sloResponse;
    // Slice 4 (#2902): audit/reports moved to src/server/routes/privacy.ts —
    // /api/audit/history, /api/reports/list, /api/reports/seed-canonical.
    const privacyReportsResponse = await handlePrivacyReportsRoutes(request, env, url, path);
    if (privacyReportsResponse) return privacyReportsResponse;
    // Slice 7 (#2902): market-graph population moved to src/server/routes/platform.ts —
    // POST /api/retrieval/populate-market-graph.
    const platformRetrievalResponse = await handlePlatformRetrievalRoutes(request, env, url, path);
    if (platformRetrievalResponse) return platformRetrievalResponse;
    // Slice 7 (#2902): MCP moved to src/server/routes/platform.ts —
    // /mcp, /api/mcp, /mcp/scanner, /mcp/scanner/*.
    const platformMcpResponse = await handlePlatformMcpRoutes(request, env, url, path, ctx);
    if (platformMcpResponse) return platformMcpResponse;
    // Slice 7 (#2902): payments family moved to src/server/routes/platform.ts —
    // OPTIONS preflight, /api/payments/agentic/* + /payments/agentic/commercial/*,
    // /api/premium/*, /api/payments/webhook + /payments/webhook.
    const platformPaymentsResponse = await handlePlatformPaymentsRoutes(request, env, url, path);
    if (platformPaymentsResponse) return platformPaymentsResponse;
    // Slice 5 (#2902): omnichannel trading moved to src/server/routes/trading.ts —
    // /api/trading/email/*, /api/trading/slack/*, /api/trading/voice/*,
    // /api/trading/options/*, /trading/options/*, /api/schedules (forward).
    const tradingOmniResponse = await handleTradingOmniRoutes(request, env, url, path);
    if (tradingOmniResponse) return tradingOmniResponse;

    // #1768: WebSocket upgrade dispatch, table-driven (src/api/wsRoutes.ts).
    // Same position in the chain as the two branches it replaces
    // (after schedules, before batch quotes), same paths, same auth:
    // voice still 401s without a session BEFORE accept (#154), and
    // the quotes path stays public (M10, #2230 — routing through
    // routeAgentRequest onBeforeConnect would 401 unauthenticated
    // callers and break the public landing page tape). The quotes
    // upgrade now forwards with caller identity headers stripped
    // (TickerAgent reads only the #1725 x-quote-* carriers, never
    // x-user-login), and in API_INGRESS_MODE=unified the IP burst
    // cap applies (F-40). Non-upgrade requests fall through (null),
    // exactly as the old branches' failed conditions did.
    const wsResponse = await dispatchWsUpgrade(request, env, {
      requireAuth: (req, e) => requireAuth(req, e as Env),
      acceptVoice: async (_req, _e, userLogin) => {
        // Issue #154: the voice-trading session requires an app session,
        // checked BEFORE the WebSocket is accepted. Previously a null
        // session proceeded under a shared synthetic voice identity, so an
        // unauthenticated caller could open a voice trading session.
        const wsPort = createCloudflareWsUpgradePort();
        const { client: clientWs, server: serverWs } = wsPort.acceptPair();

        // Issue #815: the worker isolate has no ORM (an ORM wraps a
        // specific Durable Object's storage.sql), so voice turns are
        // forwarded per-turn to the session user's orchestrator DO, whose
        // POST /trading/voice/turn route runs the voice service against
        // the DO's real ORM. The forwarder keys the DO instance by, and
        // sets the identity header from, the verified session login above
        // — never from caller input.
        const forwardVoiceTurn = createOrchestratorVoiceTurnForwarder(env, userLogin);
        handleVoiceWebSocketConnection(serverWs, env, undefined, userLogin, forwardVoiceTurn).catch((err: unknown) =>
          structuredLog.warn("voice.connection_failed", {
            message: "Voice WebSocket connection failed",
            error: err instanceof Error ? err.message : String(err),
          }),
        );

        return wsPort.upgradeResponse(clientWs);
      },
      fetchTicker: async (strippedRequest) => {
        // Issue #6935 slice 2 — the quotes WebSocket is served once, in
        // the Worker, by acceptMarketQuotesWebSocket (the TickerAgent's
        // duplicate WS loop is removed; switching host is routing only).
        return acceptMarketQuotesWebSocket(strippedRequest, env);
      },
      ingressMode: apiIngressMode,
    });
    if (wsResponse) return wsResponse;
    // Slice 5 (#2902): market quotes moved to src/server/routes/trading.ts —
    // /api/market-data/quotes, /api/market/quotes, /api/foss/quotes, /api/market/quotes/source.
    const tradingQuotesResponse = await handleTradingQuotesRoutes(request, env, url, path);
    if (tradingQuotesResponse) return tradingQuotesResponse;
    // Slice 7 (#2902): browser-agent snapshots moved to src/server/routes/platform.ts —
    // POST /api/browser/snapshot, /browser/snapshot, /api/browser/transaction-snap,
    // /browser/transaction-snap, /api/browser/snap/transaction.
    const platformBrowserResponse = await handlePlatformBrowserRoutes(request, env, url, path);
    if (platformBrowserResponse) return platformBrowserResponse;
    // Slice 6 (#2902): Slack family moved to src/server/routes/messaging.ts —
    // /slack/commands, /slack/slash, /slack, /slack/events, /slack/interactions,
    // /slack/install, /slack/oauth_callback.
    const messagingSlackResponse = await handleMessagingSlackRoutes(request, env, url, path);
    if (messagingSlackResponse) return messagingSlackResponse;
    // Slice 5 (#2902): approve/clear/reset/options-flows moved to src/server/routes/trading.ts —
    // /trade/approve, /clear, /reset, /api/clear, /api/reset, /api/options/flows/*.
    const tradingApproveResponse = await handleTradingApproveRoutes(request, env, url, path);
    if (tradingApproveResponse) return tradingApproveResponse;
    // Slice 2 (#2902): Core late tail moved to src/server/routes/core.ts —
    // /openapi.json + /api/docs, the /api/* fallthrough to the Orchestrator
    // (ORCHESTRATOR_AGENT), /checkout/sandbox, / + /index.html, static fallback.
    // The late handler is the dispatcher terminus: it always returns (its
    // last statement is the original static-asset fallback), so its result
    // is returned directly, exactly as the inline tail did.
    return handleCoreLateRoutes(request, env, url, path, ctx);
}

// The Worker front door (#7387): one Hono app, one CSRF gate.
const ingressApp = createIngressApp(dispatchAfterCsrf);

export { PREMIUM_GATEWAY_INSTANCE } from "./server/exports";
// Slice 8 (#2902): queue/scheduled consumer wiring moved to src/server/routes/queue.ts —
// the screenerDeliverySeen / screenerEventsSeen dedup sets and the shared
// dispatchOptionsAnalysisQueueWork helper. The default export below delegates.

export default {
  // Issue #329: an escaped throw used to surface as Cloudflare error 1101 —
  // every visitor saw an edge error page. The boundary turns any failure into a
  // real 5xx with a machine-readable code (and stops KV quota throws from
  // taking authentication, and therefore the site, down).
  // Issue #1743 — HTTP boundary observability: honor the
  // incoming traceparent (or start a fresh trace), time the
  // request, stream one http.request event. Purely
  // observational — the response passes through unchanged,
  // and the error boundary still converts throws to 5xx.
  // Issue #5425 (#3515 S5): every observed request is also
  // recorded into the server metrics handle (status +
  // duration), so the API SLOs measure the requests this
  // isolate served. Best-effort: recording never fails a request.
  // Issue #6172: the wrapper also reads the request's carried
  // execution context for the event + the SLO sample.
  fetch: withRequestObservability(withErrorBoundary(handleFetch), {
    onRequestObserved: (observation, env) => recordServerApiRequest(env as Env, observation),
    contextForRequest: requestExecutionContext,
  }),
  async email(message: any, env: Env, ctx?: any): Promise<void> {
    // Issue #3490 (S2, epic #3488): agent-addressed mail
    // (`<agent-kebab>+<instance>@<domain>`, a bound agent
    // namespace in env) routes through the SDK's routeAgentEmail
    // to the addressed PortThink instance's onEmail hook. Every
    // other message falls through to the existing NLQ handler
    // untouched — the NLQ pipeline never inspects `to` itself, so
    // this gate is what keeps trade mail out of the agent
    // channel, and it errs toward NLQ.
    if (await routeAgentChannelEmail(message, env)) return;
    await handleCloudflareEmailMessage(message, env, ctx);
  },
  // Slice 8 (#2902): scheduled consumer moved to src/server/routes/queue.ts —
  // */30 tick, 03:00 token renewal, 04:00 retention.
  async scheduled(event: any, env: Env, ctx?: any): Promise<void> {
    // #7857: a scheduled-dispatch throw must be a named log, not an
    // unhandled 500 on __scheduled that wedges the instance.
    try {
      // #7882: startup jobs once; health reads recorded state.
      await runStartupJobsOnce(env as unknown as Record<string, unknown>).catch((err) => {
        structuredLog.error("startup-jobs.failed", {
          error: err instanceof Error ? err.message : String(err),
        });
      });
      await handleScheduledEvent(event, env, ctx);
    } catch (err) {
      structuredLog.error("scheduled.dispatch-failed", {
        cron: String(event?.cron),
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },
  // Slice 8 (#2902): queue consumer moved to src/server/routes/queue.ts —
  // screener-events-delivery, screener-events, options_analysis fallthrough.
  async queue(batch: any, env: Env, ctx?: any): Promise<void> {
    await handleQueueBatch(batch, env, ctx);
  },
} satisfies ExportedHandler<Env>;



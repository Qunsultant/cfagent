/**
 * Trading & market branches for the Worker entry (src/server.ts).
 *
 * Slice 5 of Qunsultant/cfagent#2902 — moves only. Each handler below is a
 * verbatim block moved out of handleFetch, in its original position in the
 * dispatch chain; it returns null when no branch matches so handleFetch
 * falls through to the next delegation exactly as the inline chain did.
 * Branch lines keep their original indentation on purpose: re-indenting
 * would shift lines inside template literals and change response bytes.
 *
 * Handler signatures take the handleFetch locals the branches used
 * (request, env, url, path); shared auth comes from ../auth. The
 * WebSocket upgrade dispatch (dispatchWsUpgrade) stays inline in
 * server.ts between the schedules forward and the quotes branches:
 * it is not a route branch (no path condition) and its position is
 * part of the dispatch contract.
 */

import { createScreenerDoors } from "../../supra/suprares/doors/screenerDoors";
import type { Env } from "../../types";
import { getBuiltinScheduledGoals } from "@supra/tik/config";
import { OPERATION_CATALOG } from "../../orchestrate";
import { SCHEDULE_SYSTEMS, WORKER_CRON_TRIGGERS_INVENTORY } from "../../services/scheduleSystems";
import { actorGateway } from "../../services/cloudflareActorGateway";
import {
  buildScheduleProvenance,
} from "../../services/consolidatedScheduling";
import { mergeLedgerRuns } from "../../services/unifiedLedger";
import { workerDutiesFromInventory } from "../../services/unifiedScheduleManagement";
import type { JobRunRecord } from "../../supra/supraflo/core/jobRunRecords";
import { scheduleIdToLedgerJobId } from "../../supra/supraflo/core/jobRunRecords";
import { createJobRunRecordAdapter   } from "@supra/flo/data/ports/createJobRunRecordPorts";
import { createD1ScheduleTickHistoryAdapter } from "@supra/tik";
import { handleCopilotSchedulesWorkerRoutes } from "./copilotSchedulesWorkerApi";
import { handleTradingIntegrationsRoutes } from "./handlers/tradingIntegrations";
import { handleSlackTradingIngress } from "@supra/pub";
import { handleEtradeBrokerRoutes } from "./handlers/etradeBroker";
import { handleEtradeOptionsRoutes } from "./handlers/etradeOptions";
import { workerEtradeOptionsDeps, workerTradingIntegrationsDeps } from "./workerChannelContext";
import { loadWorkerSettingsMap } from "./tradingBrokerApi";
import {
  BROKER_ENVIRONMENT_SETTING_KEY,
  readBrokerEnvironmentForLogin,
  resolveBrokerEnvironmentFromSettings,
} from "./handlers/brokerEnvironment";
import { createGoalScheduleService, type AddGoalInput, type GoalScheduleService } from "@supra/tik";
import { createWorkerAuditFn } from "./workerApiDispatch";
import { DatabaseORM } from "../../orm";
import { resolveAgentDbBinding } from "../../data/d1RetentionAdapters";
import { createWorkerChatContext } from "./handlers/workerChatContext";
import { handleMemoryResetRoutes } from "./handlers/memoryReset";
import { requireAuth } from "@supra/sec/doors/auth";
import { unauthorizedJson } from "./apiRefusals";
import { evaluateRoutePep } from "@supra/sec/authz/pepGateway";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";
import { wiredMembershipStore, wiredPermissionDenialStore } from "@supra/sec";
import { confirmSlackLink, INBOUND_EMAIL_SESSION_KEY, verifyApprovalLinkForPrincipal, DEFAULT_SAVED_PRESETS, getDynamicLiveFlowItems, getDynamicFlowSummary, summarizeFlowProvenance, fetchRealMarketNews, fetchRealSecInsiderFilings, fetchRealCongressDisclosures, MarketCapCategory, AssetClassCategory } from "../../trading";
import { handleMarketQuotesHttp } from "../../services/marketStream";
import { getQuoteSource, setQuoteSource, normalizeQuoteSource } from "../../services/quoteSourceSetting";
import { createD1QuoteSourceDb } from "../../data/d1QuoteSourceAdapter";
import { levelsForQuoteSwitch, resolveQuoteExpiryMode, resolveQuoteHttpProviderMode } from "../../config/quoteModes";

/**
 * Issue #3121 Phase 2 (#3123) — the one merged ledger read, shared by
 * both routes that answer it. Session-gated by the caller (401 before
 * dispatch).
 *
 * Issue #6926 — BOTH halves read the D1 run ledger
 * (`job_run_records`, via createJobRunRecordAdapter): the engine /
 * orchestrator-schedule rows AND the ScheduledAgent goal rows now
 * live in the one D1 table, so the merged read needs no DO half and
 * no SCHEDULED_AGENT stub call. The two reads are the same store
 * read twice (the goal half keeps its own filter shape — the raw
 * jobId, not the scheduleIdToLedgerJobId mapping the orchestrator
 * half uses — so the merge + raw-jobId filter sequence is
 * unchanged); mergeLedgerRuns dedups the identical rows. A failed
 * half answers partial:true with the half that succeeded, never a
 * bare failure. A jobId filter applies to the merged list. The
 * pre-cutover DO rows (OrchestratorAgent DO SQLite, shared
 * instance) stay where they are, unread — no backfill, no
 * migration, no projection.
 *
 * Issue #4203 — `GET /api/schedule/runs` is an alias of this helper,
 * not a second parallel read: the merged read is literally the one
 * ledger read path. Extracted verbatim from the `/api/ledger/runs`
 * branch (behavior-preserving; the #3124 parity tests stay the guard).
 */
async function readMergedLedgerRuns(request: Request, env: Env, _userLogin: string): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const jobId = params.get("jobId") || undefined;
  const limit = Number(params.get("limit") || 50);
  let orchRuns: JobRunRecord[] = [];
  let goalRuns: JobRunRecord[] = [];
  let partial = false;
  try {
    const ledgerStore = createJobRunRecordAdapter(env);
    if (ledgerStore) {
      orchRuns = (jobId
        ? await ledgerStore.listByJob(scheduleIdToLedgerJobId(jobId), limit)
        : await ledgerStore.listRecent(limit)) as JobRunRecord[];
    } else {
      partial = true;
    }
  } catch {
    partial = true;
  }
  try {
    const ledgerStore = createJobRunRecordAdapter(env);
    if (ledgerStore) {
      goalRuns = (jobId
        ? await ledgerStore.listByJob(jobId, limit)
        : await ledgerStore.listRecent(limit)) as JobRunRecord[];
    } else {
      partial = true;
    }
  } catch {
    partial = true;
  }
  let runs = mergeLedgerRuns(orchRuns, goalRuns);
  if (jobId) runs = runs.filter((run) => run.jobId === jobId);
  return Response.json({ ok: true, runs: runs.slice(0, limit), partial });
}

/**
 * Slice 5 of Qunsultant/cfagent#2902 (Trading & market) — moves only.
 * The /api/schedule/* family of handleFetch, verbatim and in original
 * order: goals, operations, ticks, runs, systems (one combined block,
 * sub-branches by path/method). Returns null when no branch matches, so
 * handleFetch falls through to the next delegation exactly as the inline
 * chain did.
 */
export async function handleTradingLedgerRoutes(request: Request, env: Env, url: URL, path: string): Promise<Response | null> {
    // Issue #3121 Phase 2 (#3123) — the one merged ledger read
    // (readMergedLedgerRuns above). Session-gated like every
    // /api/schedule/* route below: unauthenticated → 401, before
    // any DO stub.
    if (path === "/api/ledger/runs" && request.method === "GET") {
      const session = await requireAuth(request, env);
      if (!session) return Response.json({ error: "Unauthorized: Please log in." }, { status: 401 });
      return readMergedLedgerRuns(request, env, session.githubLogin);
    }

    // Issue #159 — ScheduledAgent dashboard API.
    // Issue #1156: session-gated, like the social brief/approval routes
    // below — unauthenticated → 401. Any signed-in user may use the
    // dashboard; no admin gate is invented here. The gate sits before
    // the DO stub so an unauthenticated call never reaches the
    // ScheduledAgent.
  return null;
}

/**
 * Slice 5 of Qunsultant/cfagent#2902 (Trading & market) — moves only.
 * The omnichannel trading family of handleFetch, verbatim and in original
 * order: /api/trading/email/inbound, /api/trading/email/approve,
 * /api/trading/slack/test, /api/trading/slack/link,
 * /api/trading/voice/turn, /api/trading/voice/test,
 * /api/trading/voice/greeting, /api/trading/options/*,
 * /trading/options/*, /api/schedules (forward). Returns null when no
 * branch matches, so handleFetch falls through to the next delegation
 * exactly as the inline chain did. The WebSocket upgrade dispatch
 * (dispatchWsUpgrade) between the schedules forward and the quotes
 * branches is NOT a route branch and stays inline in server.ts, in its
 * original position.
 */
export async function handleTradingOmniRoutes(request: Request, env: Env, url: URL, path: string): Promise<Response | null> {
    // --- Omnichannel Trading Agent: Inbound Email Webhook & Simulator ---
    // Issue #154: a session is REQUIRED for the omnichannel test/simulator
    // routes (this one and the Slack/voice siblings below). They forward
    // into the caller's agent, whose handlers process trade commands
    // (inbound-email APPROVE, Slack events, voice turns) — previously a
    // null session silently proceeded under a shared hard-coded fallback
    // identity, so an UNAUTHENTICATED caller could drive them. The
    // fallback identities are removed (the #149 pattern); the in-app
    // callers (TradeHub, ResearchReportActions) are signed in
    // and unaffected.
    if (path === "/api/trading/email/inbound" && request.method === "POST") {
      const session = await requireAuth(request, env);
      if (!session) return unauthorizedJson();
      const userLogin = session.githubLogin;
      const targetUrl = new URL("/trading/email/inbound", "https://agent.internal");
      const forwardReq = new Request(targetUrl, request);
      forwardReq.headers.set("x-user-login", userLogin);
      return (
        (await handleTradingIntegrationsRoutes(undefined, undefined, { env, getOrm: () => new DatabaseORM(resolveAgentDbBinding(env)), audit: createWorkerAuditFn(env, userLogin) } as never, forwardReq, targetUrl, "/trading/email/inbound", userLogin)) ?? Response.json({ error: "Inbound email handler unavailable" }, { status: 500 })
      );
    }

    // --- Omnichannel Trading Agent: Signed Email Approval Link Click ---
    // Issue #1262 Phase 5: a link click is NOT session-authenticated —
    // the signed token is the authorization (HMAC + expiry + login
    // binding, #149 pattern). The worker verifies the token's shape
    // fast (fail-closed HTML page), then runs the shared
    // trading-integrations handler in the Worker (#8628 — D1 ORM,
    // no DO forward), which verifies again (signature + expiry +
    // principal-map re-check) and executes through the shared
    // engine under the inbound-email session key.
    if (path === "/api/trading/email/approve" && request.method === "GET") {
      const escapeHtml = (s: string) =>
        s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
      const renderPage = (title: string, body: string) =>
        new Response(
          `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>` +
            `<body style="font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px">` +
            `<h1>${escapeHtml(title)}</h1><p>${escapeHtml(body)}</p></body></html>`,
          { headers: { "Content-Type": "text/html; charset=utf-8" } }
        );
      const token = url.searchParams.get("token") || "";
      const fastCheck = await verifyApprovalLinkForPrincipal(env, token, undefined);
      if (!fastCheck.ok) {
        return renderPage("Approval link invalid", fastCheck.error);
      }
      const targetUrl = new URL("/trading/email/approve-link", "https://agent.internal");
      const approveReq = new Request(targetUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const forwardRes =
        (await handleTradingIntegrationsRoutes(undefined, undefined, {
            env,
            getOrm: () => new DatabaseORM(resolveAgentDbBinding(env)),
            audit: createWorkerAuditFn(env, INBOUND_EMAIL_SESSION_KEY),
          } as never, approveReq, targetUrl, "/trading/email/approve-link", INBOUND_EMAIL_SESSION_KEY)) ?? Response.json({ success: false, message: "Approval handler unavailable" }, { status: 500 });
      const result = (await forwardRes.json().catch(() => ({}))) as any;
      if (result.success) {
        return renderPage(
          "Order executed",
          `Order ${result.orderId ?? ""} executed on E*TRADE${result.execId ? ` (reference ${result.execId})` : ""}.`
        );
      }
      return renderPage(
        "Approval not completed",
        result.message || "The approval link could not be completed. The order was not executed."
      );
    }

    // --- Omnichannel Trading Agent: Slack Test Simulator ---
    if (path === "/api/trading/slack/test" && request.method === "POST") {
      const session = await requireAuth(request, env);
      if (!session) return unauthorizedJson();
      const userLogin = session.githubLogin;
      // DO-exit: Worker-served ingress; verified session login is
      // the principal (x-user-login) and session identity, as the
      // per-login DO instance provided before.
      return handleSlackTradingIngress(env, "/trading/slack/event", await request.text(), request.headers.get("Content-Type") || "application/json", userLogin, { "x-user-login": userLogin });
    }

    // --- Omnichannel Trading Agent: Slack Principal Link Confirm ---
    // Issue #1262 Phase 1: a signed-in user confirms the connect code
    // the bot issued in a Slack DM (`link`). The code names the Slack
    // user (team_id + user_id); the SESSION names the account — the
    // binding written is slack user → session.githubLogin at tier
    // "trade". Self-binding only: no request field can name the login.
    if (path === "/api/trading/slack/link" && request.method === "POST") {
      const session = await requireAuth(request, env);
      if (!session) return unauthorizedJson();
      const body = (await request.json().catch(() => ({}))) as any;
      const result = await confirmSlackLink(
        env,
        typeof body.code === "string" ? body.code : "",
        session.githubLogin
      );
      if (!result.ok) {
        return Response.json({ ok: false, error: result.error }, { status: 400 });
      }
      return Response.json({
        ok: true,
        teamId: result.teamId,
        slackUserId: result.userId,
        login: result.login,
        tier: result.tier,
      });
    }

    // --- Omnichannel Trading Agent: Voice Trading Turn Simulator & API ---
    // Issue #8483 — Worker-served voice desk: the shared channel
    // handler runs in this isolate over D1 deps (getOrm D1,
    // per-login SupraSet reader, channel scheduling port from the D1
    // worker schedules context + screener doors); no
    // OrchestratorAgent DO hop. Session login is the principal.
    if ((path === "/api/trading/voice/turn" || path === "/api/trading/voice/test") && request.method === "POST") {
      const session = await requireAuth(request, env);
      if (!session) return unauthorizedJson();
      const userLogin = session.githubLogin;
      const targetUrl = new URL("/trading/voice/turn", "https://agent.internal");
      const forwardReq = new Request(targetUrl, request);
      forwardReq.headers.set("x-user-login", userLogin);
      return (
        (await handleTradingIntegrationsRoutes(undefined, undefined, workerTradingIntegrationsDeps(env, userLogin), forwardReq, targetUrl, "/trading/voice/turn", userLogin)) ?? Response.json({ error: "Voice turn handler unavailable" }, { status: 500 })
      );
    }

    // --- Omnichannel Trading Agent: Voice Welcome Greeting ---
    if (path === "/api/trading/voice/greeting" && request.method === "GET") {
      const session = await requireAuth(request, env);
      if (!session) return unauthorizedJson();
      const userLogin = session.githubLogin;
      const targetUrl = new URL("/trading/voice/greeting", "https://agent.internal");
      const forwardReq = new Request(targetUrl, request);
      forwardReq.headers.set("x-user-login", userLogin);
      return (
        (await handleTradingIntegrationsRoutes(undefined, undefined, workerTradingIntegrationsDeps(env, userLogin), forwardReq, targetUrl, "/trading/voice/greeting", userLogin)) ?? Response.json({ error: "Voice greeting handler unavailable" }, { status: 500 })
      );
    }

    // --- Omnichannel Options Intelligence: Worker-side deterministic endpoints ---
    // Issue #7543 — catalog GET is Worker-native over D1 through
    // CatalogService; config GET remains the pure config read. The Worker
    // resolves the requested environment from the D1 MCP settings map
    // (`loadWorkerSettingsMap` — which holds only the MCP flags, never
    // the broker-environment key, so the resolution is "paper" today);
    // passing the resolved value matters: `getEtapiConfig` with
    // `undefined` would resolve env-derived PROD and merge the PROD
    // block, while "paper"/"live" both select the baseline values.
    // Issue #8483: config POST and every other /trading/options/*
    // path are Worker-mounted below in this same isolate, so the
    // runtime overrides live alongside the screening engines that
    // read them.
    if (
      (path === "/api/trading/options/config" ||
        path === "/trading/options/config") &&
      request.method === "GET"
    ) {
      const session = await requireAuth(request, env);
      if (!session) return unauthorizedJson();
      const userLogin = session.githubLogin;
      // #7577 (f): the stored env comes from D1 mas_settings (the switch's
      // home); the sync resolver is fed the awaited value.
      const storedEnv = await readBrokerEnvironmentForLogin(env, userLogin);
      const requestedEnv = resolveBrokerEnvironmentFromSettings(
        (key) => (key === BROKER_ENVIRONMENT_SETTING_KEY ? storedEnv : null),
        env,
      );
      const subPath = path.replace(/^\/api/, "");
      const optionsRes = await handleEtradeOptionsRoutes(undefined, undefined, {
        env,
        requestedEnv,
        getScreenerDoors: (login?: string) =>
          createScreenerDoors(env as never, { userLogin: login ?? userLogin }),
      }, request, url, subPath, userLogin);
      if (optionsRes) return optionsRes;
      return Response.json({ error: "Options endpoint unavailable." }, { status: 500 });
    }

    // --- Omnichannel Options Intelligence: Worker mount for Options Endpoints (llm-ideas, compare, recommend, Strategies, Screen, Unified, Config POST) ---
    // Issue #8483 — the blanket OrchestratorAgent forward is
    // deleted: every remaining leg (agentic llm-ideas/compare/
    // unified, pipeline screen/strategies, config POST) runs the
    // shared handleEtradeOptionsRoutes in this isolate over D1
    // deps (getOrm D1, createScreenerDoors, screener follow-ups
    // bridge). Config POST runtime overrides now live in the same
    // Worker isolate as the engines that read them. Stage
    // checkpoints resolve the D1 artifact store in the handler;
    // blob capture without an agentCtx is outcome-only (#1661).
    if ((path.startsWith("/api/trading/options/") || path.startsWith("/trading/options/")) && (request.method === "POST" || request.method === "GET")) {
      // Issue #154: session required, identity is the SESSION login only.
      // Previously a null session fell back to the caller-supplied
      // x-user-login header (or a shared synthetic identity), letting an
      // unauthenticated caller select ANY user's agent instance. This
      // matches the session-required catch-all /api/ forwarder below;
      // in-app callers send their session cookie and are unaffected.
      const session = await requireAuth(request, env);
      if (!session) return unauthorizedJson();
      const userLogin = session.githubLogin;
      const subPath = path.replace(/^\/api/, "");
      const targetUrl = new URL(subPath + url.search, "https://agent.internal");
      const forwardReq = new Request(targetUrl, request);
      forwardReq.headers.set("x-user-login", userLogin);
      const storedEnv = await readBrokerEnvironmentForLogin(env, userLogin);
      const requestedEnv = resolveBrokerEnvironmentFromSettings(
        (key) => (key === BROKER_ENVIRONMENT_SETTING_KEY ? storedEnv : null),
        env,
      );
      return (
        (await handleEtradeOptionsRoutes(undefined, undefined, workerEtradeOptionsDeps(env, userLogin, requestedEnv), forwardReq, targetUrl, subPath, userLogin)) ?? Response.json({ error: "Not Found" }, { status: 404 })
      );
    }

    // --- Cloudflare Agents Task Scheduling Management APIs ---
    // Issue #3121 (SupraTik phase 1, item 1) — the schedules route
    // family lives on ScheduledAgent now: forward to its "default"
    // (singleton scheduler) instance instead of the per-user
  return null;
}

/**
 * Slice 5 of Qunsultant/cfagent#2902 (Trading & market) — moves only.
 * The market-quotes family of handleFetch, verbatim and in original
 * order: /api/market-data/quotes, /api/market/quotes, /api/foss/quotes
 * (batch, GET) and /api/market/quotes/source (GET|POST). Returns null
 * when no branch matches, so handleFetch falls through to the next
 * delegation exactly as the inline chain did.
 */
export async function handleTradingQuotesRoutes(request: Request, env: Env, url: URL, path: string): Promise<Response | null> {
    // --- Batch Market Quotes HTTP Endpoint (Fallback for non-WebSocket clients) ---
    if ((path === "/api/market-data/quotes" || path === "/api/market/quotes" || path === "/api/foss/quotes") && request.method === "GET") {
      const symbolsParam = url.searchParams.get("symbols") || "";
      const symbols = symbolsParam
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      // #1725 (M2b): QUOTE_HTTP_PROVIDER_MODE, default "yahoo-only"
      // (the verified call-site fact — this branch previously passed
      // no env at all). Run carriers: x-quote-http-provider-mode
      // header, ?httpProviderMode= query param. Under "env" the
      // Worker env is passed through and HTTP refreshes can use
      // Alpaca when configured; under "yahoo-only" (and on any
      // invalid value, which fails closed with a console warning)
      // env is withheld. The handler still receives env for MODE
      // resolution via envForModes, so the QUOTE_EXPIRY_MODE env
      // level is not lost when the fetch env is withheld. No auth
      // and no audit on this surface, in every mode (M10 stands);
      // the response stays 200 with unavailable[] even when every
      // symbol is unavailable.
      const httpProviderMode = resolveQuoteHttpProviderMode(
        levelsForQuoteSwitch(
          undefined,
          request.headers.get("x-quote-http-provider-mode") ?? url.searchParams.get("httpProviderMode") ?? undefined,
          env.QUOTE_HTTP_PROVIDER_MODE
        ),
        "yahoo-only"
      ).mode;
      const expiryMode = resolveQuoteExpiryMode(
        levelsForQuoteSwitch(
          undefined,
          request.headers.get("x-quote-expiry-mode") ?? url.searchParams.get("expiryMode") ?? undefined,
          env.QUOTE_EXPIRY_MODE
        ),
        "honour"
      ).mode;
      return await handleMarketQuotesHttp(
        symbols.length > 0
          ? symbols
          : ["NVDA", "AAPL", "MSFT", "TSLA", "SPY", "QQQ", "BTC/USD", "ETH/USD", "SOL/USD"],
        httpProviderMode === "env" ? env : undefined,
        { expiryMode, envForModes: env }
      );
    }

    // --- Quote source setting (Issue #2108) ---
    // Deployment-wide pick (the WS + HTTP surfaces share one
    // Worker-level cache, so the setting is not per-user). Auth-gated
    // both ways; unbound AgentDB fails closed with 503.
    if (path === "/api/market/quotes/source" && (request.method === "GET" || request.method === "POST")) {
      const session = await requireAuth(request, env);
      if (!session) return unauthorizedJson();
      const rawDb = (env as any).AGENT_DB as D1Database | undefined;
      const db = rawDb ? createD1QuoteSourceDb(rawDb) : undefined;
      if (!db) return new Response("Quote source store unavailable", { status: 503 });
      if (request.method === "GET") {
        return Response.json({ source: await getQuoteSource(db) });
      }
      const body = (await request.json().catch(() => ({}))) as { source?: unknown };
      if (body.source !== "auto" && body.source !== "alpaca" && body.source !== "yahoo") {
        return Response.json({ error: "invalid source" }, { status: 400 });
      }
      return Response.json({ source: await setQuoteSource(db, normalizeQuoteSource(body.source)) });
    }
  return null;
}

/**
 * Slice 5 of Qunsultant/cfagent#2902 (Trading & market) — moves only.
 * The approval / reset / options-flows family of handleFetch, verbatim
 * and in original order: /trade/approve, /clear, /reset, /api/clear,
 * /api/reset, /api/options/flows/* (forward, sub-branches live,
 * historical, news, insider, congress, summary, presets). No options
 * behaviour change: the flows block moves as a whole, exactly as it
 * ran inline. Returns null when no branch matches, so handleFetch falls
 * through to the next delegation exactly as the inline chain did.
 */
export async function handleTradingApproveRoutes(request: Request, env: Env, url: URL, path: string): Promise<Response | null> {
    // --- Session-Authenticated HITL Trade Approval Shortcut ---
    // Issue #149: no signed/bearer approval links exist in this product —
    // nothing mints signature-carrying approval links for this route (the copy that
    // claimed HMAC-signed links with a 300s expiry was fiction and has been
    // corrected). Approval requires the caller's own app session, exactly
    // like the in-app approval buttons: this route forwards the decision
    // to the session user's agent, whose /etrade/order/execute handler
    // re-checks the HITL gate, that the draft exists and is still
    // "previewed" (drafts expire unexecuted via expireStaleOrderDraft),
    // and that execution parameters match the preview. Previously this
    // route proceeded under a hard-coded fallback identity when no session
    // existed, letting an UNAUTHENTICATED request attempt execution under
    // an assumed identity — that fallback is removed.
    if (path === "/trade/approve") {
      const orderId = url.searchParams.get("orderId");
      if (!orderId) {
        return new Response("Missing orderId parameter", { status: 400 });
      }
      const session = await requireAuth(request, env);
      if (!session) {
        return unauthorizedJson("Unauthorized: sign in to approve a trade.");
      }
      const userLogin = session.githubLogin;
      const targetUrl = new URL("/etrade/order/execute", "https://agent.internal");
      const forwardReq = new Request(targetUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-user-login": userLogin },
        body: JSON.stringify({ orderId, decision: "approved" }),
      });
      const res =
        (await handleEtradeBrokerRoutes(undefined, undefined, {
            env,
            audit: createWorkerAuditFn(env, userLogin),
          } as never, forwardReq, targetUrl, "/etrade/order/execute", userLogin)) ?? Response.json({ success: false, error: "Execution handler unavailable" }, { status: 500 });
      const json = (await res.json().catch(() => ({}))) as any;

      if (json.success) {
        return Response.redirect(`/?tab=trading&executedOrder=${encodeURIComponent(orderId)}&brokerRef=${encodeURIComponent(json.brokerOrderRef || json.executionId || "")}`, 302);
      } else {
        return Response.redirect(`/?tab=trading&error=${encodeURIComponent(json.error || "Execution failed")}`, 302);
      }
    }

    // --- Direct Clear & Reset Session Endpoints (Always Synchronous) ---
    // Issue #8480: memoryReset executes in the Worker over the D1
    // transcript (sessionKey = login); no Durable Object dispatch.
    if (path === "/clear" || path === "/reset" || path === "/api/clear" || path === "/api/reset") {
      const session = await requireAuth(request, env);
      if (!session) return unauthorizedJson();

      const targetUrl = new URL(`/clear${url.search}`, "https://agent.internal");
      const forwardReq = new Request(targetUrl, request);
      forwardReq.headers.set("x-user-login", session.githubLogin);
      const workerChat = createWorkerChatContext(env, session.githubLogin);
      const res = await handleMemoryResetRoutes(
        undefined,
        undefined,
        workerChat.memoryResetDeps,
        forwardReq,
        targetUrl,
        "/clear",
        session.githubLogin,
      );
      return res ?? Response.json({ success: false, error: "Clear handler unavailable" }, { status: 500 });
    }

    // --- Options Flows Endpoints (Live, Historical, News, Insider, Congress, Summary, Presets) ---
    // #1754 gate-coverage audit: this family was reachable with NO
    // authentication (the endpoint catalog listed it as public with
    // intent unasserted). Its only in-app caller (OptionsFlowsHub, in
    // the signed-in dashboard) already sends the session cookie
    // same-origin, so a session gate closes the family without
    // changing any legitimate call path. Public market quotes stay
    // ungated by the recorded #1725 M10 decision — flows are not
    // quotes: they serve modelled flow items, news, and filings
    // through the app's data path, not the public quote surface.
    if (path.startsWith("/api/options/flows/")) {
      const session = await requireAuth(request, env);
      if (!session) return Response.json({ error: "Unauthorized: Please log in." }, { status: 401 });
      const sub = path.replace("/api/options/flows/", "").split("?")[0];
      const tickerParam = url.searchParams.get("tickers");
      const tickers = tickerParam ? tickerParam.split(",").map((t) => t.trim()).filter(Boolean) : [];
      const minPrem = Number(url.searchParams.get("minPremium") || 0);
      const marketCapsParam = url.searchParams.get("marketCaps");
      const marketCaps = marketCapsParam ? (marketCapsParam.split(",").map((c) => c.trim()).filter(Boolean) as MarketCapCategory[]) : undefined;
      const assetTypesParam = url.searchParams.get("assetTypes");
      const assetTypes = assetTypesParam ? (assetTypesParam.split(",").map((c) => c.trim()).filter(Boolean) as AssetClassCategory[]) : undefined;
      // Issue #925: the generated sample universe is demo-regime only —
      // it takes an explicit dataMode=demo request on top of the #65 demo
      // gate; a live request never receives generated items as fallback.
      const dataMode = url.searchParams.get("dataMode") === "demo" ? "demo" : "live";
      // Issue #925: when no chain data is available, the envelope says so
      // explicitly instead of silently carrying substitute numbers.
      const flowDataUnavailableReason =
        "No live option-chain data is available; generated sample data is not served outside demo mode.";

      if (sub === "live" || sub === "historical") {
        const flows = await getDynamicLiveFlowItems(env, { tickers, minPremium: minPrem, marketCaps, assetTypes }, { dataMode });
        return Response.json({
          success: true,
          count: flows.length,
          total: flows.length,
          flows,
          // Issue #119: there is no trade tape — disclose the modelled
          // basis of every item at the envelope level too.
          provenance: summarizeFlowProvenance(flows),
          ...(flows.length === 0
            ? { dataUnavailable: true, unavailableReason: flowDataUnavailableReason }
            : {}),
          ...(sub === "historical"
            ? {
              note: "No historical options trade tape is available in this product; this returns the current modelled flow estimates, not archived prints.",
            }
            : {}),
          isDynamic: true,
          updatedAt: new Date().toISOString(),
        });
      }
      if (sub === "news") {
        const liveNews = await fetchRealMarketNews(tickers, env);
        return Response.json({
          success: true,
          count: liveNews.length,
          total: liveNews.length,
          news: liveNews,
          isDynamic: true,
          updatedAt: new Date().toISOString(),
        });
      }
      if (sub === "insider") {
        const liveInsiders = await fetchRealSecInsiderFilings({ tickers, minPremium: minPrem });
        return Response.json({
          success: true,
          count: liveInsiders.length,
          total: liveInsiders.length,
          insiders: liveInsiders,
          isDynamic: true,
          updatedAt: new Date().toISOString(),
        });
      }
      if (sub === "congress") {
        const chamber = url.searchParams.get("chamber") || undefined;
        const party = url.searchParams.get("party") || undefined;
        const liveCongress = await fetchRealCongressDisclosures({ tickers, chamber, party });
        return Response.json({
          success: true,
          count: liveCongress.length,
          total: liveCongress.length,
          congress: liveCongress,
          isDynamic: true,
          updatedAt: new Date().toISOString(),
        });
      }
      if (sub === "summary") {
        const summary = await getDynamicFlowSummary(env, { tickers, minPremium: minPrem, marketCaps, assetTypes }, { dataMode });
        return Response.json({
          success: true,
          summary,
          ...(summary.totalTrades === 0
            ? { dataUnavailable: true, unavailableReason: flowDataUnavailableReason }
            : {}),
          isDynamic: true,
        });
      }
      if (sub === "presets") {
        return Response.json({
          success: true,
          presets: DEFAULT_SAVED_PRESETS,
        });
      }
    }
  return null;
}

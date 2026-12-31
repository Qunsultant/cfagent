/**
 * IAAA endpoint/event explorer catalogs (issue 945, IAAA-UI v2: READ-ONLY).
 *
 * Static code knowledge, derived by reading the sources — no new server
 * route serves this data, and the panel stays gated behind
 * GET /api/v2/sec/iaaa/overview as a whole. The catalogs contain no user data.
 *
 * Sources:
 * - API tab: every route branch in src/server.ts handleFetch, read
 *   branch by branch. Aliases (several paths to one handler) are one
 *   entry, not several. The generic /api/* forwarder is a catch-all
 *   row, not an endpoint. Auth notes describe the edge check in the
 *   handler itself (requireAuth, PDP, step-up, webhook signature);
 *   downstream DO enforcement is noted where it differs.
 * - API tab, Worker prefix routers (Epic #6853, issue #7056 G2):
 *   the /api/* routes served statelessly in the Worker by the
 *   prefix routers in src/server/routes/* (copilotSchedulesWorkerApi,
 *   commercialWorkerApi, paymentsWorkerApi, brokerScreenerWorkerApi,
 *   opsAuditWorkerApi, platform.ts for /mcp/v2) are inventoried
 *   here the same way — method + auth verified from each handler
 *   branch, never from the explorer data.
 * - MCP tab: served from GET /api/v2/mcp/catalogs (#6438) — this module
 *   does not duplicate tool/resource/prompt entries. Server
 *   capabilities the served catalogue lacks are reported as gaps,
 *   never invented into the catalog.
 * - IAAA tab: event builders in src/supra/suprasec/core/audit/iaaaAudit.ts and
 *   src/supra/suprasec/core/audit/iaaaAuthAudit.ts plus every live audit call site.
 *   Occurrences that emit NO audit event are gaps, not events.
 *
 * Honesty rule: an unknown is a gap. Nothing here is inferred from a
 * name similarity — a mapping row exists only when the code shows a
 * shared handler, a shared store, or an emitter site.
 */

import { COMMERCIAL_BARE_PREFIX, PAYMENTS_API_PREFIX } from "../data/commercialUrlCatalog";
export type ApiEndpointAuth =
  | "public"
  | "session"
  | "session-or-apikey"
  | "session-or-service-token"
  | "session-optional"
  | "platform-admin"
  | "webhook-signature"
  | "slack-signature"
  | "payment-gated"
  // #2041 G-METERING: internal service-identity channel (the
  // ORCHESTRATOR_AGENT stub), not a user session — the meter route is
  // reachable only that way, never publicly.
  | "service";

export type ApiEndpointKind = "http" | "websocket" | "catchall" | "static";

export interface ApiEndpointEntry {
  id: string;
  method: "GET" | "POST" | "DELETE" | "ANY" | "WS" | "GET|POST";
  path: string;
  aliases: string[];
  kind: ApiEndpointKind;
  auth: ApiEndpointAuth;
  authNote: string;
  source: string;
  /** startsWith literals in server.ts that this entry covers. */
  prefixes?: string[];
  /** path.match regex literal in server.ts that this entry covers. */
  pattern?: string;
}

export const API_ENDPOINT_CATALOG: ApiEndpointEntry[] = [
  {
    id: "static-assets",
    method: "ANY",
    path: "Static assets (ASSETS binding)",
    aliases: [],
    kind: "static",
    auth: "public",
    authNote:
      "Pre-route: serveStaticAsset runs before the route table and a matching asset short-circuits routing.",
    source: "src/server.ts serveStaticAsset pre-route",
  },
  {
    id: "a2a",
    method: "ANY",
    path: "/a2a/*",
    aliases: ["/.well-known/*"],
    kind: "http",
    auth: "public",
    authNote:
      "Delegated to handleA2A (agent-card discovery plus JSON-RPC dispatch). GET cards are public by design; POST invocation requires the surface's per-agent Bearer credential (A2A_TOKEN_<SURFACE>) at the edge (timing-safe, fail-closed 503 when the surface has no credential configured, 401 before agent resolution) — the shared A2A_API_TOKEN is accepted transitionally for surfaces whose per-agent secret is unset (S16, issue 2426); edge enforcement verified from the worker entrypoint in issue 1763 (tests/a2a_entrypoint_auth_1763.test.ts). No session check at the edge; the credential, not a session, is the invocation credential.",
    source: "src/server.ts branch: path.startsWith /a2a/",
    prefixes: ["/a2a/", "/.well-known/"],
  },
  {
    id: "agents-sdk",
    method: "ANY",
    path: "/agents/*",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Cloudflare Agents SDK routeAgentRequest: onBeforeConnect and onBeforeRequest both require a session (401 otherwise).",
    source: "src/server.ts routeAgentRequest",
  },
  {
    id: "nlq-webhook",
    method: "POST",
    path: "/nlq/webhook",
    aliases: ["/api/trading/nlq/webhook", "/api/nlq/webhook"],
    kind: "http",
    auth: "webhook-signature",
    authNote:
      "HMAC X-Signature-256 plus timestamp plus replay protection; INBOUND_NLQ_WEBHOOK_SECRET required (503 when unconfigured).",
    source: "src/server.ts branch: POST /nlq/webhook",
  },
  {
    id: "schedule-webhook-followup",
    method: "POST",
    path: "/api/schedules/webhook/followup",
    aliases: [],
    kind: "http",
    auth: "webhook-signature",
    authNote:
      "HMAC X-Signature-256 plus timestamp plus replay protection; INBOUND_SCHEDULE_WEBHOOK_SECRET required (503 when unconfigured). The DO route then PDP-authorizes task:create (#3122) and mints only the followup.report/deliver/notify capabilities (#3311).",
    source: "src/server.ts branch: POST /api/schedules/webhook/followup",
  },
  {
    id: "managed-webhook",
    method: "POST",
    path: "/api/webhooks/:endpointId",
    aliases: [],
    kind: "http",
    auth: "webhook-signature",
    authNote:
      "Registered endpoint (config/webhook-endpoints.json) HMAC-SHA256 plus registered event type, timestamp window, and replay protection; the endpoint secret named by secretEnv is required (503 when unconfigured). Verified receipts record to the D1 event log and queue to job-pipeline-events (#7156).",
    source: "src/server.ts branch: POST /api/webhooks/:endpointId",
    prefixes: ["/api/webhooks/"],
  },
  {
    id: "login-page",
    method: "GET",
    path: "/login",
    aliases: [],
    kind: "http",
    auth: "public",
    authNote: "Renders the login page with one button per enabled registered provider.",
    source: "src/server.ts branch: GET /login",
  },
  {
    id: "auth-login-provider",
    method: "ANY",
    path: "/auth/login/:provider",
    aliases: [],
    kind: "http",
    auth: "public",
    authNote:
      "Generic provider route. Wiring OFF returns 403; an unknown or unlisted provider id returns 403, never a fallback to another provider.",
    source: "src/server.ts branch: path.match login provider",
    pattern: "/^\\/auth\\/login\\/([^/]+)$/",
  },
  {
    id: "auth-callback-provider",
    method: "ANY",
    path: "/auth/callback/:provider",
    aliases: [],
    kind: "http",
    auth: "public",
    authNote:
      "Generic provider callback with wired audit store, resolved tenant, and post-login enabled.",
    source: "src/server.ts branch: path.match callback provider",
    pattern: "/^\\/auth\\/callback\\/([^/]+)$/",
  },
  {
    id: "auth-logout",
    method: "ANY",
    path: "/auth/logout",
    aliases: [],
    kind: "http",
    auth: "session-optional",
    authNote:
      "Clears the cookie regardless of session; the logout audit fires only for wired sessions when wiring is ON with a resolved tenant.",
    source: "src/server.ts branch: path === /auth/logout",
  },
  {
    id: "etrade-start",
    method: "ANY",
    path: "/auth/etrade/start",
    aliases: ["/api/v2/sec/etrade/oauth/start"],
    kind: "http",
    auth: "session",
    authNote:
      "requireAuth, then PDP gate when IAAA_PDP_ENABLED is on and the session is wired: integration:connect required (403 on denial). Legacy sessions take the pre-change path.",
    source: "src/server.ts branch: /auth/etrade/start",
  },
  {
    id: "etrade-callback",
    method: "ANY",
    path: "/auth/etrade/callback",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote: "requireAuth; exchanges the verifier, then redirects with success or error.",
    source: "src/server.ts branch: path === /auth/etrade/callback",
  },
  {
    id: "etrade-status",
    method: "GET",
    path: "/api/v2/sec/etrade/oauth/status",
    aliases: [],
    kind: "http",
    auth: "session-optional",
    authNote:
      "No session returns authenticated false, not a 401. Live callers use GET (ProviderConnectivityDashboard, firstRunApi); the handler does not restrict the method, so GET is the documented contract (issue #7056).",
    source:
      "src/supra/suprasec/doors/authHandlers.ts branch: path === /api/v2/sec/etrade/oauth/status",
  },
  {
    id: "etrade-diagnostics",
    method: "ANY",
    path: "/api/etrade/diagnostics",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote: "No session returns 401.",
    source: "src/server.ts branch: path === /api/etrade/diagnostics",
  },
  {
    id: "etrade-verifier",
    method: "POST",
    path: "/api/v2/sec/etrade/oauth/verifier",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "requireAuth plus PDP gate (integration:connect) when the flag is on and the session is wired; 403 on denial.",
    source: "src/server.ts branch: POST /api/v2/sec/etrade/oauth/verifier",
  },
  {
    id: "etrade-renew",
    method: "POST",
    path: "/api/v2/sec/etrade/oauth/renew",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote: "requireAuth; no PDP gate.",
    source: "src/server.ts branch: POST /api/v2/sec/etrade/oauth/renew",
  },
  {
    id: "etrade-revoke",
    method: "POST",
    path: "/api/v2/sec/etrade/oauth/revoke",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote: "requireAuth; deliberately NOT PDP-gated (revocation is a safety action).",
    source: "src/server.ts branch: POST /api/v2/sec/etrade/oauth/revoke",
  },
  {
    id: "service-user-etrade-start",
    method: "POST",
    path: "/api/v2/sec/admin/service-user/etrade/start",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Platform-admin (resolveCaller) + Q4 step-up (integration-credential-management, 5-min) + PDP integration:connect; returns the E*TRADE authorize URL for the service login. #4988.",
    source: "src/supra/suprasec/doors/serviceUser.ts: POST /admin/service-user/etrade/start",
  },
  {
    id: "service-user-etrade-verifier",
    method: "POST",
    path: "/api/v2/sec/admin/service-user/etrade/verifier",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Platform-admin (resolveCaller) + PDP integration:connect; exchanges the verifier PIN for the service login's token only. #4988.",
    source: "src/supra/suprasec/doors/serviceUser.ts: POST /admin/service-user/etrade/verifier",
  },
  {
    id: "service-user-etrade-revoke",
    method: "POST",
    path: "/api/v2/sec/admin/service-user/etrade/revoke",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote: "Platform-admin (resolveCaller); deletes only the service login's token keys. #4988.",
    source: "src/supra/suprasec/doors/serviceUser.ts: POST /admin/service-user/etrade/revoke",
  },
  {
    id: "public-client-metadata",
    method: "GET",
    path: "/.well-known/oauth-client-id-metadata-document",
    aliases: [],
    kind: "http",
    auth: "public",
    authNote:
      "No session: the Public authorization server fetches this document unauthenticated. Its iss is the client_id the Public connect flow presents.",
    source: "src/server.ts branch: path === /.well-known/oauth-client-id-metadata-document",
  },
  {
    id: "public-start",
    method: "ANY",
    path: "/auth/public/start",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "requireAuth, then PDP gate when IAAA_PDP_ENABLED is on and the session is wired: integration:connect required (403 on denial) — same rule as the E*TRADE start route.",
    source: "src/server.ts branch: /auth/public/start",
  },
  {
    id: "public-callback",
    method: "ANY",
    path: "/auth/public/callback",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "requireAuth plus the session.ts state check and a pending-flow login match inside completePublicOAuth; stores the Public token set for the session's login and redirects. Never creates a login session (resource provider).",
    source: "src/server.ts branch: path === /auth/public/callback",
  },
  {
    id: "public-status",
    method: "ANY",
    path: "/api/v2/sec/public/status",
    aliases: [],
    kind: "http",
    auth: "session-optional",
    authNote:
      "No session returns connected false, not a 401. Reports only a 4+4 token hint, never the token.",
    source: "src/server.ts branch: path === /api/v2/sec/public/status",
  },
  {
    id: "public-connect",
    method: "POST",
    path: "/api/v2/sec/public/connect",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "requireAuth plus PDP gate (integration:connect) when the flag is on and the session is wired; the pasted personal access token is verified against the MCP server before it is stored.",
    source: "src/server.ts branch: POST /api/v2/sec/public/connect",
  },
  {
    id: "public-disconnect",
    method: "POST",
    path: "/api/v2/sec/public/disconnect",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "requireAuth; best-effort upstream revocation, then the stored token set is dropped. Deliberately not PDP-gated (disconnect is a safety action), mirroring the E*TRADE revoke rule.",
    source: "src/server.ts branch: POST /api/v2/sec/public/disconnect",
  },
  {
    id: "health",
    method: "ANY",
    path: "/health",
    aliases: ["/api/health"],
    kind: "http",
    auth: "public",
    authNote: "Liveness endpoint; no session check.",
    source: "src/server.ts branch: path === /health",
  },
  {
    id: "features",
    method: "GET",
    path: "/api/features",
    aliases: [],
    kind: "http",
    auth: "session-optional",
    authNote:
      "Evaluates Cloudflare feature flags for the current user session (or unauthenticated context); no session requirement.",
    source: "src/server.ts branch: path === /api/features",
  },
  {
    id: "privacy-status",
    method: "GET",
    path: "/api/privacy/status",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Gated by #1765: requireAuth (401 unauthenticated); legacy sessions without internalUserId get 403; serves only the caller's own subject. Returns the ADMT pre-use notice, the request's Sec-GPC state, and effective preferences (GPC forces opt-outs on).",
    source: "src/server.ts branch: path === /api/privacy/status",
  },
  {
    id: "privacy-preferences",
    method: "POST",
    path: "/api/privacy/preferences",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Gated by #1765: requireAuth (401 unauthenticated, 403 on subject mismatch); GET reads and POST writes only the caller's own preferences. POST accepts boolean fields only; a Sec-GPC: 1 header forces both opt-outs on at save time.",
    source: "src/server.ts branch: path === /api/privacy/preferences",
  },
  {
    id: "privacy-preferences-get",
    method: "GET",
    path: "/api/privacy/preferences",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Gated by #1765: requireAuth (401 unauthenticated, 403 on subject mismatch); reads only the caller's own stored preferences.",
    source: "src/server.ts branch: path === /api/privacy/preferences",
  },
  {
    id: "privacy-export",
    method: "GET",
    path: "/api/privacy/export",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Gated by #1765: requireAuth (401 unauthenticated, 403 on subject mismatch); returns the caller's own export payload. Sources without a per-subject server read path are listed as not_wired in coverage, never implied included.",
    source: "src/server.ts branch: path === /api/privacy/export",
  },
  {
    id: "privacy-erasure",
    method: "POST",
    path: "/api/privacy/erasure",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Gated by #1765: requireAuth (401 unauthenticated, 403 on subject mismatch); runs the erasure cascade for the caller's own subject and clears the session cookie on a handled response. Deferred legs are reported in the body with complete=false, never a false pass.",
    source: "src/server.ts branch: path === /api/privacy/erasure",
  },
  {
    id: "qa-investigate",
    method: "POST",
    path: "/api/qa/investigate",
    aliases: [],
    kind: "http",
    auth: "session-or-service-token",
    authNote:
      "Gated by #1754: valid app session OR the dedicated QA_INVESTIGATE_TOKEN Bearer token (timing-safe, fail-closed when unset); unauthenticated callers get 401 before any LLM work.",
    source: "src/server.ts branch: POST /api/qa/investigate",
  },
  {
    id: "memory-search",
    method: "POST",
    path: "/api/memory/search",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Gated by #1754: requireAuth (401 unauthenticated); throttled per caller (60 per minute) after the gate.",
    source: "src/server.ts branch: POST /api/memory/search",
  },
  {
    id: "schedule-goals-get",
    method: "GET",
    path: "/api/schedule/goals",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated (#1156); any signed-in user may list goals. Served by the Worker-side goal service over D1 (issue #7320 slice 2); no DO hop.",
    source: "src/server.ts branch: GET /api/schedule/goals",
    prefixes: ["/api/schedule/"],
  },
  {
    id: "schedule-goals-post",
    method: "POST",
    path: "/api/schedule/goals",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated (#1156); any signed-in user may add goals. Served by the Worker-side goal service over D1 (issue #7320 slice 2); no DO hop.",
    source: "src/server.ts branch: POST /api/schedule/goals",
  },
  {
    id: "schedule-ticks-get",
    method: "GET",
    path: "/api/schedule/ticks",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated (#1156); any signed-in user may read tick history. Served by the Worker-side tick-history read over D1 (issue #7320 slice 2); no DO hop.",
    source: "src/server.ts branch: GET /api/schedule/ticks",
  },
  {
    id: "schedule-operations-get",
    method: "GET",
    path: "/api/schedule/operations",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated (#1156); any signed-in user may read the operation catalog. Flattened from OPERATION_CATALOG at request time, never hardcoded.",
    source: "src/server.ts branch: GET /api/schedule/operations",
  },
  {
    id: "schedule-runs-get",
    method: "GET",
    path: "/api/schedule/runs",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated (#1156); any signed-in user may read per-run job records. Alias of the merged read /api/ledger/runs (#4203): same merged payload (both halves, partial flag), not a direct DO forward.",
    source: "src/server.ts branch: GET /api/schedule/runs",
  },
  {
    id: "schedule-systems-get",
    method: "GET",
    path: "/api/schedule/systems",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated (#1156); any signed-in user may read the schedule-systems inventory. Served from scheduleSystems.ts, never hardcoded.",
    source: "src/server.ts branch: GET /api/schedule/systems",
  },
  {
    id: "schedule-goal-action",
    method: "POST",
    path: "/api/schedule/goals/:id/(enabled|trigger)",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Regex branch; 401 unauthenticated (#1156); any signed-in user may enable/trigger goals. Enable rides the Worker-side goal service over D1 (issue #7320 slice 2); trigger fires on the Worker SupraTik runtime over D1 (#8473).",
    source: "src/server.ts branch: goalMatch regex",
    pattern: "/^\\/api\\/schedule\\/goals\\/([^/]+)\\/(enabled|trigger)$/",
  },
  {
    id: "schedule-goal-delete",
    method: "DELETE",
    path: "/api/schedule/goals/:id",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Regex branch; 401 unauthenticated (#1156); any signed-in user may delete goals. Served by the Worker-side goal service over D1 (issue #7320 slice 2); no DO hop.",
    source: "src/server.ts branch: deleteMatch regex",
    pattern: "/^\\/api\\/schedule\\/goals\\/([^/]+)$/",
  },
  {
    id: "social-brief-get",
    method: "GET",
    path: "/api/v2/pub/social-briefs",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; any signed-in user may read the stored brief. Returns the brief or null; optional ?date (default today NY).",
    source: "SupraPub registry operation pub_social_brief_read/write (#7884)",
  },
  {
    id: "social-brief-post",
    method: "POST",
    path: "/api/v2/pub/social-briefs",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 400 empty text, bad JSON, or bad date; 413 text over 4000 chars; 405 other methods. Any signed-in user may provision; admin-only provisioning is a later item.",
    source: "SupraPub registry operation pub_social_brief_read/write (#7884)",
  },
  {
    id: "social-approval-post",
    method: "POST",
    path: "/api/v2/pub/social-approvals",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 400 bad date/channel/action; 404 no draft; 409 already posted/rejected or posting disabled. Approve publishes promptly through the existing publish path (dry-run by default); reject publishes nothing. Any signed-in user may decide.",
    source: "SupraPub registry operation pub_social_approval_decide (#7884)",
  },
  {
    id: "social-approvals-get",
    method: "GET",
    path: "/api/v2/pub/social-approvals",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; lists pending approvals for a date with draft text; optional ?date (default today NY); 405 other methods.",
    source: "SupraPub registry operation pub_social_approvals (#7884)",
  },
  {
    id: "social-posts-get",
    method: "GET",
    path: "/api/v2/pub/social-posts",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; lists drafts and submitted posts for a date with platform submission endpoints and live post URLs; optional ?date (default today NY); 405 other methods.",
    source: "SupraPub registry operation pub_social_posts (#7884)",
  },
  {
    id: "social-token-health-get",
    method: "GET",
    path: "/api/v2/pub/social-tokens/health",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 405 other methods. Reports per-channel token presence (configured/unconfigured) and validity (valid/invalid/unknown); no live transport is wired in this slice, so validity is unknown by design. Response never contains a token value. Any signed-in user may query.",
    source: "SupraPub registry operation pub_social_token_health (#7884)",
  },
  {
    id: "me",
    method: "GET",
    path: "/api/v2/me",
    aliases: [],
    kind: "http",
    auth: "session-optional",
    authNote:
      "No session returns authenticated false; internalUserId is present only for wired sessions. Provider {id, name, issuer} is present only for wired sessions with a known issuer (#1274).",
    source: "src/supra/suprasec/doors/identityRoutes.ts: GET /api/v2/me",
  },
  {
    id: "user-email-destination-get",
    method: "GET",
    path: "/api/user/email-destination",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Issue Qunsultant/cfagent#488: 401 unauthenticated (or session without githubLogin); reads only the caller's own stored destination (login from the session, never request input). Returns the stored value plus fallbackConfigured; the global env value itself is never returned.",
    source: "src/server.ts branch: path === /api/user/email-destination",
  },
  {
    id: "user-email-destination-set",
    method: "POST",
    path: "/api/user/email-destination",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Issue Qunsultant/cfagent#488: 401 unauthenticated (or session without githubLogin); writes only the caller's own stored destination (login from the session, never request input). The body email is strictly validated; an invalid address is rejected with 400 and leaves the prior value intact.",
    source: "src/server.ts branch: path === /api/user/email-destination",
  },
  {
    id: "user-email-destination-clear",
    method: "DELETE",
    path: "/api/user/email-destination",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Issue Qunsultant/cfagent#488: 401 unauthenticated (or session without githubLogin); clears only the caller's own stored destination (login from the session, never request input). Delivery then falls back to the global env vars.",
    source: "src/server.ts branch: path === /api/user/email-destination",
  },
  {
    id: "iaaa-access-request-create",
    method: "POST",
    path: "/api/v2/sec/iaaa/access-request",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 403 legacy sessions or callers with no active membership in the tenant; 409 when a pending request for the role already exists; 400 for roles other than tenant-admin. Requests never auto-grant.",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/access-request",
  },
  {
    id: "iaaa-access-requests-list",
    method: "GET",
    path: "/api/v2/sec/iaaa/access-requests",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 403 unless the caller can grant tenant-admin in the tenant (canGrantRole). Lists all requests with statuses; admin-only.",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/access-requests",
  },
  {
    id: "iaaa-access-request-decision",
    method: "POST",
    path: "/api/v2/sec/iaaa/access-request/decision",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 404 unknown request; 403 unless the caller can grant the requested role; 409 when no longer pending. Approve calls grantMembership (idempotent when the requester already holds the role); deny grants nothing. Issue #3155 (Q9): an approval needs two distinct approvers — the first approve records the approver and leaves the request pending (200, pendingSecondApproval), the second approve grants and decides approved; a deny stays single-admin.",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/access-request/decision",
  },
  {
    id: "iaaa-membership-grant",
    method: "POST",
    path: "/api/v2/sec/iaaa/membership/grant",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 403 legacy sessions, self-grants, non-granters, and failed step-up/audit obligations; 400 for empty bindings, unknown roles, or a malformed grantee email. Grants through grantMembership (canGrantRole re-enforced); platform-admin grants platform roles only (#1758). #2661: optional email is captured on the record and best-effort sends the tier-selected welcome; re-granting held bindings is a no-op (200, alreadyProvisioned). Issue #3155 (Q9): tenant-admin and platform-admin grants need two distinct approvers — the first admin's grant proposes (202, pending), the second admin's identical grant mints (201); non-admin grants mint immediately. Non-platform bindings without an explicit expiry carry the configurable default lifetime (90 days, IAAA_GRANT_DEFAULT_EXPIRY_DAYS).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/membership/grant",
  },
  {
    id: "iaaa-membership-revoke",
    method: "POST",
    path: "/api/v2/sec/iaaa/membership/revoke",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 404 unknown membership; 403 unless the caller passes the membership:revoke obligation channel (tenant) or is platform-admin with audit-before-revoke (platform scope). Revoke does not delete sessions (#1758). Issue #3155 (Q9): after a revoke leaves the revoked user with no live memberships, a revocation pass revokes that user's matrix-violating grants (grants that could never have minted) and leaves valid grants for the review queue.",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/membership/revoke",
  },
  {
    id: "iaaa-membership-edit",
    method: "POST",
    path: "/api/v2/sec/iaaa/membership/edit",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 404 unknown membership; 403 self-edits and non-granters. Grants the new bindings first, then revokes the old record; a failed revoke is reported, never hidden (#1758). Issue #3155 (Q9): edits that add tenant-admin or platform-admin bindings need two distinct approvers — the first admin's edit proposes (202, pending), the second admin's identical edit applies (200); non-admin edits apply immediately.",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/membership/edit",
  },
  {
    id: "iaaa-role-grants-list",
    method: "GET",
    path: "/api/v2/sec/iaaa/role-grants",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 403 legacy sessions and non-admins (denial audited). Platform-admins list all tenants; tenant-admins list tenant-scope grants in their own tenant only. Rows carry grantor (grantedBy) and grant time (createdAtMs), plus issuer:subject identity when a binding exists and the grantee email when captured (#2688). Issue #3155 (Q9): ?review=true returns the granter-review queue — live grants whose granter of record is fully revoked — instead of the grant list.",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/role-grants",
  },
  {
    id: "iaaa-role-grants-grant",
    method: "POST",
    path: "/api/v2/sec/iaaa/role-grants/grant",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 403 legacy sessions, self-grants (SELF_GRANT), non-granters, and failed step-up/audit obligations (denials audited); 400 for unknown or non-admin roles. Only platform-admin and tenant-admin are grantable; a platform-admin grants platform-admin only, and a tenant-admin grant requires role:assign in that tenant (canGrantRole, #2688). Re-granting a held binding is a no-op (200, alreadyGranted). Issue #3155 (Q9): every grant here needs two distinct approvers — the first admin's grant proposes (202, pending), the second admin's identical grant mints (201).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/role-grants/grant",
  },
  {
    id: "iaaa-role-grants-revoke",
    method: "POST",
    path: "/api/v2/sec/iaaa/role-grants/revoke",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 404 unknown membership; 400 for a non-admin binding index; 403 unless the caller could grant the same role in scope (canGrantRole, cross-tenant denies; denials audited). Removes one binding, preserving siblings; removing the last binding revokes the membership record. Platform-scope revokes use the platform-admin + audit-before-revoke exception, as in the membership revoke route (#2688).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/role-grants/revoke",
  },
  {
    id: "iaaa-logged-in-users-list",
    method: "GET",
    path: "/api/v2/sec/iaaa/logged-in-users",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 403 legacy sessions and non-admins (denial audited). Platform-admins list all tenants; tenant-admins list only users with an active membership in their own tenant, and only that tenant's login events. Rows carry identity (issuer:subject), tenant, active sessions (created/last-seen/expiry/provider), and recorded login counts/times — counts cover retained auth.login audit events only, never a lifetime total (#2836). No tokens, secrets, or payloads are returned.",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/logged-in-users",
  },
  {
    id: "iaaa-logged-in-users-revoke",
    method: "POST",
    path: "/api/v2/sec/iaaa/logged-in-users/revoke",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 404 unknown or inactive session; 403 legacy sessions, non-admins, and cross-tenant targets (denials audited). Deletes the session and invalidates the isolate cache, then audits the revoke (admin, target user, session, tenant, timestamp); a failed audit write is reported as audited:false, never hidden. Bound is the #1750 session-revocation target: 0 ms same-isolate and for wired sessions on fresh reads, at most the 60s cache TTL cross-isolate (#2836).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/logged-in-users/revoke",
  },
  {
    id: "iaaa-quota-usage",
    method: "GET",
    path: "/api/v2/sec/iaaa/quota-usage",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 403 legacy sessions. Self (no userLogin): the caller's own quota. With userLogin: platform admins any user, tenant admins only users with an active membership in their own tenant (denials audited); a tenant admin may not name a tenantId partition. Returns daily/weekly/monthly usage, limit, remaining, and reset time plus all override rows for the user (#2842). Counters live in the per-owner ScreenerAgent instance's SQLite; a null listing or throwing stub answers 500 with no partial data.",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/quota-usage",
  },
  {
    id: "iaaa-quota-usage-override",
    method: "POST",
    path: "/api/v2/sec/iaaa/quota-usage/override",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 403 legacy sessions and non-admins, and cross-tenant targets for tenant admins (denials audited). Grants extra runs for the current window of the named kind; the grant expires at that window's end and is recorded as a durable override row (admin, user, tenant, grant, timestamp) plus an IAAA audit event (action user_request_quota.override); a failed audit write is reported as audited:false and does not un-grant (#2842). Tenant admins grant into the login partition only; only platform admins may name another partition.",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/quota-usage/override",
  },
  {
    id: "iaaa-policy-proposals-list",
    method: "GET",
    path: "/api/v2/sec/iaaa/policy-proposals",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 403 non-platform-admins (denial audited). Lists PAP proposals; corrupt stored records are counted as skippedCorrupt, never served (#2838).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/policy-proposals",
  },
  {
    id: "iaaa-policy-proposals-active",
    method: "GET",
    path: "/api/v2/sec/iaaa/policy-proposals/active",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 403 non-platform-admins (denial audited). Returns the PAP-active snapshot and its source: compiled (no promotion yet) or pap-promoted. Live PDP adoption of a promoted snapshot still goes through the platform-only snapshot switch (#2838).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/policy-proposals/active",
  },
  {
    id: "iaaa-policy-proposals-propose",
    method: "POST",
    path: "/api/v2/sec/iaaa/policy-proposals/propose",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 403 non-platform-admins (denial audited); 400 for a snapshot that fails parsePolicySnapshot validation. Creates an inert proposal (no effect until approved and promoted); audited before persisting, so a failed audit append stores nothing (#2838).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/policy-proposals/propose",
  },
  {
    id: "iaaa-policy-proposals-approve",
    method: "POST",
    path: "/api/v2/sec/iaaa/policy-proposals/approve",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 404 unknown proposal; 403 non-platform-admins and self-approval without a named exception reason (the reason is recorded on the proposal when given). Approval alone activates nothing (#2838).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/policy-proposals/approve",
  },
  {
    id: "iaaa-policy-proposals-reject",
    method: "POST",
    path: "/api/v2/sec/iaaa/policy-proposals/reject",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 404 unknown proposal; 403 non-platform-admins; 400 for a non-proposed proposal. A rejected proposal can neither approve nor promote (#2838).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/policy-proposals/reject",
  },
  {
    id: "iaaa-policy-proposals-promote",
    method: "POST",
    path: "/api/v2/sec/iaaa/policy-proposals/promote",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 404 unknown proposal; 403 non-platform-admins; 400 for a non-approved proposal or a snapshot that no longer validates — a failed promotion leaves the previous policy active (#2838).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/policy-proposals/promote",
  },
  {
    id: "iaaa-policy-proposals-preview",
    method: "POST",
    path: "/api/v2/sec/iaaa/policy-proposals/preview",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 403 non-platform-admins (denial audited); 400 for an invalid snapshot. Returns the grant diff and the decisions that would change, evaluated against synthetic memberships — preview activates nothing (#2838).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/policy-proposals/preview",
  },
  {
    id: "iaaa-bootstrap-proposals-list",
    method: "GET",
    path: "/api/v2/sec/iaaa/bootstrap-proposals",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 403 non-platform-admins (denial audited). Lists bootstrap proposals; corrupt stored records are counted as skippedCorrupt, never served (#3077).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/bootstrap-proposals",
  },
  {
    id: "iaaa-bootstrap-proposals-current",
    method: "GET",
    path: "/api/v2/sec/iaaa/bootstrap-proposals/current",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 403 non-platform-admins (denial audited). Returns the current IAAA_BOOTSTRAP_ADMINS entries, their resolved internal ids, unresolvable entries, and bootstrap-granted members no longer listed — removal never drops a membership, it stays until explicitly revoked (#3077).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/bootstrap-proposals/current",
  },
  {
    id: "iaaa-bootstrap-proposals-propose",
    method: "POST",
    path: "/api/v2/sec/iaaa/bootstrap-proposals/propose",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 403 non-platform-admins (denial audited); 400 for a malformed identifier, a missing reason, an add of an already-listed identifier, or a remove of a non-listed one. Creates an inert proposal (no effect until approved and application confirmed); audited before persisting, so a failed audit append stores nothing (#3077).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/bootstrap-proposals/propose",
  },
  {
    id: "iaaa-bootstrap-proposals-approve",
    method: "POST",
    path: "/api/v2/sec/iaaa/bootstrap-proposals/approve",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 404 unknown proposal; 403 non-platform-admins and self-approval without a named exception reason (the reason is recorded on the proposal when given). Approval alone changes nothing (#3077).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/bootstrap-proposals/approve",
  },
  {
    id: "iaaa-bootstrap-proposals-reject",
    method: "POST",
    path: "/api/v2/sec/iaaa/bootstrap-proposals/reject",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 404 unknown proposal; 403 non-platform-admins; 400 for a non-proposed proposal. A rejected proposal can neither approve nor confirm (#3077).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/bootstrap-proposals/reject",
  },
  {
    id: "iaaa-bootstrap-proposals-confirm-applied",
    method: "POST",
    path: "/api/v2/sec/iaaa/bootstrap-proposals/confirm-applied",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 404 unknown proposal; 403 non-platform-admins; 400 for a non-approved proposal. Records that the operator applied the approved change through the secrets channel — the panel never writes the env var itself (#3077).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/bootstrap-proposals/confirm-applied",
  },
  {
    id: "iaaa-permission-deny",
    method: "POST",
    path: "/api/v2/sec/iaaa/permission/deny",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 405 wrong method; 400 missing internalUserId or a permission other than integration:connect; 403 self-denials, non-managers (tenant-admin in the tenant + role:assign required), and failed step-up/audit obligations; 201 new denial, 200 alreadyDenied when the denial already exists. Revokes integration:connect for one member in one tenant without touching the member's other grants (#2450); the revoke UI belongs to the user management module (#2462).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/permission/deny",
  },
  {
    id: "iaaa-permission-clear",
    method: "POST",
    path: "/api/v2/sec/iaaa/permission/clear",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 405 wrong method; 400 missing internalUserId or a permission other than integration:connect; 403 self-clears, non-managers, and failed step-up/audit obligations; 200 cleared:true when a denial existed, cleared:false otherwise. Restores integration:connect for one member in one tenant (#2450).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/permission/clear",
  },
  {
    id: "iaaa-memberships-list",
    method: "GET",
    path: "/api/v2/sec/iaaa/memberships",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 403 unless the caller is platform-admin or can grant tenant-admin. Lists all memberships (platform admins) or the tenant's memberships (tenant admins) (#1758).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/memberships",
  },
  {
    id: "iaaa-deactivate",
    method: "POST",
    path: "/api/v2/sec/iaaa/deactivate",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 403 legacy sessions; 400 unless the body confirms with the literal 'deactivate'. Deactivates only the caller: sessions, memberships, keys, tokens, mail suppression, audit, verified by re-read; clears the session cookie (#1758).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/deactivate",
  },
  {
    id: "iaaa-offboard",
    method: "POST",
    path: "/api/v2/sec/iaaa/offboard",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 403 non-admins; 400 without internalUserId or login. Admin offboarding via the session registry — the caller never supplies session ids — with the same offboard+verify checklist as deactivation (#1758).",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/offboard",
  },
  {
    id: "iaaa-overview",
    method: "GET",
    path: "/api/v2/sec/iaaa/overview",
    aliases: [],
    kind: "http",
    auth: "platform-admin",
    authNote:
      "401 unauthenticated; 403 for legacy or non-admin sessions with no data; non-GET returns 405. The only new server route in IAAA-UI.",
    source: "src/server.ts branch: path === /api/v2/sec/iaaa/overview",
  },
  {
    id: "governance-seed-halt",
    method: "POST",
    path: "/api/v2/sec/governance/seed-halt",
    aliases: [],
    kind: "http",
    auth: "platform-admin",
    authNote:
      "401 unauthenticated; 405 non-POST; 403 for unwired or non-admin sessions with no data. Runs the one-time AgentDB halt-mirror seed for the primary tenant (mirror row only, never the DO setting); a second run returns seeded:false with the same state.",
    source: "src/server.ts branch: path === /api/v2/sec/governance/seed-halt",
  },
  {
    id: "chains-status",
    method: "GET",
    path: "/api/chains/status",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 405 non-GET; 400 without a chainId query parameter. Tenant-scoped read of the AgentDB chain/schedule projection ONLY (never the durable object); unbound AgentDB answers 503.",
    source: "src/server.ts branch: path === /api/chains/status",
  },
  {
    id: "chains-reconcile",
    method: "POST",
    path: "/api/chains/reconcile",
    aliases: [],
    kind: "http",
    auth: "platform-admin",
    authNote:
      "401 unauthenticated; 405 non-POST; 403 for unwired or non-admin sessions with no data. Deliberate operator invocation point for chain/schedule projection reconciliation (never auto-run on boot, deploy, or tick); returns the reconciliation report.",
    source: "src/server.ts branch: path === /api/chains/reconcile",
  },
  {
    id: "jobs-history",
    method: "GET",
    path: "/api/jobs/history",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 405 non-GET; 400 without a chainId query parameter. Tenant-scoped read of the AgentDB shard job projection ONLY (never the durable object); unbound AgentDB answers 503.",
    source: "src/server.ts branch: path === /api/jobs/history",
  },
  {
    id: "traces",
    method: "GET",
    path: "/api/traces",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 405 non-GET; 400 without a traceId query parameter. Tenant-scoped read of one trace's assembled hops from AgentDB (surfacing route for the mesh trace spine, issue #2000); unbound AgentDB answers 503, unknown or cross-tenant trace answers 404.",
    source: "src/server.ts branch: path === /api/traces",
  },
  {
    id: "jobs-reconcile",
    method: "POST",
    path: "/api/jobs/reconcile",
    aliases: [],
    kind: "http",
    auth: "platform-admin",
    authNote:
      "401 unauthenticated; 405 non-POST; 403 for unwired or non-admin sessions with no data; 503 when AgentDB is not bound. Deliberate operator invocation point for shard job projection reconciliation (never auto-run on boot, deploy, or tick); returns the reconciliation report.",
    source: "src/server.ts branch: path === /api/jobs/reconcile",
  },
  {
    id: "retention-purge",
    method: "POST",
    path: "/api/retention/purge",
    aliases: [],
    kind: "http",
    auth: "platform-admin",
    authNote:
      "401 unauthenticated; 405 non-POST; 403 for unwired or non-admin sessions with no data; 503 when AgentDB is not bound. Deliberate operator invocation point for AgentDB retention enforcement (never auto-run on boot, deploy, or tick); purges expired agent_shard_jobs rows only (30d + 500-row tenant cap) and returns the purge report.",
    source: "src/server.ts branch: path === /api/retention/purge",
  },
  {
    id: "agents-registry",
    method: "GET",
    path: "/api/agents/registry",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 405 non-GET. Read-only rendering of the G0 agent-mesh registry (src/agents/registry.ts): fleet classes with recorded status, the S15 door census, workflows, channels, tool families, S19 door budgets, and the programme records (G12 proof, trace spine). Credential posture carries env names only — never secret values.",
    source: "src/server.ts branch: path === /api/agents/registry",
  },
  {
    id: "products-catalog",
    method: "GET",
    path: "/api/products/catalog",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 405 non-GET; 503 when the price catalogue is unbound or unreadable. Read-only rendering of the Phase 2 product catalog with Phase 3 access parity (src/data/productCatalogue.ts + src/data/productAccess.ts): listed products, approved prices only, unlisted reasons, purchase paths. No charged price is changed by this route.",
    source: "src/server.ts branch: path === /api/products/catalog",
  },
  {
    id: "telemetry-summary",
    method: "GET",
    path: "/api/telemetry/summary",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 405 non-GET. Tenant-scoped D1 telemetry summary ONLY (never the durable object): realization metrics on all five dimensions (thesis, agent, structure, regime, month), active calibrated notes, live breaker snapshots (#1745 registry), and folded retrieval.completed counts (#1740); unbound AgentDB answers 503.",
    source: "src/server.ts branch: path === /api/telemetry/summary",
  },
  {
    id: "telemetry-decisions",
    method: "GET",
    path: "/api/telemetry/decisions",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 405 non-GET. Tenant-scoped list of calibration decisions, filterable by status, actorKey, and promptKey; unknown status answers 400; unbound AgentDB answers 503.",
    source: "src/server.ts branch: path === /api/telemetry/decisions",
  },
  {
    id: "telemetry-decision-action",
    method: "POST",
    path: "/api/telemetry/decisions/:id/(decide|apply|supersede|expire)",
    aliases: [],
    kind: "http",
    auth: "platform-admin",
    authNote:
      "Regex branch; 401 unauthenticated; 405 non-POST; 403 for unwired or non-admin sessions with no data; 503 when AgentDB is not bound. Governed calibration lifecycle: decide requires a verdict of approved|rejected (else 400); unknown decision answers 404; governance rule violations answer 400.",
    source: "src/server.ts branch: telemetry decisions action regex",
    pattern: "/^\\/api\\/telemetry\\/decisions\\/[^/]+\\/(decide|apply|supersede|expire)$/",
  },
  {
    id: "telemetry-reconcile",
    method: "POST",
    path: "/api/telemetry/reconcile",
    aliases: [],
    kind: "http",
    auth: "platform-admin",
    authNote:
      "401 unauthenticated; 405 non-POST; 403 for unwired or non-admin sessions with no data; 503 when AgentDB is not bound. Deliberate operator invocation point for telemetry reconciliation (never auto-run on boot, deploy, or tick); imports scored track-record ideas for one research:<login> instance (?userLogin= overrides the admin's login), bounded 500/call, repeat calls converge.",
    source: "src/server.ts branch: path === /api/telemetry/reconcile",
  },
  {
    id: "audit-history",
    method: "GET",
    path: "/api/audit/history",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 405 non-GET; 400 without a chainId query parameter. Tenant-scoped read of the AgentDB audit projection ONLY (never the durable object), newest first; unbound AgentDB answers 503.",
    source: "src/server.ts branch: path === /api/audit/history",
  },
  {
    id: "saga-journey-gates",
    method: "GET",
    path: "/api/saga/journey-gates",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated. Lists the session user's pending saga journey gates (issue #2041 S2) from the ORCHESTRATOR_AGENT shared-instance audit stub; a decided gate drops out of the list, which IS the panel/chat dismissal. Unbound ORCHESTRATOR_AGENT or a failed audit read answers 503.",
    source: "src/server.ts branch: path === /api/saga/journey-gates",
  },
  {
    id: "saga-journey-decision",
    method: "POST",
    path: "/api/saga/journey-decision",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 400 for a missing sagaId, a decision other than approved/denied, or a surface other than panel/chat (panel default). 404 for a foreign or never-prompted gate; 409 superseded with the deciding surface for an already-decided gate; 503 when ORCHESTRATOR_AGENT or SAGA_WORKFLOW is unbound or delivery fails. Delivers via the single deliverJourneyDecision helper; the flow re-validates owner and saga id.",
    source: "src/server.ts branch: path === /api/saga/journey-decision",
  },
  {
    id: "saga-start",
    method: "POST",
    path: "/api/saga/start",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 403 when the monetization flag is OFF (fail-closed reviewed wiring) or on a tenant mismatch; 400 for a missing/invalid screenerCommand (jobId + userLogin === session), a missing tradeIntent, a missing email, or a non-goal family; 503 when commercial adapters or SAGA_WORKFLOW are unbound. Creates-or-adopts a SAGA_WORKFLOW instance under sagaWorkflowInstanceId(sagaId) (issue #2041 S4); 202 carries sagaId, runRequestId, workflowId, statusUrl, and the pre-payment disclosure.",
    source: "src/server.ts branch: path === /api/saga/start",
  },
  {
    id: "saga-status",
    method: "GET",
    path: "/api/saga/:sagaId/status",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 404 when no saga audit rows exist for the session user AND no projection row exists for the session tenant (owner-scoped audit read; tenant-scoped projection fallback, issue #2777); 503 when ORCHESTRATOR_AGENT is unbound or the audit read fails. Returns the panel's {jobs} shape (stage rows from saga audit rows, or the submitted stage from the projection row before audit rows exist, + live instance status/output, issue #2041 S4). Deliberately NOT flag-gated: a read path for one's own sagas survives a flag flip.",
    source: "src/server.ts branch: path matches /api/saga/:sagaId/status",
  },
  {
    id: "saga-meter",
    method: "POST",
    path: "/api/meter/event",
    aliases: [],
    kind: "http",
    auth: "service",
    authNote:
      "Internal ORCHESTRATOR_AGENT stub channel only (service identity); not publicly routed — server.ts has no branch for this path. 400 for a missing/invalid receiptId, protocol other than stripe/x402, missing userLogin, non-positive priceUSD, or category other than saga; 500 on store failure (fail-closed, never served unmetered). Writes one usage_events row (category saga) via the DO usage port; a retried step re-inserts the same receipt-scoped id and reports duplicate, never a second row (issue #2041 G-METERING).",
    source:
      "src/server/routes/handlers/meter.ts via OrchestratorAgent dispatch (ORCHESTRATOR_AGENT channel)",
  },
  {
    id: "reports-list",
    method: "GET",
    path: "/api/reports/list",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "401 unauthenticated; 405 non-GET. Tenant-scoped read of the AgentDB canonical report projection ONLY (never the durable object); without reportId, latest row per report newest first; with reportId, that one report. Bodies stay out of the list shape; unbound AgentDB answers 503.",
    source: "src/server.ts branch: path === /api/reports/list",
  },
  {
    id: "reports-seed-canonical",
    method: "POST",
    path: "/api/reports/seed-canonical",
    aliases: [],
    kind: "http",
    auth: "platform-admin",
    authNote:
      "401 unauthenticated; 405 non-POST; 403 for unwired or non-admin sessions with no data; 503 when AgentDB is not bound. Deliberate operator invocation point for the one-time canonical mas_reports seed (never auto-run on boot, deploy, or tick); writes projection rows only, never the DO table; a second run seeds zero rows.",
    source: "src/server.ts branch: path === /api/reports/seed-canonical",
  },
  {
    id: "opportunity-hunt-run",
    method: "POST",
    path: "/api/opportunity-hunt/run",
    aliases: [],
    kind: "http",
    auth: "session-or-service-token",
    authNote:
      "Requires an authenticated session (session cookie) or a tenant-bound service token; unauthenticated callers get 401 before any hunt work. Sync-inline run of the Opportunity Hunt over the persisted technicals bars (issue #6731); an explicit async executionMode is refused (501) — async has no executor in this phase.",
    source: "src/api/huntHonoApp.ts (Hono, Worker) via src/server/routes/core.ts mount",
  },
  {
    id: "opportunity-hunt-report",
    method: "POST",
    path: "/api/opportunity-hunt/report",
    aliases: [],
    kind: "http",
    auth: "session-or-service-token",
    authNote:
      "Requires an authenticated session (session cookie) or a tenant-bound service token; unauthenticated callers get 401 before any report work. Generates the hunt's report (PDF) from the panel's current result (issue #6731); the canonical row is written to D1 (agent_reports), never the DO store.",
    source: "src/api/huntHonoApp.ts (Hono, Worker) via src/server/routes/core.ts mount",
  },
  {
    id: "opportunity-hunt-report-pdf",
    method: "GET",
    path: "/api/opportunity-hunt/report.pdf",
    aliases: [],
    kind: "http",
    auth: "session-or-service-token",
    authNote:
      "Requires an authenticated session (session cookie) or a tenant-bound service token; unauthenticated callers get 401 before any download. Serves only hunt-namespaced report keys (issue #6731); 400 for a missing or out-of-namespace key, 404 for an unknown key.",
    source: "src/api/huntHonoApp.ts (Hono, Worker) via src/server/routes/core.ts mount",
  },
  {
    id: "retrieval-populate-market-graph",
    method: "POST",
    path: "/api/retrieval/populate-market-graph",
    aliases: [],
    kind: "http",
    auth: "platform-admin",
    authNote:
      "401 unauthenticated; 405 non-POST; 403 for unwired or non-admin sessions with no data; 503 when AgentDB is not bound. Deliberate operator invocation point for seeding the D1 market adjacency graph from the curated stock universe (never auto-run on boot, deploy, or tick); idempotent upserts, a second run refreshes labels/weights and reports the same counts.",
    source: "src/server.ts branch: path === /api/retrieval/populate-market-graph",
  },
  {
    id: "api-keys-list",
    method: "GET",
    path: "/api/v2/sec/api-keys",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote: "Lists the caller's own keys (hashes only).",
    source: "src/server.ts branch: GET /api/v2/sec/api-keys",
  },
  {
    id: "api-keys-mint",
    method: "POST",
    path: "/api/v2/sec/api-keys",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "requireAuth plus step-up gate: stale or legacy sessions return 403 until re-login. NOT additionally PDP-gated.",
    source: "src/server.ts branch: POST /api/v2/sec/api-keys",
  },
  {
    id: "api-keys-delete",
    method: "DELETE",
    path: "/api/v2/sec/api-keys/:id",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote: "Deletes the caller's own key; deliberately ungated (revocation is a safety action).",
    source: "src/server.ts branch: DELETE /api/v2/sec/api-keys/:id",
    prefixes: ["/api/v2/sec/api-keys/"],
  },
  {
    id: "mcp-catalog",
    method: "GET",
    path: "/api/v2/mcp/catalogs",
    aliases: [],
    kind: "http",
    auth: "session-or-apikey",
    authNote:
      "Session or valid API key (Bearer); returns the live Worker-served MCP catalogue (tools, resources, prompts, server metadata) built from McpToolFactory.",
    source:
      "src/server/routes/platform.ts branch: path === /api/v2/mcp/catalogs -> src/mcps/openaimp/catalog.ts",
  },
  {
    id: "mcp-scanner",
    method: "ANY",
    path: "/mcp/scanner",
    aliases: [],
    kind: "http",
    auth: "payment-gated",
    authNote:
      "No session auth — payment IS the access control (x402 paid tool + HMAC-signed receipt token). Served statelessly in the Worker by src/mcps/scanner/workerScannerHandler.ts backed by D1 (AGENT_DB).",
    source:
      "src/server/routes/platform.ts branch: path === /mcp/scanner -> src/mcps/scanner/workerScannerHandler.ts",
    prefixes: ["/mcp/scanner/"],
  },
  {
    id: "payments-agentic",
    method: "ANY",
    path: "/api/payments/agentic/*",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote: "requireAuth (401); the OPTIONS preflight is handled by the earlier CORS branch.",
    source:
      "src/data/commercialUrlCatalog.ts: COMMERCIAL_ROUTES is the single source of truth; dispatcher prefixes are PAYMENTS_API_PREFIX + COMMERCIAL_BARE_PREFIX",
    prefixes: [PAYMENTS_API_PREFIX, COMMERCIAL_BARE_PREFIX],
  },
  {
    id: "premium",
    method: "ANY",
    path: "/api/premium/*",
    aliases: [],
    kind: "http",
    auth: "session-optional",
    authNote:
      "Session optional at the edge: anonymous callers route to the shared gateway instance; x402 payment headers (PAYMENT-REQUIRED) signal paid gating downstream.",
    source: "src/server.ts branch: path.startsWith /api/premium/",
    prefixes: ["/api/premium/"],
  },
  {
    id: "payments-webhook",
    method: "ANY",
    path: "/api/payments/webhook",
    aliases: ["/payments/webhook"],
    kind: "http",
    auth: "webhook-signature",
    authNote:
      "No edge session check; forwarded to the system_webhook_receiver DO, whose listener is HMAC-verified (Stripe, PayPal, Lemon Squeezy).",
    source: "src/server.ts branch: path.startsWith /api/payments/webhook",
    prefixes: ["/api/payments/webhook"],
  },
  {
    id: "trading-email-inbound",
    method: "POST",
    path: "/api/trading/email/inbound",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote: "requireAuth; forwards into the caller's agent.",
    source: "src/server.ts branch: POST /api/trading/email/inbound",
  },
  {
    id: "trading-email-approve",
    method: "GET",
    path: "/api/trading/email/approve",
    aliases: [],
    kind: "http",
    auth: "public",
    authNote:
      "No session: the #149-style signed approval link token is the authorization (#1262 Phase 5 — HMAC + expiry + login binding). The worker verifies the token fast-fail, then forwards to the Orchestrator DO /trading/email/approve-link, which verifies again (signature + expiry + principal-map re-check) and executes through the shared approval engine. A missing, tampered, or expired token renders a failure page and executes nothing.",
    source: "src/server.ts branch: GET /api/trading/email/approve",
  },
  {
    id: "trading-slack-test",
    method: "POST",
    path: "/api/trading/slack/test",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote: "requireAuth; forwards into the caller's agent.",
    source: "src/server.ts branch: POST /api/trading/slack/test",
  },
  {
    id: "trading-slack-link",
    method: "POST",
    path: "/api/trading/slack/link",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "requireAuth; confirms a Slack connect code (#1262 Phase 1) — binds the code's Slack user (team_id + user_id) to the SESSION's login at tier trade. Self-binding only; the login is never taken from the request body.",
    source: "src/server.ts branch: POST /api/trading/slack/link",
  },
  {
    id: "trading-voice-turn",
    method: "POST",
    path: "/api/trading/voice/turn",
    aliases: ["/api/trading/voice/test"],
    kind: "http",
    auth: "session",
    authNote: "requireAuth; forwards into the caller's agent.",
    source: "src/server.ts branch: POST /api/trading/voice/turn",
  },
  {
    id: "trading-voice-greeting",
    method: "GET",
    path: "/api/trading/voice/greeting",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote: "requireAuth; forwards into the caller's agent.",
    source: "src/server.ts branch: GET /api/trading/voice/greeting",
  },
  {
    id: "trading-options",
    method: "GET|POST",
    path: "/api/trading/options/*",
    aliases: ["/trading/options/*"],
    kind: "http",
    auth: "session",
    authNote: "requireAuth; GET or POST only.",
    source: "src/server.ts branch: path.startsWith /api/trading/options/",
    prefixes: ["/api/trading/options/", "/trading/options/"],
  },
  {
    id: "schedules",
    method: "ANY",
    path: "/api/schedules",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "requireAuth; forwards to the caller's ORCHESTRATOR_AGENT DO with the /api prefix stripped.",
    source: "src/server.ts branch: path.startsWith /api/schedules",
  },
  {
    id: "voice-ws",
    method: "WS",
    path: "/voice/trade",
    aliases: ["/api/trading/voice/ws"],
    kind: "websocket",
    auth: "session",
    authNote: "WebSocket upgrade plus requireAuth.",
    source: "src/server.ts branch: WebSocket /voice/trade",
  },
  {
    id: "quotes-ws",
    method: "WS",
    path: "/api/market-data/quotes/ws",
    aliases: ["/api/market/quotes/ws", "/api/foss/quotes/ws"],
    kind: "websocket",
    auth: "public",
    authNote: "WebSocket upgrade; no session check in the handler.",
    source: "src/server.ts branch: WebSocket /api/market-data/quotes/ws",
  },
  {
    id: "quotes-get",
    method: "GET",
    path: "/api/market-data/quotes",
    aliases: ["/api/market/quotes", "/api/foss/quotes"],
    kind: "http",
    auth: "public",
    authNote: "Batch quotes; no session check in the handler.",
    source: "src/server.ts branch: GET /api/market-data/quotes",
  },
  {
    id: "quotes-source",
    method: "GET|POST",
    path: "/api/market/quotes/source",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote: "requireAuth; 503 when AGENT_DB is unbound; 400 on an invalid source value.",
    source: "src/server.ts branch: GET/POST /api/market/quotes/source",
  },
  {
    id: "browser-snapshot",
    method: "POST",
    path: "/api/browser/snapshot",
    aliases: ["/browser/snapshot"],
    kind: "http",
    auth: "session",
    authNote: "requireAuth.",
    source: "src/server.ts branch: POST /api/browser/snapshot",
  },
  {
    id: "browser-txsnap",
    method: "POST",
    path: "/api/browser/transaction-snap",
    aliases: ["/browser/transaction-snap", "/api/browser/snap/transaction"],
    kind: "http",
    auth: "session",
    authNote: "requireAuth.",
    source: "src/server.ts branch: POST /api/browser/transaction-snap",
  },
  {
    id: "slack-commands",
    method: "POST",
    path: "/slack/commands",
    aliases: ["/slack/slash"],
    kind: "http",
    auth: "slack-signature",
    authNote:
      "Slack signature verification mandatory; unconfigured verification returns the gate response.",
    source: "src/server.ts branch: POST /slack/commands",
  },
  {
    id: "slack-events",
    method: "POST",
    path: "/slack",
    aliases: ["/slack/events"],
    kind: "http",
    auth: "slack-signature",
    authNote:
      "Slack signature verification mandatory; unconfigured verification returns the gate response.",
    source: "src/server.ts branch: POST /slack",
  },
  {
    id: "slack-interactions",
    method: "POST",
    path: "/slack/interactions",
    aliases: [],
    kind: "http",
    auth: "slack-signature",
    authNote:
      "Slack signature verification mandatory; unconfigured verification returns the gate response.",
    source: "src/server.ts branch: POST /slack/interactions",
  },
  {
    id: "slack-install",
    method: "ANY",
    path: "/slack/install",
    aliases: [],
    kind: "http",
    auth: "public",
    authNote: "Slack OAuth install flow.",
    source: "src/server.ts branch: path === /slack/install",
  },
  {
    id: "slack-oauth-callback",
    method: "ANY",
    path: "/slack/oauth_callback",
    aliases: [],
    kind: "http",
    auth: "public",
    authNote: "Slack OAuth callback flow.",
    source: "src/server.ts branch: path === /slack/oauth_callback",
  },
  {
    id: "trade-approve",
    method: "ANY",
    path: "/trade/approve",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote: "requireAuth; downstream DO HITL gate; deliberately NOT PDP-gated.",
    source: "src/server.ts branch: path === /trade/approve",
  },
  {
    id: "clear-reset",
    method: "ANY",
    path: "/clear",
    aliases: ["/reset", "/api/clear", "/api/reset"],
    kind: "http",
    auth: "session",
    authNote: "requireAuth.",
    source: "src/server.ts branch: path === /clear",
  },
  {
    id: "options-flows",
    method: "ANY",
    path: "/api/options/flows/*",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Gated by #1754: requireAuth at the top of the family (401 unauthenticated, before any sub-path work). Public market quotes stay ungated per the recorded #1725 M10 decision; flows are not quotes.",
    source: "src/server.ts branch: path.startsWith /api/options/flows/",
    prefixes: ["/api/options/flows/"],
  },
  {
    id: "api-forwarder",
    method: "ANY",
    path: "/api/*",
    aliases: [],
    kind: "catchall",
    auth: "session",
    authNote:
      "Unmatched /api/* terminus — returns 404 JSON in the Worker with zero DO forwarding (#6858).",
    source: "src/server/routes/core.ts branch: path.startsWith /api/",
    prefixes: ["/api/"],
  },
  {
    id: "checkout-sandbox",
    method: "ANY",
    path: "/checkout/sandbox",
    aliases: [],
    kind: "http",
    auth: "public",
    authNote: "Sandbox terminal page; no session check in the handler.",
    source: "src/server.ts branch: path === /checkout/sandbox",
  },
  {
    id: "index",
    method: "ANY",
    path: "/",
    aliases: ["/index.html"],
    kind: "http",
    auth: "public",
    authNote: "App shell page; session optional (renders the login view or the app).",
    source: "src/server.ts branch: path === /",
  },
  // Worker prefix routers (Epic #6853) — issue #7056 (G2). The REST
  // explorer routes, inventoried here so the served OpenAPI spec
  // (buildOpenApiSpec) carries them as operations and the explorer
  // catalogue can be generated from the spec. Method + auth verified
  // from each handler branch; the four explorer entries with no
  // Worker handler (GET /api/jobs, GET /api/jobs/{jobId},
  // POST /api/options/strategy, GET /api/environment) are NOT
  // inventoried — they name routes the Worker does not serve.
  {
    id: "api-chat",
    method: "POST",
    path: "/api/chat",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "resolveApiCaller requires a session (401 otherwise); forwards to the OrchestratorAgent turn.",
    source: "src/server/routes/core.ts branch: path === /api/chat && POST",
  },
  {
    id: "api-nlq",
    method: "POST",
    path: "/api/nlq",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (copilotSchedulesWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source: "src/server/routes/handlers/mcpChatNlq.ts branch: path.endsWith(/nlq) && POST",
  },
  {
    id: "api-mcp",
    method: "POST",
    path: "/mcp/v2",
    aliases: [],
    kind: "http",
    auth: "session-or-apikey",
    authNote:
      "Session cookie, bearer JWT, or cfk_ API key via caller middleware; dispatch src/mcps/openaimp/workerHandler.ts. POST is MCP JSON-RPC 2.0.",
    source:
      "src/api/v2/app.ts /mcp/v2 mount; src/mcps/v2/server.ts; src/mcps/openaimp/workerHandler.ts",
  },
  {
    id: "categories-get",
    method: "GET",
    path: "/api/categories",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (commercialWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/adsRevenueReferrals.ts branch: path.endsWith(/categories) && GET",
  },
  {
    id: "categories-post",
    method: "POST",
    path: "/api/categories",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (commercialWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/adsRevenueReferrals.ts branch: path.endsWith(/categories) && POST",
  },
  {
    id: "revenue",
    method: "GET",
    path: "/api/revenue",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (commercialWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/adsRevenueReferrals.ts branch: path.endsWith(/revenue) && GET",
  },
  {
    id: "external-ads-get",
    method: "GET",
    path: "/api/external-ads",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (commercialWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/adsRevenueReferrals.ts branch: path.endsWith(/external-ads) && GET",
  },
  {
    id: "external-ads-post",
    method: "POST",
    path: "/api/external-ads",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (commercialWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/adsRevenueReferrals.ts branch: path.endsWith(/external-ads) && POST",
  },
  {
    id: "external-ads-impression",
    method: "POST",
    path: "/api/external-ads/impression",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (commercialWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/adsRevenueReferrals.ts branch: path.endsWith(/external-ads/impression) && POST",
  },
  {
    id: "external-ads-click",
    method: "POST",
    path: "/api/external-ads/click",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (commercialWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/adsRevenueReferrals.ts branch: path.endsWith(/external-ads/click) && POST",
  },
  {
    id: "referrals-get",
    method: "GET",
    path: "/api/referrals",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (commercialWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/adsRevenueReferrals.ts branch: path.endsWith(/referrals) && GET",
  },
  {
    id: "referrals-post",
    method: "POST",
    path: "/api/referrals",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (commercialWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/adsRevenueReferrals.ts branch: path.endsWith(/referrals) && POST",
  },
  {
    id: "referrals-click",
    method: "POST",
    path: "/api/referrals/click",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (commercialWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/adsRevenueReferrals.ts branch: path.endsWith(/referrals/click) && POST",
  },
  {
    id: "ads-get",
    method: "GET",
    path: "/api/ads",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (commercialWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source: "src/server/routes/handlers/adsRevenueReferrals.ts branch: path.endsWith(/ads) && GET",
  },
  {
    id: "ads-post",
    method: "POST",
    path: "/api/ads",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (commercialWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source: "src/server/routes/handlers/adsRevenueReferrals.ts branch: path.endsWith(/ads) && POST",
  },
  {
    id: "ads-banner-config",
    method: "GET",
    path: "/api/ads/banner-config",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (commercialWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/adsRevenueReferrals.ts branch: path.endsWith(/ads/banner-config) && GET",
  },
  {
    id: "ads-click",
    method: "POST",
    path: "/api/ads/click",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (commercialWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/adsRevenueReferrals.ts branch: path.endsWith(/ads/click) && POST",
  },
  {
    id: "payments-status",
    method: "GET",
    path: "/api/payments/status",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (paymentsWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source: "src/server/routes/handlers/payments.ts branch: path.endsWith(/payments/status) && GET",
  },
  {
    id: "payments-transactions",
    method: "GET",
    path: "/api/payments/transactions",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (paymentsWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/payments.ts branch: path.endsWith(/payments/transactions) && GET",
  },
  {
    id: "payments-create",
    method: "POST",
    path: "/api/payments/create",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (paymentsWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/payments.ts branch: path.endsWith(/payments/create) && POST",
  },
  {
    id: "payments-confirm",
    method: "POST",
    path: "/api/payments/confirm",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (paymentsWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/payments.ts branch: path.endsWith(/payments/confirm) && POST",
  },
  {
    id: "etrade-accounts",
    method: "GET",
    path: "/api/etrade/accounts",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (brokerScreenerWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/etradeBroker.ts branch: path.endsWith(/etrade/accounts) && GET",
  },
  {
    id: "etrade-positions",
    method: "GET",
    path: "/api/etrade/positions",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (brokerScreenerWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/etradeBroker.ts branch: path.endsWith(/etrade/positions) && GET",
  },
  {
    id: "etrade-quote",
    method: "GET",
    path: "/api/etrade/quote",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (brokerScreenerWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/etradeBroker.ts branch: path.endsWith(/etrade/quote) && GET",
  },
  {
    id: "market-data-quote",
    method: "GET",
    path: "/api/market-data/quote",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (brokerScreenerWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/marketDataResearch.ts branch: path.endsWith(/market-data/quote) && GET",
  },
  {
    id: "market-data-fundamentals",
    method: "GET",
    path: "/api/market-data/fundamentals",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (brokerScreenerWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/marketDataResearch.ts branch: path.endsWith(/market-data/fundamentals) && GET",
  },
  {
    id: "market-data-bars",
    method: "GET",
    path: "/api/market-data/bars",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (brokerScreenerWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/marketDataResearch.ts branch: path.endsWith(/market-data/bars) && GET",
  },
  {
    id: "market-data-research",
    method: "GET",
    path: "/api/market-data/research",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (brokerScreenerWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/marketDataResearch.ts branch: path.endsWith(/market-data/research) && GET",
  },
  {
    id: "market-data-snapshot",
    method: "GET",
    path: "/api/market-data/snapshot",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (brokerScreenerWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/alpaca.ts branch: path.endsWith(/market-data/snapshot) && GET",
  },
  {
    id: "schema-tables",
    method: "GET",
    path: "/api/schema/tables",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (opsAuditWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source: "src/server/routes/handlers/schema.ts branch: path.endsWith(/schema/tables) && GET",
  },
  {
    id: "schema-query",
    method: "POST",
    path: "/api/schema/query",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (opsAuditWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source: "src/server/routes/handlers/schema.ts branch: path.endsWith(/schema/query) && POST",
  },
  {
    id: "etrade-broker-status",
    method: "GET",
    path: "/api/etrade/status",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (brokerScreenerWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/etradeBroker.ts branch: path.endsWith(/etrade/status) && GET",
  },
  {
    id: "etrade-screen",
    method: "GET|POST",
    path: "/api/etrade/screen",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (brokerScreenerWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise). GET reads query params; POST reads the filter body.",
    source:
      "src/server/routes/handlers/etradeBroker.ts branch: path.endsWith(/etrade/screen) && (GET || POST)",
  },
  {
    id: "etrade-order-preview",
    method: "POST",
    path: "/api/etrade/order/preview",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (brokerScreenerWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/etradeBroker.ts branch: path.endsWith(/etrade/order/preview) && POST",
  },
  {
    id: "etrade-order-execute",
    method: "POST",
    path: "/api/etrade/order/execute",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (brokerScreenerWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/etradeBroker.ts branch: path.endsWith(/etrade/order/execute) && POST",
  },
  {
    id: "etrade-orders",
    method: "GET",
    path: "/api/etrade/orders",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (brokerScreenerWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/etradeBroker.ts branch: path.endsWith(/etrade/orders) && GET",
  },
  {
    id: "market-data-compare",
    method: "GET|POST",
    path: "/api/market-data/compare",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (brokerScreenerWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise). GET reads query params; POST reads the symbols body.",
    source:
      "src/server/routes/handlers/marketDataResearch.ts branch: path.endsWith(/market-data/compare) && (GET || POST)",
  },
  {
    id: "market-data-providers",
    method: "GET",
    path: "/api/market-data/providers",
    aliases: [],
    kind: "http",
    auth: "session",
    authNote:
      "Worker prefix router (brokerScreenerWorkerApi): authenticateWorkerApiRequest requires a session (401 otherwise).",
    source:
      "src/server/routes/handlers/marketDataResearch.ts branch: path.endsWith(/market-data/providers) && GET",
  },
];

export interface IaaaAuditEventEntry {
  action: string;
  decision: string;
  outcome: string;
  /** True only when a live call site records this event. */
  emitted: boolean;
  builder: string;
  emitter: string;
  fields: string[];
  /** API catalog ids that emit this event (empty when unemitted). */
  endpoints: string[];
}

export const IAAA_AUDIT_EVENT_CATALOG: IaaaAuditEventEntry[] = [
  {
    action: "auth.login",
    decision: "allow",
    outcome: "succeeded",
    emitted: true,
    builder: "src/supra/suprasec/core/audit/iaaaAuthAudit.ts buildLoginSuccessAuditEventInput",
    emitter: "src/supra/suprasec/core/identity/iaaaLogin.ts post-login seam on wired login success",
    fields: [
      "timestamp",
      "type (auth.login)",
      "actorPrincipalId (internalUserId)",
      "actorType (human)",
      "initiatingPrincipalId",
      "tenantId",
      "correlationId (session id)",
      "action",
      "decision",
      "policyVersion (iaaa-audit-1)",
      "outcome",
    ],
    endpoints: ["auth-login", "auth-callback", "auth-login-provider", "auth-callback-provider"],
  },
  {
    action: "auth.login",
    decision: "deny",
    outcome: "failed",
    emitted: true,
    builder: "src/supra/suprasec/core/audit/iaaaAuthAudit.ts buildLoginFailureAuditEventInput",
    emitter:
      "src/supra/suprasec/core/identity/iaaaLogin.ts wired callback on missing subject id or binding failure",
    fields: [
      "timestamp",
      "type (auth.login)",
      "actorPrincipalId (unknown)",
      "actorType (human)",
      "initiatingPrincipalId (unknown)",
      "tenantId",
      "correlationId",
      "action",
      "decision",
      "policyVersion (iaaa-audit-1)",
      "outcome",
      "errorCode (wired login failure code)",
    ],
    endpoints: ["auth-login", "auth-callback", "auth-login-provider", "auth-callback-provider"],
  },
  {
    action: "auth.logout",
    decision: "allow",
    outcome: "succeeded",
    emitted: true,
    builder: "src/supra/suprasec/core/audit/iaaaAuthAudit.ts buildLogoutAuditEventInput",
    emitter:
      "src/supra/suprasec/core/identity/githubOAuth.ts handleLogout, recorded BEFORE deleteSession, only when an audit store and tenant are supplied and the session is wired",
    fields: [
      "timestamp",
      "type (auth.logout)",
      "actorPrincipalId (internalUserId)",
      "actorType (human)",
      "initiatingPrincipalId",
      "tenantId",
      "correlationId (session id)",
      "action",
      "decision",
      "policyVersion (iaaa-audit-1)",
      "outcome",
    ],
    endpoints: ["auth-logout"],
  },
  {
    action: "audit.access",
    decision: "allow",
    outcome: "succeeded",
    emitted: false,
    builder:
      "src/supra/suprasec/core/audit/iaaaAudit.ts createAuditAccessEvent and recordAuditAccess",
    emitter: "",
    fields: [
      "timestamp",
      "type (equals the access value)",
      "actorPrincipalId (reader)",
      "actorType",
      "initiatingPrincipalId",
      "tenantId",
      "workspaceId",
      "correlationId",
      "action (equals the access value)",
      "decision",
      "policyVersion",
      "outcome",
    ],
    endpoints: [],
  },
  {
    action: "auth.logout_audit_skipped",
    decision: "allow",
    outcome: "unknown",
    emitted: true,
    builder: "src/supra/suprasec/core/audit/iaaaAuthAudit.ts buildLogoutAuditSkippedEventInput",
    emitter:
      "src/supra/suprasec/core/identity/githubOAuth.ts handleLogout, when an audit store and tenant resolve but the session is legacy (no internalUserId)",
    fields: [
      "timestamp",
      "type (auth.logout_audit_skipped)",
      "actorPrincipalId (unknown)",
      "actorType (human)",
      "initiatingPrincipalId (unknown)",
      "tenantId",
      "correlationId (session id)",
      "action",
      "decision",
      "policyVersion (iaaa-audit-1)",
      "outcome (unknown: the logout happened, its audit status is unrecorded)",
      "errorCode (LEGACY_SESSION_NO_INTERNAL_USER_ID)",
    ],
    endpoints: ["auth-logout"],
  },
  {
    action: "iaaa.alias.record",
    decision: "allow",
    outcome: "succeeded",
    emitted: true,
    builder: "src/supra/suprasec/core/audit/iaaaAuthAudit.ts buildAliasRecordedAuditEventInput",
    emitter:
      "src/supra/suprasec/doors/iaaaGithubEndToEnd.ts runWiredPostLogin, when an alias row is recorded during a wired login",
    fields: [
      "timestamp",
      "type (iaaa.alias.record)",
      "actorPrincipalId (internalUserId)",
      "actorType (human)",
      "initiatingPrincipalId",
      "tenantId",
      "correlationId (session id)",
      "action",
      "decision",
      "policyVersion (iaaa-audit-1)",
      "outcome",
    ],
    endpoints: ["auth-login", "auth-callback", "auth-login-provider", "auth-callback-provider"],
  },
  {
    action: "iaaa.bootstrap.grant",
    decision: "allow",
    outcome: "succeeded",
    emitted: true,
    builder: "src/supra/suprasec/core/audit/iaaaAuthAudit.ts buildBootstrapGrantAuditEventInput",
    emitter:
      "src/supra/suprasec/doors/iaaaGithubEndToEnd.ts runWiredPostLogin, when an ordinary bootstrap grant (tenant-admin, including genesis-closed) lands during a wired login",
    fields: [
      "timestamp",
      "type (iaaa.bootstrap.grant)",
      "actorPrincipalId (system:bootstrap)",
      "actorType (service)",
      "initiatingPrincipalId (grantee, whose login triggered the grant)",
      "tenantId",
      "correlationId (session id)",
      "action",
      "decision",
      "policyVersion (iaaa-audit-1)",
      "outcome",
    ],
    endpoints: ["auth-login", "auth-callback", "auth-login-provider", "auth-callback-provider"],
  },
  {
    action: "iaaa.genesis.grant",
    decision: "allow",
    outcome: "succeeded",
    emitted: true,
    builder: "src/supra/suprasec/core/audit/iaaaAuthAudit.ts buildBootstrapGrantAuditEventInput",
    emitter:
      "src/supra/suprasec/doors/iaaaGithubEndToEnd.ts runWiredPostLogin, when the genesis grant (platform-admin + marker set) lands during a wired login",
    fields: [
      "timestamp",
      "type (iaaa.genesis.grant)",
      "actorPrincipalId (system:bootstrap-genesis)",
      "actorType (service)",
      "initiatingPrincipalId (grantee, whose login triggered the grant)",
      "tenantId",
      "correlationId (session id)",
      "action",
      "decision",
      "policyVersion (iaaa-audit-1)",
      "outcome",
    ],
    endpoints: ["auth-login", "auth-callback", "auth-login-provider", "auth-callback-provider"],
  },
];

export type CorrelationRelation = "transport" | "shares-source" | "emits" | "unmapped";

export interface CorrelationRow {
  kind: "endpoint-mcp" | "event-endpoint";
  left: string;
  /** Null means UNMAPPED — no counterpart exists, and none is forced. */
  right: string | null;
  relation: CorrelationRelation;
  source: string;
  note: string;
}

const MCP_TRANSPORT_SOURCE =
  "src/server/routes/platform.ts /mcp branch serves Worker-hosted MCP via src/mcps/openaimp/workerHandler.ts; GET /api/v2/mcp/catalogs (served catalogue, issue 6438)";

const MCP_UNMAPPED_NOTE =
  "No worker HTTP route in the API catalog is this tool's handler; the tool executes inside the agent behind the MCP transport.";

const MCP_UNMAPPED_NOTES: Record<string, string> = {
  execute_nlq:
    "Not the /nlq/webhook inbound webhook: execute_nlq submits an in-agent NLQ job, a different path from the signed webhook.",
  knowledge_search:
    "Not /api/memory/search: knowledge_search uses AI Search RAG, while memory search uses Vectorize vector search — related systems, not one handler.",
};

/**
 * Build the per-tool correlation rows from the served catalogue's tool
 * names (#6438). The panel fetches GET /api/v2/mcp/catalogs and calls this
 * with the served names, so a newly registered tool gets its transport
 * and unmapped rows with no edit here. The one shares-source row
 * (get_audit_events) is static — it is the only mapping — and stays in
 * IAAA_CORRELATION_ROWS below.
 */
export function buildMcpCorrelationRows(toolNames: string[]): CorrelationRow[] {
  return [
    // Every served tool is reachable through the MCP transport (one row
    // per tool, generated from the served names — not duplicated data).
    ...toolNames.map((name): CorrelationRow => ({
      kind: "endpoint-mcp",
      left: "api-mcp",
      right: name,
      relation: "transport",
      source: MCP_TRANSPORT_SOURCE,
      note: "Transport only: the tool is served through the MCP endpoint; it does not share a worker HTTP handler.",
    })),
    // Every served tool except get_audit_events has no worker HTTP
    // handler counterpart beyond the transport itself.
    ...toolNames
      .filter((name) => name !== "get_audit_events")
      .map((name): CorrelationRow => ({
        kind: "endpoint-mcp",
        left: "api-mcp",
        right: name,
        relation: "unmapped",
        source: MCP_TRANSPORT_SOURCE,
        note: MCP_UNMAPPED_NOTES[name] ?? MCP_UNMAPPED_NOTE,
      })),
  ];
}

export const IAAA_CORRELATION_ROWS: CorrelationRow[] = [
  // The one shares-source mapping: both read the same Kv audit store.
  {
    kind: "endpoint-mcp",
    left: "iaaa-overview",
    right: "get_audit_events",
    relation: "shares-source",
    source:
      "src/supra/suprasec/core/audit/iaaaAuditStore.ts single key iaaa-audit:events; GET /api/v2/mcp/catalogs (served catalogue, issue 6438)",
    note: "Both read the same audit store, but they are not one handler — and the MCP tool is gated by the transport's session-or-key check, not by the overview route's platform-admin rule.",
  },
  // Event to endpoint: emitted events cite their emitting endpoints.
  {
    kind: "event-endpoint",
    left: "auth.login",
    right: "auth-login-provider",
    relation: "emits",
    source: "src/supra/suprasec/core/identity/iaaaLogin.ts wired callback audit seam",
    note: "Generic provider callbacks use the same wired-callback options, so the same events are emitted.",
  },
  {
    kind: "event-endpoint",
    left: "auth.login",
    right: "auth-callback-provider",
    relation: "emits",
    source: "src/supra/suprasec/core/identity/iaaaLogin.ts wired callback audit seam",
    note: "Generic provider callbacks use the same wired-callback options, so the same events are emitted.",
  },
  {
    kind: "event-endpoint",
    left: "auth.logout",
    right: "auth-logout",
    relation: "emits",
    source: "src/supra/suprasec/core/identity/githubOAuth.ts handleLogout",
    note: "Recorded before deleteSession, and only when an audit store and tenant are supplied and the session is wired.",
  },
  {
    kind: "event-endpoint",
    left: "auth.logout_audit_skipped",
    right: "auth-logout",
    relation: "emits",
    source: "src/supra/suprasec/core/identity/githubOAuth.ts handleLogout",
    note: "Emitted (issue 1760) when an audit store and tenant resolve but the session is legacy: the skip itself is now evidence. No store or tenant means no backend to write to — that skip stays a decided silence.",
  },
  {
    kind: "event-endpoint",
    left: "iaaa.alias.record",
    right: "auth-callback-provider",
    relation: "emits",
    source: "src/supra/suprasec/doors/iaaaGithubEndToEnd.ts runWiredPostLogin",
    note: "Emitted (issue 1760) when an alias row is recorded during a wired login; non-occurrences (conflict, invalid, error) emit nothing.",
  },
  {
    kind: "event-endpoint",
    left: "iaaa.bootstrap.grant",
    right: "auth-callback-provider",
    relation: "emits",
    source: "src/supra/suprasec/doors/iaaaGithubEndToEnd.ts runWiredPostLogin",
    note: "Emitted (issue 1760) when an ordinary bootstrap grant lands during a wired login, including the genesis-closed tenant-admin path.",
  },
  {
    kind: "event-endpoint",
    left: "iaaa.genesis.grant",
    right: "auth-callback-provider",
    relation: "emits",
    source: "src/supra/suprasec/doors/iaaaGithubEndToEnd.ts runWiredPostLogin",
    note: "Emitted (issue 1760) when the genesis grant (platform-admin + marker set) lands during a wired login.",
  },
  // Gap rows: occurrences with no audit event. The left side names the
  // gap item (also listed in IAAA_CATALOG_GAPS), not an event action.
  {
    kind: "event-endpoint",
    left: "PDP denial",
    right: "etrade-start",
    relation: "unmapped",
    source: "src/server.ts etrade PDP branches",
    note: "UNMAPPED (issue 1760 decided silence): the 403 returns with no audit call at the denial site.",
  },
  {
    kind: "event-endpoint",
    left: "PDP denial",
    right: "etrade-verifier",
    relation: "unmapped",
    source: "src/server.ts etrade PDP branches",
    note: "UNMAPPED (issue 1760 decided silence): the 403 returns with no audit call at the denial site.",
  },
  {
    kind: "event-endpoint",
    left: "Step-up denial",
    right: "api-keys-mint",
    relation: "unmapped",
    source: "src/server.ts api-keys mint branch",
    note: "UNMAPPED (issue 1760 decided silence): the 403 for stale or legacy sessions returns with no audit call.",
  },
  {
    kind: "event-endpoint",
    left: "Idle-expiry rejection",
    right: null,
    relation: "unmapped",
    source: "src/supra/suprasec/core/sessions/iaaaEnforcement.ts wired session validation",
    note: "UNMAPPED (issue 1760 decided silence): idle-expiry rejection applies to every wired route's validation and has no single endpoint and no audit call.",
  },
  {
    kind: "event-endpoint",
    left: "audit.access",
    right: null,
    relation: "unmapped",
    source: "src/supra/suprasec/core/audit/iaaaAudit.ts createAuditAccessEvent",
    note: "UNMAPPED: the builder exists but no live call site was found, so no endpoint emits this event.",
  },
];

export interface CatalogGap {
  area: "mcp" | "iaaa" | "api";
  item: string;
  detail: string;
  source: string;
}

export const IAAA_CATALOG_GAPS: CatalogGap[] = [
  {
    area: "iaaa",
    item: "audit.access",
    detail:
      "The builder exists (createAuditAccessEvent and recordAuditAccess) but no live call site was found — no read or export is currently recorded as an audit event.",
    source: "src/supra/suprasec/core/audit/iaaaAudit.ts",
  },
  {
    area: "iaaa",
    item: "PDP denial",
    detail:
      "Decided silence (issue 1760): when IAAA_PDP_ENABLED is on and a wired session lacks integration:connect, the 403 on etrade start, oauth start, and verifier returns with no audit call at the denial site. Emitting here before CTO-lane 945 wiring adopts the 1751 evaluator at live routes would create a second, divergent denial-audit path; the live legacy-grace 403s are also not evaluator decisions, so labeling them PDP denials would misattribute. Trigger: CTO-lane 945 route wiring adopting the evaluator.",
    source: "src/server.ts etrade PDP branches",
  },
  {
    area: "iaaa",
    item: "Step-up denial",
    detail:
      "Decided silence (issue 1760): POST /api/v2/sec/api-keys mint returns 403 for stale or legacy sessions with no audit call. Single-branch emission would be partial coverage (other step-up sites would stay silent while the catalog claimed coverage). Trigger: the step-up enforcement wiring slice that carries a store seam to every step-up site.",
    source: "src/server.ts api-keys mint branch",
  },
  {
    area: "iaaa",
    item: "Idle-expiry rejection",
    detail:
      "Decided silence (issue 1760): wired session validation rejects idle-expired sessions with no audit call. The validator has no store seam and runs on every wired route, so threading audit through it is a cross-cutting enforcement-wiring change, not a 1760 bolt-on; the rejection itself is fail-visible to the caller as a 403, just not in the audit sink. Trigger: an enforcement-wiring slice that carries a store seam into session validation.",
    source: "src/supra/suprasec/core/sessions/iaaaEnforcement.ts",
  },
  {
    area: "mcp",
    item: "screen_options",
    detail:
      "Paid scanner tool served by /mcp/scanner but absent from the served MCP catalogue — the scanner is a separate MCP server, not part of the openaimp catalogue (issue 6438; folding it in is issue 3748's scope).",
    source: "src/mcps/scanner/workerScannerHandler.ts",
  },
  {
    area: "mcp",
    item: "scanner_status",
    detail:
      "Free scanner tool served by /mcp/scanner but absent from the served MCP catalogue — the scanner is a separate MCP server, not part of the openaimp catalogue (issue 6438; folding it in is issue 3748's scope).",
    source: "src/mcps/scanner/workerScannerHandler.ts",
  },
  {
    area: "mcp",
    item: "get_scan_job",
    detail:
      "Scanner tool served by /mcp/scanner but absent from the served MCP catalogue — the scanner is a separate MCP server, not part of the openaimp catalogue (issue 6438; folding it in is issue 3748's scope).",
    source: "src/mcps/scanner/workerScannerHandler.ts",
  },
  {
    area: "mcp",
    item: "list_scan_jobs",
    detail:
      "Scanner tool served by /mcp/scanner but absent from the served MCP catalogue — the scanner is a separate MCP server, not part of the openaimp catalogue (issue 6438; folding it in is issue 3748's scope).",
    source: "src/mcps/scanner/workerScannerHandler.ts",
  },
  {
    area: "api",
    item: "Public no-session handlers",
    detail:
      "Several worker handlers perform no session check: qa investigate, memory search, schedule family, options flows, market quotes (HTTP and WebSocket), and the checkout sandbox page. They are listed as public in the catalog; whether each is intentionally public is not asserted here.",
    source: "src/server.ts route branches",
  },
  {
    area: "api",
    item: "A2A per-agent enforcement (VERIFIED in issue 1763 — former gap, closed)",
    detail:
      "Verified from the worker entrypoint in issue 1763: POST /a2a/* requires a Bearer credential in src/a2a/index.ts handleA2A, enforced before agent resolution (503 when the surface has no credential configured, 401 otherwise), and the worker dispatch in src/server.ts routes /a2a/* there before any session route. Per-agent handleA2A implementations add no second auth check; the edge credential is the invocation credential. Since S16 (issue 2426) the credential is per-agent (A2A_TOKEN_<SURFACE>, the shared A2A_API_TOKEN transitional) and the edge passes the authenticated caller into handleA2A as two-part attribution, recorded by the payments path (the wider per-caller attribution register remains gap G-AUD-6 in the issue-1763 attribution audit).",
    source: "src/a2a/index.ts handleA2A; tests/a2a_entrypoint_auth_1763.test.ts",
  },
  {
    area: "api",
    item: "REST_APIS_CATALOG drift",
    detail:
      "RESOLVED by G2 (issue 7056): REST_APIS_CATALOG is now generated from the served OpenAPI spec (buildOpenApiSpec) joined with a presentation overlay (src/supra/supraexp/restCatalogGenerator.ts) — the explorer and the API tab read the same routes, and tests/supra/supraexp/component/rest-catalog-generated.generated.contract.small.i2.test.ts fails the build on any disagreement. Four stale explorer entries (GET /api/jobs, GET /api/jobs/{jobId}, POST /api/options/strategy, GET /api/environment) were retired with the hand-written catalogue: they name routes the Worker does not serve.",
    source: "src/client/restEndpointsData.ts REST_APIS_CATALOG",
  },
];

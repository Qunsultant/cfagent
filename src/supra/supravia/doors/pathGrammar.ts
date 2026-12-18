/**
 * Issue #7925 — resource-path grammar (SupraVia; supravia-SW-10).
 *
 * One grammar platform-wide (Google AIP-121/122/136 shape):
 *
 *   /api/v2/<slug>/<plural-resource>[/{resourceId}]
 *     [/ <plural-subresource>[/{subId}]]
 *
 * The /api/v2/<slug> mount is part of the grammar: a legacy
 * unversioned mount (/api/<slug>/...) is a violation, not a
 * grandfathered spelling for the reference capability. Nouns
 * only, plural collections, kebab-case, max two resource levels
 * after the slug, no audience segments (admin/, iaaa/ —
 * authorization is policy at the door, not path), no verb
 * segments: the HTTP method carries the verb. Non-CRUD
 * transitions are colon custom methods on the plural resource,
 * allowlisted below (reports:regenerate). A binary
 * representation carries a format extension on the plural
 * collection (reports.pdf). Views are queries (?view=latest),
 * never path segments — there is no named-instance spelling.
 * Identity of the target lives in the path, never the body.
 *
 * The path is GENERATED from the registry entry's typed
 * resource fields (see screenerNames.ts for the reference
 * implementation) — never hand-spelled. This checker is the
 * census pin's mechanism: existing violations are grandfathered
 * by name below and the set may only shrink (ratchet).
 * Full standard: docs/architecture/design/supravia-design.md
 * "Resource-path grammar".
 */

/** Typed resource declaration carried by a registry entry. */
export interface ResourceDecl {
  /** Plural collection, always (screens, presets, reports). */
  collection: string;
  /** Path param name for the instance, e.g. "id". */
  instanceId?: string;
  /** Binary representation format extension, e.g. "pdf". */
  format?: string;
  /** Colon custom method, must be allowlisted. */
  customMethod?: string;
  /** Declared view query value (e.g. "latest" on runs): views are queries, never path segments. */
  view?: string;
}

/** Custom methods allowed platform-wide; additions need review. */
export const CUSTOM_METHOD_ALLOWLIST: readonly string[] = [
  "regenerate",
  "rotate",
  "approve",
  "reject",
  "promote",
  "cancel",
  "retry",
  "pause",
  "resume",
];

const VERB_SEGMENTS = new Set([
  "grant", "revoke", "edit", "deny", "clear", "decision", "override",
  "preview", "propose", "approve", "reject", "promote", "cleanup",
  "repair", "lookup", "deactivate", "offboard", "create", "provision",
  "rotate", "start", "verifier", "connect", "disconnect", "renew",
  "regenerate", "run", "screen", "download", "list", "read", "delete",
  "update", "get", "send", "execute", "trigger", "sync", "refresh",
  "validate", "check", "test", "login", "logout", "register", "verify",
]);

const AUDIENCE_SEGMENTS = new Set(["admin", "iaaa", "public", "internal"]);

/** Generate the route path from a typed resource declaration. */
export function resourcePath(mount: string, resource: ResourceDecl): string {
  let path = `${mount}/${resource.collection}`;
  if (resource.instanceId) path += `/{${resource.instanceId}}`;
  if (resource.format) path += `.${resource.format}`;
  if (resource.customMethod) path += `:${resource.customMethod}`;
  return path;
}

/**
 * Grammar violations for one path. When the registry resource
 * declaration is supplied, the path must equal its generation
 * and the declaration itself must conform (plural collection or
 * declared singleton, allowlisted custom method).
 */
export function checkPathGrammar(path: string, resource?: ResourceDecl): string[] {
  const violations: string[] = [];
  const segments = path.split("/").filter(Boolean);
  // The mount is /api/v2/<slug>; anything else is legacy.
  if (!(segments[0] === "api" && segments[1] === "v2" && segments[2])) {
    violations.push("missing /api/v2/<slug> mount");
  }
  const rest =
    segments[0] === "api" && segments[1] === "v2"
      ? segments.slice(3)
      : segments[0] === "api"
        ? segments.slice(2)
        : segments;
  if (rest.length === 0) violations.push("no resource segment");

  const levels = rest.filter((s) => !s.startsWith("{"));
  if (levels.length > 2) violations.push(`depth ${levels.length} > 2 resource levels`);

  for (const seg of rest) {
    const [base, custom] = seg.split(":");
    const name = base.replace(/\.(pdf|xlsx|csv|json)$/, "");
    if (custom !== undefined && !CUSTOM_METHOD_ALLOWLIST.includes(custom)) {
      violations.push(`custom method :${custom} not allowlisted`);
    }
    if (AUDIENCE_SEGMENTS.has(name)) violations.push(`audience segment "${name}"`);
    if (!name.startsWith("{") && !name.endsWith("s")) {
      violations.push(`singular resource segment "${name}"`);
    }
    if (name !== name.toLowerCase() || name.includes("_")) {
      violations.push(`segment "${name}" is not kebab-case`);
    }
  }
  const tail = rest[rest.length - 1]?.split(":")[0].replace(/\.(pdf|xlsx|csv|json)$/, "");
  if (tail && VERB_SEGMENTS.has(tail)) violations.push(`verb tail segment "${tail}"`);

  if (resource) {
    if (!resource.collection.endsWith("s")) {
      violations.push(`collection "${resource.collection}" is not plural`);
    }
    if (resource.customMethod && !CUSTOM_METHOD_ALLOWLIST.includes(resource.customMethod)) {
      violations.push(`custom method :${resource.customMethod} not allowlisted`);
    }
    const mount = `/api/v2/${segments[2]}`;
    if (resourcePath(mount, resource) !== path) {
      violations.push(`path is not the generation of its resource declaration`);
    }
  } else if (rest.length > 0) {
    // Undeclared paths: a singular first resource segment is a
    // violation unless it is a format-bearing singleton spelling.
    const first = rest[0].split(":")[0];
    if (!first.endsWith("s") && !/\.(pdf|xlsx|csv)$/.test(first) && !first.startsWith("{")) {
      violations.push(`singular collection "${first}"`);
    }
  }
  return violations;
}

/**
 * The census covers ALL mounts: every /api/ path in the served
 * spec (#7949). No mount is outside the census.
 */
export const GRAMMAR_CENSUS_MOUNTS: readonly string[] = ["/api/"];

/**
 * Owner lane per mount for remaining census violations (#7949):
 * every remaining violation is named with its owner in the
 * programme issue until fixed; CTO fixes door/definition/
 * generation regardless of handler ownership.
 */
export const GRAMMAR_MOUNT_OWNERS: Readonly<Record<string, string>> = {
  "/api/v2/sec/": "CISO-bhdm",
  "/api/v2/tik/": "COO-spr9",
  "/api/v2/set/": "CTO-mbshr",
  "/api/v2/lin/": "CTO-mbshr",
  "/api/v2/pub/": "COO-spr9",
  "/api/v2/via/": "CTO-mbshr",
  "/api/v2/supradoc/": "CLO-arsi",
  "/api/v2/screener/": "CTO-mbshr",
};

/**
 * Grandfathered existing violations, by "METHOD path" name
 * (census 2026-12-18 expanded to ALL mounts (#7949); screener reference zero entries). Ratchet: this set
 * may only shrink — a family slice that fixes a path removes
 * its entry; a new violation fails
 * tests/supravia_path_grammar_7925.test.ts.
 */
export const GRANDFATHERED_PATH_VIOLATIONS: readonly string[] = [
  "DELETE /api/schedule/goals/{id}",
  "DELETE /api/schedules/{id}",
  "DELETE /api/user/email-destination",
  "DELETE /api/v2/tik/api_tik_goal_delete",
  "DELETE /api/v2/tik/api_tik_schedule_delete",
  "GET /api/admin/platform-users/lookup",
  "GET /api/admin/platform-users/me",
  "GET /api/admin/tenants",
  "GET /api/ads",
  "GET /api/ads/banner-config",
  "GET /api/agents/registry",
  "GET /api/assurance/payment-workflow/status",
  "GET /api/audit/history",
  "GET /api/broker/accounts",
  "GET /api/broker/connect/{broker}",
  "GET /api/broker/gate",
  "GET /api/broker/orders",
  "GET /api/broker/portfolio-risk",
  "GET /api/broker/positions",
  "GET /api/broker/quote",
  "GET /api/broker/status",
  "GET /api/catalog/definitions",
  "GET /api/catalog/entries",
  "GET /api/catalog/entries/{id}",
  "GET /api/categories",
  "GET /api/chains/status",
  "GET /api/data-providers",
  "GET /api/data-providers/feed-jobs/config",
  "GET /api/data-providers/{id}/feed-artifact",
  "GET /api/enrichment/calibration",
  "GET /api/enrichment/runs",
  "GET /api/enrichment/runs/{id}",
  "GET /api/enrichment/status",
  "GET /api/environment",
  "GET /api/etrade/accounts",
  "GET /api/etrade/diagnostics",
  "GET /api/etrade/orders",
  "GET /api/etrade/positions",
  "GET /api/etrade/quote",
  "GET /api/etrade/screen",
  "GET /api/etrade/status",
  "GET /api/external-ads",
  "GET /api/features",
  "GET /api/foss/quotes",
  "GET /api/health",
  "GET /api/ids/resolve",
  "GET /api/integrations",
  "GET /api/jobs",
  "GET /api/jobs/history",
  "GET /api/jobs/{jobId}",
  "GET /api/ledger/runs",
  "GET /api/market-data/bars",
  "GET /api/market-data/compare",
  "GET /api/market-data/fundamentals",
  "GET /api/market-data/providers",
  "GET /api/market-data/quote",
  "GET /api/market-data/quotes",
  "GET /api/market-data/research",
  "GET /api/market-data/snapshot",
  "GET /api/market/quotes",
  "GET /api/market/quotes/source",
  "GET /api/mcp/servers",
  "GET /api/mcp/tools",
  "GET /api/memory",
  "GET /api/opportunity-hunt/report.pdf",
  "GET /api/options/chains",
  "GET /api/options/flows/summary",
  "GET /api/otel/v1/archive",
  "GET /api/otel/v1/archive/object",
  "GET /api/otel/v1/config",
  "GET /api/otel/v1/slo",
  "GET /api/payments/agentic/commercial/account",
  "GET /api/payments/agentic/commercial/approved-free-quota",
  "GET /api/payments/agentic/commercial/billing-policy",
  "GET /api/payments/agentic/commercial/bundles",
  "GET /api/payments/agentic/commercial/catalogue/versions",
  "GET /api/payments/agentic/commercial/channel/purchases",
  "GET /api/payments/agentic/commercial/free-access",
  "GET /api/payments/agentic/commercial/free-run-allowance",
  "GET /api/payments/agentic/commercial/identity",
  "GET /api/payments/agentic/commercial/lifecycle/preferences",
  "GET /api/payments/agentic/commercial/offer/compare",
  "GET /api/payments/agentic/commercial/operators",
  "GET /api/payments/agentic/commercial/plans",
  "GET /api/payments/agentic/commercial/prices",
  "GET /api/payments/agentic/commercial/pricing",
  "GET /api/payments/agentic/commercial/products",
  "GET /api/payments/agentic/commercial/products/{productId}/bulk-moves",
  "GET /api/payments/agentic/commercial/products/{productId}/bulk-moves/{bulkMoveId}",
  "GET /api/payments/agentic/commercial/products/{productId}/versions",
  "GET /api/payments/agentic/commercial/referral-code-rules",
  "GET /api/payments/agentic/commercial/referral-codes",
  "GET /api/payments/agentic/commercial/referral-codes/balance",
  "GET /api/payments/agentic/commercial/referral-codes/mine",
  "GET /api/payments/agentic/commercial/referral/balance",
  "GET /api/payments/agentic/commercial/referral/rules",
  "GET /api/payments/agentic/commercial/refund-policy",
  "GET /api/payments/agentic/commercial/refunds",
  "GET /api/payments/agentic/commercial/submission-status",
  "GET /api/payments/agentic/commercial/subscription",
  "GET /api/payments/agentic/commercial/tenant-settings",
  "GET /api/payments/agentic/commercial/usage-billing",
  "GET /api/payments/status",
  "GET /api/payments/transactions",
  "GET /api/payments/webhook",
  "GET /api/platform-channels/{tenantId}",
  "GET /api/platform-channels/{tenantId}/slack-channel",
  "GET /api/platform-channels/{tenantId}/webhook-url",
  "GET /api/platform-tenants",
  "GET /api/platform-tenants/{tenantId}",
  "GET /api/platform/accounts/lookup",
  "GET /api/platform/accounts/profile",
  "GET /api/platform/accounts/self",
  "GET /api/platform/nav-availability",
  "GET /api/platform/onboarding/state",
  "GET /api/privacy/export",
  "GET /api/privacy/preferences",
  "GET /api/privacy/status",
  "GET /api/products/catalog",
  "GET /api/referrals",
  "GET /api/reports",
  "GET /api/reports/list",
  "GET /api/reports/research/browse",
  "GET /api/reports/semantic-search",
  "GET /api/reports/{id}",
  "GET /api/research",
  "GET /api/research/history",
  "GET /api/research/latest",
  "GET /api/research/report.csv",
  "GET /api/research/report.pdf",
  "GET /api/research/report.xlsx",
  "GET /api/research/runs/{runId}/stages",
  "GET /api/research/settings",
  "GET /api/research/track-record",
  "GET /api/research/track-record/calibration",
  "GET /api/revenue",
  "GET /api/runs",
  "GET /api/runs/details",
  "GET /api/saga/journey-gates",
  "GET /api/saga/start",
  "GET /api/saga/{id}/status",
  "GET /api/schedule/builtin-goals",
  "GET /api/schedule/goals",
  "GET /api/schedule/goals/approvals",
  "GET /api/schedule/operations",
  "GET /api/schedule/runs",
  "GET /api/schedule/systems",
  "GET /api/schedule/ticks",
  "GET /api/schedules",
  "GET /api/schedules/approvals",
  "GET /api/schedules/callbacks",
  "GET /api/schedules/controls",
  "GET /api/schedules/flags",
  "GET /api/schedules/{id}",
  "GET /api/schema/tables",
  "GET /api/social/approval",
  "GET /api/social/approvals",
  "GET /api/social/brief",
  "GET /api/social/posts",
  "GET /api/social/token-health",
  "GET /api/telemetry/decisions",
  "GET /api/telemetry/summary",
  "GET /api/traces",
  "GET /api/trading/email/approve",
  "GET /api/trading/options/catalog",
  "GET /api/trading/options/comparison/outcomes",
  "GET /api/trading/options/config",
  "GET /api/trading/options/provider-gate",
  "GET /api/trading/options/screen",
  "GET /api/trading/options/unified",
  "GET /api/trading/voice/greeting",
  "GET /api/user/email-destination",
  "GET /api/v2/health",
  "GET /api/v2/ids/resolve",
  "GET /api/v2/jobs",
  "GET /api/v2/jobs/{runId}",
  "GET /api/v2/lin/door",
  "GET /api/v2/me",
  "GET /api/v2/platforms/tekhub/pub/door",
  "GET /api/v2/pub/door",
  "GET /api/v2/pub/email",
  "GET /api/v2/pub/social",
  "GET /api/v2/sec/admin/service-user/status",
  "GET /api/v2/sec/admin/service-user/tokens",
  "GET /api/v2/sec/door",
  "GET /api/v2/sec/etrade/oauth/start",
  "GET /api/v2/sec/etrade/oauth/status",
  "GET /api/v2/sec/governance/halt",
  "GET /api/v2/sec/iaaa/access-requests",
  "GET /api/v2/sec/iaaa/bootstrap-proposals",
  "GET /api/v2/sec/iaaa/bootstrap-proposals/current",
  "GET /api/v2/sec/iaaa/delegations",
  "GET /api/v2/sec/iaaa/identity-profile/config",
  "GET /api/v2/sec/iaaa/identity/lookup",
  "GET /api/v2/sec/iaaa/identity/profile",
  "GET /api/v2/sec/iaaa/logged-in-users",
  "GET /api/v2/sec/iaaa/memberships",
  "GET /api/v2/sec/iaaa/overview",
  "GET /api/v2/sec/iaaa/policy-proposals",
  "GET /api/v2/sec/iaaa/policy-proposals/active",
  "GET /api/v2/sec/iaaa/quota-usage",
  "GET /api/v2/sec/iaaa/role-grants",
  "GET /api/v2/sec/iaaa/stale-identities",
  "GET /api/v2/sec/idp-profile/config",
  "GET /api/v2/sec/pdp",
  "GET /api/v2/sec/pep",
  "GET /api/v2/sec/pip",
  "GET /api/v2/sec/public/status",
  "GET /api/v2/set/copilot/{login}/settings/{key}",
  "GET /api/v2/set/door",
  "GET /api/v2/set/report-confirmation/ttl",
  "GET /api/v2/set/report-dispatch/hitl",
  "GET /api/v2/set/research-config",
  "GET /api/v2/tik/api_tik_approval_get",
  "GET /api/v2/tik/api_tik_approval_list",
  "GET /api/v2/tik/api_tik_callback_list",
  "GET /api/v2/tik/api_tik_catalogue",
  "GET /api/v2/tik/api_tik_goal_builtin_list",
  "GET /api/v2/tik/api_tik_goal_get",
  "GET /api/v2/tik/api_tik_goal_list",
  "GET /api/v2/tik/api_tik_health",
  "GET /api/v2/tik/api_tik_run_artifacts",
  "GET /api/v2/tik/api_tik_run_get",
  "GET /api/v2/tik/api_tik_run_list",
  "GET /api/v2/tik/api_tik_run_logs",
  "GET /api/v2/tik/api_tik_schedule_controls_get",
  "GET /api/v2/tik/api_tik_schedule_flags_get",
  "GET /api/v2/tik/api_tik_schedule_get",
  "GET /api/v2/tik/api_tik_schedule_list",
  "GET /api/v2/tik/api_tik_schedule_operation_list",
  "GET /api/v2/tik/api_tik_schedule_tick_list",
  "GET /api/v2/tik/api_tik_system_list",
  "GET /api/v2/via/door",
  "GET /api/watchlists",
  "GET /api/workflow-runs",
  "GET /api/workflow-runs/catalogue",
  "PATCH /api/platform-channels/{tenantId}/channels",
  "PATCH /api/platform-channels/{tenantId}/slack-channel",
  "PATCH /api/platform-channels/{tenantId}/webhook-url",
  "PATCH /api/platform-tenants/{tenantId}/settings",
  "POST /api/ads",
  "POST /api/ads/click",
  "POST /api/assurance/payment-workflow/run",
  "POST /api/broker/connect/{broker}",
  "POST /api/broker/disconnect/{broker}",
  "POST /api/broker/order/cancel",
  "POST /api/broker/order/execute",
  "POST /api/broker/order/preview",
  "POST /api/browser/snap/transaction",
  "POST /api/browser/snapshot",
  "POST /api/browser/transaction-snap",
  "POST /api/catalog/definitions/load",
  "POST /api/catalog/entries",
  "POST /api/catalog/entries/{id}/status",
  "POST /api/categories",
  "POST /api/chains/reconcile",
  "POST /api/chat",
  "POST /api/clear",
  "POST /api/data-providers/feed-jobs/config",
  "POST /api/data-providers/seed",
  "POST /api/data-providers/{id}/feed-jobs/{jobId}/{action}",
  "POST /api/data-providers/{id}/feed-run",
  "POST /api/enrichment/killswitch",
  "POST /api/enrichment/run",
  "POST /api/environment",
  "POST /api/etrade/order/execute",
  "POST /api/etrade/order/preview",
  "POST /api/etrade/screen",
  "POST /api/external-ads",
  "POST /api/external-ads/click",
  "POST /api/external-ads/impression",
  "POST /api/jobs/reconcile",
  "POST /api/maintenance/kv-wipe",
  "POST /api/market-data/compare",
  "POST /api/market/quotes/source",
  "POST /api/memory/search",
  "POST /api/meter/event",
  "POST /api/nlq",
  "POST /api/nlq/webhook",
  "POST /api/opportunity-hunt/report",
  "POST /api/opportunity-hunt/run",
  "POST /api/ops/usage-events-reconcile",
  "POST /api/otel/v1/config",
  "POST /api/otel/v1/logs",
  "POST /api/payments/agentic/commercial/account",
  "POST /api/payments/agentic/commercial/account/credits",
  "POST /api/payments/agentic/commercial/accounts/{userId}/segment",
  "POST /api/payments/agentic/commercial/approved-free-quota",
  "POST /api/payments/agentic/commercial/billing-policy",
  "POST /api/payments/agentic/commercial/billing/webhook",
  "POST /api/payments/agentic/commercial/bundles",
  "POST /api/payments/agentic/commercial/bundles/approve",
  "POST /api/payments/agentic/commercial/bundles/deactivate",
  "POST /api/payments/agentic/commercial/catalogue/versions",
  "POST /api/payments/agentic/commercial/channel/checkout",
  "POST /api/payments/agentic/commercial/channel/purchase",
  "POST /api/payments/agentic/commercial/channel/reconcile",
  "POST /api/payments/agentic/commercial/free-access/grant",
  "POST /api/payments/agentic/commercial/free-access/revoke",
  "POST /api/payments/agentic/commercial/free-run-allowance",
  "POST /api/payments/agentic/commercial/goal-command",
  "POST /api/payments/agentic/commercial/lifecycle/digest/run-due",
  "POST /api/payments/agentic/commercial/lifecycle/digest/send",
  "POST /api/payments/agentic/commercial/lifecycle/preferences",
  "POST /api/payments/agentic/commercial/lifecycle/unsubscribe",
  "POST /api/payments/agentic/commercial/lifecycle/welcome",
  "POST /api/payments/agentic/commercial/offer",
  "POST /api/payments/agentic/commercial/offer/dismiss",
  "POST /api/payments/agentic/commercial/operators/add",
  "POST /api/payments/agentic/commercial/operators/remove",
  "POST /api/payments/agentic/commercial/plans",
  "POST /api/payments/agentic/commercial/plans/approve",
  "POST /api/payments/agentic/commercial/plans/deactivate",
  "POST /api/payments/agentic/commercial/prices",
  "POST /api/payments/agentic/commercial/products",
  "POST /api/payments/agentic/commercial/products/{productId}/bulk-move",
  "POST /api/payments/agentic/commercial/products/{productId}/rank",
  "POST /api/payments/agentic/commercial/products/{productId}/versions",
  "POST /api/payments/agentic/commercial/products/{productId}/versions/{versionId}/approve",
  "POST /api/payments/agentic/commercial/products/{productId}/versions/{versionId}/deactivate",
  "POST /api/payments/agentic/commercial/referral-code-rules",
  "POST /api/payments/agentic/commercial/referral-codes/issue",
  "POST /api/payments/agentic/commercial/referral-codes/mine",
  "POST /api/payments/agentic/commercial/referral-codes/mine/revoke",
  "POST /api/payments/agentic/commercial/referral-codes/redeem",
  "POST /api/payments/agentic/commercial/referral-codes/revoke",
  "POST /api/payments/agentic/commercial/referral/attribute",
  "POST /api/payments/agentic/commercial/referral/record-earn",
  "POST /api/payments/agentic/commercial/referral/rules",
  "POST /api/payments/agentic/commercial/refund-policy",
  "POST /api/payments/agentic/commercial/refund-policy/approve",
  "POST /api/payments/agentic/commercial/refunds",
  "POST /api/payments/agentic/commercial/refunds/approve",
  "POST /api/payments/agentic/commercial/refunds/execute",
  "POST /api/payments/agentic/commercial/runs-packs/checkout",
  "POST /api/payments/agentic/commercial/runs-packs/confirm",
  "POST /api/payments/agentic/commercial/submission/check-payment",
  "POST /api/payments/agentic/commercial/submit",
  "POST /api/payments/agentic/commercial/subscription/billing-change-plan",
  "POST /api/payments/agentic/commercial/subscription/billing-checkout",
  "POST /api/payments/agentic/commercial/subscription/billing-purchase",
  "POST /api/payments/agentic/commercial/subscription/bundle-checkout",
  "POST /api/payments/agentic/commercial/subscription/bundle-purchase",
  "POST /api/payments/agentic/commercial/subscription/cancel",
  "POST /api/payments/agentic/commercial/subscription/checkout",
  "POST /api/payments/agentic/commercial/subscription/grant",
  "POST /api/payments/agentic/commercial/subscription/purchase",
  "POST /api/payments/agentic/commercial/subscription/trial",
  "POST /api/payments/agentic/commercial/subscriptions/{subscriptionId}/move",
  "POST /api/payments/agentic/commercial/tenant-settings",
  "POST /api/payments/agentic/commercial/top-up/checkout",
  "POST /api/payments/agentic/commercial/top-up/confirm",
  "POST /api/payments/confirm",
  "POST /api/payments/create",
  "POST /api/payments/webhook",
  "POST /api/platform-tenants",
  "POST /api/platform/accounts/profile",
  "POST /api/platform/accounts/setup",
  "POST /api/platform/onboarding/state",
  "POST /api/privacy/erasure",
  "POST /api/privacy/preferences",
  "POST /api/qa/investigate",
  "POST /api/referrals",
  "POST /api/referrals/click",
  "POST /api/reports/replay",
  "POST /api/reports/seed-canonical",
  "POST /api/research/evaluate",
  "POST /api/research/run",
  "POST /api/research/runs/{runId}/stages/{stageId}",
  "POST /api/research/settings",
  "POST /api/reset",
  "POST /api/retention/purge",
  "POST /api/retrieval/populate-market-graph",
  "POST /api/saga/journey-decision",
  "POST /api/saga/start",
  "POST /api/schedule/goals",
  "POST /api/schedule/goals/approvals/{id}/approve",
  "POST /api/schedule/goals/approvals/{id}/reject",
  "POST /api/schedule/goals/{id}/enabled",
  "POST /api/schedule/goals/{id}/trigger",
  "POST /api/schedules/approvals/{id}/approve",
  "POST /api/schedules/approvals/{id}/reject",
  "POST /api/schedules/cancel",
  "POST /api/schedules/cancel-all",
  "POST /api/schedules/controls",
  "POST /api/schedules/create",
  "POST /api/schedules/flags",
  "POST /api/schedules/pause",
  "POST /api/schedules/resume",
  "POST /api/schedules/trigger",
  "POST /api/schedules/trigger-discovery",
  "POST /api/schedules/webhook/followup",
  "POST /api/schedules/workflow-stages",
  "POST /api/schedules/{id}/pause",
  "POST /api/schedules/{id}/resume",
  "POST /api/schedules/{id}/trigger",
  "POST /api/schema/query",
  "POST /api/search/agent",
  "POST /api/search/ai-agent",
  "POST /api/search/knowledge",
  "POST /api/social/approval",
  "POST /api/social/brief",
  "POST /api/telemetry/decisions/{id}/apply",
  "POST /api/telemetry/decisions/{id}/decide",
  "POST /api/telemetry/decisions/{id}/expire",
  "POST /api/telemetry/decisions/{id}/supersede",
  "POST /api/telemetry/reconcile",
  "POST /api/trading/email/inbound",
  "POST /api/trading/nlq/webhook",
  "POST /api/trading/options/best-trade",
  "POST /api/trading/options/compare",
  "POST /api/trading/options/comparison",
  "POST /api/trading/options/config",
  "POST /api/trading/options/llm-ideas",
  "POST /api/trading/options/recommend",
  "POST /api/trading/options/regenerate",
  "POST /api/trading/options/screen",
  "POST /api/trading/options/strategies",
  "POST /api/trading/options/unified",
  "POST /api/trading/slack/link",
  "POST /api/trading/slack/test",
  "POST /api/trading/voice/test",
  "POST /api/trading/voice/turn",
  "POST /api/user/email-destination",
  "POST /api/v2/auth/oauth/{provider}/start",
  "POST /api/v2/jobs/submit",
  "POST /api/v2/lin/audit/event",
  "POST /api/v2/lin/reconcile/shard-jobs",
  "POST /api/v2/lin/reconcile/usage-events",
  "POST /api/v2/pub/send",
  "POST /api/v2/sec/admin/service-user/etrade/revoke",
  "POST /api/v2/sec/admin/service-user/etrade/start",
  "POST /api/v2/sec/admin/service-user/etrade/verifier",
  "POST /api/v2/sec/admin/service-user/provision",
  "POST /api/v2/sec/admin/service-user/revoke",
  "POST /api/v2/sec/admin/service-user/tokens",
  "POST /api/v2/sec/admin/service-user/tokens/revoke",
  "POST /api/v2/sec/admin/service-user/tokens/rotate",
  "POST /api/v2/sec/etrade/oauth/renew",
  "POST /api/v2/sec/etrade/oauth/revoke",
  "POST /api/v2/sec/etrade/oauth/verifier",
  "POST /api/v2/sec/governance/halt",
  "POST /api/v2/sec/governance/seed-halt",
  "POST /api/v2/sec/iaaa/access-request",
  "POST /api/v2/sec/iaaa/access-request/decision",
  "POST /api/v2/sec/iaaa/bootstrap-proposals/approve",
  "POST /api/v2/sec/iaaa/bootstrap-proposals/confirm-applied",
  "POST /api/v2/sec/iaaa/bootstrap-proposals/propose",
  "POST /api/v2/sec/iaaa/bootstrap-proposals/reject",
  "POST /api/v2/sec/iaaa/deactivate",
  "POST /api/v2/sec/iaaa/delegations/create",
  "POST /api/v2/sec/iaaa/delegations/revoke",
  "POST /api/v2/sec/iaaa/identity-profile/config",
  "POST /api/v2/sec/iaaa/logged-in-users/revoke",
  "POST /api/v2/sec/iaaa/membership-index/repair",
  "POST /api/v2/sec/iaaa/membership/edit",
  "POST /api/v2/sec/iaaa/membership/grant",
  "POST /api/v2/sec/iaaa/membership/revoke",
  "POST /api/v2/sec/iaaa/offboard",
  "POST /api/v2/sec/iaaa/permission/clear",
  "POST /api/v2/sec/iaaa/permission/deny",
  "POST /api/v2/sec/iaaa/policy-proposals/approve",
  "POST /api/v2/sec/iaaa/policy-proposals/preview",
  "POST /api/v2/sec/iaaa/policy-proposals/promote",
  "POST /api/v2/sec/iaaa/policy-proposals/propose",
  "POST /api/v2/sec/iaaa/policy-proposals/reject",
  "POST /api/v2/sec/iaaa/quota-usage/override",
  "POST /api/v2/sec/iaaa/role-grants/grant",
  "POST /api/v2/sec/iaaa/role-grants/revoke",
  "POST /api/v2/sec/iaaa/stale-identities/cleanup",
  "POST /api/v2/sec/idp-profile/config",
  "POST /api/v2/sec/public/connect",
  "POST /api/v2/sec/public/disconnect",
  "POST /api/v2/set/copilot/{login}/settings",
  "POST /api/v2/set/report-confirmation/ttl",
  "POST /api/v2/set/report-dispatch/hitl",
  "POST /api/v2/set/research-config",
  "POST /api/v2/set/settings-changed",
  "POST /api/v2/supradoc/generate",
  "POST /api/v2/tik/api_tik_approval_approve",
  "POST /api/v2/tik/api_tik_approval_reject",
  "POST /api/v2/tik/api_tik_goal_create",
  "POST /api/v2/tik/api_tik_goal_pause",
  "POST /api/v2/tik/api_tik_goal_resume",
  "POST /api/v2/tik/api_tik_goal_run_now",
  "POST /api/v2/tik/api_tik_retire_async_job_alarms",
  "POST /api/v2/tik/api_tik_run_cancel",
  "POST /api/v2/tik/api_tik_run_retry",
  "POST /api/v2/tik/api_tik_schedule_bulk_action",
  "POST /api/v2/tik/api_tik_schedule_cancel",
  "POST /api/v2/tik/api_tik_schedule_cancel_all",
  "POST /api/v2/tik/api_tik_schedule_clone",
  "POST /api/v2/tik/api_tik_schedule_controls_update",
  "POST /api/v2/tik/api_tik_schedule_create",
  "POST /api/v2/tik/api_tik_schedule_flags_update",
  "POST /api/v2/tik/api_tik_schedule_occurrences",
  "POST /api/v2/tik/api_tik_schedule_pause",
  "POST /api/v2/tik/api_tik_schedule_preview",
  "POST /api/v2/tik/api_tik_schedule_resume",
  "POST /api/v2/tik/api_tik_schedule_run_now",
  "POST /api/v2/tik/api_tik_schedule_validate_cron",
  "POST /api/v2/tik/api_tik_system_trigger",
  "POST /api/v2/tik/api_tik_tick_evaluate",
  "POST /api/v2/tik/api_tik_workflow_stage_create",
  "POST /api/v2/tokens/sign",
  "POST /api/v2/tokens/verify",
  "POST /api/watchlists",
  "POST /api/webhooks/{endpointId}",
  "POST /api/workflow-runs/control",
  "POST /api/workflow-runs/run",
  "PUT /api/catalog/entries/{id}",
  "PUT /api/platform-channels/{tenantId}/slack-channel",
  "PUT /api/platform-channels/{tenantId}/webhook-url",
  "PUT /api/schedules/{id}",
  "PUT /api/v2/tik/api_tik_goal_update",
  "PUT /api/v2/tik/api_tik_schedule_update",
];

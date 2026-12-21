/**
 * Issue #7925 — resource-path grammar (SupraVia; supravia-SW-10).
 *
 * One grammar platform-wide (Google AIP-121/122/136 shape):
 *
 *   /api/v2/<slug>/<plural-resource>[/{resourceId}]
 *     [/ <plural-subresource>[/{subId}]]
 *
 * Capability mounts that predate the v2 prefix keep their slug
 * mount (/api/<slug>/...) until their naming-programme slice
 * (#7843); the resource grammar after the slug is identical.
 * Nouns only, plural collections, kebab-case, max two resource
 * levels after the slug, no audience segments (admin/, iaaa/ —
 * authorization is policy at the door, not path), no verb
 * segments: the HTTP method carries the verb. Non-CRUD
 * transitions are colon custom methods on the resource,
 * allowlisted below. Singletons are singular resources declared
 * as such in the registry entry; a binary representation of a
 * singleton carries a format extension (report.pdf). Views are
 * queries (?state=active), never path segments; a named
 * singleton instance (runs/latest) is declared, not spelled ad
 * hoc. Identity of the target lives in the path, never the body.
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
  /** Plural collection, or singular name when singleton. */
  collection: string;
  /** True for a singular resource (one report, one halt). */
  singleton?: boolean;
  /** Path param name for the instance, e.g. "id". */
  instanceId?: string;
  /** Declared named singleton under the collection, e.g. "latest". */
  namedInstance?: string;
  /** Binary representation format extension, e.g. "pdf". */
  format?: string;
  /** Colon custom method, must be allowlisted. */
  customMethod?: string;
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
  if (resource.namedInstance) path += `/${resource.namedInstance}`;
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
  // Strip mount: /api/v2/<slug> or /api/<slug>.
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
    // Path params ({runId}) are identifiers, not kebab segments.
    if (seg.startsWith("{")) continue;
    const [base, custom] = seg.split(":");
    const name = base.replace(/\.(pdf|xlsx|csv|json)$/, "");
    if (custom !== undefined && !CUSTOM_METHOD_ALLOWLIST.includes(custom)) {
      violations.push(`custom method :${custom} not allowlisted`);
    }
    if (AUDIENCE_SEGMENTS.has(name)) violations.push(`audience segment "${name}"`);
    if (name !== name.toLowerCase() || name.includes("_")) {
      violations.push(`segment "${name}" is not kebab-case`);
    }
  }
  const tail = rest[rest.length - 1]?.split(":")[0].replace(/\.(pdf|xlsx|csv|json)$/, "");
  if (tail && VERB_SEGMENTS.has(tail)) violations.push(`verb tail segment "${tail}"`);

  if (resource) {
    if (!resource.singleton && !resource.collection.endsWith("s")) {
      violations.push(`collection "${resource.collection}" is not plural`);
    }
    if (resource.customMethod && !CUSTOM_METHOD_ALLOWLIST.includes(resource.customMethod)) {
      violations.push(`custom method :${resource.customMethod} not allowlisted`);
    }
    const mount = path.startsWith("/api/v2/")
      ? `/api/v2/${segments[2]}`
      : `/api/${segments[1]}`;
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
 * Capability slug mounts the census covers: /api/v2/<slug>/...
 * plus the screener reference mount. Legacy unmounted paths
 * enter the census as their family slice mounts them (#7843).
 */
export const GRAMMAR_CENSUS_MOUNTS: readonly string[] = [
  "/api/v2/sec/",
  "/api/v2/tik/",
  "/api/v2/kno/",
  "/api/v2/set/",
  "/api/v2/lin/",
  "/api/v2/pub/",
  "/api/v2/via/",
  "/api/v2/supradoc/",
  "/api/v2/screener/",
];

/**
 * Grandfathered existing violations, by "METHOD path" name
 * (census 2026-12-17, refreshed 2026-12-18 for SupraTik doors merged to main after the census; slug-mounted paths). Ratchet: this set
 * may only shrink — a family slice that fixes a path removes
 * its entry; a new violation fails
 * tests/supravia_path_grammar_7925.test.ts.
 */
export const GRANDFATHERED_PATH_VIOLATIONS: readonly string[] = [
  "DELETE /api/v2/tik/api_tik_goal_delete",
  "DELETE /api/v2/tik/api_tik_schedule_delete",
  "GET /api/v2/lin/door",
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
  "POST /api/v2/kno/api_kno_ai_search_agent_search",
  "POST /api/v2/kno/api_kno_ai_search_financial_docs",
  "POST /api/v2/kno/api_kno_execute_nlq",
  "POST /api/v2/kno/api_kno_knowledge_search",
  "POST /api/v2/kno/api_kno_query_platform_knowledge",
  "POST /api/v2/kno/api_kno_web_fetch",
  "POST /api/v2/kno/api_kno_web_search",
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
  "PUT /api/v2/tik/api_tik_goal_update",
  "PUT /api/v2/tik/api_tik_schedule_update",
];

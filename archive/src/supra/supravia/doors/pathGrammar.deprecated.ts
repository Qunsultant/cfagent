/**
 * superseded-by: src/supra/supravia/gateway/pathGrammar.ts
 *
 * DEPRECATED — hand-built door framework retired under #8769 (2026-12-26,
 * #CFO-qunso). Successor is the one Hono middleware gateway in
 * src/supra/supravia/gateway/, consumed by SupraTik/SupraTap REST+MCP and
 * every renamed definition family. Zero callers both ways proven by grep
 * for defineDoor/registerDoors/registerGatewayOperations/@supra/via/doors
 * across src/tests/scripts/config (only a neutrality baseline path string
 * remains, generator-owned). Archived path-mirrored, never deleted.
 */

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
 * census mechanism: the census is GENERATED in CI from the
 * served OpenAPI document (tests/supravia_path_grammar_7925.test.ts)
 * — no hand-maintained grandfather/ratchet list exists
 * (Venus 2026-12-24: no more manual pins). Screener zero is
 * asserted mechanically; every remaining violation must carry
 * a named owner mount. Exact gap: a shrink-only baseline
 * against the base ref needs a generated-baseline CI mechanism
 * (fleet standard, coordinated in #agentic-org) — not a
 * hand-edited list in this slice.
 * Full standard: docs/architecture/solution/supravia-solution.md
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
  "grant",
  "revoke",
  "edit",
  "deny",
  "clear",
  "decision",
  "override",
  "preview",
  "propose",
  "approve",
  "reject",
  "promote",
  "cleanup",
  "repair",
  "lookup",
  "deactivate",
  "offboard",
  "create",
  "provision",
  "rotate",
  "start",
  "verifier",
  "connect",
  "disconnect",
  "renew",
  "regenerate",
  "run",
  "screen",
  "download",
  "list",
  "read",
  "delete",
  "update",
  "get",
  "send",
  "execute",
  "trigger",
  "sync",
  "refresh",
  "validate",
  "check",
  "test",
  "login",
  "logout",
  "register",
  "verify",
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
    // Path params ({runId}) are identifiers, not kebab segments.
    if (seg.startsWith("{")) continue;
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

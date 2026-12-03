/**
 * Cross-tenant queue routes (#2457).
 *
 * Owner ruling (2026-10-30): a platform admin manages ALL tenants. The
 * #2454 Queue tab covers the admin's own instance; these routes cover
 * every OTHER tenant's queues from the same panel surface (the tab UI
 * itself lands after #2454 merges — this module is the server side).
 *
 * Shape of the slice, and what it deliberately does NOT do:
 * - Gate: the #2331 slice-1 resolveCaller pattern exactly — the
 *   x-user-login header (set by the Worker from the verified session)
 *   resolves through the wired-login alias record to an internalUserId,
 *   which must hold a live platform-admin membership (the PDP
 *   platform-scope check, GAP-1 seam A).
 *   Anything else answers 401/403 with no data. Tenant admins get 403
 *   on every route here: platform-admin-only, same as today.
 * - Mapping: tenant -> logins comes from tenantQueueMapping.ts
 *   (memberships for tenancy, alias + session records for logins).
 *   Zero resolved logins fails closed (409); partial mappings proceed
 *   on resolved logins only, with the unmapped members disclosed in
 *   every response and in the audit record. Nothing is guessed.
 * - Fan-out: the admin's instance forwards to each target instance's
 *   EXISTING own-instance routes (GET /schedules, POST
 *   /schedules/cancel-all, POST /maintenance/clear-table) via
 *   ORCHESTRATOR_AGENT stub fetch (#2516): the per-login instances live in
 *   the ORCHESTRATOR_AGENT namespace — the same addressing src/server.ts
 *   and the chat client use — and that is where the target handlers'
 *   state (schedules, maintenance tables) lives. Target handlers
 *   operate on instance-local state, so scope is the instance, not
 *   the header — the forward cannot leak scope across instances.
 * - Delegation headers (x-admin-actor, x-admin-tenant) are set ONLY
 *   by this module and annotate the target's audit payload; they
 *   never change scope or authorization. The target handlers read
 *   them for annotation only (see the schedules/maintenance notes).
 * - Preview (no confirm) cancels/deletes nothing and writes no
 *   audit event, the same contract as #2454/#2328. Confirm fans out
 *   per login, aggregates per-login results (a failing login never
 *   hides the others), and audits ONCE on the admin's instance with
 *   tenantId, adminLogin, per-login results, and unmappedMembers.
 * - Grants are untouched: this ruling covers management reach only.
 *   The #2331 slice-1 grant rule stands unchanged.
 * - No new client files, no tab changes: the Queue tab UI (picker +
 *   per-tenant actions) and its scope-copy correction land after
 *   #2454 merges, on top of these routes.
 */

import { checkPlatformPermission } from "../../../security/iaaaPdpSeam";
import { listMembershipsFromEntries } from "../../../security/iaaaMembershipStore";
import {
  lookupInternalUserIdByLogin,
  lookupLoginByUserId,
} from "../../../security/iaaaMigration";
import { createD1AliasKv } from "../../../security/d1AliasKv";
import {
  d1SessionFamilyPorts,
  listSessionFamilyEntries,
  wiredMembershipStore,
} from "../../../security/session";
import { isLoginShaped } from "../../../security/serviceIdentity";
import type { Membership, MembershipStore } from "../../../security/authorization";
import type { KvLike } from "../../../security/kvResilience";
import type { Env } from "../../../types";
import {
  isTenantIdShaped,
  listTenantIds,
  resolveTenantLogins,
  tenantMemberIds,
} from "../../../security/tenantQueueMapping";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "../../../security/executionContext";

export interface AdminTenantQueueDeps {
  /** Worker env (carries the AGENT_DB + ORCHESTRATOR_AGENT bindings). */
  env: Env;
  /** Audit funnel (owner: OrchestratorAgent.audit). */
  audit(
    type: string,
    agent: "orchestrator",
    payload: Record<string, unknown>,
  ): void;
  /** Test seam: use this KV instead of the SessionStore KV for aliases. */
  aliasKv?: KvLike;
  /** Test seam: use this store instead of the SessionStore KV store. */
  membershipStore?: MembershipStore;
  /** Test seam: membership-namespace listing entries. */
  listMembershipEntries?: () => Promise<Array<{ key: string; value: string }> | null>;
  /** Test seam: sessions-namespace listing entries. */
  listSessionEntries?: () => Promise<Array<{ key: string; value: string }> | null>;
  /** Test seam: per-login instance stub. */
  fetchInstance?: (login: string) => { fetch(req: Request): Promise<Response> };
}

interface Caller {
  login: string;
  internalUserId: string;
}

interface InstanceStub {
  fetch(req: Request): Promise<Response>;
}

function jsonError(error: string, status: number): Response {
  return Response.json({ error }, { status });
}

async function resolveCaller(
  request: Request,
  deps: AdminTenantQueueDeps,
): Promise<Caller | Response> {
  const login = request.headers.get("x-user-login") || "";
  if (!isLoginShaped(login)) {
    return jsonError("Unauthorized: a signed-in session is required.", 401);
  }
  // D18 (#6935 slice 4): aliases live on D1 — the D1 alias KvLike
  // serves the login:/user:/migrated: key shapes the lookups need.
  const kv = deps.aliasKv ?? createD1AliasKv(d1SessionFamilyPorts(deps.env).aliases);
  const internalUserId = await lookupInternalUserIdByLogin(kv, login);
  if (!internalUserId) {
    return jsonError(
      "Forbidden: tenant queue administration requires a wired session.",
      403,
    );
  }
  // D18 (#6935 slice 4): memberships live on D1 (#7036) — the caller
  // check reads the D1 membership store, never the SessionStore DO.
  const store = deps.membershipStore ?? wiredMembershipStore(deps.env);
  // GAP-1 (seam A): the PDP platform-scope decision replaces the
  // hand-rolled isPlatformAdmin predicate — behavior-identical
  // (live platform-admin binding at platform scope, unrevoked,
  // unexpired). The permission is the platform-privilege grant;
  // per-surface mapping is CISO follow-up, not invented here.
  const decision = await checkPlatformPermission(store, {
    internalUserId,
    permission: "role:assign",
    nowMs: Date.now(),
  });
  if (decision.decision !== "allow") {
    return jsonError(
      "Forbidden: tenant queue administration requires platform-admin membership.",
      403,
    );
  }
  return { login, internalUserId };
}

async function loadAllMemberships(
  deps: AdminTenantQueueDeps,
): Promise<Membership[] | null> {
  if (deps.listMembershipEntries) {
    const entries = await deps.listMembershipEntries();
    if (!entries) return null;
    return listMembershipsFromEntries(entries);
  }
  // D18 (#6935 slice 4): memberships live on D1 — the D1 listing
  // never returns null (a D1 failure throws into the handler's outer
  // catch as the generic 500); the null check above stays for the seam.
  return d1SessionFamilyPorts(deps.env).memberships.listAll();
}

async function loadSessionEntries(
  deps: AdminTenantQueueDeps,
): Promise<Array<{ key: string; value: string }> | null> {
  if (deps.listSessionEntries) return deps.listSessionEntries();
  // D18 (#6935 slice 4): sessions live on D1 (#6989) — the bare D1
  // listing skips revoked sessions (the DO listing included them).
  return listSessionFamilyEntries(deps.env, "");
}

function instanceStub(
  deps: AdminTenantQueueDeps,
  login: string,
): InstanceStub | null {
  if (deps.fetchInstance) return deps.fetchInstance(login);
  const ns = (
    deps.env as unknown as {
      ORCHESTRATOR_AGENT?: {
        idFromName(name: string): unknown;
        get(id: unknown): InstanceStub;
      };
    }
  ).ORCHESTRATOR_AGENT;
  if (!ns || typeof ns.idFromName !== "function" || typeof ns.get !== "function") {
    return null;
  }
  return ns.get(ns.idFromName(login));
}

interface ForwardResult {
  ok: boolean;
  status: number;
  body: Record<string, unknown>;
  error?: string;
}

async function forwardToInstance(
  stub: InstanceStub,
  targetPath: string,
  init: RequestInit,
  adminLogin: string,
  tenantId: string,
): Promise<ForwardResult> {
  const headers = new Headers(init.headers as HeadersInit | undefined);
  headers.set("Content-Type", "application/json");
  // Issue #6503 step 8c — the forwarded identity is the VERIFIED
  // admin's login, not the target's: the instance routes (cancel-all
  // via step 8, clear-table via step 8b) authorize through the
  // step-8 seam, which re-verifies the login's platform-admin
  // binding against the membership store — a target login would
  // 403 every non-admin instance. No scoping is lost: the target
  // IS the instance (per-login DO, chosen by the caller), and the
  // dump read (GET /schedules) never consults the header — it
  // returns the instance's own list. x-admin-actor/x-admin-tenant
  // stay the audit annotation of who delegated, unchanged.
  headers.set("x-user-login", adminLogin);
  headers.set("x-admin-actor", adminLogin);
  headers.set("x-admin-tenant", tenantId);
  try {
    const res = await stub.fetch(
      new Request(new URL(targetPath, "https://agent.internal"), {
        ...init,
        headers,
      }),
    );
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, status: res.status, body };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      body: {},
      error: err instanceof Error ? err.message : "instance unreachable",
    };
  }
}

function toScheduleView(schedules: unknown): Array<{ id: string; callback: string }> {
  if (!Array.isArray(schedules)) return [];
  const out: Array<{ id: string; callback: string }> = [];
  for (const item of schedules) {
    if (
      typeof item === "object" &&
      item !== null &&
      typeof (item as { id?: unknown }).id === "string" &&
      typeof (item as { callback?: unknown }).callback === "string"
    ) {
      out.push({
        id: (item as { id: string }).id,
        callback: (item as { callback: string }).callback,
      });
    }
  }
  return out;
}

export async function handleAdminTenantQueueRoutes(
  // #6983: the composed pair leads every handler signature.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: AdminTenantQueueDeps,
  request: Request,
  url: URL,
  path: string,
  sessionId: string,
): Promise<Response | null> {
  void execution;
  void universal;
  void url;
  void sessionId;
  let action: "list" | "resolve" | "dump" | "cancel-all" | "clear-table" | null = null;
  if (path.endsWith("/admin/tenants")) {
    action = "list";
  } else if (path.endsWith("/queues/resolve")) {
    action = "resolve";
  } else if (path.endsWith("/queues/dump")) {
    action = "dump";
  } else if (path.endsWith("/queues/cancel-all")) {
    action = "cancel-all";
  } else if (path.endsWith("/queues/clear-table")) {
    action = "clear-table";
  } else {
    return null;
  }
  if (action === "list" && request.method !== "GET") {
    return jsonError("Method not allowed", 405);
  }
  if (action !== "list" && request.method !== "POST") {
    return jsonError("Method not allowed", 405);
  }
  try {
    const caller = await resolveCaller(request, deps);
    if (caller instanceof Response) return caller;
    if (action === "list") {
      const memberships = await loadAllMemberships(deps);
      if (memberships === null) {
        return jsonError("Tenant listing unavailable.", 500);
      }
      const tenants = listTenantIds(memberships).map((tenantId) => ({
        tenantId,
        memberCount: tenantMemberIds(memberships, tenantId).length,
      }));
      return Response.json({ tenants });
    }
    const tenantMatch = path.match(
      /\/admin\/tenants\/([^/]+)\/queues\/(resolve|dump|cancel-all|clear-table)$/,
    );
    if (!tenantMatch) return null;
    let tenantId: string;
    try {
      tenantId = decodeURIComponent(tenantMatch[1]);
    } catch {
      return jsonError("Malformed tenant id.", 400);
    }
    if (!isTenantIdShaped(tenantId)) {
      return jsonError("Malformed tenant id.", 400);
    }
    const memberships = await loadAllMemberships(deps);
    if (memberships === null) {
      return jsonError("Tenant queue administration unavailable.", 500);
    }
    const sessionEntries = await loadSessionEntries(deps);
    if (sessionEntries === null) {
      return jsonError("Tenant queue administration unavailable.", 500);
    }
    // D18 (#6935 slice 4): aliases live on D1 (same default as resolveCaller).
    const kv = deps.aliasKv ?? createD1AliasKv(d1SessionFamilyPorts(deps.env).aliases);
    const resolution = await resolveTenantLogins({
      memberships,
      tenantId,
      lookupLogin: (id) => lookupLoginByUserId(kv, id),
      sessionEntries,
    });
    if (action === "resolve") {
      if (resolution.zeroResolved) {
        return Response.json(
          {
            ...resolution,
            error:
              "No tenant member resolves to a login instance: nothing to act on. " +
              "Members without an alias record or a live session record are listed as unmapped.",
          },
          { status: 409 },
        );
      }
      return Response.json(resolution);
    }
    if (resolution.zeroResolved) {
      return Response.json(
        {
          ...resolution,
          error:
            "No tenant member resolves to a login instance: nothing to act on. " +
            "Members without an alias record or a live session record are listed as unmapped.",
        },
        { status: 409 },
      );
    }
    if (action === "dump") {
      const perLogin: Array<Record<string, unknown>> = [];
      for (const login of resolution.resolvedLogins) {
        const stub = instanceStub(deps, login);
        if (!stub) {
          perLogin.push({ login, error: "instance unavailable" });
          continue;
        }
        const forwarded = await forwardToInstance(
          stub,
          "/schedules",
          { method: "GET" },
          caller.login,
          tenantId,
        );
        if (!forwarded.ok) {
          perLogin.push({
            login,
            error:
              forwarded.error ??
              (typeof forwarded.body.error === "string"
                ? forwarded.body.error
                : `instance answered ${forwarded.status}`),
          });
          continue;
        }
        perLogin.push({
          login,
          schedules: toScheduleView(forwarded.body.schedules),
        });
      }
      return Response.json({
        tenantId,
        perLogin,
        unmappedMembers: resolution.unmappedMembers,
      });
    }
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const confirm = body.confirm === true;
    if (action === "cancel-all") {
      const perLogin: Array<Record<string, unknown>> = [];
      for (const login of resolution.resolvedLogins) {
        const stub = instanceStub(deps, login);
        if (!stub) {
          perLogin.push({ login, error: "instance unavailable" });
          continue;
        }
        const forwarded = await forwardToInstance(
          stub,
          "/schedules/cancel-all",
          {
            method: "POST",
            body: JSON.stringify(confirm ? { confirm: true } : {}),
          },
          caller.login,
          tenantId,
        );
        if (!forwarded.ok) {
          perLogin.push({
            login,
            error:
              forwarded.error ??
              (typeof forwarded.body.error === "string"
                ? forwarded.body.error
                : `instance answered ${forwarded.status}`),
          });
          continue;
        }
        perLogin.push({ login, ...forwarded.body });
      }
      if (!confirm) {
        return Response.json({
          tenantId,
          confirmRequired: true,
          perLogin,
          unmappedMembers: resolution.unmappedMembers,
        });
      }
      deps.audit("admin.tenant.queues.cancelled.all", "orchestrator", {
        tenantId,
        adminLogin: caller.login,
        perLogin,
        unmappedMembers: resolution.unmappedMembers,
      });
      return Response.json({
        tenantId,
        perLogin,
        unmappedMembers: resolution.unmappedMembers,
      });
    }
    // clear-table
    const table = body.table;
    if (typeof table !== "string" || table === "") {
      return jsonError("table is required.", 400);
    }
    const perLogin: Array<Record<string, unknown>> = [];
    for (const login of resolution.resolvedLogins) {
      const stub = instanceStub(deps, login);
      if (!stub) {
        perLogin.push({ login, error: "instance unavailable" });
        continue;
      }
      const forwarded = await forwardToInstance(
        stub,
        "/maintenance/clear-table",
        {
          method: "POST",
          body: JSON.stringify(
            confirm ? { table, confirm: true } : { table },
          ),
        },
        caller.login,
        tenantId,
      );
      if (!forwarded.ok) {
        perLogin.push({
          login,
          error:
            forwarded.error ??
            (typeof forwarded.body.error === "string"
              ? forwarded.body.error
              : `instance answered ${forwarded.status}`),
        });
        continue;
      }
      perLogin.push({ login, ...forwarded.body });
    }
    if (!confirm) {
      return Response.json({
        tenantId,
        table,
        confirmRequired: true,
        perLogin,
        unmappedMembers: resolution.unmappedMembers,
      });
    }
    deps.audit("admin.tenant.queues.table.cleared", "orchestrator", {
      tenantId,
      adminLogin: caller.login,
      table,
      perLogin,
      unmappedMembers: resolution.unmappedMembers,
    });
    return Response.json({
      tenantId,
      table,
      perLogin,
      unmappedMembers: resolution.unmappedMembers,
    });
  } catch {
    return jsonError("Tenant queue administration unavailable.", 500);
  }
}

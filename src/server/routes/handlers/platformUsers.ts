/**
 * User administration routes (#2220, program #2218 slice 2).
 *
 * READ-ONLY views over data that already exists elsewhere — this
 * module invents no user store, writes no IAAA state, and changes
 * no account. What it shows, and where each piece comes from:
 * - Profile display (verified-login identity) + account linkage:
 *   resolvePlatformIdentity (slice 1, src/services/platformIdentity)
 *   over the commercial + subscription ports. The account block
 *   is the stored commercial row; the tier shown is the effective
 *   tier at read time (a lapsed subscription stops conferring
 *   Subscribed, exactly as on the payment screen).
 * - Tenant membership view: the IAAA membership store read path
 *   (the same read the IAAA panel renders), mapped to a view that
 *   carries no grant internals. Revoked rows stay visible with
 *   their revoked time — a revoked membership is history, not a
 *   missing row. #6238/#6259 — the memberships for the SELF view
 *   are read for the VERIFIED SESSION's internalUserId (the same
 *   id the IAAA overview / auth routes gate on), not re-resolved
 *   from the login through the alias: the alias can resolve to a
 *   retired id while the session carries the derived id (#6236),
 *   which is why the Users view showed only the revoked 10/22
 *   grant. The alias lookup remains for the OPERATOR lookup's
 *   target (a target has no session) and as the fallback when no
 *   session resolves — a fallback, not a second caller path.
 *
 * Scoping (session-scoped ALWAYS, the #2231 correction):
 * - The self view takes its subject from the verified session
 *   login only. It reads no userId parameter, no body field, and
 *   no client-supplied tenantId — a request cannot redirect it
 *   to another user, and the tenant it shows is the tenant of
 *   the caller's own stored record.
 * - The operator lookup takes a login as a lookup key, never as
 *   scope: the tenant shown is the target's stored tenant, and a
 *   tenantId parameter on the lookup is ignored outright.
 * - A login with no wired alias record still gets its
 *   identity/account view; its memberships read "unmapped"
 *   (disclosed, never guessed from another record).
 *
 * Gating:
 * - Self: any verified login (401 without one). No alias is
 *   required for the identity half; the membership half reports
 *   unmapped without one.
 * - Operator lookup: the IAAA panel's gate, reused — the caller
 *   resolves through the wired-login alias record to an
 *   internalUserId that must hold a live platform-admin
 *   membership (PDP platform-scope check, GAP-1 seam A).
 *   Tenant admins, unwired
 *   callers, and anonymous callers get 401/403 with no data.
 *   This is an admin-surface read, not a commercial money write,
 *   so the gate is platform-admin membership, not the
 *   COMMERCIAL_STORE_OPERATORS list (which gates money writes
 *   in the payment routes and would exclude the platform admins
 *   this panel is built for).
 * - Audit (#4605):
 *   - Self-view (`me`) emits no audit events by recorded decision
 *     (high-frequency self-status read, matching pricing GET).
 *   - Operator lookup (`lookup`) emits a best-effort audit event
 *     (`platform.user_admin.lookup`) via `deps.audit` and, when
 *     tenant-scoped, appends a Q7 chain link (`agent_audit_chain`)
 *     via `appendAuditChainBestEffort`; an unbound store still
 *     answers 503 rather than a guessed Free, and no schema is
 *     ensured on a read path (mirroring the pricing GET).
 */

import { createCommercialAdapter } from "../../../data/createCommercialPorts";
import type { CommercialStore } from "../../../data/commercialPorts";
import { PLATFORM_ROUTE_SUFFIXES } from "../../../data/platformUrlCatalog";
import { createSubscriptionAdapter } from "../../../data/createSubscriptionPorts";
import type { SubscriptionStore } from "../../../data/subscriptionPorts";
import {
  resolvePlatformIdentity,
  type CurrentTenantAuthoritySource,
  type PlatformIdentity,
} from "../../../services/platformIdentity";
import { createKvMembershipStore } from "../../../security/iaaaMembershipStore";
import { checkPlatformPermission } from "../../../security/iaaaPdpSeam";
import { lookupInternalUserIdByLogin } from "../../../security/iaaaMigration";
import { resolveActingSession } from "./serviceUser";
import { sessionStore } from "../../../security/session";
import { isLoginShaped } from "../../../security/serviceIdentity";
import type {
  Membership,
  MembershipStore,
} from "../../../security/authorization";
import type { KvLike } from "../../../security/kvResilience";
import type { Env, SessionData } from "../../../types";
import { createEnsuredAuditPolicyAdapter } from "../../../data/createAuditPolicyPorts";
import type { AuditPolicyPort } from "../../../data/auditPolicyPorts";
import { appendAuditChainBestEffort } from "../../../services/auditGate";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "../../../security/executionContext";

export interface PlatformUsersRouteDeps {
  /** Worker env (carries the SESSION_STORE + AGENT_DB bindings). */
  env: Env;
  /** Audit funnel (owner: OrchestratorAgent.audit). Operator lookups emit; self-view (`me`) emits nothing. */
  audit(
    type: string,
    agent: "orchestrator",
    payload: Record<string, unknown>,
  ): void;
  /** Test seam: use this audit-policy port for Q7 chain appends instead of AGENT_DB. */
  auditPolicy?: AuditPolicyPort | null;
  /** Test seam: use these ports instead of the composition-root adapters. */
  commercial?: CommercialStore | null;
  /** Test seam: use these ports instead of the composition-root adapters. */
  subscriptions?: SubscriptionStore | null;
  /** Test seam: use this store instead of the SessionStore KV store. */
  membershipStore?: MembershipStore;
  /** Test seam: use this KV instead of the SessionStore KV for aliases. */
  aliasKv?: KvLike;
  /**
   * Issue #4988 — test seam, same shape as serviceUser.ts: the
   * acting session for the session-authoritative caller
   * resolution (#6238/#6259). When absent, the session is loaded
   * from the request's session cookie; a present null is a
   * missing session, never a fallback to the header identity —
   * the alias lookup below is the fallback, not the session.
   */
  session?: SessionData | null;
}

export interface PlatformUserMembershipView {
  membershipId: string;
  tenantId: string;
  roles: Array<{ role: string; scope: string; expiresAtMs?: number }>;
  createdAtMs: number;
  revokedAtMs?: number;
}

export interface PlatformUserAccountView {
  tenantId: string;
  tier: string;
  creditsUSD: number;
  includedRuns: number;
  updatedAtMs: number;
}

export interface PlatformUserView {
  userLogin: string;
  /**
   * #6164 (A2) — the internal user id for this login, or null when no
   * alias exists. The Users page and the grant form correlate on it;
   * a login is never a substitute for the id.
   */
  internalUserId: string | null;
  tenantId: string | null;
  currentTenantId: string | null;
  currentTenantSource: CurrentTenantAuthoritySource;
  candidateMembershipTenants: string[];
  hasAccount: boolean;
  tier: string;
  creditsUSD: number;
  includedRunsRemaining: number;
  membershipSource: "wired" | "unmapped";
  memberships: PlatformUserMembershipView[];
  account: PlatformUserAccountView | null;
}

function jsonError(error: string, status: number): Response {
  return Response.json({ error }, { status });
}

function toMembershipView(membership: Membership): PlatformUserMembershipView {
  const view: PlatformUserMembershipView = {
    membershipId: membership.membershipId,
    tenantId: membership.tenantId,
    // #6164 — binding expiries ride along so the Users page status
    // uses the same active/revoked/expired rule as the Members table.
    roles: membership.roleBindings.map((b) => ({
      role: b.role,
      scope: b.scope,
      ...(b.expiresAtMs !== undefined ? { expiresAtMs: b.expiresAtMs } : {}),
    })),
    createdAtMs: membership.createdAtMs,
  };
  if (membership.revokedAtMs !== undefined) {
    view.revokedAtMs = membership.revokedAtMs;
  }
  return view;
}

function resolvePorts(deps: PlatformUsersRouteDeps): {
  commercial: CommercialStore | null;
  subscriptions: SubscriptionStore | null;
} {
  return {
    commercial:
      deps.commercial !== undefined
        ? deps.commercial
        : createCommercialAdapter(deps.env as { AGENT_DB?: unknown }),
    subscriptions:
      deps.subscriptions !== undefined
        ? deps.subscriptions
        : createSubscriptionAdapter(deps.env as { AGENT_DB?: unknown }),
  };
}

async function buildUserView(
  deps: PlatformUsersRouteDeps,
  login: string,
  // #6238/#6259 — the self view's session id, when the caller
  // resolved one. The memberships are read for THIS id (the
  // verified session's id, the same id the overview gate uses),
  // never re-resolved from the login through the alias. The
  // operator lookup passes nothing here: the target has no
  // session, so its id always comes from the alias.
  sessionInternalUserId?: string | null,
): Promise<PlatformUserView> {
  const ports = resolvePorts(deps);
  const kv = deps.aliasKv ?? sessionStore(deps.env);
  const internalUserId =
    sessionInternalUserId ??
    (await lookupInternalUserIdByLogin(kv, login));
  let rawMemberships: Membership[] = [];
  let memberships: PlatformUserMembershipView[] = [];
  let membershipSource: "wired" | "unmapped" = "unmapped";
  if (internalUserId !== null) {
    const store =
      deps.membershipStore ?? createKvMembershipStore(sessionStore(deps.env));
    rawMemberships = await store.getMembershipsByUser(internalUserId);
    memberships = rawMemberships.map(toMembershipView);
    membershipSource = "wired";
  }
  const identity: PlatformIdentity = await resolvePlatformIdentity(
    { commercial: ports.commercial, subscriptions: ports.subscriptions },
    { userId: login, nowMs: Date.now(), memberships: rawMemberships },
  );
  return {
    userLogin: identity.userLogin,
    internalUserId,
    tenantId: identity.tenantId,
    currentTenantId: identity.currentTenantId,
    currentTenantSource: identity.currentTenantSource,
    candidateMembershipTenants: identity.candidateMembershipTenants,
    hasAccount: identity.hasAccount,
    tier: identity.tier,
    creditsUSD: identity.creditsUSD,
    includedRunsRemaining: identity.includedRunsRemaining,
    membershipSource,
    memberships,
    account: identity.stored
      ? {
          tenantId: identity.stored.tenantId,
          tier: identity.stored.tier,
          creditsUSD: identity.stored.creditsUSD,
          includedRuns: identity.stored.includedRuns,
          updatedAtMs: identity.stored.updatedAtMs,
        }
      : null,
  };
}

async function resolveOperatorCaller(
  request: Request,
  deps: PlatformUsersRouteDeps,
): Promise<string | Response> {
  const login = request.headers.get("x-user-login") || "";
  if (!isLoginShaped(login)) {
    return jsonError("Unauthorized: a signed-in session is required.", 401);
  }
  const kv = deps.aliasKv ?? sessionStore(deps.env);
  // #6238/#6259 — session-authoritative caller identity, the same
  // one-path rule as serviceUser.ts resolveCaller: the verified
  // session's internalUserId is the id the overview / auth routes
  // gate on. The alias lookup is the fallback for callers that
  // arrive without a resolvable session; it can resolve to a
  // retired id, so it never overrides a resolved session.
  const session = await resolveActingSession(request, deps);
  const internalUserId =
    session?.internalUserId ?? (await lookupInternalUserIdByLogin(kv, login));
  if (!internalUserId) {
    return jsonError(
      "Forbidden: user administration requires a wired session.",
      403,
    );
  }
  const store =
    deps.membershipStore ?? createKvMembershipStore(sessionStore(deps.env));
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
      "Forbidden: user administration requires platform-admin membership.",
      403,
    );
  }
  return login;
}

export async function handlePlatformUsersRoutes(
  // #6983: the composed pair leads every handler signature.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: PlatformUsersRouteDeps,
  request: Request,
  url: URL,
  path: string,
  sessionId: string,
): Promise<Response | null> {
  void execution;
  void universal;
  void sessionId;
  let action: "me" | "lookup" | null = null;
  if (path.endsWith(PLATFORM_ROUTE_SUFFIXES.userMe)) {
    action = "me";
  } else if (path.endsWith(PLATFORM_ROUTE_SUFFIXES.userLookup)) {
    action = "lookup";
  } else {
    return null;
  }
  if (request.method !== "GET") {
    return jsonError("Method not allowed", 405);
  }
  try {
    if (action === "me") {
      const login = request.headers.get("x-user-login") || "";
      if (!isLoginShaped(login)) {
        return jsonError("Unauthorized: a signed-in session is required.", 401);
      }
      // #6238/#6259 — the self view reads the session id's
      // memberships (see buildUserView); the login still drives
      // the identity/account half.
      const session = await resolveActingSession(request, deps);
      return Response.json(
        await buildUserView(deps, login, session?.internalUserId ?? null),
      );
    }
    const caller = await resolveOperatorCaller(request, deps);
    if (caller instanceof Response) return caller;
    const targetLogin = url.searchParams.get("login") || "";
    if (!isLoginShaped(targetLogin)) {
      return jsonError("login is required and must be a shaped login.", 400);
    }
    const view = await buildUserView(deps, targetLogin);
    const tenantId = view.currentTenantId ?? view.tenantId;
    const auditPayload = {
      actorLogin: caller,
      targetLogin,
      tenantId,
      hasAccount: view.hasAccount,
    };
    try {
      deps.audit("platform.user_admin.lookup", "orchestrator", auditPayload);
    } catch {
      // Best-effort audit on operator read: never fail the read.
    }
    if (tenantId) {
      void appendAuditChainBestEffort(
        () =>
          deps.auditPolicy !== undefined
            ? Promise.resolve(deps.auditPolicy)
            : createEnsuredAuditPolicyAdapter(deps.env as { AGENT_DB?: unknown }),
        {
          tenantId,
          action: "platform.user_admin.lookup",
          payload: auditPayload,
        },
        deps.audit,
      );
    }
    return Response.json(view);
  } catch {
    return jsonError("Platform user administration unavailable.", 503);
  }
}

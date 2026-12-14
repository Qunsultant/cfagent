/**
 * Issue #6714 (Phase 4 of the universal env context program) — the
 * DO route shell carries the one composed pair
 * (ExecutionContext + UniversalEnvContext).
 *
 * The resolution happens ONCE per DO request in
 * OrchestratorAgent.onRequest, before the route dispatch, and is
 * carried unchanged through the request on the request object
 * itself (a WeakMap keyed by the Request — entries die with the
 * request, never shared across requests). Route handlers read the
 * carried pair; they never build or re-derive their own — the one
 * shared resolution from slice 1 (#6151, resolvePlatformContext)
 * is the only resolver any DO surface calls. No second resolver,
 * no second field set, no handler-local context construction.
 *
 * This shell is the third composition boundary, after the API
 * boundary (#6172, the Worker fetch boundary) and the MCP
 * boundary (#6173, POST /mcp inside this same shell): the API
 * boundary resolves the Worker's request context, the MCP shell
 * resolves its own per-exchange context, and this shell resolves
 * the DO's own per-request context for the route dispatch.
 *
 * Boundary inputs are FIXED (never client-supplied — the #1069
 * rule): serviceId "do"; permission "task:read" (the broadest
 * tenant permission — held by member, auditor, tenant-admin,
 * and workspace-admin); taskId "do:<traceId>"; environment
 * "paper" (the boundary context never claims live — live
 * operations resolve their own operation contexts); dispatch
 * "manual", exec "sync" (an HTTP request is manually dispatched
 * and awaited); correlationId = traceId (the incoming
 * traceparent when present, else a fresh trace). The login comes
 * from the `x-user-login` header the shell already trusts for
 * the ScreenerExecutionContext; the session id is the DO route's
 * session key (the same key the MCP boundary uses).
 *
 * Fail-closed, observe-first (the #1078 staging, #5477
 * precedent, the API/MCP mode): a request whose context cannot
 * be resolved is DENIED with a named code and an audited,
 * correlated event — never a defaulted or shared identity. In
 * observe mode (the default) the denial is audited and the
 * request proceeds unattributed, exactly as today — the routes
 * keep working off the ScreenerExecutionContext, so the
 * composition adds the pair without changing any route
 * behavior; in enforce mode (EXECUTION_CONTEXT_MODE=enforce,
 * an explicit flip) the shell refuses with 403 + the named
 * code before any route runs. A login with no wired internal
 * user id can never carry a validated context: the contract
 * forbids a login as a principal id, so the resolver is never
 * called for it (NO_PRINCIPAL). Requests with no login header
 * carry no context (absent) and proceed as today — scheduled
 * callbacks have no request headers and are unaffected.
 *
 * platformId is left unset at this boundary: no platform id
 * registry exists in code (docs/agentic-org/platforms.md is a
 * federated org model with no code registry), and inventing an
 * id would be a second system. runId / agentRunId /
 * workspaceId / connectionId / externalAccountId are likewise
 * unset — no run or connection exists on a generic request.
 */
import { createCommercialAdapter } from "../../../data/createCommercialPorts";
import { createSubscriptionAdapter } from "../../../data/createSubscriptionPorts";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import { traceContextFromHeaders } from "../../../observability/observabilityPorts";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import {
  executionContextMode,
  type ExecutionContext,
} from "./executionContext";
import { lookupInternalUserIdByLogin } from "../core/identity/iaaaMigration";
import { createD1AliasKv } from "../adapters/d1AliasKv";
import { createD1SessionFamilyPorts } from "../../../data/d1SessionAdapter";
import {
  type PlatformContextDenyCode,
  type PlatformContextResult,
  type PlatformContextSources,
  type ResolvePlatformContextInput,
} from "./platformContext";
import type { UniversalEnvContext } from "../../../config/environment";
import type { Env } from "../../../types";

/**
 * The codes a boundary denial can carry: the resolver's codes,
 * plus the boundary's own pre-resolution refusal — a login
 * with no wired internal user id has no principal to resolve
 * for, so the resolver is never invoked (NO_PRINCIPAL is a
 * boundary code, not a contract code; the contract is never
 * asked).
 */
export type DoRoutePlatformContextDenyCode =
  | PlatformContextDenyCode
  | "NO_PRINCIPAL";

export type DoRoutePlatformContextOutcome =
  | {
      outcome: "resolved";
      context: ExecutionContext;
      /** Phase 4 (#6714) — the composed pair: the universal env context resolved with the identity context. */
      env: UniversalEnvContext;
    }
  | {
      outcome: "denied";
      code: DoRoutePlatformContextDenyCode;
      error: string;
    }
  | { outcome: "absent" };

/** The request carrier: keyed by the Request object, dead with it. */
const DO_ROUTE_CONTEXTS = new WeakMap<Request, DoRoutePlatformContextOutcome>();

export function setDoRoutePlatformContext(
  request: Request,
  outcome: DoRoutePlatformContextOutcome,
): void {
  DO_ROUTE_CONTEXTS.set(request, outcome);
}

export function doRoutePlatformContext(
  request: Request,
): DoRoutePlatformContextOutcome | undefined {
  return DO_ROUTE_CONTEXTS.get(request);
}

export interface DoRoutePlatformContextDeps {
  /** The DO route's session key — the session this request belongs to. Required. */
  sessionKey: () => string;
  lookupUserId?: (login: string) => Promise<string | null>;
  /**
   * The one shared resolution (#6151). Same (sources, input)
   * order as resolvePlatformContext itself, so the default plugs
   * in directly with no adapter.
   */
  resolve?: (
    sources: PlatformContextSources,
    input: ResolvePlatformContextInput,
  ) => Promise<PlatformContextResult>;
  buildSources?: (env: Env) => Promise<PlatformContextSources>;
  logDenied?: (fields: {
    code: string;
    correlationId: string;
    traceId: string;
  }) => void;
}

/**
 * The production sources, built LAZILY (dynamic imports, not
 * static ones): the authority factory and the resolver both sit
 * on the provider/trading graph (`providerConnections` and
 * `tenantProviders` import the trading barrel), and a static
 * edge from this boundary module into that graph breaks test
 * suites that mock those modules with `importOriginal`
 * factories (verified live in slice 2: `agentic_payments_identity_binding`
 * fails 3/19 with the static edge — the mocked
 * `readTenantBrokerSelection` stops applying — and passes 19/19
 * with the lazy edge). Loading the DO route shell must not drag
 * the trading graph through a new static edge; the resolution
 * loads it on the first authenticated DO request instead.
 */
async function defaultBuildSources(env: Env): Promise<PlatformContextSources> {
  const { createScreenConnectionAuthority } = await import(
    "../../../services/providerConnections"
  );
  return {
    authority: createScreenConnectionAuthority({ env }),
    ports: {
      commercial: createCommercialAdapter(env),
      subscriptions: createSubscriptionAdapter(env),
    },
    env,
  };
}

function defaultLookupUserId(env: Env): NonNullable<DoRoutePlatformContextDeps["lookupUserId"]> {
  // #7195 (#6803 DO-exit): the alias lookup reads the D1 alias
  // store (#6989), never the SessionQuota DO. An unbound AGENT_DB
  // is a configuration error, not a DO fallback.
  const kv = createD1AliasKv(createD1SessionFamilyPorts(env).aliases);
  return (login: string) => lookupInternalUserIdByLogin(kv, login);
}

function defaultLogDenied(env: Env): NonNullable<DoRoutePlatformContextDeps["logDenied"]> {
  const log = createStructuredLogger(createObservabilitySink(env), {
    component: "security/doRoutePlatformContext",
  });
  return (fields) => {
    log.warn("do.context_denied", {
      message: `[DoRoutePlatformContext] DO route context denied (${fields.code})`,
      code: fields.code,
      correlationId: fields.correlationId,
      traceId: fields.traceId,
    });
  };
}

/**
 * Resolve the DO request's composed pair once, at the route
 * shell, and carry it on the request. Returns the outcome plus
 * a refusal Response when the mode says to refuse (enforce +
 * denied) — the caller returns the refusal before routing. In
 * observe mode (or when the pair resolves, or when there is no
 * login) the refusal is null and the request proceeds.
 */
export async function establishDoRoutePlatformContext(
  request: Request,
  env: Env,
  deps: DoRoutePlatformContextDeps,
): Promise<{
  outcome: DoRoutePlatformContextOutcome;
  refusal: Response | null;
}> {
  const trace = traceContextFromHeaders(request.headers);
  const logDenied = deps.logDenied ?? defaultLogDenied(env);

  const deny = (
    code: DoRoutePlatformContextDenyCode,
    error: string,
  ): { outcome: DoRoutePlatformContextOutcome; refusal: Response | null } => {
    const outcome: DoRoutePlatformContextOutcome = {
      outcome: "denied",
      code,
      error,
    };
    setDoRoutePlatformContext(request, outcome);
    logDenied({
      code,
      correlationId: trace.traceId,
      traceId: trace.traceId,
    });
    const refusal =
      executionContextMode(env) === "enforce"
        ? Response.json({ error, code }, { status: 403 })
        : null;
    return { outcome, refusal };
  };

  // No login header: no identity to resolve for — the request
  // proceeds as today (scheduled callbacks have no headers).
  const login = request.headers.get("x-user-login")?.trim();
  if (!login) {
    const outcome: DoRoutePlatformContextOutcome = { outcome: "absent" };
    setDoRoutePlatformContext(request, outcome);
    return { outcome, refusal: null };
  }

  // A login with no wired internal user id: the contract
  // forbids a login as a principal id, so no validated context
  // can ever be resolved for it — refuse before the resolver.
  const lookupUserId = deps.lookupUserId ?? defaultLookupUserId(env);
  const principalId = await lookupUserId(login);
  if (!principalId) {
    return deny(
      "NO_PRINCIPAL",
      "the login carries no wired internal user id, so no validated execution context can be resolved for this DO request",
    );
  }

  const input: ResolvePlatformContextInput = {
    principalId,
    sessionId: deps.sessionKey(),
    taskId: `do:${trace.traceId}`,
    serviceId: "do",
    permission: "task:read",
    environment: "paper",
    nowMs: Date.now(),
    traceId: trace.traceId,
    correlationId: trace.traceId,
    dispatchMode: "manual",
    execMode: "sync",
  };
  const resolve =
    deps.resolve ??
    (await import("./platformContext")).resolvePlatformContext;
  const sources = await (deps.buildSources ?? defaultBuildSources)(env);
  const result = await resolve(sources, input);
  if (!result.ok) {
    return deny(result.code, result.error);
  }
  const outcome: DoRoutePlatformContextOutcome = {
    outcome: "resolved",
    context: result.context,
    env: result.env,
  };
  setDoRoutePlatformContext(request, outcome);
  return { outcome, refusal: null };
}

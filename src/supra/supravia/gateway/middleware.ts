/**
 * Issue #8769 (SupraVia #7677 / #8167) — the ONE Hono middleware
 * gateway chain.
 *
 * Owner direction: doors deprecated/archived, replaced by one
 * Hono middleware gateway built once, lossless/additive. Every
 * check that hand-built doors repeated per operation lives here
 * exactly once, parameterized from the one operation definition
 * (defineOperation): error format, audit, user/tenant/broker
 * context, limits/rate limit, and input-size limit. Validation
 * and dispatch stay in registerApiOperations, which composes
 * this chain in front of every generated route; MCP operations
 * generated from the same definitions run the equivalent gate
 * chain in registerMcpOperations.
 *
 * Patterns: GoF Chain of Responsibility (each middleware is one
 * link, composed in a fixed order), Strategy (rate-limit and
 * audit sinks are injected ports), Template Method (the chain
 * shape is fixed; the definition supplies the varying limits,
 * context requirement, permission and audit event). SOLID: SRP
 * (one check per middleware), OCP (a new family declares limits
 * in its definition — this file does not change), DIP (tenant,
 * broker, rate-limit and audit resolution are injected ports, so
 * SupraVia imports no identity or API-layer module).
 *
 * Hono built-ins adopted where they fit (#8706): bodyLimit for
 * input size, requestId for correlation; secureHeaders/cors/csrf
 * already applied once at the app/ingress. Custom links remain
 * only where no built-in covers the check: error envelope (no
 * built-in envelope), audit event (domain event, not access
 * log), caller/tenant/broker (identity resolution is SupraSec),
 * rate limit (no Hono built-in; injected port).
 *
 * Identity comes only from the verified caller the upstream
 * caller middleware resolved; this chain never trusts
 * client-supplied identity, tenant or broker values, and never
 * sees secrets — credentials stay SupraSec.
 */
import type { MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { requestId } from "hono/request-id";
import { ZodError } from "zod";
import type {
  OperationContextRequirement,
  OperationLimits,
  OperationPermission,
} from "./defineOperation";

/** Verified caller as resolved upstream; tenant/broker ride the session. */
export interface GatewayCaller {
  userLogin: string;
  principalKind?: string;
  tenantId?: string;
  brokerId?: string;
}

/** The definition fields the middleware chain is parameterized by. */
export interface GatewayOperationPolicy {
  apiName: string;
  permission: OperationPermission;
  audit: { event: string };
  limits?: OperationLimits;
  context?: OperationContextRequirement;
}

/** One gateway audit event, emitted exactly once per request. */
export interface GatewayAuditEvent {
  type: string;
  operation: string;
  caller: string | null;
  outcome: "allowed" | "denied" | "error";
  status: number;
}

export type GatewayAuditSink = (event: GatewayAuditEvent, env: unknown) => void;

/** Rate-limit port: one check, fixed-window semantics. */
export interface GatewayRateLimitPort {
  check(
    key: string,
    limit: { max: number; windowMs: number },
  ): { allowed: boolean; retryAfterMs?: number };
}

/**
 * Default in-memory fixed-window limiter. One instance per
 * gateway registration, so each app construction starts clean;
 * a durable adapter can replace it through the port without
 * touching the chain.
 */
export class InMemoryGatewayRateLimiter implements GatewayRateLimitPort {
  private readonly windows = new Map<string, { count: number; resetAt: number }>();

  check(
    key: string,
    limit: { max: number; windowMs: number },
  ): { allowed: boolean; retryAfterMs?: number } {
    const now = Date.now();
    const current = this.windows.get(key);
    if (!current || current.resetAt <= now) {
      this.windows.set(key, { count: 1, resetAt: now + limit.windowMs });
      return { allowed: true };
    }
    if (current.count >= limit.max) {
      return { allowed: false, retryAfterMs: current.resetAt - now };
    }
    current.count += 1;
    return { allowed: true };
  }
}

export interface GatewayMiddlewareDeps {
  /** Audit sink; absent audits through the registrar default. */
  audit?: GatewayAuditSink;
  /** Rate-limit port; absent uses one in-memory limiter per chain. */
  rateLimiter?: GatewayRateLimitPort;
  /** Tenant resolution port; default reads the verified caller. */
  resolveTenantId?: (caller: GatewayCaller) => string | undefined;
  /** Broker resolution port; default reads the verified caller. */
  resolveBrokerId?: (caller: GatewayCaller) => string | undefined;
  /** Applied when a definition declares no rate limit of its own. */
  defaultRateLimit?: { max: number; windowMs: number };
  /** Applied when a definition declares no input-size limit. */
  defaultMaxInputBytes?: number;
}

type GatewayEnv = { Variables: { caller: GatewayCaller | null } };

/** The one gateway error envelope, identical on every surface. */
export function gatewayErrorBody(code: string, error: string) {
  return { ok: false as const, code, error };
}

/**
 * Error format once: validation failures are 400 invalid_request,
 * malformed JSON is 400, anything else is 500 internal_error —
 * the same envelope the v2 app error handler produced, now owned
 * by the gateway for every generated operation.
 */
export function gatewayErrorFormatMiddleware(): MiddlewareHandler<GatewayEnv> {
  return async (c, next) => {
    try {
      await next();
    } catch (err) {
      if (err instanceof ZodError) {
        const first = err.issues[0];
        return c.json(
          gatewayErrorBody(
            "invalid_request",
            first ? `${first.path.join(".") || "request"}: ${first.message}` : "Validation failed",
          ),
          400,
        );
      }
      if (
        err instanceof SyntaxError ||
        (err instanceof Error &&
          /malformed json|unexpected token|not valid json/i.test(err.message))
      ) {
        return c.json(gatewayErrorBody("invalid_json", "Request body is not valid JSON."), 400);
      }
      const message = err instanceof Error ? err.message : "Unexpected internal error";
      return c.json(gatewayErrorBody("internal_error", message), 500);
    }
    return undefined;
  };
}

/** Audit once: exactly one event per request, allow, deny or error. */
export function gatewayAuditMiddleware(
  policy: GatewayOperationPolicy,
  deps: GatewayMiddlewareDeps,
): MiddlewareHandler<GatewayEnv> {
  const emit = (event: GatewayAuditEvent, env: unknown) => {
    // Audit is best-effort at the sink: a failing sink never
    // changes the operation outcome.
    try {
      deps.audit?.(event, env);
    } catch {
      // sink failure swallowed; outcome already decided
    }
  };
  return async (c, next) => {
    const caller = c.get("caller");
    try {
      await next();
    } catch (err) {
      emit(
        {
          type: policy.audit.event,
          operation: policy.apiName,
          caller: caller?.userLogin ?? null,
          outcome: "error",
          status: 500,
        },
        c.env,
      );
      throw err;
    }
    const status = c.res.status;
    emit(
      {
        type: policy.audit.event,
        operation: policy.apiName,
        caller: caller?.userLogin ?? null,
        outcome: status >= 500 ? "error" : status >= 400 ? "denied" : "allowed",
        status,
      },
      c.env,
    );
    return undefined;
  };
}

/**
 * User/tenant/broker once: a non-public operation refuses an
 * unauthenticated caller with the exact established 401 body;
 * a definition requiring tenant or broker context refuses when
 * the verified caller carries none. Public operations declare
 * so in their permission, with a reviewable reason.
 */
export function gatewayCallerMiddleware(
  policy: GatewayOperationPolicy,
  deps: GatewayMiddlewareDeps,
): MiddlewareHandler<GatewayEnv> {
  return async (c, next) => {
    if ("public" in policy.permission) return next();
    const caller = c.get("caller");
    if (!caller) {
      return c.json(gatewayErrorBody("unauthenticated", "Authentication required."), 401);
    }
    if (policy.context?.tenant === "required") {
      const tenantId = deps.resolveTenantId?.(caller) ?? caller.tenantId;
      if (!tenantId) {
        return c.json(
          gatewayErrorBody("tenant_required", "A resolved tenant is required for this operation."),
          403,
        );
      }
    }
    if (policy.context?.broker === "required") {
      const brokerId = deps.resolveBrokerId?.(caller) ?? caller.brokerId;
      if (!brokerId) {
        return c.json(
          gatewayErrorBody("broker_required", "A selected broker is required for this operation."),
          403,
        );
      }
    }
    return next();
  };
}

/** Rate limit once, per caller and operation, from the definition. */
export function gatewayRateLimitMiddleware(
  policy: GatewayOperationPolicy,
  deps: GatewayMiddlewareDeps,
  limiter: GatewayRateLimitPort,
): MiddlewareHandler<GatewayEnv> {
  return async (c, next) => {
    const limit = policy.limits?.rateLimit ?? deps.defaultRateLimit;
    if (!limit) return next();
    const caller = c.get("caller");
    const key = `${caller?.userLogin ?? "anonymous"}:${policy.apiName}`;
    const result = limiter.check(key, limit);
    if (!result.allowed) {
      const retryAfterSeconds = Math.max(1, Math.ceil((result.retryAfterMs ?? 1000) / 1000));
      c.header("Retry-After", String(retryAfterSeconds));
      return c.json(gatewayErrorBody("rate_limited", "Rate limit exceeded."), 429);
    }
    return next();
  };
}

/**
 * Input-size limit once: Hono built-in bodyLimit (#8706
 * disposition: adopt), with the one gateway error envelope on
 * refusal. No custom size accounting.
 */
export function gatewayInputLimitMiddleware(
  policy: GatewayOperationPolicy,
  deps: GatewayMiddlewareDeps,
): MiddlewareHandler<GatewayEnv> {
  const max = policy.limits?.maxInputBytes ?? deps.defaultMaxInputBytes;
  if (max === undefined) return async (_c, next) => next();
  return bodyLimit({
    maxSize: max,
    onError: (c) =>
      c.json(gatewayErrorBody("payload_too_large", "Request input exceeds the limit."), 413),
  }) as MiddlewareHandler<GatewayEnv>;
}

/**
 * Validation once, first half: for body methods the gateway
 * reads the body through Hono's cache and refuses malformed
 * JSON with the exact invalid_json envelope before the
 * OpenAPI validator or handler see it. Schema validation
 * itself runs in the registrar dispatch against the one
 * definition schema.
 */
export function gatewayJsonValidationMiddleware(
  policy: GatewayOperationPolicy & { method: string },
): MiddlewareHandler<GatewayEnv> {
  return async (c, next) => {
    if (["post", "put", "patch"].includes(policy.method)) {
      const text = await c.req.text().catch(() => "");
      if (text.trim() !== "") {
        try {
          JSON.parse(text);
        } catch {
          return c.json(gatewayErrorBody("invalid_json", "Request body is not valid JSON."), 400);
        }
      }
    }
    return next();
  };
}

/**
 * The composed chain, fixed order: error format outermost so
 * every refusal and failure leaves in the one envelope, then
 * audit, caller/tenant/broker, rate limit, input limit.
 */
export function gatewayMiddlewareChain(
  policy: GatewayOperationPolicy & { method: string },
  deps: GatewayMiddlewareDeps,
  limiter: GatewayRateLimitPort,
): MiddlewareHandler<GatewayEnv>[] {
  return [
    gatewayErrorFormatMiddleware(),
    // Hono built-in requestId (#8706 disposition: adopt) —
    // correlation id on every gateway request/audit trail.
    requestId() as MiddlewareHandler<GatewayEnv>,
    gatewayAuditMiddleware(policy, deps),
    gatewayCallerMiddleware(policy, deps),
    gatewayRateLimitMiddleware(policy, deps, limiter),
    gatewayInputLimitMiddleware(policy, deps),
    gatewayJsonValidationMiddleware(policy),
  ];
}

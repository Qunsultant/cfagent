// @vitest-environment node
/**
 * Issue #6714 (Phase 4 of the universal env context program) — the
 * DO route shell carries the one composed pair
 * (ExecutionContext + UniversalEnvContext).
 *
 * The resolution happens ONCE per DO request in
 * OrchestratorAgent.onRequest, before the route dispatch, and is
 * carried unchanged on the request object itself (a WeakMap keyed
 * by the Request — entries die with the request, never shared
 * across requests). Route handlers read the carried pair; they
 * never build or re-derive their own — the one shared
 * resolution from slice 1 (#6151, resolvePlatformContext) is
 * the only resolver any DO surface calls.
 *
 * Boundary inputs are FIXED (never client-supplied — the #1069
 * rule): serviceId "do"; permission "task:read"; taskId
 * "do:<traceId>"; environment "sandbox"; dispatch "manual",
 * exec "sync"; correlationId = traceId. The login comes from
 * the `x-user-login` header the shell already trusts for the
 * ScreenerExecutionContext; the session id is the DO route's
 * session key (the same key the MCP boundary uses).
 *
 * Fail-closed, observe-first (the #1078 staging, #5477
 * precedent, the API/MCP mode): a request whose context cannot
 * be resolved is DENIED with a named code and an audited,
 * correlated event — never a defaulted or shared identity. In
 * observe mode (the default) the denial is audited and the
 * request proceeds unattributed, exactly as today; in enforce
 * mode (EXECUTION_CONTEXT_MODE=enforce, an explicit flip) the
 * shell refuses with 403 + the named code before any route
 * runs. A login with no wired internal user id can never carry
 * a validated context: the contract forbids a login as a
 * principal id, so the resolver is never called for it
 * (NO_PRINCIPAL). Requests with no login header carry no
 * context (absent) and proceed as today — scheduled callbacks
 * have no request headers and are unaffected.
 */
import { describe, it, expect, vi } from "vitest";

import {
  establishDoRoutePlatformContext,
  doRoutePlatformContext,
  setDoRoutePlatformContext,
  type DoRoutePlatformContextOutcome,
} from "../src/security/doRoutePlatformContext";
import type { ExecutionContext } from "../src/security/executionContext";
import type { PlatformContextResult } from "../src/security/platformContext";
import {
  resolveUniversalContext,
  type UniversalEnvContext,
} from "../src/config/environment";
import type { Env } from "../src/types";

// W3C traceparent: version-traceId(32 hex)-spanId(16 hex)-flags.
const TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736";
const TRACEPARENT = `00-${TRACE_ID}-00f067aa0ba902b7-01`;

function doReq(login?: string): Request {
  const headers: Record<string, string> = { traceparent: TRACEPARENT };
  if (login) headers["x-user-login"] = login;
  return new Request("https://agent.internal/api/jobs", { headers });
}

function fakeContext(overrides: Partial<ExecutionContext> = {}): ExecutionContext {
  return {
    tenantId: "tenant-do",
    principalId: "user-do",
    principalType: "user",
    initiatingPrincipalId: "user-do",
    taskId: `do:${TRACE_ID}`,
    serviceId: "do",
    environment: "sandbox",
    policyVersion: "iaaa-authorization-2",
    correlationId: TRACE_ID,
    sessionId: "do-session-1",
    traceId: TRACE_ID,
    dispatchMode: "manual",
    execMode: "sync",
    ...overrides,
  };
}

function fakeEnv(context: ExecutionContext): UniversalEnvContext {
  return resolveUniversalContext({} as Env, {
    principalId: context.principalId,
    executionContext: context,
  });
}

function fakeResolvedResult(context: ExecutionContext): PlatformContextResult {
  return {
    ok: true,
    context,
    env: fakeEnv(context),
    broker: "alpaca",
    brokerMode: "paper",
    brokerEnvironment: "TEST",
    dataProvider: "alpaca",
    aiProvider: "openai",
    iaaaMigration: "off",
    session: {},
    otelModes: {
      exportEnabled: false,
      includeLogs: false,
      includeMetrics: false,
    },
    tenantDefaults: { brokerMode: "paper", brokerEnvironment: "TEST" },
    requestMeta: {
      sessionId: "do-session-1",
      traceId: TRACE_ID,
      correlationId: TRACE_ID,
    },
    factsFromCache: false,
  } as unknown as PlatformContextResult;
}

describe("establishDoRoutePlatformContext (#6714)", () => {
  const env = {} as Env;

  it("no login → absent, resolver never called, no refusal", async () => {
    const resolve = vi.fn();
    const logDenied = vi.fn();
    const req = doReq();
    const { outcome, refusal } = await establishDoRoutePlatformContext(req, env, {
      sessionKey: () => "do-session-1",
      lookupUserId: async () => "user-do",
      resolve: resolve as never,
      buildSources: async () => ({}) as never,
      logDenied,
    });
    expect(outcome).toEqual({ outcome: "absent" });
    expect(refusal).toBeNull();
    expect(resolve).not.toHaveBeenCalled();
    expect(logDenied).not.toHaveBeenCalled();
    expect(doRoutePlatformContext(req)).toEqual({ outcome: "absent" });
  });

  it("login with no wired id → denied NO_PRINCIPAL, refusal null in observe, resolver never called", async () => {
    const resolve = vi.fn();
    const logDenied = vi.fn();
    const req = doReq("venus");
    const { outcome, refusal } = await establishDoRoutePlatformContext(req, env, {
      sessionKey: () => "do-session-1",
      lookupUserId: async () => null,
      resolve: resolve as never,
      buildSources: async () => ({}) as never,
      logDenied,
    });
    expect(outcome).toEqual({
      outcome: "denied",
      code: "NO_PRINCIPAL",
      error: expect.any(String),
    });
    expect(refusal).toBeNull();
    expect(resolve).not.toHaveBeenCalled();
    expect(logDenied).toHaveBeenCalledWith(
      expect.objectContaining({ code: "NO_PRINCIPAL", traceId: TRACE_ID }),
    );
    expect(doRoutePlatformContext(req)).toEqual(outcome);
  });

  it("wired id + resolve ok → resolved with the context + env, refusal null, fixed inputs", async () => {
    const context = fakeContext();
    const seenInputs: unknown[] = [];
    const resolve = vi.fn(async (_sources: unknown, input: unknown) => {
      seenInputs.push(input);
      return fakeResolvedResult(context);
    });
    const logDenied = vi.fn();
    const req = doReq("venus");
    const { outcome, refusal } = await establishDoRoutePlatformContext(req, env, {
      sessionKey: () => "do-session-1",
      lookupUserId: async () => "user-do",
      resolve: resolve as never,
      buildSources: async () => ({}) as never,
      logDenied,
    });
    expect(refusal).toBeNull();
    expect(outcome.outcome).toBe("resolved");
    if (outcome.outcome !== "resolved") throw new Error("expected resolved");
    expect(outcome.context).toBe(context);
    // The composed pair: identity + config together, one call.
    expect(outcome.env.name).toBe("PROD");
    expect(outcome.env.user.principalId).toBe("user-do");
    expect(outcome.env.executionContext).toBe(context);
    expect(logDenied).not.toHaveBeenCalled();
    expect(resolve).toHaveBeenCalledTimes(1);
    const input = seenInputs[0] as Record<string, unknown>;
    expect(input.principalId).toBe("user-do");
    expect(input.sessionId).toBe("do-session-1");
    expect(input.serviceId).toBe("do");
    expect(input.permission).toBe("task:read");
    expect(input.environment).toBe("sandbox");
    expect(input.taskId).toBe(`do:${TRACE_ID}`);
    expect(input.traceId).toBe(TRACE_ID);
    expect(input.correlationId).toBe(TRACE_ID);
    expect(input.dispatchMode).toBe("manual");
    expect(input.execMode).toBe("sync");
    // The carrier holds the identical outcome object.
    expect(doRoutePlatformContext(req)).toBe(outcome);
  });

  it("a resolver denial carries its code and is audited, refusal null in observe", async () => {
    const resolve = vi.fn(async () => ({
      ok: false as const,
      code: "NO_TENANT",
      error: "no tenant resolves for this principal in this session",
    }));
    const logDenied = vi.fn();
    const req = doReq("venus");
    const { outcome, refusal } = await establishDoRoutePlatformContext(req, env, {
      sessionKey: () => "do-session-1",
      lookupUserId: async () => "user-do",
      resolve: resolve as never,
      buildSources: async () => ({}) as never,
      logDenied,
    });
    expect(outcome).toEqual({
      outcome: "denied",
      code: "NO_TENANT",
      error: "no tenant resolves for this principal in this session",
    });
    expect(refusal).toBeNull();
    expect(logDenied).toHaveBeenCalledWith(
      expect.objectContaining({ code: "NO_TENANT", traceId: TRACE_ID }),
    );
  });

  it("enforce mode + denial → 403 refusal with the named code before routing", async () => {
    const enforceEnv = { EXECUTION_CONTEXT_MODE: "enforce" } as Env;
    const req = doReq("venus");
    const { outcome, refusal } = await establishDoRoutePlatformContext(req, enforceEnv, {
      sessionKey: () => "do-session-1",
      lookupUserId: async () => null,
      resolve: vi.fn() as never,
      buildSources: async () => ({}) as never,
      logDenied: vi.fn(),
    });
    expect(outcome.outcome).toBe("denied");
    expect(refusal).not.toBeNull();
    expect(refusal!.status).toBe(403);
    const body = await refusal!.json();
    expect(body.code).toBe("NO_PRINCIPAL");
  });
});

describe("doRoutePlatformContext carrier", () => {
  it("round-trips the outcome for the same request object", () => {
    const req = doReq();
    const context = fakeContext();
    const outcome: DoRoutePlatformContextOutcome = {
      outcome: "resolved",
      context,
      env: fakeEnv(context),
    };
    setDoRoutePlatformContext(req, outcome);
    expect(doRoutePlatformContext(req)).toBe(outcome);
  });

  it("is isolated per request object and undefined when nothing was set", () => {
    const a = doReq("venus");
    const b = doReq("venus");
    const context = fakeContext();
    setDoRoutePlatformContext(a, {
      outcome: "resolved",
      context,
      env: fakeEnv(context),
    });
    expect(doRoutePlatformContext(b)).toBeUndefined();
    expect(doRoutePlatformContext(a)?.outcome).toBe("resolved");
    expect(doRoutePlatformContext(new Request("https://agent.internal/api/x"))).toBeUndefined();
  });
});

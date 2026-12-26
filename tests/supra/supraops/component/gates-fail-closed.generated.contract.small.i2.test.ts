import { describe, it, expect, vi } from "vitest";
import { readTenantBrokerSelection } from "../../../../src/services/providerConnections";
import { handleBrokerGateRoutes } from "../../../../src/server/routes/handlers/brokerGate";
/**
 * Issue #3460 slice 3 — gates fail-closed.
 *
 * 1. The broker gate: a store failure now returns a named 503 instead
 *    of failing open to E*TRADE. Unconfigured is refused with 409
 *    NO_BROKER_CONFIGURED (S5/N3 #4431 — the pass-through retired
 *    here; the #3460 S-slice menu S0–S12 is the boundary for the
 *    wider programme); a non-E*TRADE broker still gets the 409.
 * 2. The manual screen entry (`resolveEngineClient`) reads the broker
 *    through the same presence-aware seam — its refusal test lives in
 *    tests/fail_closed_fallbacks_3460.test.ts, updated in this slice.
 */

const adapter = { current: null as any };

vi.mock("../../../../src/data/createCommercialPorts", () => ({
  createCommercialAdapter: () => adapter.current,
}));

function gateRequest(path: string): [Request, URL, string] {
  const url = new URL(`https://example.com${path}`);
  return [new Request(url.toString()), url, path];
}

describe("readTenantBrokerSelection — the presence-aware broker read", () => {
  it("reports store_unavailable when no commercial store is bound", async () => {
    const read = await readTenantBrokerSelection({}, null);
    expect(read.status).toBe("store_unavailable");
  });

  it("reports store_unavailable when the store read throws", async () => {
    const throwing = {
      getTenantBrokerSelection: async () => {
        throw new Error("D1 down");
      },
    };
    const read = await readTenantBrokerSelection({}, throwing as never);
    expect(read.status).toBe("store_unavailable");
  });

  it("reports unconfigured when the tenant has no stored selection", async () => {
    const empty = { getTenantBrokerSelection: async () => null };
    const read = await readTenantBrokerSelection({}, empty as never);
    expect(read.status).toBe("unconfigured");
  });

  it("reports unconfigured when the stored id is not a registered broker", async () => {
    const bogus = { getTenantBrokerSelection: async () => "bogus-broker" };
    const read = await readTenantBrokerSelection({}, bogus as never);
    expect(read.status).toBe("unconfigured");
  });

  it("returns the stored broker when one is configured", async () => {
    const stored = { getTenantBrokerSelection: async () => "alpaca" };
    const read = await readTenantBrokerSelection({}, stored as never);
    expect(read).toEqual({ status: "ok", brokerId: "alpaca" });
  });
});

describe("handleBrokerGateRoutes — store failure is a named 503", () => {
  it("returns 503 when no tenant store is bound", async () => {
    adapter.current = null;
    const [request, url, path] = gateRequest("/etrade/quotes");
    const response = await handleBrokerGateRoutes(undefined, undefined, {
      env: {} as never,
    }, request, url, path, "s1");
    expect(response).not.toBeNull();
    expect(response!.status).toBe(503);
    const body = await response!.json();
    expect(body.code).toBe("FAILURE_BROKER_STORE_UNAVAILABLE");
  });

  it("returns 503 when the store read throws", async () => {
    adapter.current = {
      getTenantBrokerSelection: async () => {
        throw new Error("D1 down");
      },
    };
    const [request, url, path] = gateRequest("/etrade/quotes");
    const response = await handleBrokerGateRoutes(undefined, undefined, {
      env: {} as never,
    }, request, url, path, "s1");
    expect(response).not.toBeNull();
    expect(response!.status).toBe(503);
    const body = await response!.json();
    expect(body.code).toBe("FAILURE_BROKER_STORE_UNAVAILABLE");
  });

  it("refuses an unconfigured tenant with 409 NO_BROKER_CONFIGURED (#4431)", async () => {
    adapter.current = { getTenantBrokerSelection: async () => null };
    const [request, url, path] = gateRequest("/etrade/quotes");
    const response = await handleBrokerGateRoutes(undefined, undefined, {
      env: {} as never,
    }, request, url, path, "s1");
    expect(response).not.toBeNull();
    expect(response!.status).toBe(409);
    const body = await response!.json();
    expect(body.code).toBe("NO_BROKER_CONFIGURED");
  });

  it("still returns 409 for a configured non-E*TRADE broker", async () => {
    adapter.current = { getTenantBrokerSelection: async () => "alpaca" };
    const [request, url, path] = gateRequest("/etrade/quotes");
    const response = await handleBrokerGateRoutes(undefined, undefined, {
      env: {} as never,
    }, request, url, path, "s1");
    expect(response).not.toBeNull();
    expect(response!.status).toBe(409);
    const body = await response!.json();
    expect(body.code).toBe("FAILURE_BROKER_UNAVAILABLE");
  });

  it("ignores non-gated paths", async () => {
    adapter.current = null;
    const [request, url, path] = gateRequest("/broker/options/screen");
    const response = await handleBrokerGateRoutes(undefined, undefined, {
      env: {} as never,
    }, request, url, path, "s1");
    expect(response).toBeNull();
  });
});

/**
 * Issue #1741 ([AGENTIC] AI Gateway fallback integration).
 *
 * TDD red-first. Pins the gateway factory: null when the AI
 * binding is missing or has no run function; direct executor when
 * no gateway id is configured; Cloudflare gateway executor when
 * AI_GATEWAY_ID is set; env parsing (blank/invalid values are
 * ignored, never fatal). Composition roots are the only modules
 * mapping Worker bindings to port implementations.
 */
import { createGatewayPorts, requireGatewayPorts } from "../../../../src/gateway/createGatewayPorts";
import { getGatewayOptions, resolveGatewayConfig } from "../../../../src/gateway/gatewayConfig";

// NOTE (#411 pin): the no_live_ai_binding guard scans test files
// syntactically for `AI:` sites and requires the RHS to start with
// `{}` or `{ run`. The binding stub is therefore inlined at each
// site below rather than referenced through a const identifier.
const runStub = async () => ({ response: "x" });

describe("resolveGatewayConfig", () => {
  it("parses gateway id, cache TTL seconds, and rate limit RPM", () => {
    expect(
      resolveGatewayConfig({ AI_GATEWAY_ID: " gw-1 ", AI_GATEWAY_CACHE_TTL: "120", AI_GATEWAY_RATE_LIMIT_RPM: "60" }),
    ).toEqual({ gatewayId: "gw-1", cacheTtlSeconds: 120, rateLimitRpm: 60 });
  });

  it("blank or invalid values degrade to undefined, never throw", () => {
    expect(resolveGatewayConfig({ AI_GATEWAY_ID: "  ", AI_GATEWAY_CACHE_TTL: "abc", AI_GATEWAY_RATE_LIMIT_RPM: "-5" })).toEqual({
      gatewayId: undefined,
      cacheTtlSeconds: undefined,
      rateLimitRpm: undefined,
    });
    expect(resolveGatewayConfig({})).toEqual({
      gatewayId: undefined,
      cacheTtlSeconds: undefined,
      rateLimitRpm: undefined,
    });
  });
});

describe("getGatewayOptions", () => {
  it("returns gateway options only when a gateway id is configured", () => {
    expect(getGatewayOptions({ AI_GATEWAY_ID: "gw-1", AI_GATEWAY_CACHE_TTL: "30" })).toEqual({
      id: "gw-1",
      cacheTtl: 30,
    });
    expect(getGatewayOptions({})).toBeUndefined();
    expect(getGatewayOptions({ AI_GATEWAY_ID: "   " })).toBeUndefined();
  });
});

describe("createGatewayPorts", () => {
  it("null when the AI binding is missing or has no run function", () => {
    expect(createGatewayPorts({} as never)).toBeNull();
    expect(createGatewayPorts({ AI: {} } as never)).toBeNull();
    expect(createGatewayPorts({ AI: null } as never)).toBeNull();
  });

  it("direct executor when no gateway id is configured", async () => {
    const port = createGatewayPorts({ AI: { run: runStub } } as never);
    expect(port).not.toBeNull();
    const result = await port!.generate({ models: ["@cf/m"], prompt: "hi", caller: "test" });
    expect(result.provider).toBe("direct");
  });

  it("gateway executor when AI_GATEWAY_ID is configured", async () => {
    const port = createGatewayPorts({ AI: { run: runStub }, AI_GATEWAY_ID: "gw-1" } as never);
    expect(port).not.toBeNull();
    const result = await port!.generate({ models: ["@cf/m"], prompt: "hi", caller: "test" });
    expect(result.provider).toBe("ai-gateway");
  });

  it("requireGatewayPorts throws a business error when the factory returns null", () => {
    expect(() => requireGatewayPorts({} as never)).toThrow(/AI binding/i);
  });
});

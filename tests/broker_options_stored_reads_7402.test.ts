/**
 * Issue #7402 (S3): the stored options reads go neutral.
 *
 * What these tests defend — the three ways a stored options surface can lie:
 *   1. It serves another broker's stored rows while this broker is selected
 *      (silent relabelling — the IV-history failure the S3 survey found).
 *   2. It returns an empty list for a capability the broker does not have,
 *      so the panel reads "none" instead of "this broker cannot do this".
 *   3. A by-id or diff fetch leaks another broker's run (the list scopes by
 *      broker, so the single-run reads must too).
 *
 * The legacy `/etrade/options/*` module is untouched by this slice (its
 * route inventory is byte-pinned by #995), so these tests pin the additive
 * `/broker/options/*` stored-reads surface only.
 *
 * Harness follows tests/broker_options_routes_3233.test.ts: the handler is
 * called directly with a fake route context. The tenant broker is mocked at
 * its single source (`resolveTenantBroker`); the D1 stores run over the
 * node:sqlite stand-in from tests/mock-d1.ts, seeded through the store
 * APIs exactly as production writes them.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const tenant = vi.hoisted(() => ({ broker: "alpaca" as "etrade" | "alpaca" | "public" | "tastytrade" }));

vi.mock("../src/services/tenantProviders", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/services/tenantProviders")>();
  return { ...actual, resolveTenantBroker: async () => tenant.broker };
});

import {
  handleBrokerOptionsRoutes,
  type BrokerOptionsRouteDeps,
} from "../src/server/routes/handlers/brokerOptions";
import { MockD1Database } from "./mock-d1";
import { createD1IvHistoryDb, D1IvHistoryStore } from "../src/data/d1IvHistoryAdapter";
import { createD1ScanRunDb, D1ScanRunStore } from "../src/data/d1ScanRunAdapter";
import { createD1DiscoveryRunDb, D1DiscoveryRunStore } from "../src/data/d1DiscoveryRunAdapter";
import { createD1StrategyProfileDb, D1StrategyProfileStore } from "@supra/res";

const BASE = "https://example.test/api";
const USER = "owner@example.test";

function ctx(mock?: MockD1Database): BrokerOptionsRouteDeps {
  return {
    env: { APP_ENV: "paper", AGENT_DB: mock as never } as any,
    getOrm: () => undefined,
    readSettingRaw: () => null,
  };
}

function req(
  path: string,
  method = "GET",
  userLogin: string | null = USER,
): { request: Request; url: URL } {
  const url = new URL(`${BASE}${path}`);
  const headers: Record<string, string> = {};
  if (userLogin) headers["x-user-login"] = userLogin;
  const request = new Request(url.toString(), { method, headers });
  return { request, url };
}

async function call(
  path: string,
  mock?: MockD1Database,
  method = "GET",
  userLogin: string | null = USER,
): Promise<Response | null> {
  const { request, url } = req(path, method, userLogin);
  return handleBrokerOptionsRoutes(undefined, undefined, ctx(mock), request, url, url.pathname, "sid");
}

function scanResult(generatedAt: string): never {
  return {
    generatedAt,
    mode: "live",
    modelVersion: "opp-v1",
    gate: { passed: true },
    coverage: { requested: 1, scanned: 1, withQuotes: 1, symbols: ["AAPL"] },
    opportunities: [],
    abstentions: [],
    matrix: [],
  } as never;
}

async function seedIv(mock: MockD1Database): Promise<void> {
  const store = new D1IvHistoryStore(createD1IvHistoryDb(mock as never));
  // First write wins per (symbol, date) across brokers, so each broker's
  // observation lands on its own date — otherwise the second write is a
  // silent no-op and the scoping assertion would prove nothing.
  await store.record({
    symbol: "AAPL",
    date: "2026-12-01",
    atmIv: 0.32,
    spot: 250,
    expiryDate: "2026-12-19",
    dte: 18,
    collectedAt: "2026-12-01T15:00:00Z",
    broker: "alpaca",
  });
  await store.record({
    symbol: "AAPL",
    date: "2026-12-02",
    atmIv: 0.28,
    spot: 252,
    expiryDate: "2026-12-19",
    dte: 17,
    collectedAt: "2026-12-02T15:00:00Z",
    broker: "etrade",
  });
}

async function seedScans(mock: MockD1Database): Promise<{ alpacaId: string; etradeId: string; legacyId: string }> {
  const store = new D1ScanRunStore(createD1ScanRunDb(mock as never));
  const alpaca = await store.save(scanResult("2026-12-01T10:00:00Z"), { userLogin: USER, broker: "alpaca" });
  const etrade = await store.save(scanResult("2026-12-02T10:00:00Z"), { userLogin: USER, broker: "etrade" });
  // No broker stamped: reads as the first broker's, exactly like the
  // pre-provenance rows the legacy list serves today.
  const legacy = await store.save(scanResult("2026-12-03T10:00:00Z"), { userLogin: USER });
  return { alpacaId: alpaca.id, etradeId: etrade.id, legacyId: legacy.id };
}

async function seedDiscovery(mock: MockD1Database): Promise<{ alpacaId: string; etradeId: string }> {
  const store = new D1DiscoveryRunStore(createD1DiscoveryRunDb(mock as never));
  const alpaca = await store.save({
    createdAt: "2026-12-01T10:00:00Z",
    trigger: "manual-trigger",
    inputModel: "saved-request",
    requests: [],
    outcomes: [],
    status: "completed",
    broker: "alpaca",
    userLogin: USER,
  });
  const etrade = await store.save({
    createdAt: "2026-12-02T10:00:00Z",
    trigger: "manual-trigger",
    inputModel: "saved-request",
    requests: [],
    outcomes: [],
    status: "completed",
    broker: "etrade",
    userLogin: USER,
  });
  return { alpacaId: alpaca.id, etradeId: etrade.id };
}

async function seedProfiles(mock: MockD1Database): Promise<{ alpacaId: string; etradeId: string; legacyId: string }> {
  const store = new D1StrategyProfileStore(createD1StrategyProfileDb(mock as never));
  const alpaca = await store.create(USER, "Alpaca Income", { thesis: "range_bound" }, { broker: "alpaca" });
  const etrade = await store.create(USER, "Etrade Income", { thesis: "range_bound" }, { broker: "etrade" });
  // No broker stamped: defaults to the legacy broker (etrade), exactly
  // like the pre-provenance rows the legacy list serves today.
  const legacy = await store.create(USER, "Legacy Income", { thesis: "range_bound" });
  return { alpacaId: alpaca.id, etradeId: etrade.id, legacyId: legacy.id };
}

beforeEach(() => {
  tenant.broker = "alpaca";
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the stored reads do not capture other routes (#7402 S3)", () => {
  it("ignores methods it does not serve", async () => {
    const mock = new MockD1Database();
    expect(await call("/broker/options/scans", mock, "POST")).toBeNull();
    expect(await call("/broker/options/iv-history", mock, "DELETE")).toBeNull();
    expect(await call("/broker/options/profiles", mock, "POST")).toBeNull();
    expect(await call("/broker/options/profiles/abc", mock, "DELETE")).toBeNull();
  });

  it("returns null for a path it does not own", async () => {
    const mock = new MockD1Database();
    expect(await call("/broker/positions", mock)).toBeNull();
    expect(await call("/etrade/options/scans", mock)).toBeNull();
  });
});

describe("strategy profiles serve the selected broker's own rows (#7402 S3)", () => {
  it("lists only the selected broker's profiles", async () => {
    const mock = new MockD1Database();
    const ids = await seedProfiles(mock);
    const res = await call("/broker/options/profiles", mock);
    expect(res!.status).toBe(200);
    const body = await res!.json();
    expect(body.broker).toBe("alpaca");
    expect(body.environment).toBe("paper");
    expect(body.count).toBe(1);
    expect(body.profiles.map((p: { id: string }) => p.id)).toEqual([ids.alpacaId]);
    // The other broker's rows — and the legacy row that reads as its
    // broker — are not relabelled into this broker's list.
    tenant.broker = "etrade";
    const etradeRes = await call("/broker/options/profiles", mock);
    const etradeBody = await etradeRes!.json();
    expect(etradeBody.count).toBe(2);
    expect(etradeBody.profiles.map((p: { id: string }) => p.id).sort()).toEqual([ids.etradeId, ids.legacyId].sort());
  });

  it("serves the selected broker's profile by id and 404s another broker's", async () => {
    const mock = new MockD1Database();
    const ids = await seedProfiles(mock);
    const res = await call(`/broker/options/profiles/${ids.alpacaId}`, mock);
    expect(res!.status).toBe(200);
    const body = await res!.json();
    expect(body.id).toBe(ids.alpacaId);
    expect(body.broker).toBe("alpaca");
    expect(body.environment).toBe("paper");
    const other = await call(`/broker/options/profiles/${ids.etradeId}`, mock);
    expect(other!.status).toBe(404);
    const missing = await call("/broker/options/profiles/no-such-profile", mock);
    expect(missing!.status).toBe(404);
  });

  it("requires a login and fails closed with a coded 502 when D1 is unbound", async () => {
    const mock = new MockD1Database();
    await seedProfiles(mock);
    const anon = await call("/broker/options/profiles", mock, "GET", null);
    expect(anon!.status).toBe(401);
    const anonById = await call("/broker/options/profiles/abc", mock, "GET", null);
    expect(anonById!.status).toBe(401);
    const unbound = await call("/broker/options/profiles");
    expect(unbound!.status).toBe(502);
    const unboundBody = await unbound!.json();
    expect(unboundBody.code).toBe("BROKER_STRATEGY_PROFILES_FAILED");
    expect(unboundBody.broker).toBe("alpaca");
  });
});

describe("IV history serves the selected broker's own series (#7402 S3)", () => {
  it("lists only the selected broker's observations", async () => {
    const mock = new MockD1Database();
    await seedIv(mock);
    const res = await call("/broker/options/iv-history", mock);
    expect(res!.status).toBe(200);
    const body = await res!.json();
    expect(body.broker).toBe("alpaca");
    expect(body.environment).toBe("paper");
    // The coverage list covers the whole curated universe; only the
    // selected broker's observations count — the other broker's row
    // for the same symbol must not appear anywhere in it.
    const aapl = body.names.find((n: { symbol: string }) => n.symbol === "AAPL");
    expect(aapl).toBeDefined();
    expect(aapl.observations).toBe(1);
    expect(aapl.latest.date).toBe("2026-12-01");
    expect(body.names.some((n: { latest: { date: string } | null }) => n.latest?.date === "2026-12-02")).toBe(false);
  });

  it("serves the other broker's series when it is selected", async () => {
    const mock = new MockD1Database();
    await seedIv(mock);
    tenant.broker = "etrade";
    const res = await call("/broker/options/iv-history", mock);
    const body = await res!.json();
    expect(body.broker).toBe("etrade");
    expect(body.names[0].latest.date).toBe("2026-12-02");
  });

  it("returns the symbol series for the selected broker only", async () => {
    const mock = new MockD1Database();
    await seedIv(mock);
    const res = await call("/broker/options/iv-history?symbol=AAPL&series=true", mock);
    const body = await res!.json();
    expect(body.symbol).toBe("AAPL");
    expect(body.observations).toBe(1);
    expect(body.series).toHaveLength(1);
    expect(body.series[0].date).toBe("2026-12-01");
    expect(body.series[0].atmIv).toBe(0.32);
  });

  it("needs no login: the series is per-broker, not per-user", async () => {
    const mock = new MockD1Database();
    await seedIv(mock);
    const res = await call("/broker/options/iv-history", mock, "GET", null);
    expect(res!.status).toBe(200);
  });

  it("refuses a broker that cannot collect IV history by name", async () => {
    const mock = new MockD1Database();
    await seedIv(mock);
    tenant.broker = "tastytrade";
    const res = await call("/broker/options/iv-history", mock);
    expect(res!.status).toBe(501);
    const body = await res!.json();
    expect(body).toMatchObject({ code: "provider_unsupported", broker: "tastytrade", retryable: false });
    expect(body.message).toContain("tastytrade");
    expect(body.message).toContain("no other broker's data");
  });

  it("fails closed with a coded 502 when the D1 store is not bound", async () => {
    const res = await call("/broker/options/iv-history", undefined);
    expect(res!.status).toBe(502);
    const body = await res!.json();
    expect(body).toMatchObject({ code: "BROKER_IV_HISTORY_FAILED", broker: "alpaca", retryable: true });
  });
});

describe("discovery runs serve the selected broker's own rows (#7402 S3)", () => {
  it("lists only the selected broker's runs, in the neutral envelope", async () => {
    const mock = new MockD1Database();
    await seedDiscovery(mock);
    const res = await call("/broker/options/discovery-runs", mock);
    expect(res!.status).toBe(200);
    const body = await res!.json();
    expect(body.broker).toBe("alpaca");
    expect(body.environment).toBe("paper");
    expect(body.count).toBe(1);
    expect(body.runs).toHaveLength(1);
    expect(body.runs[0].broker).toBe("alpaca");
  });

  it("fetches one run by id for the selected broker", async () => {
    const mock = new MockD1Database();
    const { alpacaId } = await seedDiscovery(mock);
    const res = await call(`/broker/options/discovery-runs/${alpacaId}`, mock);
    expect(res!.status).toBe(200);
    const body = await res!.json();
    expect(body.id).toBe(alpacaId);
    expect(body.broker).toBe("alpaca");
  });

  it("reads another broker's run as a 404, never as data", async () => {
    const mock = new MockD1Database();
    const { etradeId } = await seedDiscovery(mock);
    const res = await call(`/broker/options/discovery-runs/${etradeId}`, mock);
    expect(res!.status).toBe(404);
    expect((await res!.json()).error).toBe("discovery run not found");
  });

  it("reads an unknown run as a 404", async () => {
    const mock = new MockD1Database();
    const res = await call("/broker/options/discovery-runs/nope", mock);
    expect(res!.status).toBe(404);
  });

  it("refuses a broker that cannot produce discovery runs by name", async () => {
    const mock = new MockD1Database();
    tenant.broker = "tastytrade";
    const res = await call("/broker/options/discovery-runs", mock);
    expect(res!.status).toBe(501);
    expect(await res!.json()).toMatchObject({ code: "provider_unsupported", broker: "tastytrade" });
  });

  it("requires a login: the runs are per-user rows", async () => {
    const mock = new MockD1Database();
    const res = await call("/broker/options/discovery-runs", mock, "GET", null);
    expect(res!.status).toBe(401);
  });
});

describe("scan runs serve the selected broker's own rows (#7402 S3)", () => {
  it("lists only the selected broker's runs", async () => {
    const mock = new MockD1Database();
    const { alpacaId, etradeId, legacyId } = await seedScans(mock);
    const res = await call("/broker/options/scans", mock);
    const body = await res!.json();
    expect(body.count).toBe(1);
    expect(body.scans.map((s: { id: string }) => s.id)).toEqual([alpacaId]);
    expect(body.scans.map((s: { id: string }) => s.id)).not.toContain(etradeId);
    expect(body.scans.map((s: { id: string }) => s.id)).not.toContain(legacyId);
  });

  it("serves the legacy pre-provenance runs to the first broker only", async () => {
    const mock = new MockD1Database();
    const { legacyId } = await seedScans(mock);
    const etradeRes = await call(`/broker/options/scans/${legacyId}`, mock);
    expect(etradeRes!.status).toBe(404);
    tenant.broker = "etrade";
    const res = await call(`/broker/options/scans/${legacyId}`, mock);
    expect(res!.status).toBe(200);
    expect((await res!.json()).id).toBe(legacyId);
  });

  it("reads another broker's run as a 404, never as data", async () => {
    const mock = new MockD1Database();
    const { etradeId } = await seedScans(mock);
    const res = await call(`/broker/options/scans/${etradeId}`, mock);
    expect(res!.status).toBe(404);
    expect((await res!.json()).error).toBe("scan run not found");
  });

  it("diffs two of the selected broker's runs", async () => {
    const mock = new MockD1Database();
    const store = new D1ScanRunStore(createD1ScanRunDb(mock as never));
    const first = await store.save(scanResult("2026-12-01T10:00:00Z"), { userLogin: USER, broker: "alpaca" });
    const second = await store.save(scanResult("2026-12-02T10:00:00Z"), { userLogin: USER, broker: "alpaca" });
    const res = await call(`/broker/options/scans/diff?from=${first.id}&to=${second.id}`, mock);
    expect(res!.status).toBe(200);
    const body = await res!.json();
    expect(body.from.id).toBe(first.id);
    expect(body.to.id).toBe(second.id);
    expect(body.diff).toBeDefined();
  });

  it("reads a diff touching another broker's run as a 404", async () => {
    const mock = new MockD1Database();
    const { alpacaId, etradeId } = await seedScans(mock);
    const res = await call(`/broker/options/scans/diff?from=${alpacaId}&to=${etradeId}`, mock);
    expect(res!.status).toBe(404);
    expect((await res!.json()).error).toBe("scan run not found");
  });

  it("requires both diff ids", async () => {
    const mock = new MockD1Database();
    const res = await call("/broker/options/scans/diff?from=abc", mock);
    expect(res!.status).toBe(400);
  });

  it("requires a login: the runs are per-user rows", async () => {
    const mock = new MockD1Database();
    const res = await call("/broker/options/scans", mock, "GET", null);
    expect(res!.status).toBe(401);
  });
});

/**
 * Issue #3233 slice 2 (program #3216): broker-neutral options routes.
 *
 * The options data plane existed behind the platform seam but no HTTP route
 * could reach it for a broker other than E*TRADE: `/etrade/options/*` is owned
 * by the E*TRADE options module, is excluded from the broker gate on purpose
 * ("data surfaces"), and cannot grow conditions (the #995 route inventory is
 * byte-pinned and the file sits near its 50 KB ceiling).
 *
 * So the neutral surface is additive rather than entangled:
 *
 *   GET|POST /broker/options/chains        ?symbol=…&expiryYear=…&…
 *   GET|POST /broker/options/expire-dates  ?symbol=…
 *
 * Issue #7402 (S3): the stored options reads join them — IV history,
 * discovery runs, and scan runs served from the D1 stores, scoped by
 * the selected broker:
 *
 *   GET /broker/options/iv-history         ?symbol=…&series=true
 *   GET /broker/options/discovery-runs[/:id]
 *   GET /broker/options/scans[/:id|/diff]
 *   GET /broker/options/profiles[/:id]
 *
 * The selected broker decides which rows serve the call. A capability the
 * broker does not declare is answered with a coded 501 naming the broker —
 * never an empty list, never another broker's data, never a silent fallback.
 * The legacy paths keep working unchanged for the broker that owns them.
 */
import type { Env } from "../../../types";
import type { DatabaseORM } from "../../../orm";
import { TradingPlatformRegistry, brokerSupports, platformChainSource } from "../../../trading";
import { getScreenerConfig } from "../../../config/etapiConfig";
import { getCuratedStockUniverse } from "../../../config/curatedStockUniverse";
import {
  getIvHistoryEntry,
  resolveTrackedSymbols,
  diffScanRuns,
} from "../../../trading";
import { normalizeScanRunBroker } from "../../../data/scanRunPorts";
import { buildOptionsDiscoveryPorts } from "../../../data/createOptionsDiscoveryPorts";
import { handleStrategyProfileReads } from "@supra/res";
import { classifyScreenerCaller } from "../../../supra/suprares/doors/screenerPersona";
import {
  optionsEngineStoresIfAvailable,
  optionsEngineStoresInMemory,
  runOptionsPlainScreenViaEngine,
} from "../../../supra/supraflo/workflows/optionsScreenEngine";
import { unauthenticatedResponse } from "./routeIdentity";
import { resolveTenantBroker } from "../../../services/tenantProviders";
import {
  BROKER_ENVIRONMENT_SETTING_KEY,
  readBrokerEnvironmentStored,
  resolveBrokerEnvironmentFromSettings,
} from "./brokerEnvironment";
import type { SettingsReader } from "../../../data/settingsReadPorts";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";

export interface BrokerOptionsRouteDeps {
  env: Env;
  getOrm: () => DatabaseORM | undefined;
  readSettingRaw: (key: string) => string | null | undefined;
  /** #7577 (f) — the D1 reader for the broker-environment key, supplied by the host. */
  readSettingRawD1?: SettingsReader;
}

/** The coded answer for "this broker cannot do that" (#3233 acceptance). */
const UNSUPPORTED_CODE = "provider_unsupported";

/** Issue #7402 (S3): coded store failures for the stored options reads — one
 *  code per surface, mirroring the reads seam: a failed read is a named
 *  502, never a raw 500 and never an empty list. */
const IV_HISTORY_FAILED_CODE = "BROKER_IV_HISTORY_FAILED";
const DISCOVERY_RUNS_FAILED_CODE = "BROKER_DISCOVERY_RUNS_FAILED";
const SCAN_RUNS_FAILED_CODE = "BROKER_SCAN_RUNS_FAILED";

/** Reasons already end with a full stop when they come from the adapter, so
 *  appending another produced the `..` visible in every panel message. One
 *  helper, shared by the three stored reads below. */
function sentence(reason: string): string {
  return reason.replace(/\.+$/, "");
}

function storedReadFailedResponse(code: string, broker: string, what: string, reason: string): Response {
  return Response.json(
    {
      code,
      broker,
      message: `The selected broker (${broker}) could not read ${what}: ${sentence(reason)}.`,
      retryable: true,
    },
    { status: 502 },
  );
}

function unsupportedResponse(broker: string, capability: string): Response {
  return Response.json(
    {
      code: UNSUPPORTED_CODE,
      broker,
      message: `${capability} are not available for the selected broker (${broker}); no other broker's data is used in its place.`,
      retryable: false,
    },
    { status: 501 },
  );
}

function numParam(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

export async function handleBrokerOptionsRoutes(
  // #6983: the composed pair leads every handler signature.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: BrokerOptionsRouteDeps,
  request: Request,
  url: URL,
  path: string,
  sessionId: string,
): Promise<Response | null> {
  void execution;
  void universal;
  const wantsChains = path.endsWith("/broker/options/chains");
  const wantsExpiries = path.endsWith("/broker/options/expire-dates");
  const wantsScreen = path.endsWith("/broker/options/screen");
  // Issue #7402 (S3): the stored options reads — IV history, discovery runs,
  // scan runs — served from the D1 stores, scoped by the selected broker.
  // The diff route is matched before the by-id route, precisely so "diff"
  // is never read as a run id (the legacy scans module's ordering).
  const wantsIvHistory = path.endsWith("/broker/options/iv-history");
  const wantsDiscoveryRuns = path.endsWith("/broker/options/discovery-runs");
  const discoveryRunIdMatch = path.match(/\/broker\/options\/discovery-runs\/([^/]+)$/);
  const wantsScans = path.endsWith("/broker/options/scans");
  const wantsScansDiff = path.endsWith("/broker/options/scans/diff");
  const scanRunIdMatch = path.match(/\/broker\/options\/scans\/([^/]+)$/);
  const wantsProfiles = path.endsWith("/broker/options/profiles");
  const profileIdMatch = path.match(/\/broker\/options\/profiles\/([^/]+)$/);
  const wantsStoredReads =
    wantsIvHistory ||
    wantsDiscoveryRuns ||
    discoveryRunIdMatch !== null ||
    wantsScans ||
    wantsScansDiff ||
    scanRunIdMatch !== null ||
    wantsProfiles ||
    profileIdMatch !== null;
  if (!wantsChains && !wantsExpiries && !wantsScreen && !wantsStoredReads) return null;
  if (wantsStoredReads) {
    if (request.method !== "GET") return null;
    return handleBrokerOptionsStoredReads(deps, request, url, {
      ivHistory: wantsIvHistory,
      discoveryRuns: wantsDiscoveryRuns,
      discoveryRunId: discoveryRunIdMatch ? decodeURIComponent(discoveryRunIdMatch[1]) : null,
      scans: wantsScans,
      scansDiff: wantsScansDiff,
      scanRunId: scanRunIdMatch ? decodeURIComponent(scanRunIdMatch[1]) : null,
      profiles: wantsProfiles,
      profileId: profileIdMatch ? decodeURIComponent(profileIdMatch[1]) : null,
    });
  }
  if (wantsScreen && request.method !== "POST") return null;
  if (!wantsScreen && request.method !== "GET" && request.method !== "POST") return null;

  // Issue #3272: the screen resolves its own broker/environment and takes a
  // filter document, so it cannot share the single-symbol path below. The
  // screener receives an OptionChainSource, so any broker with an options
  // data plane screens on its own chains - no broker client reaches it.
  if (wantsScreen) {
    const screenBody = ((await request.json().catch(() => ({}))) as any) ?? {};
    const screenBroker = await resolveTenantBroker(deps.env);
    // #7577 (f): the stored env comes from D1 when the host supplies the
    // D1 reader; the sync resolver is fed the awaited value (it reads only
    // the env key).
    const storedScreenEnv = await readBrokerEnvironmentStored(deps);
    const screenEnvironment = resolveBrokerEnvironmentFromSettings(
      (key) => (key === BROKER_ENVIRONMENT_SETTING_KEY ? storedScreenEnv : null),
      deps.env,
    );

    if (!brokerSupports(screenBroker, "optionChains")) {
      return unsupportedResponse(screenBroker, "Option screening");
    }
    // Issue #4068: a screen that now writes a run record needs an owner —
    // fail closed with a 401 when the login header is absent, matching the
    // manual route's discipline (routeIdentity.ts: no fallback identity).
    const screenUserLogin = request.headers.get("x-user-login") || "";
    if (!screenUserLogin) {
      return unauthenticatedResponse();
    }
    const screenPlatform = TradingPlatformRegistry.getPlatform(
      screenBroker,
      deps.env,
      deps.getOrm(),
      screenUserLogin,
      screenEnvironment,
    );
    const source = platformChainSource(screenPlatform);
    if (!source) return unsupportedResponse(screenBroker, "Option screening");

    // Issue #4068: the broker screen runs through the one engine-routed
    // plain screen (runOptionsPlainScreenViaEngine) instead of the direct
    // screenOptionsWithSourceRetired4068 call — same screen computation, same result.
    const result = await runOptionsPlainScreenViaEngine(
      source,
      screenBody.filter ?? screenBody,
      screenUserLogin,
      getScreenerConfig(deps.env),
      optionsEngineStoresIfAvailable(deps.env) ?? optionsEngineStoresInMemory(),
    );
    return Response.json({ broker: screenBroker, environment: screenEnvironment, result });
  }

  const body = request.method === "POST" ? ((await request.json().catch(() => ({}))) as any) : {};
  const query = (key: string) => (body?.[key] !== undefined ? body[key] : url.searchParams.get(key));

  const symbol = String(query("symbol") ?? "").trim().toUpperCase();
  if (!symbol) {
    return Response.json(
      { code: "invalid_request", message: "symbol is required." },
      { status: 400 },
    );
  }

  const broker = await resolveTenantBroker(deps.env);
  const userLogin = request.headers.get("x-user-login") || "";
  // #7577 (f): the stored env comes from D1 when the host supplies the
  // D1 reader; the sync resolver is fed the awaited value.
  const storedEnv = await readBrokerEnvironmentStored(deps);
  const environment = resolveBrokerEnvironmentFromSettings(
    (key) => (key === BROKER_ENVIRONMENT_SETTING_KEY ? storedEnv : null),
    deps.env,
  );

  if (wantsChains && !brokerSupports(broker, "optionChains")) {
    return unsupportedResponse(broker, "Option chains");
  }
  if (wantsExpiries && !brokerSupports(broker, "optionExpireDates")) {
    return unsupportedResponse(broker, "Option expiry dates");
  }

  const platform = TradingPlatformRegistry.getPlatform(broker, deps.env, deps.getOrm(), userLogin, environment);

  if (wantsExpiries) {
    if (typeof platform.getOptionExpireDates !== "function") {
      return unsupportedResponse(broker, "Option expiry dates");
    }
    const expiryType = query("expiryType");
    const dates = await platform.getOptionExpireDates(
      symbol,
      typeof expiryType === "string" && expiryType.trim() ? expiryType : undefined,
    );
    return Response.json({ broker, environment, symbol, dates });
  }

  if (typeof platform.getOptionChains !== "function") {
    return unsupportedResponse(broker, "Option chains");
  }
  const chainTypeRaw = String(query("chainType") ?? "").toUpperCase();
  const chainType =
    chainTypeRaw === "CALL" || chainTypeRaw === "PUT" || chainTypeRaw === "CALLPUT"
      ? (chainTypeRaw as "CALL" | "PUT" | "CALLPUT")
      : undefined;
  const chain = await platform.getOptionChains({
    symbol,
    expiryYear: numParam(query("expiryYear")),
    expiryMonth: numParam(query("expiryMonth")),
    expiryDay: numParam(query("expiryDay")),
    strikePrice: numParam(query("strikePrice")),
    noOfStrikes: numParam(query("noOfStrikes")),
    chainType,
  });

  if (!chain) {
    // Explicit absence, not an empty success: the broker answered and had
    // nothing quotable for this selection.
    return Response.json({
      broker,
      environment,
      symbol,
      chain: null,
      message: `${broker} returned no quotable contracts for this selection.`,
    });
  }
  return Response.json({ broker, environment, symbol, chain });
}

export interface BrokerOptionsStoredReads {
  ivHistory: boolean;
  discoveryRuns: boolean;
  discoveryRunId: string | null;
  scans: boolean;
  scansDiff: boolean;
  scanRunId: string | null;
  profiles: boolean;
  profileId: string | null;
}

/**
 * Issue #7402 (S3): the stored options reads over the D1 stores.
 *
 * IV history, discovery runs, scan runs, and saved strategy profiles
 * are the selected broker's own stored evidence: every row records
 * which broker's chain produced it (profiles: the broker provenance
 * column, stamped at write time), and these routes answer with that
 * broker's rows only — never another broker's rows relabelled, never
 * an empty list standing in for a refusal. A broker that cannot
 * collect or produce a surface is refused by name with the coded
 * 501 before the store is read. A run another broker produced reads
 * exactly like a missing one (404), so a by-id or diff fetch can
 * never leak another broker's evidence.
 *
 * The per-broker IV source is the D1 IV history store itself (verified for
 * this slice): observations are recorded per broker from that broker's
 * chain, so no platform `getIvHistory` method is needed — the store is the
 * source. The saved strategy profiles read from their D1 home
 * (mas_strategy_profiles + the broker provenance column, migration 0008)
 * through the SupraRes door (src/supra/suprares/doors/). No data
 * migration: the D1 table starts empty — live DO profiles do not
 * carry over (ADR 0044) — not by a proxy hop, not at all.
 *
 * Envelopes match the neutral family: `{ broker, environment, <key> }`,
 * with the stored row spread after the envelope keys on the by-id reads.
 * A D1 store that is not bound fails closed with a coded 502, never a
 * raw 500 and never an empty success.
 *
 * The stores come from the env-aware build (buildOptionsDiscoveryPorts),
 * never a direct D1 construction in this file — the #2337 wiring census
 * pins that: no file outside the composition root reads .ivHistory
 * without composing through the build.
 */
export async function handleBrokerOptionsStoredReads(
  deps: BrokerOptionsRouteDeps,
  request: Request,
  url: URL,
  wants: BrokerOptionsStoredReads,
): Promise<Response> {
  // One broker resolution for the whole stored-reads branch, reusing the
  // reads composition verbatim — the platform-context census baselines
  // this file's calls as INTEGRATION (migration to resolvePlatformContext
  // belongs to #6151 slices 2–3).
  const broker = await resolveTenantBroker(deps.env);
  const userLogin = request.headers.get("x-user-login") || "";
  // #7577 (f): the stored env comes from D1 when the host supplies the
  // D1 reader; the sync resolver is fed the awaited value.
  const storedEnv = await readBrokerEnvironmentStored(deps);
  const environment = resolveBrokerEnvironmentFromSettings(
    (key) => (key === BROKER_ENVIRONMENT_SETTING_KEY ? storedEnv : null),
    deps.env,
  );
  const db = deps.env.AGENT_DB;
  // Issue #7402 (S3) / #2337: the stored reads compose through the
  // env-aware build — the D1 stores when AGENT_DB is bound — never a
  // direct D1 construction here. The Worker holds no DO handle, so
  // the build runs with no sql input; the D1 stores need none, and an
  // unbound D1 still fails closed with the coded 502 in each branch
  // below, before any store is read.
  const ports = await buildOptionsDiscoveryPorts(deps.env);

  if (wants.ivHistory) {
    if (!brokerSupports(broker, "ivHistory")) {
      return unsupportedResponse(broker, "IV history");
    }
    try {
      if (!db) {
        return storedReadFailedResponse(IV_HISTORY_FAILED_CODE, broker, "IV history", "the D1 store is not bound");
      }
      const store = ports.ivHistory;
      const symbolParam = url.searchParams.get("symbol");
      if (symbolParam) {
        const entry = await getIvHistoryEntry(store, symbolParam, broker);
        if (url.searchParams.get("series") === "true") {
          const series = await store.listSeries(symbolParam.toUpperCase(), { limit: 365, broker });
          return Response.json({
            broker,
            environment,
            ...entry,
            series: series.reverse().map((r) => ({
              date: r.date,
              atmIv: r.atmIv,
              spot: r.spot,
            })),
          });
        }
        return Response.json({ broker, environment, ...entry });
      }
      // No symbol: the coverage list. The Worker has no ORM handle, so the
      // tracked set is the curated universe plus every recorded symbol —
      // the same answer as a failed watchlist read on the legacy path.
      const tracked = resolveTrackedSymbols(
        getCuratedStockUniverse().map((s) => s.symbol),
        [],
      );
      const recorded = await store.listSymbols({ broker });
      const names = [...new Set([...tracked, ...recorded])].sort();
      const entries = [];
      for (const symbol of names) {
        entries.push(await getIvHistoryEntry(store, symbol, broker));
      }
      return Response.json({ broker, environment, count: entries.length, names: entries });
    } catch (err) {
      return storedReadFailedResponse(IV_HISTORY_FAILED_CODE, broker, "IV history", err instanceof Error ? err.message : "the IV history read failed");
    }
  }

  if (wants.discoveryRuns) {
    if (!brokerSupports(broker, "optionsDiscovery")) {
      return unsupportedResponse(broker, "Options discovery");
    }
    if (!userLogin) return unauthenticatedResponse();
    try {
      if (!db) {
        return storedReadFailedResponse(DISCOVERY_RUNS_FAILED_CODE, broker, "discovery runs", "the D1 store is not bound");
      }
      const limit = url.searchParams.get("limit") ? Number(url.searchParams.get("limit")) : 25;
      const offset = url.searchParams.get("offset") ? Number(url.searchParams.get("offset")) : 0;
      const store = ports.discoveryRuns;
      const runs = await store.list({ limit, offset, userLogin, broker });
      return Response.json({ broker, environment, count: runs.length, runs });
    } catch (err) {
      return storedReadFailedResponse(DISCOVERY_RUNS_FAILED_CODE, broker, "discovery runs", err instanceof Error ? err.message : "the discovery runs read failed");
    }
  }

  if (wants.discoveryRunId !== null) {
    if (!brokerSupports(broker, "optionsDiscovery")) {
      return unsupportedResponse(broker, "Options discovery");
    }
    if (!userLogin) return unauthenticatedResponse();
    try {
      if (!db) {
        return storedReadFailedResponse(DISCOVERY_RUNS_FAILED_CODE, broker, "discovery runs", "the D1 store is not bound");
      }
      const store = ports.discoveryRuns;
      const run = await store.get(wants.discoveryRunId, { userLogin, broker });
      if (!run) {
        return Response.json({ error: "discovery run not found" }, { status: 404 });
      }
      // The run carries its own broker provenance; the envelope keys go
      // last so the selected broker and environment are authoritative.
      return Response.json({ ...run, broker, environment });
    } catch (err) {
      return storedReadFailedResponse(DISCOVERY_RUNS_FAILED_CODE, broker, "discovery runs", err instanceof Error ? err.message : "the discovery run read failed");
    }
  }

  if (wants.scans) {
    if (!userLogin) return unauthenticatedResponse();
    try {
      if (!db) {
        return storedReadFailedResponse(SCAN_RUNS_FAILED_CODE, broker, "scan runs", "the D1 store is not bound");
      }
      const limit = url.searchParams.get("limit") ? Number(url.searchParams.get("limit")) : 25;
      const offset = url.searchParams.get("offset") ? Number(url.searchParams.get("offset")) : 0;
      const store = ports.scanRuns;
      const scans = await store.list({ limit, offset, userLogin, broker });
      return Response.json({ broker, environment, count: scans.length, scans });
    } catch (err) {
      return storedReadFailedResponse(SCAN_RUNS_FAILED_CODE, broker, "scan runs", err instanceof Error ? err.message : "the scan runs read failed");
    }
  }

  if (wants.scansDiff) {
    if (!userLogin) return unauthenticatedResponse();
    const fromId = url.searchParams.get("from") || "";
    const toId = url.searchParams.get("to") || "";
    if (!fromId || !toId) {
      return Response.json({ error: "from and to scan run ids are required" }, { status: 400 });
    }
    try {
      if (!db) {
        return storedReadFailedResponse(SCAN_RUNS_FAILED_CODE, broker, "scan runs", "the D1 store is not bound");
      }
      const store = ports.scanRuns;
      const from = await store.get(fromId, { userLogin });
      const to = await store.get(toId, { userLogin });
      if (
        !from ||
        !to ||
        normalizeScanRunBroker(from.broker) !== broker ||
        normalizeScanRunBroker(to.broker) !== broker
      ) {
        return Response.json({ error: "scan run not found" }, { status: 404 });
      }
      return Response.json({
        broker,
        environment,
        from: { id: from.id, generatedAt: from.generatedAt },
        to: { id: to.id, generatedAt: to.generatedAt },
        diff: diffScanRuns(from.result, to.result),
      });
    } catch (err) {
      return storedReadFailedResponse(SCAN_RUNS_FAILED_CODE, broker, "scan runs", err instanceof Error ? err.message : "the scan runs diff failed");
    }
  }

  // Scan run by id. The store's get takes no broker filter, so the
  // broker check happens here: a run another broker produced — or a
  // legacy run saved before provenance, which reads as the first
  // broker's — is the same 404 as a pruned one.
  if (wants.scanRunId !== null) {
    if (!userLogin) return unauthenticatedResponse();
    try {
      if (!db) {
        return storedReadFailedResponse(SCAN_RUNS_FAILED_CODE, broker, "scan runs", "the D1 store is not bound");
      }
      const store = ports.scanRuns;
      const run = await store.get(wants.scanRunId, { userLogin });
      if (!run || normalizeScanRunBroker(run.broker) !== broker) {
        return Response.json({ error: "scan run not found" }, { status: 404 });
      }
      // The run carries its own broker provenance; the envelope keys go
      // last so the selected broker and environment are authoritative.
      return Response.json({ ...run, broker, environment });
    } catch (err) {
      return storedReadFailedResponse(SCAN_RUNS_FAILED_CODE, broker, "scan runs", err instanceof Error ? err.message : "the scan run read failed");
    }
  }

  // Issue #7402 (S3): saved strategy profiles — the SupraRes door.
  // The router matches the path and resolves the broker; the door
  // validates and serves. Null when neither branch matches, so the
  // router falls through to its unknown-read 404.
  const profileResponse = await handleStrategyProfileReads(
    {
      store: ports.strategyProfiles,
      broker,
      environment,
      userLogin,
      d1Bound: Boolean(db),
      // #7838/#7946 persona door enforcement: internal identity is
      // the system principal for the resolved login (consumer);
      // no login keeps the door's 401, never a persona 403.
      persona: userLogin
        ? await classifyScreenerCaller(deps.env, {
            userLogin,
            principalKind: "system",
          })
        : undefined,
    },
    { profiles: wants.profiles, profileId: wants.profileId },
  );
  if (profileResponse) return profileResponse;

  return Response.json({ error: "unknown stored options read" }, { status: 404 });
}

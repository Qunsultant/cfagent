/**
 * E*TRADE data-provider strategy (#8044, #7553 etrade slice) — quotes,
 * batch quotes, option chains, expiry dates, verify. Moved as-is from
 * src/trading/dataProviders/adapters.ts (imports/barrel only); behavior
 * unchanged, parity pinned by the existing data-provider suites.
 *
 * Boundary: DATA reads only. Orders/accounts/broker half stay with the
 * SupraExe remainder (src/services/etrade.ts, etradeBroker*.ts handlers);
 * OAuth/session/credentials stay SupraSec/SupraWho — this adapter holds
 * credential REFERENCES via the seed row (adapterKind etrade-service,
 * precedence 2, src/supra/supratap/seeds/providers.ts), never values.
 * Deterministic only; nothing built for agents or Durable Objects.
 */
import { ETradeService } from "../../../../../services/etrade";
import type {
  Env,
  ETradeOptionChain,
  ETradeQuote,
} from "../../../../../types";
import type { SqlStorage } from "../../../../../orm";
import type { QuoteTrace } from "./quoteTrace";
import type {
  DataProvider,
  DataRunContext,
  OptionsChainRequest,
} from "../../../../../trading/dataProviders/contract";
import { recordCapture, resolveRunContext } from "../../../../../trading/dataProviders/captureStore";
import { createCaptureFetchOutcomeRecorder } from "../../../../../trading/dataProviders/captureStore";
import type { FetchOutcomeRecorder } from "../../../../../trading/dataProviders/fetchOutcome";
import { runDataProviderConformance } from "../../../../../trading/dataProviders/conformance";
import type {
  CaptureBlobEnv,
  CaptureBlobStorage,
  DataCaptureRawKind,
  DataCaptureRecord,
  DataCaptureRetentionClass,
  RecordCaptureInput,
} from "../../../../../trading/dataProviders/captureStore";
import type { ProviderCaptureStore } from "../../../../../data/providerCapturePorts";
import { tag, trackedFetch } from "../providerEnvelope";

/** Named refusal: capture deps wired with neither port nor sql handle. */
export class FeedCaptureUnwiredError extends Error {
  readonly code = "FEED_CAPTURE_UNWIRED" as const;
  constructor() {
    super("FEED_CAPTURE_UNWIRED: capture deps have neither a capture port nor a sql handle");
    this.name = "FeedCaptureUnwiredError";
  }
}

/**
 * The E*TRADE data surface this adapter consumes — the data-path
 * subset of ETradeService. Order/account methods are NOT part of the
 * data-provider contract and are deliberately absent.
 */
export type ETradeDataSurface = Pick<
  ETradeService,
  | "getQuoteAsync"
  | "getOptionChains"
  | "getStatus"
  | "fetchQuotesRemote"
  | "getOptionExpireDates"
>;

/**
 * Capture wiring for the E*TRADE adapter (E1, issue #1133): the
 * capture store's SQL handle and the blob seam's two halves. Supplied
 * by whoever constructs the platform's E*TRADE provider in a context
 * that owns storage (a Durable Object); absent, the adapter is the
 * plain P1 parity wrapper and captures nothing.
 */
export interface ETradeCaptureDeps {
  /**
   * #3941 (feed parity): the DO sql handle is optional now — the
   * workflow residency has no DO storage, so the capture port is
   * its only row path. The factory refuses when NEITHER the port
   * nor sql is present, so a deps object reaching the legacy
   * branches without sql is a hand-built error, refused by name
   * there rather than silently dropping the capture.
   *
   * @deprecated #7316: the DO sql handle is deprecated — no feed
   * factory passes it; the D1 capture port is the only row path.
   * Superseded by capturePort. The shared legacy recordCapture(sql)
   * flow's remaining live consumer is goalGather.
   */
  sql?: SqlStorage;
  blobStorage: CaptureBlobStorage;
  env: CaptureBlobEnv;
  retentionClass?: DataCaptureRetentionClass;
  /**
   * #2303 (#1976 step 1): the capture port. When the wiring
   * supplies it, capture writes and outcome recording run
   * through the port (production: the D1 capture log); the sql
   * handle remains for the legacy path and is unused for
   * captures while the port is present. Every provider's capture
   * deps alias this shape (Yahoo/Nasdaq/Public below), so the
   * port threads through all of them uniformly.
   */
  capturePort?: ProviderCaptureStore | null;
}

/**
 * #2303: one capture write through the deps — the port when
 * wired, else the legacy store function. Same input, same
 * never-throws contract either way (the flows are shared code
 * in src/data/providerCapturePorts.ts).
 */
async function recordCaptureViaDeps(
  capture: ETradeCaptureDeps,
  blobDeps: { storage: CaptureBlobStorage; env: CaptureBlobEnv },
  input: RecordCaptureInput
): Promise<DataCaptureRecord | null> {
  if (capture.capturePort) {
    return capture.capturePort.recordCapture(blobDeps, input);
  }
  // #3941: the port path is the only one the workflow residency
  // uses; the legacy path needs the DO sql handle. The factory
  // guarantees one of the two is present, so reaching here means
  // a hand-built deps object — refuse by name, never silently
  // drop the capture.
  if (!capture.sql) {
throw new FeedCaptureUnwiredError();
  }
  return recordCapture(capture.sql, blobDeps, input);
}

/** #2303: the outcome recorder for the deps — port or legacy, as above. */
function outcomeRecorderForDeps(capture: ETradeCaptureDeps): FetchOutcomeRecorder {
  if (capture.capturePort) {
    return capture.capturePort.createFetchOutcomeRecorder();
  }
  if (!capture.sql) {
throw new FeedCaptureUnwiredError();
  }
  return createCaptureFetchOutcomeRecorder(capture.sql);
}

export interface ETradeDataProviderOptions {
  capture?: ETradeCaptureDeps;
  /**
   * E7 (issue #1248): the fetch-outcome recorder. Absent, it is
   * derived from the capture deps (capture.sql) whenever capture
   * is wired — every capture-wired construction gets outcome
   * tracking by construction. Injected explicitly by callers that
   * record outcomes without full capture wiring (verifier probes).
   */
  outcomeRecorder?: FetchOutcomeRecorder;
  /**
   * E2 (issue #1157): the caller's per-run QuoteTrace (issue #816),
   * forwarded verbatim to fetchQuotesRemote so the screener's trace
   * plumbing survives the platform route unchanged. Fetch-shaping
   * only — it is not part of capture or of the contract's run
   * context; absent, the batch call passes no trace, exactly as a
   * direct fetchQuotesRemote(symbols) call does.
   */
  trace?: QuoteTrace;
}

/**
 * The REST client's raw-chain hook, as a surface type: ETradeService
 * .getOptionChains forwards its params object verbatim to
 * ETradeRestClient.getOptionChains (src/services/etrade.ts), whose
 * declared params include `includeRawResponse` (src/trading/etrade/
 * client.ts) — when set, the returned chain carries the parsed
 * OptionChainResponse object as `raw` (ETradeOptionChain.raw in
 * src/types.ts). The service's own declared params omit the flag, so
 * the capturing path widens the surface type here rather than
 * modifying the service.
 */
type ETradeRawChainSurface = {
  getOptionChains(
    params: OptionsChainRequest & { includeRawResponse?: boolean },
    requestBudget?: import("../interfaces").OptionRequestBudget
  ): Promise<ETradeOptionChain | null>;
};

/**
 * Reference adapter: wraps an ETradeService.
 *
 * Capability mapping:
 *   quotes       → getQuoteAsync(symbol) — the live REST quote path,
 *                  returning the service's ETradeQuote unchanged.
 *   optionsChains → getOptionChains(params) — the request object is
 *                  passed through field-for-field; the service's
 *                  ETradeOptionChain (or null) is returned unchanged.
 *
 * isConfigured defers to the service's own status (ETradeBrokerStatus
 * .configured), so the platform reports configuration exactly as the
 * service itself computes it — no second opinion.
 *
 * With capture deps (E1), the fetches additionally write captures.
 * For chains the capturing path requests the client's raw hook and
 * strips the echoed `raw` from the result the caller receives — the
 * caller gets the same normalized chain the plain path returns (the
 * pairs array by reference); the raw payload lives in the capture.
 * Quotes work the same way: the capturing path requests the client's
 * includeRawResponse hook (forwarded by ETradeService.getQuoteAsync /
 * fetchQuoteRemote to fetchQuoteDetailed) and strips the echoed `raw`
 * from the quote the caller receives. If the wrapped surface does not
 * honor the hook (no `raw` on the returned chain/quote), the result
 * passes through by reference and the capture falls back to it,
 * labeled "provider-result".
 */
export function createETradeDataProvider(
  service: ETradeDataSurface,
  options?: ETradeDataProviderOptions
): DataProvider {
  const capture = options?.capture;
  const outcomeRecorder =
    options?.outcomeRecorder ??
    (capture ? outcomeRecorderForDeps(capture) : undefined);
  return {
    id: "etrade",
    name: "E*TRADE",
    capabilities: ["quotes", "optionsChains"] as const,
    isConfigured: () => service.getStatus().configured,
    getQuote: async (symbol: string, runContext?: DataRunContext) => {
      if (!capture && !outcomeRecorder) {
        return tag("etrade", "quotes", await service.getQuoteAsync(symbol));
      }
      const ctx = resolveRunContext(runContext);
      const result = await trackedFetch(
        outcomeRecorder,
        {
          providerId: "etrade",
          capability: "quotes",
          requestParams: { symbol },
          runId: ctx.runId,
          tenantId: ctx.tenantId,
          userLogin: ctx.userLogin,
        },
        () =>
          capture
            ? service.getQuoteAsync(symbol, { includeRawResponse: true })
            : service.getQuoteAsync(symbol)
      );
      if (!capture) {
        return tag("etrade", "quotes", result);
      }
      let normalized: ETradeQuote = result;
      let rawPayload: unknown = result;
      let rawKind: DataCaptureRawKind = "provider-result";
      if (result.raw !== undefined) {
        const stripped: ETradeQuote = { ...result };
        delete stripped.raw;
        normalized = stripped;
        rawPayload = result.raw;
        rawKind = "provider-response";
      }
      await recordCaptureViaDeps(
        capture,
        { storage: capture.blobStorage, env: capture.env },
        {
          providerId: "etrade",
          capability: "quotes",
          requestParams: { symbol },
          runId: ctx.runId,
          tenantId: ctx.tenantId,
          userLogin: ctx.userLogin,
          rawPayload,
          rawKind,
          normalizedResult: normalized,
          retentionClass: capture.retentionClass,
        }
      );
      return tag("etrade", "quotes", normalized);
    },
    getOptionsChain: async (
      request: OptionsChainRequest,
      runContext?: DataRunContext,
      requestBudget?: import("../interfaces").OptionRequestBudget
    ) => {
      const params = {
        symbol: request.symbol,
        expiryYear: request.expiryYear,
        expiryMonth: request.expiryMonth,
        expiryDay: request.expiryDay,
        strikePrice: request.strikePrice,
        noOfStrikes: request.noOfStrikes,
        includeWeekly: request.includeWeekly,
        chainType: request.chainType,
      };
      if (!capture && !outcomeRecorder) {
        return tag(
          "etrade",
          "optionsChains",
          await (requestBudget ? service.getOptionChains(params, requestBudget) : service.getOptionChains(params))
        );
      }
      const ctx = resolveRunContext(runContext);
      const chain = await trackedFetch(
        outcomeRecorder,
        {
          providerId: "etrade",
          capability: "optionsChains",
          requestParams: { ...request },
          runId: ctx.runId,
          tenantId: ctx.tenantId,
          userLogin: ctx.userLogin,
        },
        () =>
          capture
            ? (requestBudget
                ? (service as ETradeDataSurface & ETradeRawChainSurface).getOptionChains({
                    ...params,
                    includeRawResponse: true,
                  }, requestBudget)
                : (service as ETradeDataSurface & ETradeRawChainSurface).getOptionChains({
                    ...params,
                    includeRawResponse: true,
                  }))
            : requestBudget
              ? service.getOptionChains(params, requestBudget)
              : service.getOptionChains(params)
      );
      if (!capture) {
        return tag("etrade", "optionsChains", chain);
      }
      const blobDeps = { storage: capture.blobStorage, env: capture.env };
      if (chain === null) {
        // A completed fetch with no payload: an audit row records the
        // attempt (status no_payload); no raw is fabricated for it.
        await recordCaptureViaDeps(capture, blobDeps, {
          providerId: "etrade",
          capability: "optionsChains",
          requestParams: request,
          runId: ctx.runId,
          tenantId: ctx.tenantId,
          userLogin: ctx.userLogin,
          retentionClass: capture.retentionClass,
        });
        return tag("etrade", "optionsChains", null);
      }
      let normalized: ETradeOptionChain = chain;
      let rawPayload: unknown = chain;
      let rawKind: DataCaptureRawKind = "provider-result";
      if (chain.raw !== undefined) {
        const stripped: ETradeOptionChain = { ...chain };
        delete stripped.raw;
        normalized = stripped;
        rawPayload = chain.raw;
        rawKind = "provider-response";
      }
      await recordCaptureViaDeps(capture, blobDeps, {
        providerId: "etrade",
        capability: "optionsChains",
        requestParams: request,
        runId: ctx.runId,
        tenantId: ctx.tenantId,
        userLogin: ctx.userLogin,
        rawPayload,
        rawKind,
        normalizedResult: normalized,
        retentionClass: capture.retentionClass,
      });
      return tag("etrade", "optionsChains", normalized);
    },
    getQuotesBatch: async (symbols: string[], runContext?: DataRunContext) => {
      if (!capture && !outcomeRecorder) {
        return tag(
          "etrade",
          "quotes",
          await service.fetchQuotesRemote(symbols, options?.trace)
        );
      }
      // E2 (issue #1157): the client's onWireResponse hook delivers
      // each sub-batch's parsed wire payload as the batch completes;
      // the adapter records ONE capture per sub-batch (rawKind
      // "provider-response", request params = that sub-batch's
      // symbols) and returns the service's normalized quotes exactly
      // as fetchQuotesRemote produced them — no raw ever rides the
      // result (the hook's payloads exist only in this closure and in
      // the captures written from it).
      const ctx = resolveRunContext(runContext);
      const wireBatches: Array<{ symbols: string[]; payload: unknown }> = [];
      const quotes = await trackedFetch(
        outcomeRecorder,
        {
          providerId: "etrade",
          capability: "quotes",
          requestParams: { symbols },
          runId: ctx.runId,
          tenantId: ctx.tenantId,
          userLogin: ctx.userLogin,
        },
        () =>
          capture
            ? service.fetchQuotesRemote(symbols, options?.trace, (batchSymbols, payload) => {
                wireBatches.push({ symbols: batchSymbols, payload });
              })
            : service.fetchQuotesRemote(symbols, options?.trace)
      );
      if (!capture) {
        return tag("etrade", "quotes", quotes);
      }
      const blobDeps = { storage: capture.blobStorage, env: capture.env };
      if (wireBatches.length === 0) {
        // No wire response reached the hook (e.g. the service's
        // sandbox path, which returns [] without a batch request):
        // the result object is the deepest payload at the seam, so
        // it is what is captured, labeled "provider-result" — the
        // run still leaves its audit row, never a fabricated wire
        // payload.
        await recordCaptureViaDeps(capture, blobDeps, {
          providerId: "etrade",
          capability: "quotes",
          requestParams: { symbols },
          runId: ctx.runId,
          tenantId: ctx.tenantId,
          userLogin: ctx.userLogin,
          rawPayload: quotes,
          rawKind: "provider-result",
          normalizedResult: quotes,
          retentionClass: capture.retentionClass,
        });
        return tag("etrade", "quotes", quotes);
      }
      for (const batch of wireBatches) {
        const batchSymbols = new Set(batch.symbols);
        await recordCaptureViaDeps(capture, blobDeps, {
          providerId: "etrade",
          capability: "quotes",
          requestParams: { symbols: batch.symbols },
          runId: ctx.runId,
          tenantId: ctx.tenantId,
          userLogin: ctx.userLogin,
          rawPayload: batch.payload,
          rawKind: "provider-response",
          normalizedResult: quotes.filter((q) => batchSymbols.has(q.symbol)),
          retentionClass: capture.retentionClass,
        });
      }
      return tag("etrade", "quotes", quotes);
    },
    getOptionExpiryDates: async (
      symbol: string,
      runContext?: DataRunContext,
      requestBudget?: import("../interfaces").OptionRequestBudget
    ) => {
      if (!capture && !outcomeRecorder) {
        return tag(
          "etrade",
          "optionsChains",
          await (requestBudget
            ? service.getOptionExpireDates(symbol, undefined, requestBudget)
            : service.getOptionExpireDates(symbol))
        );
      }
      const ctx = resolveRunContext(runContext);
      const dates = await trackedFetch(
        outcomeRecorder,
        {
          providerId: "etrade",
          capability: "optionsChains",
          requestParams: { symbol, kind: "expiryDates" },
          runId: ctx.runId,
          tenantId: ctx.tenantId,
          userLogin: ctx.userLogin,
        },
        () => requestBudget
          ? service.getOptionExpireDates(symbol, undefined, requestBudget)
          : service.getOptionExpireDates(symbol)
      );
      if (!capture) {
        return tag("etrade", "optionsChains", dates);
      }
      // The expiry-dates call has no wire hook on the client, so the
      // service's result is the deepest payload at the seam
      // ("provider-result"); an empty result is a completed fetch
      // with no payload — recorded as a no_payload audit row (the
      // chain-null treatment), never dressed up as a stored payload.
      await recordCaptureViaDeps(
        capture,
        { storage: capture.blobStorage, env: capture.env },
        {
          providerId: "etrade",
          capability: "optionsChains",
          requestParams: { symbol, kind: "expiryDates" },
          runId: ctx.runId,
          tenantId: ctx.tenantId,
          userLogin: ctx.userLogin,
          ...(dates.length > 0
            ? {
                rawPayload: dates,
                rawKind: "provider-result" as const,
              }
            : {}),
          normalizedResult: dates,
          retentionClass: capture.retentionClass,
        }
      );
      return tag("etrade", "optionsChains", dates);
    },
  };
}

/**
 * E3 (issue #1170): construct the E*TRADE adapter straight from an
 * environment + login — the no-ORM ETradeService form the platform
 * surfaces (lifecycle API reads, servability probes) share. The
 * construction lives here, inside the trading boundary, so the
 * platform owns its provider wiring in one place.
 */
export function createETradeDataProviderFromEnv(
  env: Env,
  userLogin: string,
  options?: ETradeDataProviderOptions
): DataProvider {
  return createETradeDataProvider(
    new ETradeService(env, undefined, userLogin),
    options
  );
}

/**
 * E3 (issue #1170): the E*TRADE verification check the provisioning
 * lifecycle's verify action binds to — the adapter's own status
 * first (a service that reports itself unconfigured fails with
 * that reason, no probe attempted), then the P1 conformance kit
 * against the live adapter. Returns the lifecycle's verify-result
 * shape ({ ok, summary }); never throws — a probe error is a
 * failed verification with the reason, not a crash.
 */
export async function verifyETradeDataProvider(
  env: Env,
  userLogin: string,
  options?: { outcomeRecorder?: FetchOutcomeRecorder }
): Promise<{ ok: boolean; summary: string }> {
  const adapter = createETradeDataProviderFromEnv(env, userLogin, {
    outcomeRecorder: options?.outcomeRecorder,
  });
  if (!adapter.isConfigured(env)) {
    return {
      ok: false,
      summary:
        "E*TRADE service reports not configured (no E*TRADE API credentials or MCP endpoint in the environment).",
    };
  }
  const report = await runDataProviderConformance(adapter);
  if (!report.ok) {
    const failures = report.checks
      .flatMap((c) => c.failures.map((f) => `${c.capability}: ${f}`))
      .join("; ");
    return { ok: false, summary: `E*TRADE adapter conformance failed — ${failures}` };
  }
  return {
    ok: true,
    summary: `E*TRADE adapter status configured; conformance passed for ${report.checks
      .map((c) => c.capability)
      .join(", ")}.`,
  };
}

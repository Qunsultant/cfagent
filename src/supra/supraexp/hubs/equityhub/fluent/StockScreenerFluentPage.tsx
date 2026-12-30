/** Stock Screener v2 Fluent page (#7838): own sub-menu entry +
 * sub-tab at ?tab=stock-screener-v2, Fluent page only. Original
 * EquityHub/StockHub untouched at ?tab=stock-hub. Universe/provider
 * choices are CEO's canonical SupraReg lists/pickers (#7743) bound
 * into the generated form — no local option list. */
import React, { useEffect, useState } from "react";
import {
  SupraExpThemeProvider,
  Text,
  Card,
  MessageBar,
  MessageBarBody,
  Spinner,
  Button,
  Badge,
  Tab,
  TabList,
  Input,
  Field,
  tokens,
} from "../../../seam";
import { GeneratedFormSection, GeneratedTableSection, bindCatalogueEnum } from "../../../generated";
import { EquityGeneratedSurface } from "../../../invhub/equity/generated";
import { ScreenerResultsView, type ScreenerResultData } from "../run-report/custom";
import {
  UNIVERSES,
  PROVIDERS,
  SCREENER_DATA_MODES,
  STOCK_SCREEN_PROVIDER_IDS,
} from "@supra/reg/client";
import { EQUITY_SCREENER_DELIVERY_DEFAULTS } from "../../../config/equityScreenerDelivery";
import {
  apiScreenerHistoryList,
  apiScreenerPresetsList,
  apiScreenerScreenRun,
} from "../../../../../client/v2/operationClient.generated";
import { codedMessage, resolveOutcome } from "../../../../../outcomes/outcomeAspects";
import {
  buildPaidScreenBody,
  isMonetizationWorkflowError,
  isPaymentStarted,
} from "../paidScreenSubmit";

/** Run form schema derived from the published operation definition
 * (OpenAPI api_screener_screen_run request body) — no hand schema
 * copy. Canonical SupraReg pickers bound into derived fields. */
export function deriveRunSchema(doc: any): any {
  const schema =
    doc?.paths?.["/api/v2/screener/screens"]?.post?.requestBody?.content?.["application/json"]
      ?.schema;
  if (!schema?.properties) return null;
  const pick = ["universe", "providerId", "dataMode", "pushToSlack", "generatePdf"];
  const properties: Record<string, unknown> = {};
  for (const key of pick)
    if (schema.properties[key]) properties[key] = { ...schema.properties[key] };
  if (properties.dataMode)
    properties.dataMode = {
      ...(properties.dataMode as any),
      oneOf: SCREENER_DATA_MODES.map((m) => ({ const: m.id, title: m.label })),
    };
  if (properties.pushToSlack)
    properties.pushToSlack = {
      ...(properties.pushToSlack as any),
      default: EQUITY_SCREENER_DELIVERY_DEFAULTS.pushToSlack,
    };
  if (properties.generatePdf)
    properties.generatePdf = {
      ...(properties.generatePdf as any),
      default: EQUITY_SCREENER_DELIVERY_DEFAULTS.generatePdf,
    };
  const base = {
    type: "object",
    properties,
    required: ["universe", "providerId", "dataMode"],
  };
  return bindCatalogueEnum(
    bindCatalogueEnum(
      base as any,
      "universe",
      UNIVERSES.map((e) => ({ value: e.id.toUpperCase(), label: e.shortName })),
    ),
    "providerId",
    PROVIDERS.filter((e) => (STOCK_SCREEN_PROVIDER_IDS as readonly string[]).includes(e.id)).map(
      (e) => ({ value: e.id, label: e.shortName }),
    ),
  );
}
const RUN_FORM_DATA: Record<string, unknown> = {
  universe: "NASDAQ100",
  providerId: "yahoo",
  dataMode: "yahoo-only",
  pushToSlack: EQUITY_SCREENER_DELIVERY_DEFAULTS.pushToSlack,
  generatePdf: EQUITY_SCREENER_DELIVERY_DEFAULTS.generatePdf,
};

/** Coded failure verbatim: catalogued code renders coded message +
 * exact detail; uncatalogued names itself; auth detail suppressed. */
export function screenerOutcomeMessage(
  body: unknown,
  fallback: string,
): { code?: string; message: string } {
  const record =
    body !== null && typeof body === "object" ? (body as Record<string, unknown>) : undefined;
  const code =
    typeof record?.code === "string"
      ? record.code
      : typeof record?.error === "string" && /^[A-Z_]+$/.test(record.error)
        ? record.error
        : undefined;
  const suppress = !!code && /(FORBIDDEN|UNAUTHORIZED|AUTH)/.test(code);
  const detail = suppress
    ? undefined
    : typeof record?.error === "string" && record.error.trim()
      ? record.error.trim()
      : typeof record?.message === "string" && record.message.trim()
        ? record.message.trim()
        : undefined;
  if (code && resolveOutcome(code).entry) {
    const entry = resolveOutcome(code).entry!;
    return {
      code,
      message: codedMessage(code, detail && detail !== entry.businessMessage ? detail : undefined),
    };
  }
  if (code) return { code, message: `[${code}] ${detail ?? fallback}` };
  return { message: detail ?? fallback };
}

type ClientResult<T> = { ok: true; value: T } | { ok: false; code?: string; message: string };

/** Generated-client consumption (#8157): run via apiScreenerScreenRun;
 * monetization 402 resubmits paid body through same generated client,
 * no bypass — gate consumes credits/subscription for that user. */
export async function runStockScreenGenerated(
  selection: {
    universe: string;
    providerId: string;
    dataMode: string;
    pushToSlack: boolean;
    generatePdf: boolean;
    checkoutEmail?: string;
  },
  call: typeof apiScreenerScreenRun = apiScreenerScreenRun,
): Promise<ClientResult<Record<string, unknown>>> {
  const payload = {
    universe: selection.universe,
    dataMode: selection.dataMode,
    providerId: selection.dataMode === "yahoo-only" ? "yahoo" : selection.providerId,
    pushToSlack: selection.pushToSlack,
    generatePdf: selection.generatePdf,
  };
  try {
    let out: any = await call({ body: payload as never });
    let body: any = out.data ?? out.error ?? {};
    if (isMonetizationWorkflowError(out.response.status, String(body.error ?? body.code ?? ""))) {
      out = await call({
        body: buildPaidScreenBody(
          { ...payload },
          { monetization: "on", checkoutEmail: selection.checkoutEmail ?? "" },
        ) as never,
      });
      body = out.data ?? out.error ?? {};
    }
    if (!out.response.ok) {
      const failure = screenerOutcomeMessage(
        body,
        `[FAILURE_SCREEN_RUN_HTTP_${out.response.status}] Screening request failed with HTTP ${out.response.status}.`,
      );
      return {
        ok: false,
        code: failure.code ?? `FAILURE_SCREEN_RUN_HTTP_${out.response.status}`,
        message: failure.message,
      };
    }
    if (isPaymentStarted(body)) return { ok: true, value: { ...body, async: true } };
    return { ok: true, value: body };
  } catch (cause) {
    const detail = cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause);
    return {
      ok: false,
      code: "FAILURE_SCREEN_RUN_NETWORK",
      message: `[FAILURE_SCREEN_RUN_NETWORK] Screening request did not complete — ${detail}`,
    };
  }
}

export async function listStockScreenerRunsGenerated(
  call: typeof apiScreenerHistoryList = apiScreenerHistoryList,
): Promise<ClientResult<Array<Record<string, unknown>>>> {
  try {
    const out: any = await call();
    const body: any = out.data ?? out.error ?? {};
    if (!out.response.ok) {
      const failure = screenerOutcomeMessage(
        body,
        `[FAILURE_SCREEN_RUNS_HTTP_${out.response.status}] Run history request failed with HTTP ${out.response.status}.`,
      );
      return {
        ok: false,
        code: failure.code ?? `FAILURE_SCREEN_RUNS_HTTP_${out.response.status}`,
        message: failure.message,
      };
    }
    const list =
      body.ok === true && Array.isArray(body.result)
        ? body.result
        : Array.isArray(body)
          ? body
          : [];
    return { ok: true, value: list };
  } catch (cause) {
    const detail = cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause);
    return {
      ok: false,
      code: "FAILURE_SCREEN_RUNS_NETWORK",
      message: `[FAILURE_SCREEN_RUNS_NETWORK] Run history request did not complete — ${detail}`,
    };
  }
}

/** Full evaluated result, lossless: every symbol with ranking/scoring, signal, indicators, factor grades, technicals preserved for the one ScreenerResultsView. Matched flagged candidate. Counts from same object. */
export function normalizeFullScreenerResult(d: any): ScreenerResultData {
  const src = d?.result && typeof d.result === "object" ? { ...d.result, ...d } : (d ?? {});
  const opportunities = Array.isArray(src.opportunities) ? src.opportunities : [];
  const matched = new Set(opportunities.map((x: any) => String(x?.symbol ?? "")));
  const rawAll = src.allStocks ?? src.stocks ?? src.results ?? opportunities;
  const allStocks = (Array.isArray(rawAll) ? rawAll : []).map((x: any) => ({
    ...x,
    candidate: matched.has(String(x?.symbol ?? "")),
    matched: matched.has(String(x?.symbol ?? "")),
  }));
  return {
    ...src,
    timestamp: String(src.timestamp ?? src.runId ?? new Date(0).toISOString()),
    trigger: src.trigger === "scheduled" ? "scheduled" : "manual",
    sector: String(src.sector ?? src.universe ?? ""),
    success: src.success !== false && !src.error,
    totalScanned: Number(src.totalScanned) || allStocks.length,
    matchedCount: Number(src.matchedCount ?? opportunities.length) || opportunities.length,
    opportunities,
    allStocks,
  } as ScreenerResultData;
}
export function recentRunRows(list: Array<any>): Array<Record<string, unknown>> {
  return list.slice(0, 100).map((x: any) => {
    const full = normalizeFullScreenerResult(x);
    return {
      run: String(x.runId ?? x.id ?? x.timestamp ?? ""),
      universe: String(x.universe ?? x.label ?? full.sector ?? ""),
      status: String(
        x.status ?? (x.error ? "failed" : x.success === false ? "failed" : "completed"),
      ),
      scanned: full.totalScanned,
      matched: full.matchedCount,
    };
  });
}

export function StockScreenerV2FluentSurface() {
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [status, setStatus] = useState("Ready");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [fullResult, setFullResult] = useState<ScreenerResultData | null>(null);
  const [history, setHistory] = useState<Array<any>>([]);
  const [elapsed, setElapsed] = useState(0);
  // Monetization (#2373): checkout contact + payment state. Email is
  // demanded only when the gate says payment is needed; credits /
  // subscription are added on the checkout surface, then Run
  // consumes that entitlement through the paid workflow. No bypass.
  const [checkoutEmail, setCheckoutEmail] = useState("");
  const [needsCheckout, setNeedsCheckout] = useState(false);
  const [page, setPage] = useState(0);
  const [openApiDocument, setOpenApiDocument] = useState<unknown>(null);
  const [openApiError, setOpenApiError] = useState<string | null>(null);
  const [presetRows, setPresetRows] = useState<Array<Record<string, unknown>>>([]);
  const [view, setView] = useState(() =>
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("view") === "runs"
      ? "runs"
      : "screener",
  );
  const run = async (fd: Record<string, unknown>) => {
    if (running) return;
    const dataMode = String(fd.dataMode) === "yahoo-only" ? "yahoo-only" : "broker-yahoo";
    setRunning(true);
    setRunError(null);
    setFullResult(null);
    setElapsed(0);
    setStatus(
      `Running ${String(fd.universe)} — ${dataMode === "yahoo-only" ? "Yahoo only (no broker)" : "Broker + Yahoo"}…`,
    );
    const t0 = Date.now();
    const tick = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    try {
      const out = await runStockScreenGenerated({
        universe: String(fd.universe),
        providerId: String(fd.providerId ?? "yahoo"),
        dataMode,
        pushToSlack:
          typeof fd.pushToSlack === "boolean"
            ? fd.pushToSlack
            : EQUITY_SCREENER_DELIVERY_DEFAULTS.pushToSlack,
        generatePdf:
          typeof fd.generatePdf === "boolean"
            ? fd.generatePdf
            : EQUITY_SCREENER_DELIVERY_DEFAULTS.generatePdf,
        checkoutEmail,
      });
      if (!out.ok) {
        if (out.code === "checkout_email_required" || /checkout/i.test(out.message))
          setNeedsCheckout(true);
        setRunError(out.message);
        setStatus("Run failed");
        return;
      }
      if (out.value.status === "payment_started") {
        setNeedsCheckout(false);
        setStatus(
          `Payment workflow started — run request ${String(out.value.runRequestId)}. It consumes your credits/subscription coverage; results appear in Recent runs.`,
        );
        const poll = setInterval(load, 5000);
        setTimeout(() => clearInterval(poll), 120000);
        load();
        return;
      }
      const full = normalizeFullScreenerResult(out.value);
      setFullResult(full);
      setStatus(
        `Completed ${String(fd.universe)}: ${full.totalScanned} scanned · ${full.matchedCount} matched`,
      );
      load();
    } finally {
      clearInterval(tick);
      setRunning(false);
    }
  };
  const load = () => {
    setLoading(true);
    setError(null);
    listStockScreenerRunsGenerated()
      .then((out) => {
        if (!out.ok) {
          setError(out.message);
          return;
        }
        setHistory(out.value);
        setRows(recentRunRows(out.value));
        if (out.value.length)
          setFullResult((prev) => prev ?? normalizeFullScreenerResult(out.value[0]));
      })
      .finally(() => setLoading(false));
  };
  useEffect(load, []);
  // Generated equity surface derives from the published operation
  // schemas; until the document loads (or if it is unavailable) the
  // run sections render the fallback form below, never invented fields.
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      if (live)
        setOpenApiError(
          "[FAILURE_OPENAPI_TIMEOUT] Generated form schema request timed out after 10s.",
        );
    }, 10000);
    fetch("/api/v2/openapi.json")
      .then(async (r) => {
        clearTimeout(timer);
        if (!live) return;
        if (r.ok) setOpenApiDocument(await r.json().catch(() => null));
        else
          setOpenApiError(
            `[FAILURE_OPENAPI_HTTP_${r.status}] Generated form schema request failed with HTTP ${r.status}.`,
          );
      })
      .catch((cause) => {
        clearTimeout(timer);
        if (live)
          setOpenApiError(
            `[FAILURE_OPENAPI_NETWORK] Generated form schema request did not complete — ${cause instanceof Error ? cause.message : String(cause)}`,
          );
      });
    apiScreenerPresetsList()
      .then((out: any) => {
        const body = out.data ?? {};
        const list = Array.isArray(body?.result)
          ? body.result
          : Array.isArray(body?.presets)
            ? body.presets
            : Array.isArray(body)
              ? body
              : [];
        if (live) setPresetRows(list);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return (
    <SupraExpThemeProvider theme="light">
      <main
        data-page-root="stock-screener-v2"
        data-surface="stock-screener-v2"
        data-fluent-surface="true"
        style={{
          padding: tokens.spacingVerticalXXL,
          background: tokens.colorNeutralBackground1,
          color: tokens.colorNeutralForeground1,
          minHeight: "100%",
        }}
      >
        <Text as="h1" size={600} weight="semibold" block>
          Stock Screener v2
        </Text>
        <Text block>Generated Fluent screener — canonical SupraReg pickers.</Text>
        <TabList
          aria-label="Stock Screener v2"
          selectedValue={view}
          onTabSelect={(_, d) => {
            const v = String(d.value);
            setView(v);
            const url = new URL(window.location.href);
            url.searchParams.set("view", v);
            window.history.pushState(null, "", url);
          }}
          style={{ marginTop: tokens.spacingVerticalM }}
        >
          <Tab value="screener">Screener</Tab>
          <Tab value="runs">Recent runs</Tab>
        </TabList>
        <div
          role="toolbar"
          aria-label="Screener actions"
          style={{
            display: "flex",
            gap: tokens.spacingHorizontalS,
            marginTop: tokens.spacingVerticalM,
          }}
        >
          <Badge appearance="tint" color={running ? "warning" : runError ? "danger" : "success"}>
            {running ? "Running" : runError ? "Failed" : "Ready"}
          </Badge>
          <Button appearance="secondary" onClick={load} disabled={loading}>
            Refresh runs
          </Button>
        </div>
        {view === "screener" && (
          <EquityGeneratedSurface
            openApiDocument={openApiDocument}
            running={running}
            onRun={run}
            formData={RUN_FORM_DATA}
            rowsBySection={{
              stocks: (fullResult?.allStocks ?? []) as unknown as Array<Record<string, unknown>>,
              "new-screen": (fullResult?.allStocks ?? []) as unknown as Array<
                Record<string, unknown>
              >,
              research: rows,
              presets: presetRows,
              "opportunity-hunt": (fullResult?.opportunities ?? []) as unknown as Array<
                Record<string, unknown>
              >,
              patterns: [],
            }}
            unpublishedFallback={
              deriveRunSchema(openApiDocument) ? (
                <GeneratedFormSection
                  sectionId="fluent-run"
                  schema={deriveRunSchema(openApiDocument) as any}
                  formData={RUN_FORM_DATA}
                  submitLabel="Run screen"
                  onSubmit={run}
                  disabled={running}
                />
              ) : openApiError ? (
                <MessageBar intent="error">
                  <MessageBarBody>{openApiError}</MessageBarBody>
                </MessageBar>
              ) : (
                <Spinner label="Loading generated run form…" />
              )
            }
          />
        )}
        {fullResult && <ScreenerResultsView result={fullResult} />}
        {running && (
          <Spinner
            label={`Running screen… ${elapsed}s`}
            style={{ marginTop: tokens.spacingVerticalL }}
          />
        )}
        <MessageBar
          intent={runError ? "error" : "info"}
          style={{ marginTop: tokens.spacingVerticalL }}
        >
          <MessageBarBody>{runError ?? status}</MessageBarBody>
        </MessageBar>
        {needsCheckout && (
          <Card
            style={{
              padding: tokens.spacingVerticalL,
              marginTop: tokens.spacingVerticalL,
            }}
          >
            <Text as="h2" size={400} weight="semibold" block>
              Payment required for this run
            </Text>
            <Text block>
              Add credits or a subscription for your account, then run again — the run consumes that
              entitlement. Or enter a checkout email and run again to pay for this run.
            </Text>
            <Field label="Checkout email" style={{ marginTop: tokens.spacingVerticalM }}>
              <Input
                type="email"
                value={checkoutEmail}
                onChange={(_, d) => setCheckoutEmail(d.value)}
                placeholder="Payment contact email"
              />
            </Field>
            <div
              style={{
                display: "flex",
                gap: tokens.spacingHorizontalS,
                marginTop: tokens.spacingVerticalM,
              }}
            >
              <Button appearance="primary" as="a" href="?tab=checkout&checkoutTab=topup">
                Add credits
              </Button>
              <Button appearance="secondary" as="a" href="?tab=checkout&checkoutTab=subscriptions">
                Subscribe
              </Button>
            </div>
          </Card>
        )}
        {view === "runs" && (
          <Card
            style={{
              padding: tokens.spacingVerticalL,
              marginTop: tokens.spacingVerticalL,
            }}
          >
            <Text as="h2" size={400} weight="semibold" block>
              Recent runs
            </Text>
            {loading ? (
              <Spinner label="Loading runs" />
            ) : error ? (
              <>
                <MessageBar intent="error">
                  <MessageBarBody>{error}</MessageBarBody>
                </MessageBar>
                <Button onClick={load}>Retry</Button>
              </>
            ) : (
              <>
                <div>
                  {history.slice(page * 10, page * 10 + 10).map((h: any, i: number) => (
                    <Button
                      key={String(h.runId ?? h.timestamp ?? i)}
                      appearance="secondary"
                      onClick={() => {
                        setFullResult(normalizeFullScreenerResult(h));
                        setView("screener");
                      }}
                    >
                      Open full result {String(h.universe ?? "")}{" "}
                      {String(h.timestamp ?? h.runId ?? "")}
                    </Button>
                  ))}
                </div>
                <GeneratedTableSection
                  sectionId="fluent-runs"
                  ariaLabel="Recent screener runs"
                  rowSchema={null}
                  rows={rows.slice(page * 10, page * 10 + 10)}
                  emptyText="No screener runs recorded yet."
                />
                <nav
                  aria-label="Recent runs pager"
                  style={{
                    display: "flex",
                    gap: tokens.spacingHorizontalS,
                    marginTop: tokens.spacingVerticalM,
                  }}
                >
                  <Button
                    appearance="secondary"
                    disabled={page === 0}
                    onClick={() => setPage(page - 1)}
                  >
                    Previous
                  </Button>
                  <Text>
                    Page {page + 1} of {Math.max(1, Math.ceil(rows.length / 10))}
                  </Text>
                  <Button
                    appearance="secondary"
                    disabled={(page + 1) * 10 >= rows.length}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </Button>
                </nav>
              </>
            )}
          </Card>
        )}
      </main>
    </SupraExpThemeProvider>
  );
}

/** Stock Screener v2 Fluent page (#7838): own sub-menu entry +
 * sub-tab at ?tab=stock-screener-v2, Fluent page only. Original
 * EquityHub/EquityHub untouched at ?tab=equity-hub. Universe/provider
 * choices are CEO's canonical SupraReg lists/pickers (#7743) bound
 * into the generated form — no local option list. */
import React, { useEffect, useState } from "react";
import { SupraExpThemeProvider, Text, Card, MessageBar, MessageBarBody, Spinner, Button, Badge, Tab, TabList, Input, Field, tokens } from "../../../seam";
import { GeneratedFormSection, GeneratedTableSection, bindCatalogueEnum } from "../../../generated";
import { EquityGeneratedSurface } from "../../../invhub/equity/generated";
import { UNIVERSES, PROVIDERS, SCREENER_DATA_MODES, STOCK_SCREEN_PROVIDER_IDS } from "@supra/reg/client";
import { STOCK_SCREENER_DELIVERY_DEFAULTS } from "../../../../../config/stockScreenerDelivery";
import { buildStockScreenRunPayload, listStockScreenerRuns, runStockScreen } from "./stockScreenerV2Client";

const RUN_SCHEMA_BASE = {
  type: "object",
  properties: {
    universe: { type: "string", title: "Universe", default: "NASDAQ100" },
    providerId: { type: "string", title: "Provider", default: "yahoo" },
    dataMode: { type: "string", title: "Data mode", oneOf: SCREENER_DATA_MODES.map((m) => ({ const: m.id, title: m.label })), default: "yahoo-only" },
    // Delivery selection (#8018): defaults from externalized config,
    // never hardcoded off; the server resolves envelope > settings >
    // env > policy default and records a coded skip when undeliverable.
    pushToSlack: { type: "boolean", title: "Push to Slack", default: STOCK_SCREENER_DELIVERY_DEFAULTS.pushToSlack },
    generatePdf: { type: "boolean", title: "Generate PDF report", default: STOCK_SCREENER_DELIVERY_DEFAULTS.generatePdf },
  },
  required: ["universe", "providerId", "dataMode"],
};
// Canonical SupraReg pickers (#7743): universe entries map to door
// values (catalogue id upper-cased); provider entries narrow to the
// stock-screen providers. Labels are the catalogue's, never local.
export const RUN_SCHEMA = bindCatalogueEnum(
  bindCatalogueEnum(RUN_SCHEMA_BASE as any, "universe",
    UNIVERSES.map((e) => ({ value: e.id.toUpperCase(), label: e.shortName }))),
  "providerId",
  PROVIDERS.filter((e) => (STOCK_SCREEN_PROVIDER_IDS as readonly string[]).includes(e.id))
    .map((e) => ({ value: e.id, label: e.shortName })),
);

// #8103: form data from the one payload builder — the fields
// the generated form validates are the fields the door receives.
const RUN_FORM_DATA: Record<string, unknown> = { ...buildStockScreenRunPayload({ universe: "NASDAQ100", providerId: "yahoo", dataMode: "yahoo-only", pushToSlack: STOCK_SCREENER_DELIVERY_DEFAULTS.pushToSlack, generatePdf: STOCK_SCREENER_DELIVERY_DEFAULTS.generatePdf }) };

/** History door rows (ScreenerRunResult) -> Recent runs table rows.
 * Field names are the door's: matchedCount (not matched), success/
 * error (not status), runId/timestamp (not id). Scanned derives
 * from the persisted stock rows when totalScanned was recorded 0. */
export function mapRecentRunRows(list: Array<any>): Array<Record<string, unknown>> {
  return list.slice(0, 100).map((x: any) => ({
    run: String(x.runId ?? x.id ?? x.timestamp ?? ""),
    universe: String(x.universe ?? x.label ?? ""),
    status: String(x.status ?? (x.error ? "failed" : x.success === true ? "completed" : x.success === false ? "failed" : "")),
    scanned: x.totalScanned || x.allStocks?.length || x.stocks?.length || x.opportunities?.length || 0,
    matched: x.matchedCount ?? x.matched ?? x.opportunities?.length ?? "",
  }));
}

/** Screen-run response -> result rows + counts. The door answers
 * stocks (alias results) / opportunities at top level. */
export function mapScreenRunResult(d: any): { rows: Array<Record<string, unknown>>; scanned: number; matched: number } {
  const stocks = d?.stocks ?? d?.results ?? d?.allStocks ?? d?.opportunities ?? d?.result?.stocks ?? [];
  return {
    rows: stocks.slice(0, 100).map((x: any) => ({ symbol: x.symbol, company: x.companyName ?? "", signal: x.signal ?? "", score: x.momentumScore ?? "", price: x.lastPrice ?? "", changePct: x.changePercent ?? "" })),
    scanned: d?.totalScanned || stocks.length,
    matched: d?.matchedCount ?? d?.opportunities?.length ?? stocks.length,
  };
}

export function StockScreenerV2FluentSurface() {
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [status, setStatus] = useState("Ready");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [resultRows, setResultRows] = useState<Array<Record<string, unknown>>>([]);
  const [elapsed, setElapsed] = useState(0);
  // Monetization (#2373): checkout contact + payment state. Email is
  // demanded only when the gate says payment is needed; credits /
  // subscription are added on the checkout surface, then Run
  // consumes that entitlement through the paid workflow. No bypass.
  const [checkoutEmail, setCheckoutEmail] = useState("");
  const [needsCheckout, setNeedsCheckout] = useState(false);
  const [page, setPage] = useState(0);
  const [openApiDocument, setOpenApiDocument] = useState<unknown>(null);
  const [view, setView] = useState(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("view") === "runs" ? "runs" : "screener");
  const run = async (fd: Record<string, unknown>) => {
    if (running) return;
    const dataMode = String(fd.dataMode) === "yahoo-only" ? "yahoo-only" : "broker-yahoo";
    setRunning(true); setRunError(null); setResultRows([]); setElapsed(0);
    setStatus(`Running ${String(fd.universe)} — ${dataMode === "yahoo-only" ? "Yahoo only (no broker)" : "Broker + Yahoo"}…`);
    const t0 = Date.now(); const tick = setInterval(() => setElapsed(Math.round((Date.now()-t0)/1000)), 1000);
    try {
      const out = await runStockScreen({
        universe: String(fd.universe),
        providerId: String(fd.providerId ?? "yahoo"),
        dataMode,
        pushToSlack: typeof fd.pushToSlack === "boolean" ? fd.pushToSlack : STOCK_SCREENER_DELIVERY_DEFAULTS.pushToSlack,
        generatePdf: typeof fd.generatePdf === "boolean" ? fd.generatePdf : STOCK_SCREENER_DELIVERY_DEFAULTS.generatePdf,
        checkoutEmail,
      });
      if (!out.ok) {
        if (out.code === "checkout_email_required" || /checkout/i.test(out.message)) setNeedsCheckout(true);
        setRunError(out.message); setStatus("Run failed"); return;
      }
      if (out.value.status === "payment_started") {
        setNeedsCheckout(false);
        setStatus(`Payment workflow started — run request ${String(out.value.runRequestId)}. It consumes your credits/subscription coverage; results appear in Recent runs.`);
        const poll = setInterval(load, 5000);
        setTimeout(() => clearInterval(poll), 120000);
        load(); return;
      }
      const mapped = mapScreenRunResult(out.value);
      setResultRows(mapped.rows);
      setStatus(`Completed ${String(fd.universe)}: ${mapped.scanned} scanned · ${mapped.matched} matched`);
      load();
    } finally { clearInterval(tick); setRunning(false); }
  };
  const load = () => {
    setLoading(true); setError(null);
    listStockScreenerRuns().then((out) => {
      if (!out.ok) { setError(out.message); return; }
      setRows(mapRecentRunRows(out.value));
    }).finally(() => setLoading(false));
  };
  useEffect(load, []);
  // Generated equity surface derives from the published operation
  // schemas; until the document loads (or if it is unavailable) the
  // run sections render the fallback form below, never invented fields.
  useEffect(() => {
    let live = true;
    fetch("/api/v2/openapi.json").then(async r => { if (live && r.ok) setOpenApiDocument(await r.json().catch(() => null)); }).catch(() => {});
    return () => { live = false; };
  }, []);
  return (
    <SupraExpThemeProvider theme="light">
      <main data-page-root="stock-screener-v2" data-surface="stock-screener-v2" data-fluent-surface="true" style={{ padding: tokens.spacingVerticalXXL, background: tokens.colorNeutralBackground1, color: tokens.colorNeutralForeground1, minHeight: "100%" }}>
        <Text as="h1" size={600} weight="semibold" block>Stock Screener v2</Text>
        <Text block>Generated Fluent screener — canonical SupraReg pickers.</Text>
        <TabList aria-label="Stock Screener v2" selectedValue={view} onTabSelect={(_, d) => setView(String(d.value))} style={{ marginTop: tokens.spacingVerticalM }}>
          <Tab value="screener">Screener</Tab>
          <Tab value="runs">Recent runs</Tab>
        </TabList>
        <div role="toolbar" aria-label="Screener actions" style={{ display: "flex", gap: tokens.spacingHorizontalS, marginTop: tokens.spacingVerticalM }}>
          <Badge appearance="tint" color={running ? "warning" : runError ? "danger" : "success"}>{running ? "Running" : runError ? "Failed" : "Ready"}</Badge>
          <Button appearance="secondary" onClick={load} disabled={loading}>Refresh runs</Button>
        </div>
        {view === "screener" && <EquityGeneratedSurface openApiDocument={openApiDocument} running={running} onRun={run}
          formData={RUN_FORM_DATA}
          rowsBySection={{ stocks: resultRows, "new-screen": resultRows, research: rows }}
          unpublishedFallback={<GeneratedFormSection sectionId="fluent-run" schema={RUN_SCHEMA as any} formData={RUN_FORM_DATA} submitLabel="Run screen"
            onSubmit={run} disabled={running} />} />}
        {running && <Spinner label={`Running screen… ${elapsed}s`} style={{ marginTop: tokens.spacingVerticalL }} />}
        <MessageBar intent={runError ? "error" : "info"} style={{ marginTop: tokens.spacingVerticalL }}><MessageBarBody>{runError ?? status}</MessageBarBody></MessageBar>
        {needsCheckout && <Card style={{ padding: tokens.spacingVerticalL, marginTop: tokens.spacingVerticalL }}>
          <Text as="h2" size={400} weight="semibold" block>Payment required for this run</Text>
          <Text block>Add credits or a subscription for your account, then run again — the run consumes that entitlement. Or enter a checkout email and run again to pay for this run.</Text>
          <Field label="Checkout email" style={{ marginTop: tokens.spacingVerticalM }}>
            <Input type="email" value={checkoutEmail} onChange={(_, d) => setCheckoutEmail(d.value)} placeholder="Payment contact email" />
          </Field>
          <div style={{ display: "flex", gap: tokens.spacingHorizontalS, marginTop: tokens.spacingVerticalM }}>
            <Button appearance="primary" as="a" href="?tab=checkout&checkoutTab=topup">Add credits</Button>
            <Button appearance="secondary" as="a" href="?tab=checkout&checkoutTab=subscriptions">Subscribe</Button>
          </div>
        </Card>}
        {view === "runs" && <Card style={{ padding: tokens.spacingVerticalL, marginTop: tokens.spacingVerticalL }}>
          <Text as="h2" size={400} weight="semibold" block>Recent runs</Text>
          {loading ? <Spinner label="Loading runs" /> : error ? <><MessageBar intent="error"><MessageBarBody>{error}</MessageBarBody></MessageBar><Button onClick={load}>Retry</Button></> :
          <><GeneratedTableSection sectionId="fluent-runs" ariaLabel="Recent screener runs" rowSchema={null} rows={rows.slice(page * 10, page * 10 + 10)} emptyText="No screener runs recorded yet." />
          <nav aria-label="Recent runs pager" style={{ display: "flex", gap: tokens.spacingHorizontalS, marginTop: tokens.spacingVerticalM }}>
            <Button appearance="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
            <Text>Page {page + 1} of {Math.max(1, Math.ceil(rows.length / 10))}</Text>
            <Button appearance="secondary" disabled={(page + 1) * 10 >= rows.length} onClick={() => setPage(page + 1)}>Next</Button>
          </nav></>}
        </Card>}
      </main>
    </SupraExpThemeProvider>
  );
}

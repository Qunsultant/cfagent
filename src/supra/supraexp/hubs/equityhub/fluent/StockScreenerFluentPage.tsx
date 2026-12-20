/** Stock Screener v2 Fluent page (#7838): own sub-menu entry +
 * sub-tab at ?tab=stock-screener-v2, Fluent page only. Original
 * EquityHub/StockHub untouched at ?tab=stock-hub. Universe/provider
 * choices are CEO's canonical SupraReg lists/pickers (#7743) bound
 * into the generated form — no local option list. */
import React, { useEffect, useState } from "react";
import { SupraExpThemeProvider, Text, Card, MessageBar, MessageBarBody, Spinner, Button, Badge, Tab, TabList, tokens } from "../../../seam";
import { GeneratedFormSection, GeneratedTableSection, bindCatalogueEnum } from "../../../generated";
import { EquityGeneratedSurface } from "../../../invhub/equity/generated";
import { UNIVERSES, PROVIDERS } from "@supra/reg/client";
import { STOCK_SCREEN_PROVIDERS } from "../../../../../shared/stockScreenProviders";
import { codedMessage, resolveOutcome } from "../../../../../outcomes/outcomeAspects";

/** Cataloged outcome only (#2573): server code resolving in the outcome
 * catalog renders its coded message; anything else is a fixed string —
 * raw server error text never reaches the surface. */
function outcomeMessage(body: any, fallback: string): string {
  const code = typeof body?.code === "string" ? body.code : undefined;
  return code && resolveOutcome(code).entry ? codedMessage(code) : fallback;
}

const RUN_SCHEMA_BASE = {
  type: "object",
  properties: {
    universe: { type: "string", title: "Universe", default: "NASDAQ100" },
    providerId: { type: "string", title: "Provider", default: "yahoo" },
    dataMode: { type: "string", title: "Data mode", oneOf: [{ const: "broker-yahoo", title: "Broker + Yahoo" }, { const: "yahoo-only", title: "Yahoo only (no broker)" }], default: "yahoo-only" },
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
  PROVIDERS.filter((e) => (STOCK_SCREEN_PROVIDERS as readonly string[]).includes(e.id))
    .map((e) => ({ value: e.id, label: e.shortName })),
);

const RUN_FORM_DATA = { universe: "NASDAQ100", providerId: "yahoo", dataMode: "yahoo-only" };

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
  const [page, setPage] = useState(0);
  const [openApiDocument, setOpenApiDocument] = useState<unknown>(null);
  const [view, setView] = useState(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("view") === "runs" ? "runs" : "screener");
  const run = async (fd: Record<string, unknown>) => {
    if (running) return;
    const dataMode = String(fd.dataMode) === "yahoo-only" ? "yahoo-only" : "broker-yahoo";
    const variantId = dataMode === "yahoo-only" ? "yahoo-finance" : "selected-broker";
    const { getScreeningProviders } = await import("../../../../../client/screeningAdapters");
    const endpoint = getScreeningProviders("stocks").find(x => x.id === variantId)?.endpointByAssetClass.stocks;
    if (!endpoint) { setRunError("No screening provider endpoint is configured for this mode."); return; }
    setRunning(true); setRunError(null); setResultRows([]); setElapsed(0);
    setStatus(`Running ${String(fd.universe)} — ${dataMode === "yahoo-only" ? "Yahoo only (no broker)" : "Broker + Yahoo"}…`);
    const t0 = Date.now(); const tick = setInterval(() => setElapsed(Math.round((Date.now()-t0)/1000)), 1000);
    try {
      const r = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ universe: String(fd.universe), dataMode, providerId: dataMode === "yahoo-only" ? "yahoo" : String(fd.providerId ?? "yahoo"), pushToSlack: false, generatePdf: false }) });
      const d: any = await r.json().catch(() => ({}));
      if (!r.ok) { setRunError(outcomeMessage(d, "Screening request failed. Try again later.")); setStatus("Run failed"); return; }
      const mapped = mapScreenRunResult(d);
      setResultRows(mapped.rows);
      setStatus(`Completed ${String(fd.universe)}: ${mapped.scanned} scanned · ${mapped.matched} matched`);
      load();
    } catch { setRunError("Screening request failed. Try again later."); setStatus("Run failed"); }
    finally { clearInterval(tick); setRunning(false); }
  };
  const load = () => {
    setLoading(true); setError(null);
    fetch("/api/v2/screener/runs").then(async r => {
      const d: any = await r.json().catch(() => ({}));
      if (!r.ok) { setError(outcomeMessage(d, "Run history could not be loaded. Try again later.")); return; }
      const list = d?.ok === true && Array.isArray(d.result) ? d.result : [];
      setRows(mapRecentRunRows(list));
    }).catch(() => setError("Run history could not be loaded. Try again later."))
      .finally(() => setLoading(false));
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

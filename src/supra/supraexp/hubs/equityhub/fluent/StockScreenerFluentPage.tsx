/** Additive Fluent screener surface (#7838): existing ?tab=stock-screener-v2 (owner: no second URL). Original untouched.
 * Visible Fluent: SupraExpThemeProvider (FluentProvider+theme via
 * seam) + generated form/table sections from schema. */
import React, { useEffect, useState } from "react";
import { SupraExpThemeProvider, Text, Card, MessageBar, MessageBarBody, Spinner, Button, Badge, tokens } from "../../../seam";
import { GeneratedFormSection, GeneratedTableSection } from "../../../generated";
import { codedMessage, resolveOutcome } from "../../../../../outcomes/outcomeAspects";

/** Cataloged outcome only (#2573): server code resolving in the outcome
 * catalog renders its coded message; anything else is a fixed string —
 * raw server error text never reaches the surface. */
function outcomeMessage(body: any, fallback: string): string {
  const code = typeof body?.code === "string" ? body.code : undefined;
  return code && resolveOutcome(code).entry ? codedMessage(code) : fallback;
}

const RUN_SCHEMA = {
  type: "object",
  properties: {
    universe: { type: "string", title: "Universe", enum: ["NASDAQ100", "SP500", "DOW30"], default: "NASDAQ100" },
    dataMode: { type: "string", title: "Yahoo data mode", enum: ["broker-yahoo", "yahoo-only"], default: "yahoo-only" },
  },
  required: ["universe", "dataMode"],
} as const;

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
        body: JSON.stringify({ universe: String(fd.universe), dataMode, ...(dataMode === "yahoo-only" ? { providerId: "yahoo" } : {}), pushToSlack: false, generatePdf: false }) });
      const d: any = await r.json().catch(() => ({}));
      if (!r.ok) { setRunError(outcomeMessage(d, "Screening request failed. Try again later.")); setStatus("Run failed"); return; }
      const stocks = d.stocks ?? d.opportunities ?? d.result?.stocks ?? [];
      setResultRows(stocks.slice(0, 100).map((x: any) => ({ symbol: x.symbol, company: x.companyName ?? "", signal: x.signal ?? "", score: x.momentumScore ?? "", price: x.lastPrice ?? "", changePct: x.changePercent ?? "" })));
      setStatus(`Completed ${String(fd.universe)}: ${d.totalScanned ?? stocks.length} scanned · ${d.matchedCount ?? stocks.length} matched`);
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
      setRows(list.slice(0, 100).map((x: any) => ({ run: String(x.id ?? x.runId ?? ""), universe: String(x.universe ?? x.label ?? ""), status: String(x.status ?? ""), scanned: x.totalScanned ?? x.scanned ?? "", matched: x.matched ?? "" })));
    }).catch(() => setError("Run history could not be loaded. Try again later."))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);
  return (
    <SupraExpThemeProvider theme="light">
      <main data-page-root="stock-screener-v2" data-surface="stock-screener-v2" data-fluent-surface="true" style={{ padding: tokens.spacingVerticalXXL, background: tokens.colorNeutralBackground1, color: tokens.colorNeutralForeground1, minHeight: "100%" }}>
        <Text as="h1" size={600} weight="semibold" block>Stock Screener — Fluent</Text>
        <Text block>Generated Fluent surface for Stock Screener v2.</Text>
        <div role="toolbar" aria-label="Screener actions" style={{ display: "flex", gap: tokens.spacingHorizontalS, marginTop: tokens.spacingVerticalM }}>
          <Badge appearance="tint" color={running ? "warning" : runError ? "danger" : "success"}>{running ? "Running" : runError ? "Failed" : "Ready"}</Badge>
          <Button appearance="secondary" onClick={load} disabled={loading}>Refresh runs</Button>
        </div>
        <Card style={{ padding: tokens.spacingVerticalL, marginTop: tokens.spacingVerticalL }}>
          <GeneratedFormSection sectionId="fluent-run" schema={RUN_SCHEMA as any} formData={{ universe: "NASDAQ100", dataMode: "yahoo-only" }} submitLabel="Run screen"
            onSubmit={run} disabled={running} />
        </Card>
        {running && <Spinner label={`Running screen… ${elapsed}s`} style={{ marginTop: tokens.spacingVerticalL }} />}
        <MessageBar intent={runError ? "error" : "info"} style={{ marginTop: tokens.spacingVerticalL }}><MessageBarBody>{runError ?? status}</MessageBarBody></MessageBar>
        {resultRows.length > 0 && <Card style={{ padding: tokens.spacingVerticalL, marginTop: tokens.spacingVerticalL }}><Text as="h2" size={400} weight="semibold" block>Results</Text>
          <GeneratedTableSection sectionId="fluent-results" ariaLabel="Screener results" rowSchema={null} rows={resultRows} emptyText="No matches." /></Card>}
        <Card style={{ padding: tokens.spacingVerticalL, marginTop: tokens.spacingVerticalL }}>
          <Text as="h2" size={400} weight="semibold" block>Recent runs</Text>
          {loading ? <Spinner label="Loading runs" /> : error ? <><MessageBar intent="error"><MessageBarBody>{error}</MessageBarBody></MessageBar><Button onClick={load}>Retry</Button></> :
          <><GeneratedTableSection sectionId="fluent-runs" ariaLabel="Recent screener runs" rowSchema={null} rows={rows.slice(page * 10, page * 10 + 10)} emptyText="No screener runs recorded yet." />
          <nav aria-label="Recent runs pager" style={{ display: "flex", gap: tokens.spacingHorizontalS, marginTop: tokens.spacingVerticalM }}>
            <Button appearance="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
            <Text>Page {page + 1} of {Math.max(1, Math.ceil(rows.length / 10))}</Text>
            <Button appearance="secondary" disabled={(page + 1) * 10 >= rows.length} onClick={() => setPage(page + 1)}>Next</Button>
          </nav></>}
        </Card>
      </main>
    </SupraExpThemeProvider>
  );
}

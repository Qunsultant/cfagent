/**
 * Issue #8018 — the one client seam for Stock Screener v2.
 *
 * No generated/typed client exists yet (generation is CLO #8005,
 * consumed when it lands — this seam is its replacement point,
 * not a parallel client). Until then every v2 page call goes
 * through here: endpoint resolution from the one screening
 * provider registry derivation (screeningAdapters), the run body
 * carrying the UX/config delivery selection (never hardcoded
 * off), and coded failures surfaced by name through the one
 * outcome catalog — raw server error text never reaches the
 * surface (#2573), and an uncatalogued code still names itself
 * instead of collapsing into a generic failure.
 */
import { codedMessage, resolveOutcome } from "../../../../../outcomes/outcomeAspects";

export interface StockScreenerRunSelection {
  universe: string;
  providerId: string;
  dataMode: "broker-yahoo" | "yahoo-only";
  pushToSlack: boolean;
  generatePdf: boolean;
}

/**
 * #8103 — the exact wire body of a v2 run, built in ONE place.
 * The page form data and the POST body both come from
 * buildStockScreenRunPayload, so the fields the generated form
 * validates are the fields the strict door schema receives —
 * no hand-built copy on either side to drift. Pinned against
 * StockScreenRequestSchema + the strict parser + dispatch in
 * tests/stock_screener_v2_run_form_8103.test.ts. Hand-built
 * residue, honestly: this builder is still hand-typed until
 * the generated typed client (CLO #8005) replaces this seam;
 * the pin fails in CI if a field here is not declared there.
 */
export interface StockScreenRunPayload {
  universe: string;
  dataMode: StockScreenerRunSelection["dataMode"];
  providerId: string;
  pushToSlack: boolean;
  generatePdf: boolean;
}

export function buildStockScreenRunPayload(
  selection: StockScreenerRunSelection,
): StockScreenRunPayload {
  return {
    universe: selection.universe,
    dataMode: selection.dataMode,
    providerId: selection.dataMode === "yahoo-only" ? "yahoo" : selection.providerId,
    pushToSlack: selection.pushToSlack,
    generatePdf: selection.generatePdf,
  };
}

export type StockScreenerClientResult<T> =
  | { ok: true; value: T }
  | { ok: false; code?: string; message: string };

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/** Catalogued outcome renders its coded message; any other code names itself. */
export function screenerOutcomeMessage(body: unknown, fallback: string): { code?: string; message: string } {
  const code =
    body !== null && typeof body === "object" && typeof (body as Record<string, unknown>).code === "string"
      ? ((body as Record<string, unknown>).code as string)
      : undefined;
  if (code && resolveOutcome(code).entry) return { code, message: codedMessage(code) };
  if (code) return { code, message: `[${code}] ${fallback}` };
  return { message: fallback };
}

async function readBody(res: Response): Promise<Record<string, unknown>> {
  return (await res.json().catch(() => ({}))) as Record<string, unknown>;
}

export async function runStockScreen(
  selection: StockScreenerRunSelection,
  fetchFn: FetchFn = fetch,
): Promise<StockScreenerClientResult<Record<string, unknown>>> {
  const variantId = selection.dataMode === "yahoo-only" ? "yahoo-finance" : "selected-broker";
  const { getScreeningProviders } = await import("../../../../../client/screeningAdapters");
  const endpoint = getScreeningProviders("stocks").find((x) => x.id === variantId)?.endpointByAssetClass.stocks;
  if (!endpoint) {
    return { ok: false, message: "No screening provider endpoint is configured for this mode." };
  }
  let res: Response;
  try {
    res = await fetchFn(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildStockScreenRunPayload(selection)),
    });
  } catch {
    return { ok: false, message: "Screening request failed. Try again later." };
  }
  const body = await readBody(res);
  if (!res.ok) return { ok: false, ...screenerOutcomeMessage(body, "Screening request failed. Try again later.") };
  return { ok: true, value: body };
}

export async function listStockScreenerRuns(
  fetchFn: FetchFn = fetch,
): Promise<StockScreenerClientResult<Array<Record<string, unknown>>>> {
  let res: Response;
  try {
    res = await fetchFn("/api/v2/screener/runs");
  } catch {
    return { ok: false, message: "Run history could not be loaded. Try again later." };
  }
  const body = await readBody(res);
  if (!res.ok) return { ok: false, ...screenerOutcomeMessage(body, "Run history could not be loaded. Try again later.") };
  const list = body.ok === true && Array.isArray(body.result) ? (body.result as Array<Record<string, unknown>>) : [];
  return { ok: true, value: list };
}

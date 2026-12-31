// @deprecated superseded-by: src/client/v2/operationClient.generated.ts (generated client consumed #8157, zero live callers)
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
  /** Checkout contact for the paid async path only (#2373 gate-before-email:
   * demanded only when the gate says payment is actually needed). */
  checkoutEmail?: string;
}

/**
 * #8103 — the exact wire body of a v2 run, built in ONE place.
 * The page form data and the POST body both come from
 * buildStockScreenRunPayload, so the fields the generated form
 * validates are the fields the strict gateway schema receives —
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
  { ok: true; value: T } | { ok: false; code?: string; message: string };

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/** Catalogued outcome renders its coded message plus the gateway's exact
 * detail (`error`/`message` on the wire body — e.g. the run result's
 * failure cause); discarding it collapsed every run failure into the
 * generic catalog line. Any other code names itself with its detail. */
export function screenerOutcomeMessage(
  body: unknown,
  fallback: string,
): { code?: string; message: string } {
  const record =
    body !== null && typeof body === "object" ? (body as Record<string, unknown>) : undefined;
  const code = typeof record?.code === "string" ? record.code : undefined;
  // Auth/audience refusals never echo raw gateway detail (pinned
  // #8018); run/operational failures surface their exact cause.
  const suppressDetail = !!code && /(FORBIDDEN|UNAUTHORIZED|AUTH)/.test(code);
  const detail = suppressDetail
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

interface ScreenerResponseBody {
  body: Record<string, unknown>;
  /** Exact detail when the wire body carried no coded JSON envelope
   * (below-Worker 503: plain text / HTML / empty while Docker or
   * Miniflare restarts). Discarding it collapsed the failure into
   * "no coded detail" and destroyed the only evidence. */
  rawDetail?: string;
}

const RAW_DETAIL_LIMIT = 240;

async function readBody(res: Response): Promise<ScreenerResponseBody> {
  const text = await res.text().catch(() => "");
  if (text.trim()) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        return { body: parsed as Record<string, unknown> };
      }
      return { body: {}, rawDetail: String(parsed).slice(0, RAW_DETAIL_LIMIT) };
    } catch {
      const excerpt = text.replace(/\s+/g, " ").trim().slice(0, RAW_DETAIL_LIMIT);
      return { body: {}, rawDetail: excerpt };
    }
  }
  const contentType = res.headers.get("content-type") ?? "no content-type";
  return { body: {}, rawDetail: `empty response body (content-type: ${contentType})` };
}

/** Exact coded failure, never generic: network throw names endpoint + cause. */
export function networkFailure(
  endpoint: string,
  cause: unknown,
): { ok: false; code: string; message: string } {
  const detail = cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause);
  return {
    ok: false,
    code: "FAILURE_SCREEN_RUN_NETWORK",
    message: `[FAILURE_SCREEN_RUN_NETWORK] Screening request to ${endpoint} did not complete — ${detail}`,
  };
}

/** Non-OK with no coded envelope still names status, endpoint, and
 * the exact raw detail the server (or the layer below it) sent. */
export function httpFallback(endpoint: string, status: number, rawDetail?: string): string {
  const detail = rawDetail?.trim()
    ? ` Server detail: ${rawDetail.trim()}`
    : " The server sent no detail in the response body.";
  return `[FAILURE_SCREEN_RUN_HTTP_${status}] Screening request to ${endpoint} failed with HTTP ${status}.${detail}`;
}

/** Coded result for a non-OK response: server code when present,
 * otherwise the named HTTP code carrying the raw detail. */
function httpFailure(
  endpoint: string,
  status: number,
  read: ScreenerResponseBody,
  runs = false,
): { code: string; message: string } {
  const outcome = screenerOutcomeMessage(read.body, httpFallback(endpoint, status, read.rawDetail));
  if (outcome.code) return { code: outcome.code, message: outcome.message };
  const code = runs ? `FAILURE_SCREEN_RUNS_HTTP_${status}` : `FAILURE_SCREEN_RUN_HTTP_${status}`;
  return { code, message: outcome.message.replace(`FAILURE_SCREEN_RUN_HTTP_${status}`, code) };
}

export async function runStockScreen(
  selection: StockScreenerRunSelection,
  fetchFn: FetchFn = fetch,
): Promise<StockScreenerClientResult<Record<string, unknown>>> {
  const variantId = selection.dataMode === "yahoo-only" ? "yahoo-finance" : "selected-broker";
  const { getScreeningProviders } = await import("../../../../../client/screeningAdapters");
  const endpoint = getScreeningProviders("stocks").find((x) => x.id === variantId)
    ?.endpointByAssetClass.stocks;
  if (!endpoint) {
    return { ok: false, message: "No screening provider endpoint is configured for this mode." };
  }
  const post = async (payload: Record<string, unknown>) => {
    const res = await fetchFn(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const read = await readBody(res);
    return { res, body: read.body, read };
  };
  let first: Awaited<ReturnType<typeof post>>;
  try {
    first = await post({ ...buildStockScreenRunPayload(selection) });
  } catch (cause) {
    return networkFailure(endpoint, cause);
  }
  // Monetization ON (#2373/#3239): the sync run is refused 402
  // monetization_enabled_workflow_required. No bypass — resubmit
  // through the paid async workflow, where the gate consumes the
  // user's credits/subscription/free coverage first (gate-before-
  // email: checkout email rides only when supplied, demanded only
  // when payment is actually needed). 202 payment_started is a
  // started run request, not rows.
  const { isMonetizationWorkflowError, buildPaidScreenBody, isPaymentStarted } =
    await import("../../../../../client/paidScreenSubmit");
  if (
    isMonetizationWorkflowError(first.res.status, String(first.body.error ?? first.body.code ?? ""))
  ) {
    let retry: Awaited<ReturnType<typeof post>>;
    try {
      retry = await post(
        buildPaidScreenBody(
          { ...buildStockScreenRunPayload(selection) },
          { monetization: "on", checkoutEmail: selection.checkoutEmail ?? "" },
        ),
      );
    } catch (cause) {
      return networkFailure(endpoint, cause);
    }
    if (!retry.res.ok) return { ok: false, ...httpFailure(endpoint, retry.res.status, retry.read) };
    if (isPaymentStarted(retry.body)) return { ok: true, value: { ...retry.body, async: true } };
    return { ok: true, value: retry.body };
  }
  if (!first.res.ok) return { ok: false, ...httpFailure(endpoint, first.res.status, first.read) };
  if (isPaymentStarted(first.body)) return { ok: true, value: { ...first.body, async: true } };
  return { ok: true, value: first.body };
}

export async function listStockScreenerRuns(
  fetchFn: FetchFn = fetch,
): Promise<StockScreenerClientResult<Array<Record<string, unknown>>>> {
  let res: Response;
  try {
    res = await fetchFn("/api/v2/screener/runs");
  } catch (cause) {
    const detail = cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause);
    return {
      ok: false,
      code: "FAILURE_SCREEN_RUNS_NETWORK",
      message: `[FAILURE_SCREEN_RUNS_NETWORK] Run history request to /api/v2/screener/runs did not complete — ${detail}`,
    };
  }
  const read = await readBody(res);
  if (!res.ok)
    return { ok: false, ...httpFailure("/api/v2/screener/runs", res.status, read, true) };
  const body = read.body;
  const list =
    body.ok === true && Array.isArray(body.result)
      ? (body.result as Array<Record<string, unknown>>)
      : [];
  return { ok: true, value: list };
}

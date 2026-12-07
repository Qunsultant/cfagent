/**
 * Issue #5169 — the Observability home: one address, sub-routes.
 *
 * Home: `?tab=observability`. Sub-route scheme, following the
 * app's existing `?tab=` + `?view=` deep-link pattern
 * (`src/client/router.ts` `parseViewFromSearch`):
 * `?tab=observability&view=archive`.
 *
 * - `view=archive` (default, and the only view today): the R2
 *   archive file browser (`OtelArchivePanel`) — the archived
 *   OTLP JSONL objects S1/S2 write, listed by date with signal
 *   and size, each linked to its raw content. Read-only.
 * - `view=config` (S7, #5086): the message catalog + runtime
 *   config port (`OtelConfigPanel`) — every overridable key
 *   with its effective value and winning source, editable by a
 *   platform admin (each change versioned + audited).
 * - `view=slo` (S5, #5425): SLO compliance (`SloPanel`) — the
 *   two #3515 SLOs (uptime, P95 API latency) evaluated against
 *   the tenant's configured thresholds, reported as health
 *   states. `?tenantId=` names the tenant (default "primary");
 *   thresholds are configured per tenant in the tenant admin
 *   panel, never here.
 *
 * This module is pure: URLSearchParams in, values out. No
 * window, no fetch, no Cloudflare — the same hexagonal shape as
 * the S1 primitives (`src/services/consolidatedScheduling.ts`)
 * and the SecurityHub view module it mirrors.
 */

import { getDefaultView } from "./routes";
import { parseRawViewFromSearch, resolveView } from "./viewResolution";

/** The one Observability home tab id. */
export const OBSERVABILITY_TAB = "observability";

/** The consolidated home's views. */
export type ObservabilityView = "archive" | "config" | "slo";

export const OBSERVABILITY_VIEWS: readonly ObservabilityView[] = ["archive", "config", "slo"];

export const OBSERVABILITY_VIEW_LABELS: Record<ObservabilityView, string> = {
  archive: "Archive",
  config: "Config",
  slo: "SLOs",
};

export function isObservabilityView(value: unknown): value is ObservabilityView {
  return typeof value === "string" && (OBSERVABILITY_VIEWS as readonly string[]).includes(value);
}

/**
 * Canonicalize a raw `?view=` value: an unknown or missing view falls
 * back to the route's registry defaultView. Never throws,
 * never returns an invalid view. Renderers must check the
 * parse result's `unknownView` first — a present-but-unknown value
 * resolves here for address resolution only.
 */
export function normalizeObservabilityView(value: unknown): ObservabilityView {
  if (isObservabilityView(value)) return value;
  // #7320 S1: the default comes from the registry (the route's
  // defaultView), not a literal here — the pin test proves the registry
  // carries one for this route.
  return getDefaultView(OBSERVABILITY_TAB) as ObservabilityView;
}

export interface ObservabilityDeepLink {
  view: ObservabilityView;
  /**
   * Present-but-unknown `?view=` value (#7320 S1); the home renders the
   * explicit unknown-view state while set. Null when the address is fine.
   */
  unknownView: string | null;
  /** The tenant the SLO view reads (default "primary"). Archive/config ignore it. */
  tenantId: string;
}

/** Parse the home's deep link out of a query string. */
export function parseObservabilityDeepLink(search: string): ObservabilityDeepLink {
  const tenantId = new URLSearchParams(search).get("tenantId")?.trim();
  return {
    ...resolveView(
      getDefaultView(OBSERVABILITY_TAB) as ObservabilityView,
      isObservabilityView,
      parseRawViewFromSearch(search),
    ),
    tenantId: tenantId ? tenantId : "primary",
  };
}

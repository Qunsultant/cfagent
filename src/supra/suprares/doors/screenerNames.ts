/**
 * Issue #7835 — the one screener operation naming convention
 * (SupraVia reference implementation; supravia-SW-3; naming
 * programme Qunsultant/cfagent#7843).
 *
 * Every stock-screener operation has ONE canonical name, defined
 * once here:
 *
 *   <surface>-<resource...>-<verb>
 *
 * Kebab-case segments joined by "-". The final segment is the
 * verb; every segment before it is the surface + resource. Every
 * door spelling derives mechanically from that one name — no
 * door name is ever hand-carried:
 *
 *   operation id / catalogue id = the name itself
 *     ("screener-screen-run")
 *   MCP tool name = name with "-" replaced by "_"
 *     ("screener_screen_run")
 *   route path = "/api/" + surface/resource segments joined by
 *     "/" ("/api/screener/screen"); a trailing pdf/xlsx/csv
 *     resource segment renders as a format extension
 *     ("screener-report-pdf-download" -> "/api/screener/report.pdf");
 *     a declared path param appends "/{param}"
 *     ("screener-presets-delete" + id -> "/api/screener/presets/{id}")
 *
 * Consumers import the derived constants from here; a pin in
 * tests/screener_reference_7835.test.ts fails the build on a
 * hand-carried door name or a retired spelling in src/.
 */

export const SCREENER_OPERATION_NAMES = [
  "screener-screen-run",
  "screener-screen-read",
  "screener-presets-list",
  "screener-presets-create",
  "screener-presets-delete",
  "screener-report-regenerate-run",
  "screener-report-pdf-download",
  "screener-report-xlsx-download",
  "screener-report-csv-download",
  "screener-latest-read",
  "screener-history-list",
  "screener-tasks-list",
] as const;

export type ScreenerOperationName = (typeof SCREENER_OPERATION_NAMES)[number];

/** Operation id (OpenAPI operationId, catalogue id): the name itself. */
export function screenerOperationId(
  name: ScreenerOperationName,
): ScreenerOperationName {
  return name;
}

/** MCP tool name: "-" becomes "_". */
export function screenerMcpToolName(name: ScreenerOperationName): string {
  return name.replaceAll("-", "_");
}

/** Route path: "/api/" + surface/resource segments (verb dropped). */
export function screenerRoutePath(
  name: ScreenerOperationName,
  pathParam?: string,
): string {
  const resource = name.split("-").slice(0, -1);
  let path = "/api";
  for (const segment of resource) {
    path +=
      segment === "pdf" || segment === "xlsx" || segment === "csv"
        ? `.${segment}`
        : `/${segment}`;
  }
  return `${path}${pathParam ? `/{${pathParam}}` : ""}`;
}

/** The one MCP-exposed screener operation's derived tool name. */
export const SCREENER_SCREEN_RUN_MCP_TOOL = screenerMcpToolName(
  "screener-screen-run",
);

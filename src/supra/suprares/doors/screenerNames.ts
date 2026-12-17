/**
 * Issue #7835 — the one screener operation registry (SupraVia
 * reference implementation; supravia-SW-3; naming programme
 * Qunsultant/cfagent#7843).
 *
 * Owner-approved naming convention (2026-12-16, #7843):
 *
 *   api_<slug>_<operation>  /  mcp_<slug>_<operation>
 *
 * Identical remainder, underscore separator (underscores, not
 * dots — dots break Claude/OpenAI function names at
 * consumption). This file is the one registry SSOT for the
 * screener capability: each operation's remainder name
 * (`<slug>_<operation>`, slug `screener`) is defined once here,
 * and every door spelling derives mechanically from it — no
 * door name is ever hand-carried:
 *
 *   API operation id / catalogue id = "api_" + remainder
 *     ("api_screener_screen_run")
 *   MCP tool name = "mcp_" + remainder
 *     ("mcp_screener_screen_run")
 *   route path = "/api/" + slug/resource segments joined by
 *     "/" ("/api/screener/screen"); a trailing pdf/xlsx/csv
 *     resource segment renders as a format extension
 *     ("screener_report_pdf_download" -> "/api/screener/report.pdf");
 *     a declared path param appends "/{param}"
 *     ("screener_presets_delete" + id -> "/api/screener/presets/{id}")
 *
 * The final remainder segment is the verb; every segment before
 * it is slug + resource. Consumers import the derived constants
 * from here; the parity pin in
 * tests/screener_reference_7835.test.ts fails the build when the
 * api_/mcp_ remainders differ, on a hand-carried door name, or
 * on a retired spelling in src/. No legacy names, no aliases.
 */

export const SCREENER_OPERATION_NAMES = [
  "screener_screen_run",
  "screener_screen_read",
  "screener_presets_list",
  "screener_presets_create",
  "screener_presets_delete",
  "screener_report_regenerate_run",
  "screener_report_pdf_download",
  "screener_report_xlsx_download",
  "screener_report_csv_download",
  "screener_latest_read",
  "screener_history_list",
  "screener_tasks_list",
] as const;

export type ScreenerOperationName = (typeof SCREENER_OPERATION_NAMES)[number];

/** API operation id (OpenAPI operationId, catalogue id): api_<remainder>. */
export function screenerApiOperationId(
  name: ScreenerOperationName,
): `api_${ScreenerOperationName}` {
  return `api_${name}`;
}

/** MCP tool name: mcp_<remainder> — identical remainder to the API door. */
export function screenerMcpToolName(
  name: ScreenerOperationName,
): `mcp_${ScreenerOperationName}` {
  return `mcp_${name}`;
}

/** Route path: "/api/" + slug/resource segments (verb dropped). */
export function screenerRoutePath(
  name: ScreenerOperationName,
  pathParam?: string,
): string {
  const resource = name.split("_").slice(0, -1);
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
  "screener_screen_run",
);

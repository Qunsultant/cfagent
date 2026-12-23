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
 *   route path = generated from the entry's typed resource
 *     declaration (SCREENER_OPERATION_RESOURCES below) per the
 *     resource-path grammar (#7925, supravia-SW-10): plural
 *     collections ("/api/v2/screener/screens", ".../presets",
 *     ".../runs", ".../tasks"), identity in the path
 *     (".../presets/{id}"), colon custom method for the
 *     non-CRUD transition (".../report:regenerate"), declared
 *     singleton with format extension for binary reports
 *     (".../report.pdf"), declared named instance for the
 *     latest run (".../runs/latest"). The path is never
 *     hand-spelled; renaming the resource regenerates it.
 *
 * Consumers import the derived constants
 * from here; the parity pin in
 * tests/screener_reference_7835.test.ts fails the build when the
 * api_/mcp_ remainders differ, on a hand-carried door name, or
 * on a retired spelling in src/. No legacy names, no aliases.
 */

import {
  resourcePath,
  type ResourceDecl,
} from "../../supravia/doors/pathGrammar";

export type { ResourceDecl };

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
  "screener_run_read",
  "screener_history_list",
  "screener_tasks_list",
] as const;

export type ScreenerOperationName = (typeof SCREENER_OPERATION_NAMES)[number];

/**
 * The typed resource declaration per operation — with the
 * remainder name and the schemas, this is the one definition
 * from which route path, api_/mcp_ names, OpenAPI, catalogue
 * and typed client are generated (#7925 grammar).
 */
export const SCREENER_OPERATION_RESOURCES: Record<
  ScreenerOperationName,
  ResourceDecl
> = {
  screener_screen_run: { collection: "screens" },
  screener_screen_read: { collection: "screens" },
  screener_presets_list: { collection: "presets" },
  screener_presets_create: { collection: "presets" },
  screener_presets_delete: { collection: "presets", instanceId: "id" },
  screener_report_regenerate_run: {
    collection: "report",
    singleton: true,
    customMethod: "regenerate",
  },
  screener_report_pdf_download: { collection: "report", singleton: true, format: "pdf" },
  screener_report_xlsx_download: { collection: "report", singleton: true, format: "xlsx" },
  screener_report_csv_download: { collection: "report", singleton: true, format: "csv" },
  screener_latest_read: { collection: "runs", namedInstance: "latest" },
  screener_run_read: { collection: "runs", instanceId: "runId" },
  screener_history_list: { collection: "runs" },
  screener_tasks_list: { collection: "tasks" },
};

/** Door scope per operation — one definition; permission registry derives from it. */
export const SCREENER_OPERATION_SCOPES: Record<
  ScreenerOperationName,
  "read" | "write"
> = {
  screener_screen_run: "write",
  screener_screen_read: "read",
  screener_presets_list: "read",
  screener_presets_create: "write",
  screener_presets_delete: "write",
  screener_report_regenerate_run: "write",
  screener_report_pdf_download: "read",
  screener_report_xlsx_download: "read",
  screener_report_csv_download: "read",
  screener_latest_read: "read",
  screener_run_read: "read",
  screener_history_list: "read",
  screener_tasks_list: "read",
};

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

/** Route path: generated from the typed resource declaration. */
export function screenerRoutePath(name: ScreenerOperationName): string {
  return resourcePath("/api/v2/screener", SCREENER_OPERATION_RESOURCES[name]);
}

/** The one MCP-exposed screener operation's derived tool name. */
export const SCREENER_SCREEN_RUN_MCP_TOOL = screenerMcpToolName(
  "screener_screen_run",
);

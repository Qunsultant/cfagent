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
 *     resource-path grammar (#7925, supravia-SW-10), mounted
 *     at /api/v2/screener: plural collections
 *     ("/api/v2/screener/screens", ".../presets", ".../runs",
 *     ".../tasks"), identity in the path (".../presets/{id}"),
 *     colon custom method on the plural collection for the
 *     non-CRUD transition (".../reports:regenerate"), format
 *     extension on the plural collection for binary report
 *     representations (".../reports.pdf"). The latest run is a
 *     declared view query on the runs collection
 *     (".../runs?view=latest"), never a path segment. No legacy
 *     mount, singular host, or
 *     named instance survives; the path is never hand-spelled
 *     and renaming the resource regenerates it.
 *
 * Consumers import the derived constants
 * from here; the parity pin in
 * tests/screener_reference_7835.test.ts fails the build when the
 * api_/mcp_ remainders differ, on a hand-carried door name, or
 * on a retired spelling in src/. No legacy names, no aliases.
 */

import { resourcePath, type ResourceDecl } from "@supra/via/path-grammar";
import type { PersonaId } from "@supra/set/client";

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
  "screener_patterns_list",
] as const;

export type ScreenerOperationName = (typeof SCREENER_OPERATION_NAMES)[number];

/**
 * The typed resource declaration per operation — with the
 * remainder name and the schemas, this is the one definition
 * from which route path, api_/mcp_ names, OpenAPI, catalogue
 * and typed client are generated (#7925 grammar).
 */
export const SCREENER_OPERATION_RESOURCES: Record<ScreenerOperationName, ResourceDecl> = {
  screener_screen_run: { collection: "screens" },
  screener_screen_read: { collection: "screens" },
  screener_presets_list: { collection: "presets" },
  screener_presets_create: { collection: "presets" },
  screener_presets_delete: { collection: "presets", instanceId: "id" },
  screener_report_regenerate_run: {
    collection: "reports",
    customMethod: "regenerate",
  },
  screener_report_pdf_download: { collection: "reports", format: "pdf" },
  screener_report_xlsx_download: { collection: "reports", format: "xlsx" },
  screener_report_csv_download: { collection: "reports", format: "csv" },
  screener_latest_read: { collection: "runs", view: "latest" },
  screener_run_read: { collection: "runs", instanceId: "runId" },
  screener_history_list: { collection: "runs" },
  screener_tasks_list: { collection: "tasks" },
  screener_patterns_list: { collection: "patterns" },
};

/** HTTP method per operation — declared once, doors derive it. */
export const SCREENER_OPERATION_METHODS: Record<ScreenerOperationName, "get" | "post" | "delete"> =
  {
    screener_screen_run: "post",
    screener_screen_read: "get",
    screener_presets_list: "get",
    screener_presets_create: "post",
    screener_presets_delete: "delete",
    screener_report_regenerate_run: "post",
    screener_report_pdf_download: "get",
    screener_report_xlsx_download: "get",
    screener_report_csv_download: "get",
    screener_latest_read: "get",
    screener_run_read: "get",
    screener_history_list: "get",
    screener_tasks_list: "get",
    screener_patterns_list: "get",
  };

/**
 * Persona/audience/scope per operation (#7949): declared in the
 * one definition, enforced by the PDP check at both doors
 * (REST dispatch + generated MCP). Persona is the consuming
 * persona class; audience is the principal kinds admitted;
 * scope is the MCP scope the operation requires.
 */
export interface ScreenerOperationAccess {
  /** Minimum persona (consumer < tenant < platform < admin). */
  persona: PersonaId;
  audience: readonly ("session" | "service-token" | "api-key" | "bearer-jwt" | "system")[];
  scope: "mcp:read" | "mcp:write";
}

const CONSUMER_READ: ScreenerOperationAccess = {
  persona: "consumer",
  audience: ["session", "service-token", "api-key", "bearer-jwt", "system"],
  scope: "mcp:read",
};
const CONSUMER_WRITE: ScreenerOperationAccess = {
  persona: "consumer",
  audience: ["session", "service-token", "api-key", "bearer-jwt", "system"],
  scope: "mcp:write",
};
// The task ledger is the schedules/jobs surface (schedules:list),
// which first appears in the tenant persona composition
// (nav-config personaCompositions; #7838/#7946) — tenant minimum,
// identical to the A2A list_tasks door. Every other screener
// operation is consumer research/execution. Declaring tasks
// consumer would silently widen the ledger to consumer callers.
const TENANT_READ: ScreenerOperationAccess = {
  persona: "tenant",
  audience: ["session", "service-token", "api-key", "bearer-jwt", "system"],
  scope: "mcp:read",
};

export const SCREENER_OPERATION_ACCESS: Record<ScreenerOperationName, ScreenerOperationAccess> = {
  screener_screen_run: CONSUMER_WRITE,
  screener_screen_read: CONSUMER_READ,
  screener_presets_list: CONSUMER_READ,
  screener_presets_create: CONSUMER_WRITE,
  screener_presets_delete: CONSUMER_WRITE,
  screener_report_regenerate_run: CONSUMER_WRITE,
  screener_report_pdf_download: CONSUMER_READ,
  screener_report_xlsx_download: CONSUMER_READ,
  screener_report_csv_download: CONSUMER_READ,
  screener_latest_read: CONSUMER_READ,
  screener_run_read: CONSUMER_READ,
  screener_history_list: CONSUMER_READ,
  screener_tasks_list: TENANT_READ,
  screener_patterns_list: CONSUMER_READ,
};

/** API operation id (OpenAPI operationId, catalogue id): api_<remainder>. */
export function screenerApiOperationId(
  name: ScreenerOperationName,
): `api_${ScreenerOperationName}` {
  return `api_${name}`;
}

/** MCP tool name: mcp_<remainder> — identical remainder to the API door. */
export function screenerMcpToolName(name: ScreenerOperationName): `mcp_${ScreenerOperationName}` {
  return `mcp_${name}`;
}

/** Route path: generated from the typed resource declaration. */
export function screenerRoutePath(name: ScreenerOperationName): string {
  return resourcePath("/api/v2/screener", SCREENER_OPERATION_RESOURCES[name]);
}

/** The one MCP-exposed screener operation's derived tool name. */
export const SCREENER_SCREEN_RUN_MCP_TOOL = screenerMcpToolName("screener_screen_run");

/**
 * Re-export shim: the screener names contract lives in
 * core/screenerNames.ts (the operation definitions' leaf home); door
 * consumers keep this path.
 */
<<<<<<< HEAD
export * from "../core/screenerNames";
=======

import { resourcePath, type ResourceDecl } from "../../supravia/gateway/pathGrammar";
import type { PersonaId } from "../../supraset/core/personaSettings";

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
>>>>>>> 05ee3744 (feat(supravia): build Hono middleware gateway, archive doors (#8769))

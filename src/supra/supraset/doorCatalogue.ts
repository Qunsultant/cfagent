/**
 * #7827 item 6 / #8523 — SupraSet operation catalogue: the ONE
 * explicit method+path definition of every SupraSet operation.
 * No new hand-built doors: this table lives in the capability
 * catalogue home (not doors/), and the REST routes, MCP tool
 * registration, v2 MCP metadata, door catalogue, and SupraReg
 * operation declarations are all derived from it. Handlers stay
 * direct capability functions; this table carries only the
 * operation contract (name, method, path, scope, schema).
 */
import { z } from "zod";
import { DetailedBusinessError } from "../../outcomes/outcomeAspects";
import {
  ManagedSettingKeyParamsSchema,
  ManagedSettingWriteSchema,
  SupraSetEmptyInputSchema,
} from "./config/settingsSchemas";
import { ReportConfirmationTtlWriteSchema, ReportDispatchHitlSchema } from "./config/reportSchemas";
import {
  CopilotSettingParamsSchema,
  StockCopilotSettingWriteSchema,
} from "./config/stockCopilotSchemas";
import { ResearchConfigPatchSchema } from "./config/researchSchemas";
import { SettingsChangeNotificationSchema } from "./config/notificationSchemas";
import { SupraSetSettingsFamilySchema } from "./core/settingsContract";
import { projectOperation, type OperationDeclaration } from "../suprareg/catalogue/operations";

export interface SupraSetDoorOperation {
  /** MCP tool name (set_*). */
  name: string;
  description: string;
  scope: "mcp:read" | "mcp:write";
  method: "get" | "post";
  /** Explicit REST path (/api/v2/set/*). */
  path: string;
  inputSchema: z.ZodTypeAny;
}

/** The settings-estate doors (the catalogue surface, #7577). */
export const SUPRASET_DOOR_OPERATIONS: readonly SupraSetDoorOperation[] = [
  {
    name: "set_door_catalogue",
    description: "SupraSet door catalogue (settings estate, API + MCP surfaces).",
    scope: "mcp:read",
    method: "get",
    path: "/api/v2/set/door",
    inputSchema: SupraSetEmptyInputSchema,
  },
  {
    name: "set_get_setting",
    description: "Read one global managed setting from D1 mas_settings (null when absent).",
    scope: "mcp:read",
    method: "get",
    path: "/api/v2/set/managed-settings/{key}",
    inputSchema: ManagedSettingKeyParamsSchema,
  },
  {
    name: "set_write_setting",
    description:
      "Write one global managed setting (platform-admin only; the adaptation kill switch is never writable here — use the SupraSec governance tool).",
    scope: "mcp:write",
    method: "post",
    path: "/api/v2/set/managed-settings",
    inputSchema: ManagedSettingWriteSchema,
  },
  {
    name: "set_get_copilot_setting",
    description:
      "Read one per-login stock-copilot setting (own login, or platform admin; null when absent — the default applies).",
    scope: "mcp:read",
    method: "get",
    path: "/api/v2/set/copilot/{login}/settings/{key}",
    inputSchema: CopilotSettingParamsSchema,
  },
  {
    name: "set_write_copilot_setting",
    description: "Write one per-login stock-copilot setting (own login, or platform admin).",
    scope: "mcp:write",
    method: "post",
    path: "/api/v2/set/copilot/{login}/settings",
    inputSchema: StockCopilotSettingWriteSchema,
  },
  {
    name: "set_get_report_dispatch_hitl",
    description: "Read the report-dispatch HITL flag (default ON).",
    scope: "mcp:read",
    method: "get",
    path: "/api/v2/set/report-dispatch/hitl",
    inputSchema: SupraSetEmptyInputSchema,
  },
  {
    name: "set_write_report_dispatch_hitl",
    description: "Set the report-dispatch HITL flag (platform-admin only).",
    scope: "mcp:write",
    method: "post",
    path: "/api/v2/set/report-dispatch/hitl",
    inputSchema: ReportDispatchHitlSchema,
  },
  {
    name: "set_get_report_confirmation_ttl",
    description: "Read the report-confirmation TTL in ms (default 24h).",
    scope: "mcp:read",
    method: "get",
    path: "/api/v2/set/report-confirmation/ttl",
    inputSchema: SupraSetEmptyInputSchema,
  },
  {
    name: "set_write_report_confirmation_ttl",
    description: "Set the report-confirmation TTL in ms (platform-admin only; positive integer).",
    scope: "mcp:write",
    method: "post",
    path: "/api/v2/set/report-confirmation/ttl",
    inputSchema: ReportConfirmationTtlWriteSchema,
  },
  {
    name: "set_get_research_config",
    description: "Read the effective research config (stored overrides over defaults).",
    scope: "mcp:read",
    method: "get",
    path: "/api/v2/set/research-config",
    inputSchema: SupraSetEmptyInputSchema,
  },
  {
    name: "set_write_research_config",
    description:
      "Write a research-config patch (platform-admin only; unknown keys are refused and nothing is written).",
    scope: "mcp:write",
    method: "post",
    path: "/api/v2/set/research-config",
    inputSchema: ResearchConfigPatchSchema,
  },
  {
    name: "set_notify_settings_changed",
    description:
      "Deliver a settings-change notification (fact only — the subscriber re-resolves the selection; own login, or platform admin).",
    scope: "mcp:write",
    method: "post",
    path: "/api/v2/set/settings-changed",
    inputSchema: SettingsChangeNotificationSchema,
  },
];

/** The settings-family doors (#7627), beside the estate catalogue. */
export const SUPRASET_SETTINGS_FAMILY_OPERATIONS: readonly SupraSetDoorOperation[] = [
  {
    name: "set_settings_read",
    description: "Read a SupraSet settings family (stored values, recorded defaults, key list).",
    scope: "mcp:read",
    method: "get",
    path: "/api/v2/set/settings/{family}",
    inputSchema: z.object({ family: SupraSetSettingsFamilySchema }),
  },
  {
    name: "set_settings_write",
    description:
      "Write a SupraSet settings family batch (validated by name; refused batch writes nothing).",
    scope: "mcp:write",
    method: "post",
    path: "/api/v2/set/settings/{family}",
    inputSchema: z.object({
      family: SupraSetSettingsFamilySchema,
      settings: z.record(z.string(), z.string()),
    }),
  },
];

export const SUPRASET_ALL_DOOR_OPERATIONS: readonly SupraSetDoorOperation[] = [
  ...SUPRASET_DOOR_OPERATIONS,
  ...SUPRASET_SETTINGS_FAMILY_OPERATIONS,
];

export function supraSetOperation(name: string): SupraSetDoorOperation {
  const op = SUPRASET_ALL_DOOR_OPERATIONS.find((o) => o.name === name);
  if (!op)
    throw new DetailedBusinessError(
      "FAILURE_UNEXPECTED_ERROR",
      `SUPRASET_OPERATION_UNKNOWN: ${name}`,
    );
  return op;
}

/** API endpoints derived from the operations table — never hand-listed. */
export const SUPRASET_API_ENDPOINTS: readonly string[] = SUPRASET_DOOR_OPERATIONS.map(
  (op) => `${op.method.toUpperCase()} ${op.path}`,
);

/** MCP tools derived from the operations table — never hand-listed. */
export const SUPRASET_MCP_TOOLS: readonly string[] = SUPRASET_DOOR_OPERATIONS.map((op) => op.name);

/** v2 MCP metadata derived from the operations tables. */
export const SUPRASET_MCP_TOOL_METADATA = SUPRASET_ALL_DOOR_OPERATIONS.map((op) => ({
  name: op.name,
  scope: op.scope,
  executionMode: "sync" as const,
  description: op.description,
}));

/**
 * SupraSet door entry (#7627), derived from the family operations —
 * formerly a literal in supravia/doorCatalogue.ts.
 */
export const SUPRASET_DOOR_ENTRY = {
  name: "supraset",
  alias: "@supra/set",
  module: "src/supra/supraset/index.ts",
  surfaces: ["api", "mcp"],
  doors: SUPRASET_SETTINGS_FAMILY_OPERATIONS.map((op) => ({
    method: op.method.toUpperCase(),
    path: op.path,
    mcpTool: op.name,
  })),
} as const;

export const SupraSetDoorCatalogueSchema = z
  .object({
    capability: z.literal("supraset"),
    alias: z.literal("@supra/set"),
    surfaces: z.array(z.enum(["api", "mcp"])),
    apiEndpoints: z.array(z.string()),
    mcpTools: z.array(z.string()),
  })
  .strict();
export type SupraSetDoorCatalogue = z.infer<typeof SupraSetDoorCatalogueSchema>;

/** Catalogue derived from the operations table. */
export function supraSetDoorCatalogue(): SupraSetDoorCatalogue {
  return SupraSetDoorCatalogueSchema.parse({
    capability: "supraset",
    alias: "@supra/set",
    surfaces: ["api", "mcp"],
    apiEndpoints: [...SUPRASET_API_ENDPOINTS],
    mcpTools: [...SUPRASET_MCP_TOOLS],
  });
}

/**
 * #7793 operation declarations derived from the one operations
 * table above (never a second hand-listed copy), so the operations
 * auto-appear in OPERATION_CATALOGUE (@supra/reg/operations).
 */
export const SUPRASET_OPERATION_DECLARATIONS: readonly OperationDeclaration[] =
  SUPRASET_ALL_DOOR_OPERATIONS.map((op) =>
    projectOperation({
      capability: "supraset",
      slug: "set",
      operation: op.name.replace(/^set_/, ""),
      apiName: op.name,
      mcpName: op.name,
      scope: op.scope === "mcp:read" ? "read" : "write",
      method: op.method,
      path: op.path,
      description: op.description,
      source: "supraset/doorCatalogue.ts:SUPRASET_ALL_DOOR_OPERATIONS",
    }),
  );

/** SupraReg registry entry (name -> module binding). */
export const SUPRASET_REGISTRY_ENTRY = {
  name: "supraset",
  alias: "@supra/set",
  module: "src/supra/supraset/index.ts",
  surfaces: ["api", "mcp"],
} as const;

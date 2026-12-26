/**
 * @deprecated Superseded by SupraSec doors/operations.ts + SupraReg capabilityBindings (#7827 item 6 / #7829, 2026-12-18).
 * Archived path-mirrored per gitops §22 / deprecation lifecycle;
 * zero callers both ways (no imports of this module remain in src/
 * or tests/, and it calls nothing). Never a fallback or bridge.
 */
/**
 * #7577/#7780 — SupraSec door catalogue. The catalogue, endpoint
 * list and MCP tool list are derived from the one operations
 * registry (doors/operations.ts); this module re-exports them
 * for existing catalogue consumers. Rename an operation there
 * and every derived name here follows; consumers bind by
 * operationId, never by literal path/tool name.
 */
export {
  SUPRASEC_API_ENDPOINTS,
  SUPRASEC_API_NAMES,
  SUPRASEC_DOOR_OPERATIONS,
  SUPRASEC_EXCLUDED_SEC_ROUTES,
  SUPRASEC_ROUTE_OPERATIONS,
  SUPRASEC_SERVICE_OPERATIONS,
  SUPRASEC_MCP_TOOLS,
  SUPRASEC_MCP_TOOL_METADATA,
  SupraSecDoorCatalogueSchema,
  deriveSupraSecApiName,
  deriveSupraSecApiPath,
  deriveSupraSecOperationRemainder,
  deriveSupraSecMcpToolName,
  renameSupraSecOperation,
  supraSecApiName,
  supraSecApiPath,
  supraSecDoorCatalogue,
  supraSecMcpToolName,
  supraSecOperation,
  type SupraSecDoorCatalogue,
  type SupraSecOperation,
} from "./doors/operations";

/** SupraReg registry entry (name -> module binding, SW-45 proposed). */
export const SUPRASEC_REGISTRY_ENTRY = {
  name: "suprasec",
  alias: "@supra/sec",
  module: "src/supra/suprasec/index.ts",
  surfaces: ["api", "mcp"],
} as const;

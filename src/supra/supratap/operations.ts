/**
 * SupraTap operations registry (#7683 slice C, gateway-era home):
 * the ONE definition list generating API + MCP + SupraReg catalogue
 * + typed client + contract tests + ExpHub generated UI/docs from
 * each defineOperation. Index-list refresh (#8045) plus the manual
 * tabs (Universes, Yahoo-only, Broker + gap-fill, Runs provenance)
 * plus the one parameterized acquisition run the manual tabs invoke
 * and SupraTik schedules under the identical operation name.
 * No scheduling operation or UI here: SupraTik owns when under the
 * identical operation name, SupraFlo executes, ExpHub renders.
 * The legacy doors/ barrel re-exports this registry for existing
 * @supra/tap/doors consumers; no new door is added.
 */
import { declareToolScope } from "@supra/sec/authz/mcpPermissionPorts";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  operationCatalogueDeclaration,
  operationMcpToolMetadata,
  registerMcpOperations,
  type AnyOperationDeclaration,
  type OperationCaller,
} from "@supra/via/gateway";
import type { Env } from "../../types";
import { INDEX_LIST_REFRESH_OPERATION } from "./operations/indexListOperation";
import { MANUAL_SURFACE_OPERATION_DEFINITIONS } from "./operations/manualSurfaceOperations";
import { ACQUISITION_RUN_OPERATION } from "./operations/acquisitionRunOperation";

export * from "./operations/operationIdentity";
export * from "./operations/indexListOperation";
export * from "./operations/manualSurfaceOperations";
export * from "./operations/acquisitionRunOperation";

export const SUPRATAP_OPERATIONS: AnyOperationDeclaration[] = [
  INDEX_LIST_REFRESH_OPERATION,
  ACQUISITION_RUN_OPERATION,
  ...MANUAL_SURFACE_OPERATION_DEFINITIONS,
];

/** SupraReg catalogue projection, derived from the one definitions. */
export const SUPRATAP_CATALOGUE = SUPRATAP_OPERATIONS.map(
  operationCatalogueDeclaration,
);

export const SUPRATAP_MCP_TOOL_METADATA =
  operationMcpToolMetadata(SUPRATAP_OPERATIONS);

/**
 * MCP tools generated from the same definitions through the one
 * gateway registrar (#8769): SupraSec gate, audit and trace once.
 */
export function registerSupraTapMcpTools(
  server: McpServer,
  env: Env,
  caller: OperationCaller,
): void {
  for (const op of SUPRATAP_OPERATIONS) {
    declareToolScope(
      op.mcpName,
      op.scope === "write" ? "mcp:write" : "mcp:read",
    );
  }
  registerMcpOperations(server, env, caller, SUPRATAP_OPERATIONS);
}

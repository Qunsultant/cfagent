/**
 * SupraMkt doors (#7793) — generated from the one operations
 * registry in ./operations.ts. Outside code imports SupraMkt
 * only through the @supra/mkt barrel.
 */
export {
  SUPRAMKT_SLUG,
  SUPRAMKT_DOOR_CATALOGUE,
  SUPRAMKT_DOOR_OPERATIONS,
  SUPRAMKT_MCP_TOOL_METADATA,
  apiNameFor,
  declareSupraMktToolScopes,
  mcpNameFor,
  mktOutputSchema,
  registerSupraMktMcpTools,
  supraMktOperation,
  supraMktOperationBody,
  type MktDoorOperation,
  type MktOutput,
} from "./operations";
export {
  SUPRAMKT_OPERATION_NAMES,
  SUPRAMKT_OPERATION_SCOPES,
  mktMcpToolName,
  type SupraMktOperationName,
  type SupraMktOperationScope,
} from "./mktNames";

export const SUPRAMKT_DOORS = ["api_mkt_*", "mcp_mkt_*"] as const;

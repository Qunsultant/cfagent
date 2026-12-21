/**
 * SupraMkt public surface — the ONE capability barrel
 * (docs/supra/suprahub.md §4: one barrel per capability,
 * implementation under src/supra/supramkt/).
 *
 * Owner: BizHub (CBO). Market/broker operations moved into this
 * home under Qunsultant/cfagent#7793 and register directly as
 * mcp_mkt_* tools / api_mkt_* routes from the one operations
 * registry — no PlatformCommandRegistry registration, no legacy
 * alias. Consumers import via the barrel alias only; no deep
 * imports into capability internals.
 */
export { SUPRAMKT_IDENTITY } from "./core/identity";
export {
  SUPRAMKT_SLUG,
  SUPRAMKT_DOOR_CATALOGUE,
  SUPRAMKT_DOOR_OPERATIONS,
  SUPRAMKT_MCP_TOOL_METADATA,
  declareSupraMktToolScopes,
  registerSupraMktMcpTools,
  supraMktOperation,
  supraMktOperationBody,
  SUPRAMKT_OPERATION_NAMES,
  SUPRAMKT_OPERATION_SCOPES,
  mktMcpToolName,
  type MktDoorOperation,
  type SupraMktOperationName,
  type SupraMktOperationScope,
  type MktOutput,
} from "./doors";
export type {
  SupraMktCaller,
  SupraMktOverrides,
  SupraMktOperationPort,
  SupraMktScope,
} from "./ports";

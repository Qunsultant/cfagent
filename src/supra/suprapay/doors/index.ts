/**
 * SupraPay doors — the one operations registry (#7793 payment
 * slice). Outside code imports SupraPay only through the
 * @supra/pay barrel.
 */
import { SUPRAPAY_DOOR_OPERATIONS } from "./operations";
export {
  SUPRAPAY_DOOR_OPERATIONS,
  SUPRAPAY_DOOR_CATALOGUE,
  SUPRAPAY_MCP_TOOL_METADATA,
  registerSupraPayMcpTools,
} from "./operations";
export const SUPRAPAY_DOORS = SUPRAPAY_DOOR_OPERATIONS;

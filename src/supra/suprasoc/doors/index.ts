/**
 * SupraSoc doors (issue #7631 structure; BizCopilot MCP doors #7466).
 * Outside code imports SupraSoc only through the @supra/soc barrel.
 */
export const SUPRASOC_DOORS = ["bizCopilotMcpTools"] as const;
export {
  SUPRASOC_BIZCOPILOT_OPERATIONS,
  SUPRASOC_MCP_TOOL_METADATA,
  executeSupraSocBizCopilotTool,
  isSupraSocBizCopilotTool,
  registerSupraSocMcpTools,
} from "./bizCopilotMcpTools";

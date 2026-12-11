/**
 * SupraTik doors — MCP (#7215).
 *
 * The chat/MCP door the scheduling capability's NLQ and search
 * legs run behind: the openaimp MCP fetch (the Worker
 * search/chat service behind the chat/MCP door) and the schedule
 * management tool the agentic loop drives. The ScreenerAgent and
 * ResearchAgent DO stubs are NOT behind this door — they are
 * agent stubs, not MCP doors, and their moves are recorded as
 * open decisions in the #7215 PR body (#7216/#7217 store moves).
 */
export {
  createOpenaimpMcpFetch,
  ensureOpenaimpMcpConnection,
  OPENAIMP_MCP_SERVER_ID,
  OPENAIMP_MCP_TOOL_PREFIX,
  OPENAIMP_MCP_URL,
  type MeshMcpManagerPort,
  type OpenaimpMcpFetch,
  type OpenaimpMcpFetchDeps,
} from "../../../agents/orchestrator/meshMcpClient";
export {
  createAgentMcpTools,
  createAgentScheduleManagementTool,
  McpAgentToolAdapter,
  type AgentScheduleToolContext,
} from "../../../agents/mcpAdapter";

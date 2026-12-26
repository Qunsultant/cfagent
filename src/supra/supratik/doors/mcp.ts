/**
 * SupraTik doors — MCP (#7215).
 *
 * The schedule management tool the agentic loop drives. The retired
 * mesh MCP client re-exports were removed when that module archived
 * (#8128 6c-0; superseded by src/services/platformTurnTools.ts,
 * #6771) — the barrel had zero consumers. The ScreenerAgent and
 * ResearchExecutor DO stubs are NOT behind this door — they are
 * agent stubs, not MCP doors, and their moves are recorded as
 * open decisions in the #7215 PR body (#7216/#7217 store moves).
 */
export {
  createAgentMcpTools,
  createAgentScheduleManagementTool,
  McpAgentToolAdapter,
  type AgentScheduleToolContext,
} from "../../../agents/mcpAdapter";

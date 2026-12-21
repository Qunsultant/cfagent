/**
 * SupraRSI public surface — the ONE capability barrel
 * (docs/supra/suprahub.md §4: one barrel per capability,
 * implementation under src/supra/suprarsi/).
 *
 * Owner: RSIHub (CAIO). SupraRSI: the agentic capability: agentic
 * lifecycle, architecture, tools, runtime, channels, MCP client,
 * agent skills (owner rulings 2026-12-11/12). #7793 lands its first
 * direct doors: the 13 former command-registry operations (browser,
 * webhook, sandbox, backtest, think, TWAP preview, goal/chain,
 * research job/config/chain definition) registered directly from
 * this home as mcp_rsi_* tools + api_rsi_* routes from one registry.
 * Consumers import via the barrel alias only; no deep imports.
 */
export {
  SUPRARSI_SLUG,
  SUPRARSI_DOOR_OPERATIONS,
  SUPRARSI_DOOR_CATALOGUE,
  SUPRARSI_MCP_TOOL_METADATA,
  registerSupraRsiMcpTools,
  supraRsiDoorContext,
  rsiOutputSchema,
  type RsiDoorOperation,
  type RsiOutput,
} from "./doors/operations";
export type { SupraRsiDoorCaller, SupraRsiDoorContext } from "./ports/context";
export {
  BrowserInspectCommand,
  BrowserScreenshotCommand,
  DispatchTradingWebhookCommand,
  DurableTWAPOrderCommand,
  QuantBacktestCommand,
  SandboxRunCommand,
  ThinkTradeValidationCommand,
} from "./core/cloudflareAgentOps";
export {
  ChainRunCommand,
  GoalCompileCommand,
  GoalScheduleCommand,
  compileGoalForMcp,
  synthesizePendingForMcp,
  runChain,
  type GoalCompileResult,
  type GoalScheduleResult,
  type ChainLegResult,
  type ChainLegStatus,
  type ChainRunResult,
  type RunChainOptions,
} from "./core/goalChainOps";
export {
  DefinePipelineChainCommand,
  ResearchConfigCommand,
  RunResearchJobCommand,
  type DefinePipelineChainInput,
  type ResearchConfigInput,
  type RunResearchJobInput,
} from "./core/researchJobOps";

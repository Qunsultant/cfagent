/**
 * SupraExe public surface — the ONE capability barrel
 * (docs/supra/suprahub.md §4: one barrel per capability,
 * implementation under src/supra/supraexe/).
 *
 * Owner: OpsHub (COO). Structure created 2026-12-15 so every
 * capability has its folder defined (owner directive);
 * implementation lands with the owning lane's slices.
 * Consumers import via the barrel alias only;
 * no deep imports into capability internals.
 */
export { SUPRAEXE_IDENTITY } from "./core/identity";
export { createD1LadderStateStore } from "./adapters/d1LadderStateAdapter";
export { TastytradeTradingPlatform } from "./adapters/brokers/tastytrade/platform";
export { proposeStockTradeViaGateway, startTradeApprovalViaGateway } from "./doors/tradingDoor";
export {
  TRADING_DOORS,
  TRADING_OPERATIONS,
  TRADING_MCP_TOOL_METADATA,
  executeTradingTool,
  isTradingTool,
  registerTradingMcpTools,
} from "./doors/tradingMcpTools";
export { sendPreTradeApprovalTicketViaGateway } from "./doors/approvalTicketDoor";
// Scheduled token renewal is NOT barrel-exported (#7614 cycle
// evidence): the handler graph reaches the screener workflow and
// TDZ-fails leaf entries through trading -> this barrel. Scheduled
// consumers use the narrow @supra/exe/scheduled entry.

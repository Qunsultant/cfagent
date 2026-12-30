/**
 * SupraRSI public surface — the ONE capability barrel
 * (docs/supra/suprahub.md §4: one barrel per capability,
 * implementation under src/supra/suprarsi/).
 *
 * Owner: RSIHub (CAIO). SupraRSI: the agentic capability: agentic lifecycle, architecture, tools, runtime, channels, MCP client, agent skills (owner rulings 2026-12-11/12).
 * Structure created 2026-12-15 so every capability has its
 * folder defined (owner directive); implementation lands
 * with the owning lane's slices. Consumers import via the
 * barrel alias only; no deep imports into internals.
 */
export {
  SUPRARSI_BROWSER_DOORS,
  SUPRARSI_BROWSER_OPERATIONS,
  SUPRARSI_BROWSER_MCP_TOOL_METADATA,
  isSupraRsiBrowserTool,
  executeSupraRsiBrowserTool,
  registerSupraRsiBrowserMcpTools,
  type SupraRsiBrowserOperation,
} from "./doors/browserToolMcpTools";
export {
  sendTransactionSnapViaGateway,
  capturePageSnapshotViaGateway,
  scrapePageTablesViaGateway,
  getBrowserAgentDoor,
  type BrowserAgentGatewayStub,
  type TransactionSnapDoorInput,
} from "./doors/browserToolDoor";

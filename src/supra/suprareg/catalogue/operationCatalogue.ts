/**
 * Issue #7793 (foundation slice) — OPERATION_CATALOGUE: the ONE
 * platform registry of MCP/API operations, owned by SupraReg.
 *
 * Owner ruling: no commands/interaction layer; one platform
 * registry = SupraReg; new MCP/API operations must be
 * automatically added to the SupraReg catalogue. Mechanism: each
 * capability declares its operations ONCE in its own home
 * (*_DOOR_OPERATIONS / *_OPERATIONS); this aggregator holds ONE
 * import + ONE family adapter per capability and derives the
 * catalogue from those declarations. Adding an operation to a
 * capability registry auto-adds it here — there is no
 * per-operation list to edit, and the census pin
 * (tests/suprareg_operation_catalogue_7793.test.ts) fails if a
 * declared operation is missing here or an entry here has no
 * declaration behind it. A NEW capability family is one import +
 * one adapter line below; the census scan forces that line.
 *
 * Why a separate typed accessor instead of PickerKind
 * "operation": picker entries are client-safe selection data
 * (id/precedence/lifecycle, #7743) riding PLATFORM_CATALOGUE
 * into the client bundle. Operations carry method/path/scope
 * and Zod schema references, and aggregating them imports the
 * capability doors (handlers, server graph) — server-only.
 * So: declaration shape in ./operations.ts (pure, client-safe),
 * aggregator here behind `@supra/reg/operations`, read via
 * operationEntries()/operationEntry() in the pickerEntries
 * style. This module is deliberately NOT re-exported from
 * catalogue/index.ts (client) or the @supra/reg server barrel
 * (seeding consumers must not pull every capability door).
 *
 * Import routes follow existing precedents, one per capability:
 * barrels where the declaration is barrel-exported (@supra/tik,
 * @supra/sec, @supra/set, @supra/lin, @supra/doc — as
 * src/mcps/v2/server.ts already imports them), the doors
 * subpath for SupraPub (@supra/pub/doors), and the direct door
 * module for the screener (not barrel-exported, #5828 — same
 * route src/mcps/v2/server.ts uses).
 */
import { SUPRADOC_OPERATIONS } from "@supra/doc";
import { SUPRALIN_OPERATION_DECLARATIONS } from "@supra/lin";
import { SUPRAPUB_DOOR_OPERATIONS } from "@supra/pub/doors";
import { SUPRARSI_BROWSER_OPERATIONS } from "../../suprarsi/doors/browserToolMcpTools";
import {
  SUPRASEC_DOOR_OPERATIONS,
  deriveSupraSecApiName,
  deriveSupraSecApiPath,
  deriveSupraSecMcpToolName,
  deriveSupraSecOperationRemainder,
} from "@supra/sec";
import { SUPRASET_OPERATION_DECLARATIONS } from "@supra/set";
import { SUPRATIK_OPERATIONS } from "@supra/tik";
import { SUPRATAP_OPERATIONS } from "@supra/tap/doors";
import { SUPRAPAY_OPERATIONS } from "@supra/pay";
import { SUPRASOC_BIZCOPILOT_OPERATIONS, SUPRASOC_DOOR_OPERATIONS } from "@supra/soc";
import { SCREENER_OPERATIONS } from "../../suprares/doors/screenerRoutes";
import { OPTIONS_COPILOT_OPERATIONS } from "../../suprares/doors/optionsCopilotMcpTools";
import { STOCK_COPILOT_OPERATIONS } from "../../suprares/doors/stockCopilotMcpTools";
import { TRADING_OPERATIONS } from "../../supraexe/doors/tradingMcpTools";
import { OPTIONS_OPERATIONS } from "../../suprares/doors/optionsRoutes";
import {
  defineOperation,
  type OperationDeclaration,
  type OperationScope,
} from "./operations";

export type { OperationDeclaration } from "./operations";
export {
  canonicalApiNameFor,
  canonicalMcpNameFor,
  defineOperation,
  type OperationDeclarationInput,
  type OperationMethod,
  type OperationScope,
} from "./operations";

// Catalogue entries project the one defineOperation definition
// (#8769) field-for-field — never a parallel declaration.
const tikOperations = (): OperationDeclaration[] =>
  SUPRATIK_OPERATIONS.map((op) =>
    defineOperation({
      capability: op.capability,
      slug: op.slug,
      operation: op.operation,
      apiName: op.apiName,
      mcpName: op.mcpName,
      scope: op.scope,
      method: op.method,
      path: op.path,
      description: op.description,
      inputSchema: op.inputSchema,
      outputSchema: op.outputSchema,
      source: op.source,
    }),
  );

const tapOperations = (): OperationDeclaration[] =>
  SUPRATAP_OPERATIONS.map((op) =>
    defineOperation({
      capability: op.capability,
      slug: op.slug,
      operation: op.operation,
      apiName: op.apiName,
      mcpName: op.mcpName,
      scope: op.scope,
      method: op.method,
      path: op.path,
      description: op.description,
      inputSchema: op.inputSchema,
      outputSchema: op.outputSchema,
      source: op.source,
    }),
  );

const payOperations = (): OperationDeclaration[] =>
  SUPRAPAY_OPERATIONS.map((op) =>
    defineOperation({
      capability: op.capability,
      slug: op.slug,
      operation: op.operation,
      apiName: op.apiName,
      mcpName: op.mcpName,
      scope: op.scope,
      method: op.method,
      path: op.path,
      description: op.description,
      inputSchema: op.inputSchema,
      outputSchema: op.outputSchema,
      source: op.source,
    }),
  );

const pubOperations = (): OperationDeclaration[] =>
  SUPRAPUB_DOOR_OPERATIONS.map((op) =>
    defineOperation({
      capability: op.capability,
      slug: op.slug,
      operation: op.operation,
      apiName: op.apiName,
      mcpName: op.mcpName,
      // Preserve served scope semantics: mcp:trade stays trade,
      // never downgraded to write/read.
      scope: op.scope.replace(/^mcp:/, "") as OperationScope,
      method: op.method,
      path: op.path,
      description: op.description,
      inputSchema: op.inputSchema,
      outputSchema: op.outputSchema,
      source: op.source,
    }),
  );

const secOperations = (): OperationDeclaration[] =>
  SUPRASEC_DOOR_OPERATIONS.map((op) =>
    defineOperation({
      capability: "suprasec",
      slug: "sec",
      operation: deriveSupraSecOperationRemainder(op.name).replace(/^sec_/, ""),
      operationId: op.operationId,
      apiName: deriveSupraSecApiName(op.name),
      mcpName: deriveSupraSecMcpToolName(op.name),
      scope: op.method === "get" ? "read" : "write",
      method: op.method,
      path: deriveSupraSecApiPath(op.name),
      description: op.description,
      inputSchema: op.inputSchema,
      outputSchema: op.outputSchema,
      source: "suprasec/doors/operations.ts:SUPRASEC_DOOR_OPERATIONS",
    }),
  );

const screenerOperations = (): OperationDeclaration[] =>
  SCREENER_OPERATIONS.map((op) =>
    defineOperation({
      capability: "suprares",
      slug: "screener",
      operation: op.name.replace(/^screener_/, ""),
      operationId: op.id,
      apiName: op.id,
      mcpName: op.mcpTool,
      scope: op.access.scope.replace(/^mcp:/, "") as "read" | "write",
      method: op.method,
      path: op.path,
      description: op.summary,
      inputSchema:
        op.mcpInputSchema ??
        op.requestBody ??
        op.requestQuery ??
        op.requestParams,
      outputSchema: op.responseSchema,
      source: "suprares/core/screenerOperations.ts:SCREENER_OPERATIONS",
    }),
  );

const docOperations = (): OperationDeclaration[] =>
  // Uniform fields live on the one definition in the door home
  // (#7800); this catalogue reads them, never restates them.
  Object.values(SUPRADOC_OPERATIONS).map((op) =>
    defineOperation({
      capability: op.capability,
      slug: op.slug,
      operation: op.operation,
      apiName: op.apiName,
      mcpName: op.mcpName,
      scope: op.scope,
      method: op.method,
      path: op.path,
      description: op.description,
      inputSchema: op.inputSchema,
      outputSchema: op.outputSchema,
      source: op.source,
    }),
  );

const socOperations = (): OperationDeclaration[] =>
  SUPRASOC_BIZCOPILOT_OPERATIONS.map((op) =>
    defineOperation({
      capability: "suprasoc",
      slug: "soc",
      operation: op.name,
      apiName: op.name,
      mcpName: op.name,
      scope: "write",
      method: "post",
      path: `/api/v2/soc/bizcopilot/${op.name.replace(/^manage_/, "")}`,
      description: op.description,
      inputSchema: op.inputSchema,
      source:
        "suprasoc/doors/bizCopilotMcpTools.ts:SUPRASOC_BIZCOPILOT_OPERATIONS",
    }),
  );

const socBizOperations = (): OperationDeclaration[] =>
  // Uniform fields live on the one definition in the door home
  // (#7793); this catalogue reads them, never restates them.
  SUPRASOC_DOOR_OPERATIONS.map((op) =>
    defineOperation({
      capability: op.capability,
      slug: op.slug,
      operation: op.operation,
      apiName: op.apiName,
      mcpName: op.mcpName,
      scope: op.scope,
      method: op.method,
      path: op.path,
      description: op.description,
      inputSchema: op.inputSchema,
      outputSchema: op.outputSchema,
      source: op.source,
    }),
  );

const optionsCopilotOperations = (): OperationDeclaration[] =>
  OPTIONS_COPILOT_OPERATIONS.map((op) =>
    defineOperation({
      capability: "suprares",
      slug: "res",
      operation: op.name,
      apiName: op.name,
      mcpName: op.name,
      scope: "write",
      method: "post",
      path: `/api/v2/res/options-copilot/${op.name}`,
      description: op.description,
      inputSchema: op.inputSchema,
      source:
        "suprares/doors/optionsCopilotMcpTools.ts:OPTIONS_COPILOT_OPERATIONS",
    }),
  );

const stockCopilotOperations = (): OperationDeclaration[] =>
  STOCK_COPILOT_OPERATIONS.map((op) =>
    defineOperation({
      capability: "suprares",
      slug: "res",
      operation: op.name,
      apiName: op.name,
      mcpName: op.name,
      scope: op.scope === "mcp:write" ? "write" : "read",
      method: op.scope === "mcp:write" ? "post" : "get",
      path: `/api/v2/res/stock-copilot/${op.name}`,
      description: op.description,
      inputSchema: op.inputSchema,
      source: "suprares/doors/stockCopilotMcpTools.ts:STOCK_COPILOT_OPERATIONS",
    }),
  );

const tradingOperations = (): OperationDeclaration[] =>
  TRADING_OPERATIONS.map((op) =>
    defineOperation({
      capability: "supraexe",
      slug: "exe",
      operation: op.name,
      apiName: op.name,
      mcpName: op.name,
      scope: op.scope === "mcp:trade" ? "write" : "read",
      method: op.scope === "mcp:trade" ? "post" : "get",
      path: `/api/v2/exe/trading/${op.name}`,
      description: op.description,
      inputSchema: op.inputSchema,
      source: "supraexe/doors/tradingMcpTools.ts:TRADING_OPERATIONS",
    }),
  );

const optionsOperations = (): OperationDeclaration[] =>
  OPTIONS_OPERATIONS.map((op) =>
    defineOperation({
      capability: "suprares",
      slug: "options",
      operation: op.name.replace(/^options_/, ""),
      operationId: op.operationId,
      apiName: op.apiName,
      mcpName: op.mcpName,
      scope: op.scope,
      method: op.method,
      path: op.path,
      description: op.summary,
      inputSchema: op.requestBody ?? op.requestQuery,
      outputSchema: op.responseSchema,
      source: "suprares/doors/optionsRoutes.ts:OPTIONS_OPERATIONS",
    }),
  );

/**
 * The catalogue. One adapter call per capability family — never
 * a per-operation entry. Order is family order, then declaration
 * order inside each family.
 */
export const OPERATION_CATALOGUE: readonly OperationDeclaration[] = [
  ...tikOperations(),
  ...tapOperations(),
  ...payOperations(),
  ...pubOperations(),
  ...SUPRARSI_BROWSER_OPERATIONS.map((op) =>
    defineOperation({
      capability: "suprarsi",
      slug: "rsi",
      operation: op.name,
      apiName: op.name,
      mcpName: op.name,
      // Preserve served scope semantics: mcp:trade stays trade,
      // never downgraded to write/read.
      scope: op.scope.replace(/^mcp:/, "") as OperationScope,
      method: "post",
      path: `/api/v2/rsi/browser/${op.name}`,
      description: op.description,
      inputSchema: op.inputSchema,
      source:
        "suprarsi/doors/browserToolMcpTools.ts:SUPRARSI_BROWSER_OPERATIONS",
    }),
  ),
  ...secOperations(),
  ...screenerOperations(),
  ...SUPRASET_OPERATION_DECLARATIONS,
  ...SUPRALIN_OPERATION_DECLARATIONS,
  ...docOperations(),
  ...socOperations(),
  ...socBizOperations(),
  ...optionsCopilotOperations(),
  ...stockCopilotOperations(),
  ...tradingOperations(),
  ...optionsOperations(),
];

/** Picker-style read: all operations, or one capability slug's. */
export function operationEntries(slug?: string): OperationDeclaration[] {
  return slug
    ? OPERATION_CATALOGUE.filter((op) => op.slug === slug)
    : [...OPERATION_CATALOGUE];
}

/** Look up by actual or canonical api/mcp name; null when absent. */
export function operationEntry(name: string): OperationDeclaration | null {
  return (
    OPERATION_CATALOGUE.find(
      (op) =>
        op.apiName === name ||
        op.mcpName === name ||
        op.canonicalApiName === name ||
        op.canonicalMcpName === name,
    ) ?? null
  );
}

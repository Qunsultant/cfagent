// superseded-by: src/supra/suprareg/catalogue/operationCatalogue.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * Issue #7793 (foundation slice) — OPERATION_CATALOGUE: the ONE
 * platform registry of MCP/API operations, owned by SupraReg.
 *
 * Owner ruling: no commands/interaction layer; one platform
 * registry = SupraReg; new MCP/API operations must be
 * automatically added to the SupraReg catalogue. Mechanism: each
 * capability declares its operations ONCE in its own home
 * (*_GATEWAY_OPERATIONS / *_OPERATIONS); this aggregator holds ONE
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
 * capability gateway (handlers, server graph) — server-only.
 * So: declaration shape in ./operations.ts (pure, client-safe),
 * aggregator here behind `@supra/reg/operations`, read via
 * operationEntries()/operationEntry() in the pickerEntries
 * style. This module is deliberately NOT re-exported from
 * catalogue/index.ts (client) or the @supra/reg server barrel
 * (seeding consumers must not pull every capability gateway).
 *
 * Import routes follow existing precedents, one per capability:
 * barrels where the declaration is barrel-exported (@supra/tik,
 * @supra/sec, @supra/set, @supra/lin, @supra/doc — as
 * src/mcps/v2/server.ts already imports them), the gateway
 * subpath for SupraPub (@supra/pub/gateway), and the direct gateway
 * module for the screener (not barrel-exported, #5828 — same
 * route src/mcps/v2/server.ts uses).
 */
import { SUPRADOC_OPERATIONS } from "@supra/doc";
import { SUPRALIN_GATEWAY_OPERATIONS } from "@supra/lin";
import { SUPRAPUB_GATEWAY_OPERATIONS } from "@supra/pub/gateway";
import {
  SUPRASEC_GATEWAY_OPERATIONS,
  deriveSupraSecApiName,
  deriveSupraSecApiPath,
  deriveSupraSecMcpToolName,
  deriveSupraSecOperationRemainder,
} from "@supra/sec";
import { SUPRASOC_BIZCOPILOT_OPERATIONS } from "@supra/soc";
import { SUPRASET_ALL_GATEWAY_OPERATIONS } from "@supra/set";
import { SUPRATIK_GATEWAY_OPERATIONS } from "@supra/tik";
import { SUPRATAP_GATEWAY_OPERATIONS } from "@supra/tap/gateway";
import { SCREENER_OPERATIONS } from "../../suprares/gateway/screenerRoutes";
import {
  defineOperation,
  type OperationDeclaration,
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

const tikOperations = (): OperationDeclaration[] =>
  SUPRATIK_GATEWAY_OPERATIONS.map((op) =>
    defineOperation({
      capability: "supratik",
      slug: "tik",
      operation: op.operation,
      apiName: op.apiName,
      mcpName: op.mcpName,
      scope: op.scope,
      method: op.method,
      path: op.path,
      description: op.description,
      inputSchema: op.inputSchema,
      outputSchema: op.outputSchema,
      source: "supratik/gateway/operations.ts:SUPRATIK_GATEWAY_OPERATIONS",
    }),
  );

const tapOperations = (): OperationDeclaration[] =>
  SUPRATAP_GATEWAY_OPERATIONS.map((op) =>
    defineOperation({
      capability: "supratap",
      slug: "tap",
      operation: op.operation,
      apiName: op.apiName,
      mcpName: op.mcpName,
      scope: op.scope,
      method: op.method,
      path: op.path,
      description: op.description,
      inputSchema: op.inputSchema,
      outputSchema: op.outputSchema,
      source: "supratap/gateway/indexListGateways.ts:SUPRATAP_GATEWAY_OPERATIONS",
    }),
  );

const pubOperations = (): OperationDeclaration[] =>
  SUPRAPUB_GATEWAY_OPERATIONS.map((op) =>
    defineOperation({
      capability: "suprapub",
      slug: "pub",
      operation: op.name.replace(/^pub_/, ""),
      apiName: op.name,
      mcpName: op.name,
      scope: op.scope === "mcp:write" ? "write" : "read",
      method: op.method,
      path: op.path,
      description: op.description,
      inputSchema: op.inputSchema,
      outputSchema: op.outputSchema,
      source: "suprapub/gateway/operations.ts:SUPRAPUB_GATEWAY_OPERATIONS",
    }),
  );

const secOperations = (): OperationDeclaration[] =>
  SUPRASEC_GATEWAY_OPERATIONS.map((op) =>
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
      source: "suprasec/gateway/operations.ts:SUPRASEC_GATEWAY_OPERATIONS",
    }),
  );

const screenerOperations = (): OperationDeclaration[] =>
  SCREENER_OPERATIONS.map((op) =>
    defineOperation({
      capability: "suprares",
      slug: "screener",
      operation: op.name.replace(/^screener_/, ""),
      operationId: op.operationId,
      apiName: op.apiName,
      mcpName: op.mcpName,
      scope: op.scope,
      method: op.method,
      path: op.path,
      description: op.summary,
      inputSchema:
        op.mcpInputSchema ?? op.requestBody ?? op.requestQuery ?? op.requestParams,
      outputSchema: op.responseSchema,
      source: "suprares/gateway/screenerRoutes.ts:SCREENER_OPERATIONS",
    }),
  );

const docOperations = (): OperationDeclaration[] =>
  Object.entries(SUPRADOC_OPERATIONS).map(([operation, op]) =>
    defineOperation({
      capability: "supradoc",
      slug: "doc",
      operation,
      apiName: operation,
      mcpName: operation,
      scope: op.scope,
      method: op.method,
      path: op.path,
      description: op.description,
      inputSchema: op.input,
      outputSchema: op.output,
      source: "supradoc/gateway/schema.ts:SUPRADOC_OPERATIONS",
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
      source: "suprasoc/gateway/bizCopilotMcpTools.ts:SUPRASOC_BIZCOPILOT_OPERATIONS",
    }),
  );

const setOperations = (): OperationDeclaration[] =>
  SUPRASET_ALL_GATEWAY_OPERATIONS.map((op) =>
    defineOperation({
      capability: "supraset",
      slug: "set",
      operation: op.name.replace(/^set_/, ""),
      apiName: op.name,
      mcpName: op.name,
      scope: op.scope === "mcp:write" ? "write" : "read",
      method: op.method,
      path: op.path,
      description: op.description,
      inputSchema: op.inputSchema,
      source: "supraset/gateway/operations.ts:SUPRASET_ALL_GATEWAY_OPERATIONS",
    }),
  );

const linOperations = (): OperationDeclaration[] =>
  SUPRALIN_GATEWAY_OPERATIONS.map((op) =>
    defineOperation({
      capability: "supralin",
      slug: "lin",
      operation: op.name.replace(/^lin_/, ""),
      apiName: op.name,
      mcpName: op.name,
      scope: op.scope === "mcp:write" ? "write" : "read",
      method: op.method,
      path: op.path,
      description: op.description,
      inputSchema: op.inputSchema,
      source: "supralin/gateway/operations.ts:SUPRALIN_GATEWAY_OPERATIONS",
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
  ...pubOperations(),
  ...secOperations(),
  ...screenerOperations(),
  ...setOperations(),
  ...linOperations(),
  ...docOperations(),
  ...socOperations(),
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

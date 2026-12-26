/**
 * The served MCP catalogue (#6438, sub-issue of #6266).
 *
 * One server catalogue, consumed by every surface: the Tools tab, the
 * chat Endpoints tab (McpApiExplorer), and the IAAA admin MCP tab all
 * read GET /api/v2/mcp/catalogs instead of the hand-maintained
 * `src/client/mcpEndpointsData.ts`. A newly registered tool appears in
 * every surface after deploy, with no client-file edit.
 *
 * The catalogue is built from the live registries — nothing here is a
 * second list:
 *  - tools: MCP_TOOLS — the exact served discovery registry (the explicit
 *    PLATFORM_MCP_TOOLS array, #7829, plus generated SupraRes tools,
 *    which are deliberately NOT platform commands, #7793) — each with its permission scope
 *    (resolveToolScope). The scope is the catalogue's grouping: the
 *    server defines it, the client displays it.
 *  - resources: MCP_RESOURCES; prompts: MCP_PROMPTS (both already
 *    server-side arrays in ./index, served as-is).
 *  - server: MCP_SERVER_INFO (name, title, version, protocol version).
 *
 * No tool, resource, or prompt is added, renamed, or described here.
 * Per-tool sync/async decisions are NOT this module's business — that
 * is the #6266 parity fix, which reads this catalogue.
 */
import {
  MCP_PROMPTS,
  MCP_RESOURCES,
  MCP_SERVER_INFO,
  MCP_TOOLS,
  type MCPPromptDefinition,
  type MCPResourceDefinition,
  type MCPToolDefinition,
} from "./index";
import { resolveToolScope, type McpScope } from "@supra/sec/authz/mcpPermissionPorts";
import { operationEntries } from "../../supra/suprareg/catalogue/operationCatalogue";

/** Served operation entry, derived from SupraReg OPERATION_CATALOGUE. */
export interface ServedOperationEntry {
  id: string;
  name: string;
  capability: string;
  method: string;
  path: string;
  summary: string;
  mcpTool: string;
  scope: string;
}

export interface ServedMcpTool {
  name: string;
  description: string;
  inputSchema: MCPToolDefinition["inputSchema"];
  /** Permission scope; null only for a tool with no scope declaration. */
  scope: McpScope | null;
}

export interface ServedMcpCatalog {
  server: {
    name: string;
    title: string;
    version: string;
    protocolVersion: string;
  };
  tools: ServedMcpTool[];
  /** Generated operation catalogues registered in SupraReg (#7949). */
  operations: ServedOperationEntry[];
  resources: MCPResourceDefinition[];
  prompts: MCPPromptDefinition[];
}

/**
 * Builds the catalogue from the explicit tool array. Pure derivation —
 * the same tool/handler data the MCP transport serves.
 */
export function buildMcpCatalog(): ServedMcpCatalog {
  return {
    server: {
      name: MCP_SERVER_INFO.name,
      title: MCP_SERVER_INFO.title,
      version: MCP_SERVER_INFO.version,
      protocolVersion: MCP_SERVER_INFO.protocolVersion,
    },
    // #7838: one served registry — catalogue == MCP_TOOLS exactly,
    // explicit-array commands and generated tools alike, no second list.
    tools: MCP_TOOLS.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
      scope: resolveToolScope(tool.name),
    })),
    operations: operationEntries().map((op) => ({
      id: op.apiName,
      name: op.apiName,
      capability: op.capability,
      method: op.method,
      path: op.path,
      summary: op.description,
      mcpTool: op.mcpName,
      scope: op.scope,
    })),
    resources: [...MCP_RESOURCES],
    prompts: [...MCP_PROMPTS],
  };
}

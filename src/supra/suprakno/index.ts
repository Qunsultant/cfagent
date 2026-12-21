/**
 * SupraKno public surface — the ONE capability barrel
 * (docs/supra/suprahub.md §4: one barrel per capability,
 * implementation under src/supra/suprakno/).
 *
 * Owner: WisHub (CDO). SupraKno: institutional memory: reports, search, stored knowledge.
 *
 * #7793: the KNOWLEDGE/WEB operations (knowledge_search,
 * query_platform_knowledge, execute_nlq, web_search, web_fetch,
 * ai_search_financial_docs, ai_search_agent_search) register
 * directly from this home — api_kno_* REST + mcp_kno_* MCP from the
 * one doors/operations registry. Consumers import via @supra/kno
 * only; no deep imports into capability internals.
 */
export { SUPRAKNO_IDENTITY } from "./core/identity";
export {
  SUPRAKNO_SLUG,
  SUPRAKNO_DOOR_OPERATIONS,
  SUPRAKNO_DOOR_CATALOGUE,
  SUPRAKNO_MCP_TOOL_METADATA,
  knoApiNameFor,
  knoMcpNameFor,
  knoOutputSchema,
  registerSupraKnoMcpTools,
  type KnoDoorOperation,
  type KnoOutput,
} from "./doors/operations";
export type { KnoDoorContext } from "./ports/context";

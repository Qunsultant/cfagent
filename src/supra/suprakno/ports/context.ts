/**
 * SupraKno door context port (#7793). The one context every Kno
 * operation receives from either door (api_kno_* REST or mcp_kno_*
 * MCP): the Worker env, the verified caller login (never a tool
 * argument — report results are served only to their owner, #2246),
 * an audit sink, and the optional scoped-mode carriers the legacy
 * commands read from McpToolContext. Unset carriers fall through to
 * env, exactly as the command layer behaved.
 */
import type { Env } from "../../../types";
import type { KnowledgeScopedModes } from "../../../config/knowledgeMemoryModes";
import type { NlqScopedModes } from "../../../config/nlqModes";
import type { DatabaseORM } from "../../../data/ormFacade";

export interface KnoDoorContext {
  env: Env;
  /** Verified caller login; absent = report results withheld. */
  callerLogin?: string;
  /** Host session id (legacy NLQ identity carrier); defaults to callerLogin. */
  sessionId?: string;
  audit: (type: string, agent: string, payload: Record<string, unknown>) => void;
  scopedKnowledgeModes?: KnowledgeScopedModes;
  scopedNlqModes?: NlqScopedModes;
  /**
   * NLQ execution ports. The v2 doors bind neither today (the legacy
   * v2 legacy-tool path likewise bound no orm, so execute_nlq failed
   * loud there); a host that owns an orm/facade injects it here.
   * Absent both, execute_nlq answers the coded
   * `nlq_execution_unavailable` refusal — never a fabricated result.
   */
  orm?: DatabaseORM;
  facade?: { executeNlq: (query: string) => Promise<unknown> };
}

export const noopKnoAudit: KnoDoorContext["audit"] = () => {};

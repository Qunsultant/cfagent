/**
 * #1644 (parent #1638, doc §8): the REST → IMcpToolCommand bridge.
 *
 * Reduced REST handlers execute through the explicit domain tool array instead of
 * re-implementing the query: one execution path per command, with the
 * route keeping only transport concerns (body/query parsing, REST-contract
 * defaults, response shaping, error-status mapping) and its position in
 * routeRequest's sequential matching (auth/session unchanged).
 *
 * Two context shapes, one rule: a command reduced here MUST NOT read
 * context.env or context.facade (verified per command in the #1644 issue
 * map). Commands that need the facade (e.g. get_payment_gateways) go
 * through executeDomainMcpTool with an explicit McpSystemFacade
 * supplied by the route — see payments.ts. This bridge is for the
 * env-free commands only, so route contexts that carry no env
 * (schema, ads/revenue, audit, memory) need no new required fields and
 * existing test literals keep typechecking.
 *
 * #7827 item 6 / #7829: dispatch is direct over the explicit
 * DOMAIN_MCP_TOOLS array — no PlatformCommandRegistry state, and
 * importing this module registers nothing.
 */
import { DOMAIN_MCP_TOOLS } from "../../../services/platformDomainCommands";
import { isSupraPayToolName, SUPRAPAY_HANDLERS } from "@supra/pay";
import { DetailedBusinessError } from "../../../outcomes/outcomeAspects";
import { executeMcpToolCommand, findMcpTool } from "../../../services/mcpToolDispatch";
import type { DatabaseORM } from "../../../orm";
import type { McpToolContext } from "../../../patterns/interfaces";

/** The pieces a reduced route already carries; env stays optional. */
export interface RestToolParts {
  orm?: DatabaseORM;
  sessionId: string;
  audit: McpToolContext["audit"];
  env?: unknown;
  scopedModes?: McpToolContext["scopedModes"];
  /** #1722: NLQ_MODE session/user carriers, forwarded to the tool context. */
  scopedNlqModes?: McpToolContext["scopedNlqModes"];
  /** #1723: KNOWLEDGE_MODE / MEMORY_READ_MODE carriers, forwarded likewise. */
  scopedKnowledgeModes?: McpToolContext["scopedKnowledgeModes"];
  scopedMemoryModes?: McpToolContext["scopedMemoryModes"];
  /** #1728: agentic-payments carriers, forwarded likewise. */
  scopedPaymentsModes?: McpToolContext["scopedPaymentsModes"];
  /** #5041: internal schema admin routes may query unlisted tables. */
  allowUnlistedTables?: boolean;
}

/**
 * Build the tool context for a reduced route. The env cast is contained
 * here by design: env-free commands never read it, and any future
 * facade-reading reduction must use executeDomainMcpTool instead of this bridge.
 */
export function restToolContext(parts: RestToolParts): McpToolContext {
  return {
    env: parts.env as McpToolContext["env"],
    orm: parts.orm,
    sessionId: parts.sessionId,
    audit: parts.audit,
    scopedModes: parts.scopedModes,
    scopedNlqModes: parts.scopedNlqModes,
    scopedKnowledgeModes: parts.scopedKnowledgeModes,
    scopedMemoryModes: parts.scopedMemoryModes,
    scopedPaymentsModes: parts.scopedPaymentsModes,
    ...(parts.allowUnlistedTables ? { allowUnlistedTables: true } : {}),
  } as McpToolContext;
}

/** Execute one registered command with a route-built context. */
export async function runRestTool(
  name: string,
  input: Record<string, unknown>,
  parts: RestToolParts,
): Promise<unknown> {
  // #8030 successor: SupraPay operations are one-definitions, not
  // domain commands; dispatch directly to the core handler.
  if (isSupraPayToolName(name)) {
    return SUPRAPAY_HANDLERS[name](input, restToolContext(parts));
  }
  const command = findMcpTool(DOMAIN_MCP_TOOLS, name);
  if (!command) {
    throw new DetailedBusinessError(
      "FAILURE_UNEXPECTED_ERROR",
      `MCP Tool '${name}' is not registered`,
    );
  }
  return executeMcpToolCommand(command, input, restToolContext(parts));
}

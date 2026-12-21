/**
 * SupraMkt ports (#7793) — the market/broker operation port.
 * Broker adapters (broker-specific / selected-broker
 * services under src/trading + src/services) stay behind the core
 * operation bodies; doors consume only this port shape.
 * Tenant, broker and user are three distinct things: the caller
 * carries the user login, tenant resolution stays in the core
 * bodies' existing resolvers, and the broker is the operation's
 * own selection — never a fallback to another broker.
 */
import type { McpToolContext } from "../../../patterns/interfaces";
import type { McpScope } from "@supra/sec/authz/mcpPermissionPorts";

/** Authenticated caller resolved once at the door (never from input). */
export interface SupraMktCaller {
  userLogin: string;
  principalKind: string;
}

/** Host-supplied context carriers forwarded unchanged to the core. */
export interface SupraMktContextOverrides {
  sessionId?: string;
  audit?: McpToolContext["audit"];
  principal?: McpToolContext["principal"];
  actingLogin?: McpToolContext["actingLogin"];
  traceparent?: McpToolContext["traceparent"];
  permissionPort?: McpToolContext["permissionPort"];
  permissionDecisionSink?: McpToolContext["permissionDecisionSink"];
  executionContext?: McpToolContext["executionContext"];
  orm?: McpToolContext["orm"];
  storage?: McpToolContext["storage"];
  readSettingRaw?: McpToolContext["readSettingRaw"];
  scopedEtradeModes?: McpToolContext["scopedEtradeModes"];
  scopedMarketDataModes?: McpToolContext["scopedMarketDataModes"];
  asyncJobId?: string;
  signal?: AbortSignal;
}

/** One market/broker operation body (moved core, #7793). */
export interface SupraMktOperationPort {
  readonly name: string;
  readonly description: string;
  readonly zodSchema: { parse: (value: unknown) => unknown };
  execute(input: never, context: McpToolContext): Promise<unknown>;
}

export type SupraMktScope = Extract<
  McpScope,
  "mcp:read" | "mcp:write" | "mcp:trade"
>;

export const SUPRAMKT_PORTS = ["market-broker-operations"] as const;

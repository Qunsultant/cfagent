/**
 * SupraMkt adapters (#7793) — host-context adapter for the doors.
 * Builds the one tool context the moved core bodies execute with
 * and runs every operation through the SupraSec permission gate
 * (scope check before execution, per-execution isolation), exactly
 * as the retired PlatformCommandRegistry gate runner did. No
 * command registry, no SupraFlo, no fallback broker: the core
 * body resolves its selected broker/mode or refuses by name, and
 * order outcomes stay honest (FILLED only on explicit broker
 * success inside the core bodies).
 */
import {
  createProductionMcpPermissionPort,
  executeWithPermissionGate,
  type McpPrincipal,
} from "@supra/sec/authz/mcpPermissionPorts";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import { McpSystemFacade } from "../../../patterns/facade";
import type { McpToolContext } from "../../../patterns/interfaces";
import type { Env } from "../../../types";
import type {
  SupraMktCaller,
  SupraMktContextOverrides,
  SupraMktOperationPort,
} from "../ports";

export const SUPRAMKT_ADAPTERS = ["host-context"] as const;

const defaultPermissionPort = createProductionMcpPermissionPort();

function principalFor(
  caller: SupraMktCaller,
  overrides: SupraMktContextOverrides,
): McpPrincipal {
  if (overrides.principal) return overrides.principal;
  return {
    kind: caller.principalKind === "session" ? "session" : "api-key",
    login: caller.userLogin,
  };
}

/** Build the execution context for one door call. */
export function buildSupraMktToolContext(
  env: Env,
  caller: SupraMktCaller,
  overrides: SupraMktContextOverrides = {},
): McpToolContext {
  const sessionId = overrides.sessionId ?? caller.userLogin;
  return {
    env,
    orm: overrides.orm as McpToolContext["orm"],
    sessionId,
    audit: overrides.audit ?? (() => {}),
    principal: principalFor(caller, overrides),
    actingLogin: overrides.actingLogin ?? (() => caller.userLogin),
    traceparent: overrides.traceparent,
    permissionPort: overrides.permissionPort,
    permissionDecisionSink:
      overrides.permissionDecisionSink ?? createObservabilitySink(env),
    executionContext: overrides.executionContext,
    storage: overrides.storage,
    readSettingRaw: overrides.readSettingRaw,
    scopedEtradeModes: overrides.scopedEtradeModes,
    scopedMarketDataModes: overrides.scopedMarketDataModes,
    asyncJobId: overrides.asyncJobId,
    signal: overrides.signal,
    facade: new McpSystemFacade(env, overrides.orm, sessionId),
  } as McpToolContext;
}

/**
 * Execute one operation through the permission gate. The gate
 * resolves the declared scope by the mcp_mkt_* tool name; a
 * refused call never reaches the broker.
 */
export async function executeSupraMktOperation(
  toolName: string,
  operation: SupraMktOperationPort,
  env: Env,
  input: unknown,
  caller: SupraMktCaller,
  overrides: SupraMktContextOverrides = {},
): Promise<unknown> {
  const context = buildSupraMktToolContext(env, caller, overrides);
  const port = context.permissionPort ?? defaultPermissionPort;
  const principal = context.principal ?? {
    kind: "system" as const,
    login: null,
  };
  return executeWithPermissionGate({
    port,
    principal,
    toolName,
    sessionId: context.sessionId,
    audit: context.audit,
    decisionSink: context.permissionDecisionSink,
    executionContext: context.executionContext,
    run: (executionId) =>
      operation.execute(input as never, { ...context, executionId }),
  });
}

/**
 * @deprecated Superseded by explicit PLATFORM_MCP_TOOLS / DOMAIN_MCP_TOOLS arrays + stateless src/services/mcpToolDispatch.ts (#7827 item 6 / #7829, 2026-12-18).
 * Archived path-mirrored per gitops §22 / deprecation lifecycle;
 * zero callers both ways (no imports of this module remain in src/
 * or tests/, and it calls nothing). Never a fallback or bridge.
 */
/**
 * Issue #6769 (Epic #6765, Slice 2 — FS-3 Services):
 * Neutral platform command registry (`PlatformCommandRegistry`) and facade
 * executor (`executePlatformCommand`) so REST routes (`restToolBridge.ts`,
 * `payments.ts`) and MCP servers share one GoF Command registry without DO
 * routes importing `src/mcps/`.
 */
import type { AsyncJobSubmission, Env } from "../types";
import type { DatabaseORM } from "../orm";
import type { IMcpToolCommand, McpToolContext } from "../patterns/interfaces";
import { zodSchemaToJsonSchema } from "../api/commercialSchemas";
import { McpSystemFacade } from "../patterns/facade";
import { createObservabilitySink } from "../observability/createObservabilityPorts";
import type { ObservabilitySink } from "../observability/observabilityPorts";
import type { ExecutionContext } from "@supra/sec/gateway/executionContext";

export type PermissionGateRunner = (args: {
  toolName: string;
  input: unknown;
  context: McpToolContext;
  command: IMcpToolCommand;
}) => Promise<unknown>;

export type ScopeDeclarator = (toolName: string, scope: unknown) => void;

export class PlatformCommandRegistry {
  protected static tools: Map<string, IMcpToolCommand> = new Map();
  private static gateRunner: PermissionGateRunner | null = null;
  private static scopeDeclarator: ScopeDeclarator | null = null;

  static setPermissionGateRunner(runner: PermissionGateRunner): void {
    this.gateRunner = runner;
  }

  static setScopeDeclarator(declarator: ScopeDeclarator): void {
    this.scopeDeclarator = declarator;
  }

  static registerTool(command: IMcpToolCommand, scope?: unknown): void {
    if (scope !== undefined && this.scopeDeclarator) {
      this.scopeDeclarator(command.name, scope);
    }
    this.tools.set(command.name, command);
  }

  static getTool(name: string): IMcpToolCommand | undefined {
    return this.tools.get(name);
  }

  static getAllTools(): IMcpToolCommand[] {
    return Array.from(this.tools.values());
  }

  static getToolDefinitions(): Array<{ name: string; description: string; inputSchema: any }> {
    return Array.from(this.tools.values()).map((tool) => ({
      name: tool.name,
      description: tool.description,
      // #7055 (G1 of #6439): the advertised inputSchema is DERIVED from the
      // tool's one zod schema — never a hand-written literal. The zod side
      // is the single source; the catalogue, the MCP transport, and the
      // turn tools all read this derivation.
      inputSchema: zodSchemaToJsonSchema(tool.zodSchema),
    }));
  }

  static async executeTool(name: string, input: any, context: McpToolContext): Promise<any> {
    const command = this.tools.get(name);
    if (!command) {
      throw new Error(`MCP Tool '${name}' is not registered`);
    }
    if (this.gateRunner) {
      return this.gateRunner({ toolName: name, input, context, command });
    }
    const principal = context.principal ?? { kind: "system" as const, login: null };
    if (principal.kind !== "system" && !context.permissionPort) {
      throw new Error(
        `Tool permission gate is not initialized for non-system principal '${principal.kind}' on tool '${name}'.`,
      );
    }
    return command.execute(input, { ...context, executionId: crypto.randomUUID() });
  }
}

export interface PlatformCommandExecutionInput {
  env: Env;
  orm?: DatabaseORM;
  sessionId: string;
  principal?: McpToolContext["principal"];
  actingLogin?: () => string | undefined;
  traceparent?: () => string | undefined;
  permissionPort?: McpToolContext["permissionPort"];
  permissionDecisionSink?: ObservabilitySink;
  executionContext?: ExecutionContext;
  scopedNlqModes?: McpToolContext["scopedNlqModes"];
  scopedKnowledgeModes?: McpToolContext["scopedKnowledgeModes"];
  scopedMemoryModes?: McpToolContext["scopedMemoryModes"];
  scopedJobListModes?: McpToolContext["scopedJobListModes"];
  scopedPaymentsModes?: McpToolContext["scopedPaymentsModes"];
  scopedGoalChainModes?: McpToolContext["scopedGoalChainModes"];
  storage?: McpToolContext["storage"];
  asyncJobId?: string;
  signal?: AbortSignal;
  audit: McpToolContext["audit"];
  submitJob?: (job: AsyncJobSubmission) => Promise<{
    jobId: string;
    status: "queued";
    statusUrl: string;
  }>;
  getJob?: (jobId: string) => unknown | Promise<unknown>;
  listJobs?: () => unknown[] | Promise<unknown[]>;
}

export async function executePlatformCommand(
  toolName: string,
  args: Record<string, any>,
  input: PlatformCommandExecutionInput,
): Promise<any> {
  const facade = new McpSystemFacade(input.env, input.orm, input.sessionId);
  return PlatformCommandRegistry.executeTool(toolName, args, {
    ...(input as unknown as McpToolContext),
    facade,
    permissionDecisionSink:
      input.permissionDecisionSink ?? createObservabilitySink(input.env),
  });
}

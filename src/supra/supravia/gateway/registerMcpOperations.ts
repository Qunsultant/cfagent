/**
 * Issue #8167 (SupraVia #7677) — the ONE framework operation wrapper.
 *
 * Every MCP operation registers through here: direct server.registerTool
 * on the one canonical MCP server (transport stays Hono +
 * @hono/mcp StreamableHTTPTransport in src/mcps/v2/server.ts),
 * with the cross-cutting chain owned once instead of hand-rolled
 * per capability:
 *  - SupraSec gate: authorizeMcpToolCall with the production
 *    permission port. Registration refuses when the declared
 *    auth.scope disagrees with SupraSec's static scope for the
 *    tool name (resolveToolScope) — a operation cannot widen, narrow,
 *    or invent its own gate, and an undeclared tool never
 *    registers. Public operations (explicit reason in the declaration)
 *    must have NO static scope; a scoped tool can never be
 *    redeclared public.
 *  - SDK zod validation of the declared input schema (the MCP
 *    SDK validates before the handler; no re-parse here or in
 *    the operation handler — supravia-SW-11).
 *  - OTEL span per call (trace.getTracer, the verificationAspect
 *    idiom over src/supra/supraobs/core/otelTraces.ts providers):
 *    operation/capability/scope/hitl/execution attributes only — never
 *    arguments, payloads, or identities.
 *  - Audit exactly once: gate and handler audit events are
 *    collected and forwarded once each to the injected audit
 *    sink; the wrapper emits no generic event of its own, so a
 *    migrated operation's audit parity is preserved (no double audit).
 *    Default sink is the real observability path (structured
 *    logger over createObservabilitySink) — the migrated path
 *    never audits into a no-op (supravia-SW-11).
 *  - Queued-vs-sync dispatch from the declaration: execution
 *    "supraflo" submits through the injected SupraFlo queue port
 *    when the D1 binding is present, exactly as the hand-rolled
 *    operations did; otherwise the handler runs synchronously. The
 *    queue port is injected so this framework module never imports
 *    the SupraFlo job store (ports-only, no cycle through the
 *    @supra/via barrel).
 *
 * Identity comes only from the verified caller (transport already
 * failed closed with 401 upstream); the wrapper never sees,
 * stores, or forwards secrets/tokens — credentials stay SupraSec.
 * HITL mode is copied from the declaration into span attributes
 * and is never dropped or downgraded by registration.
 */
import { SpanStatusCode, trace } from "@opentelemetry/api";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Env } from "../../../types";
import type { McpToolContext } from "../../../patterns/interfaces";
import {
  authorizeMcpToolCall,
  createProductionMcpPermissionPort,
  resolveToolScope,
} from "@supra/sec/authz/mcpPermissionPorts";
import { createObservabilitySink } from "../../supraobs/ports/createObservabilityPorts";
import { createStructuredLogger } from "../../supraobs/core/structuredLogger";
import { OperationDefinitionError, type AnyOperationDeclaration } from "./defineOperation";

export interface OperationCaller {
  userLogin: string;
  principalKind?: string;
}

/** One collected audit event, forwarded exactly once. */
export interface OperationAuditEvent {
  type: string;
  agent: string;
  payload: Record<string, unknown>;
}

/**
 * SupraFlo queue submission port, injected by the operation's home
 * (which owns the job-store adapter). Returns the queued-job
 * payload the caller receives, verbatim.
 */
export type SubmitQueuedOperationJob = (input: {
  env: Env;
  ownerLogin: string;
  toolName: string;
  payload: { toolName: string; arguments: unknown };
  runner: () => Promise<unknown>;
}) => Promise<unknown>;

export interface RegisterMcpOperationsDeps {
  /** Test seam; production is the SupraSec gate. */
  authorize?: typeof authorizeMcpToolCall;
  /** Test seam; production resolves SupraSec's static scope table. */
  resolveScope?: typeof resolveToolScope;
  /** Audit sink override (tests); default is the observability sink. */
  audit?: (event: OperationAuditEvent) => void;
  /** Required for execution:"supraflo" operations to queue (see header). */
  submitQueued?: SubmitQueuedOperationJob;
}

function assertRegistrable(
  operation: AnyOperationDeclaration,
  resolveScope: typeof resolveToolScope,
): void {
  const staticScope = resolveScope(operation.mcpName);
  if ("public" in operation.auth) {
    if (staticScope !== null) {
      throw new OperationDefinitionError(
        `operation ${operation.mcpName}: declared public but SupraSec scopes it ${staticScope} — refusing to register an ungated scoped tool (${operation.source})`,
      );
    }
    return;
  }
  if (staticScope === null) {
    throw new OperationDefinitionError(
      `operation ${operation.mcpName}: no SupraSec scope declaration — refusing to register an unscoped tool (${operation.source})`,
    );
  }
  if (staticScope !== operation.auth.scope) {
    throw new OperationDefinitionError(
      `operation ${operation.mcpName}: declared auth.scope ${operation.auth.scope} disagrees with SupraSec ${staticScope} — generation never widens or narrows the gate (${operation.source})`,
    );
  }
}

/**
 * Register declared operations directly on the one MCP server.
 * Duplicate names and gate disagreements throw at registration
 * (server construction), never at call time.
 */
export function registerMcpOperations(
  server: McpServer,
  env: Env,
  caller: OperationCaller,
  operations: readonly AnyOperationDeclaration[],
  deps: RegisterMcpOperationsDeps = {},
): void {
  const authorize = deps.authorize ?? authorizeMcpToolCall;
  const resolveScope = deps.resolveScope ?? resolveToolScope;
  const seen = new Set<string>();
  for (const operation of operations) {
    if (seen.has(operation.mcpName)) {
      throw new OperationDefinitionError(
        `operation ${operation.mcpName}: duplicate declaration in one registration (${operation.source})`,
      );
    }
    seen.add(operation.mcpName);
    assertRegistrable(operation, resolveScope);

    server.registerTool(
      operation.mcpName,
      { description: operation.description, inputSchema: operation.inputSchema },
      async (args: unknown) => {
        const auditEvents: OperationAuditEvent[] = [];
        const collectAudit = (type: string, agent: unknown, payload: Record<string, unknown>) => {
          auditEvents.push({
            type,
            agent: typeof agent === "string" ? agent : String(agent),
            payload,
          });
        };
        const tracer = trace.getTracer("supravia.gateway");
        try {
          return await tracer.startActiveSpan(`operation:${operation.mcpName}`, async (span) => {
            span.setAttributes({
              "supravia.operation.name": operation.mcpName,
              "supravia.operation.capability": operation.capability,
              "supravia.operation.auth_scope":
                "public" in operation.auth ? "public" : operation.auth.scope,
              "supravia.operation.hitl": operation.hitl,
              "supravia.operation.execution": operation.execution,
            });
            try {
              if (!("public" in operation.auth)) {
                await authorize(
                  createProductionMcpPermissionPort(),
                  {
                    kind:
                      caller.principalKind === "session"
                        ? ("session" as const)
                        : ("api-key" as const),
                    login: caller.userLogin,
                  },
                  operation.mcpName,
                  {
                    sessionId: caller.userLogin,
                    audit: collectAudit,
                    decisionSink: createObservabilitySink(env),
                  },
                );
              }
              const parsed = (args ?? {}) as never; // SDK already validated inputSchema
              const context = {
                env,
                sessionId: caller.userLogin,
                actingLogin: () => caller.userLogin,
                audit: collectAudit,
              } as unknown as McpToolContext;
              const runSync = () => operation.handler(parsed as never, context);
              const rawEnv = env as unknown as { AGENT_DB?: unknown } | undefined;
              const result =
                operation.execution === "supraflo" && rawEnv?.AGENT_DB && deps.submitQueued
                  ? await deps.submitQueued({
                      env,
                      ownerLogin: caller.userLogin,
                      toolName: operation.mcpName,
                      payload: { toolName: operation.mcpName, arguments: args ?? {} },
                      runner: runSync,
                    })
                  : await runSync();
              span.setStatus({ code: SpanStatusCode.OK });
              return {
                content: [
                  {
                    type: "text" as const,
                    text: typeof result === "string" ? result : JSON.stringify(result),
                  },
                ],
              };
            } catch (error) {
              span.setStatus({
                code: SpanStatusCode.ERROR,
                message: error instanceof Error ? error.name : "operation_error",
              });
              throw error;
            } finally {
              span.end();
            }
          });
        } finally {
          // Audit exactly once: each collected gate/handler event
          // is forwarded a single time, on success and on refusal.
          const auditSink =
            deps.audit ??
            ((event: OperationAuditEvent) =>
              createStructuredLogger(createObservabilitySink(env), {
                component: "supravia.gateway",
                actorId: caller.userLogin,
              }).info("operation.audit", {
                type: event.type,
                agent: event.agent,
                ...event.payload,
              }));
          for (const event of auditEvents) auditSink(event);
        }
      },
    );
  }
}

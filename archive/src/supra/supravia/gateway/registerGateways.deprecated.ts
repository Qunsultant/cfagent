/**
 * @deprecated Superseded by the one Hono middleware gateway
 * (src/supra/supravia/gateway/, #8769): defineOperation +
 * registerApiOperations/registerMcpOperations. Archived
 * path-mirrored with content preserved (gitops §22).
 * superseded-by: src/supra/supravia/gateway/defineOperation.ts
 */
/**
 * Issue #8167 (SupraVia #7677) — the ONE framework gateway wrapper.
 *
 * Every MCP gateway registers through here: direct server.registerTool
 * on the one canonical MCP server (transport stays Hono +
 * @hono/mcp StreamableHTTPTransport in src/mcps/v2/server.ts),
 * with the cross-cutting chain owned once instead of hand-rolled
 * per capability:
 *  - SupraSec gate: authorizeMcpToolCall with the production
 *    permission port. Registration refuses when the declared
 *    auth.scope disagrees with SupraSec's static scope for the
 *    tool name (resolveToolScope) — a gateway cannot widen, narrow,
 *    or invent its own gate, and an undeclared tool never
 *    registers. Public gateway (explicit reason in the declaration)
 *    must have NO static scope; a scoped tool can never be
 *    redeclared public.
 *  - SDK zod validation of the declared input schema (the MCP
 *    SDK validates before the handler; no re-parse here or in
 *    the gateway handler — supravia-SW-11).
 *  - OTEL span per call (trace.getTracer, the verificationAspect
 *    idiom over src/observability/otelTraces.ts providers):
 *    gateway/capability/scope/hitl/execution attributes only — never
 *    arguments, payloads, or identities.
 *  - Audit exactly once: gate and handler audit events are
 *    collected and forwarded once each to the injected audit
 *    sink; the wrapper emits no generic event of its own, so a
 *    migrated gateway's audit parity is preserved (no double audit).
 *    Default sink is the real observability path (structured
 *    logger over createObservabilitySink) — the migrated path
 *    never audits into a no-op (supravia-SW-11).
 *  - Queued-vs-sync dispatch from the declaration: execution
 *    "supraflo" submits through the injected SupraFlo queue port
 *    when the D1 binding is present, exactly as the hand-rolled
 *    gateway did; otherwise the handler runs synchronously. The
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
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { GatewayDeclarationError, type AnyGatewayDeclaration } from "./defineGateway";

export interface GatewayCaller {
  userLogin: string;
  principalKind?: string;
}

/** One collected audit event, forwarded exactly once. */
export interface GatewayAuditEvent {
  type: string;
  agent: string;
  payload: Record<string, unknown>;
}

/**
 * SupraFlo queue submission port, injected by the gateway's home
 * (which owns the job-store adapter). Returns the queued-job
 * payload the caller receives, verbatim.
 */
export type SubmitQueuedGatewayJob = (input: {
  env: Env;
  ownerLogin: string;
  toolName: string;
  payload: { toolName: string; arguments: unknown };
  runner: () => Promise<unknown>;
}) => Promise<unknown>;

export interface RegisterGatewaysDeps {
  /** Test seam; production is the SupraSec gate. */
  authorize?: typeof authorizeMcpToolCall;
  /** Test seam; production resolves SupraSec's static scope table. */
  resolveScope?: typeof resolveToolScope;
  /** Audit sink override (tests); default is the observability sink. */
  audit?: (event: GatewayAuditEvent) => void;
  /** Required for execution:"supraflo" gateway to queue (see header). */
  submitQueued?: SubmitQueuedGatewayJob;
}

function assertRegistrable(gateway: AnyGatewayDeclaration, resolveScope: typeof resolveToolScope): void {
  const staticScope = resolveScope(gateway.mcpName);
  if ("public" in gateway.auth) {
    if (staticScope !== null) {
      throw new GatewayDeclarationError(
        `gateway ${gateway.mcpName}: declared public but SupraSec scopes it ${staticScope} — refusing to register an ungated scoped tool (${gateway.source})`,
      );
    }
    return;
  }
  if (staticScope === null) {
    throw new GatewayDeclarationError(
      `gateway ${gateway.mcpName}: no SupraSec scope declaration — refusing to register an unscoped tool (${gateway.source})`,
    );
  }
  if (staticScope !== gateway.auth.scope) {
    throw new GatewayDeclarationError(
      `gateway ${gateway.mcpName}: declared auth.scope ${gateway.auth.scope} disagrees with SupraSec ${staticScope} — generation never widens or narrows the gate (${gateway.source})`,
    );
  }
}

/**
 * Register declared gateway directly on the one MCP server.
 * Duplicate names and gate disagreements throw at registration
 * (server construction), never at call time.
 */
export function registerGateways(
  server: McpServer,
  env: Env,
  caller: GatewayCaller,
  gateway: readonly AnyGatewayDeclaration[],
  deps: RegisterGatewaysDeps = {},
): void {
  const authorize = deps.authorize ?? authorizeMcpToolCall;
  const resolveScope = deps.resolveScope ?? resolveToolScope;
  const seen = new Set<string>();
  for (const gateway of gateway) {
    if (seen.has(gateway.mcpName)) {
      throw new GatewayDeclarationError(
        `gateway ${gateway.mcpName}: duplicate declaration in one registration (${gateway.source})`,
      );
    }
    seen.add(gateway.mcpName);
    assertRegistrable(gateway, resolveScope);

    server.registerTool(
      gateway.mcpName,
      { description: gateway.description, inputSchema: gateway.inputSchema },
      async (args: unknown) => {
        const auditEvents: GatewayAuditEvent[] = [];
        const collectAudit = (type: string, agent: unknown, payload: Record<string, unknown>) => {
          auditEvents.push({
            type,
            agent: typeof agent === "string" ? agent : String(agent),
            payload,
          });
        };
        const tracer = trace.getTracer("supravia.gateway");
        try {
          return await tracer.startActiveSpan(`gateway:${gateway.mcpName}`, async (span) => {
            span.setAttributes({
              "supravia.gateway.name": gateway.mcpName,
              "supravia.gateway.capability": gateway.capability,
              "supravia.gateway.auth_scope": "public" in gateway.auth ? "public" : gateway.auth.scope,
              "supravia.gateway.hitl": gateway.hitl,
              "supravia.gateway.execution": gateway.execution,
            });
            try {
              if (!("public" in gateway.auth)) {
                await authorize(
                  createProductionMcpPermissionPort(),
                  {
                    kind:
                      caller.principalKind === "session"
                        ? ("session" as const)
                        : ("api-key" as const),
                    login: caller.userLogin,
                  },
                  gateway.mcpName,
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
              const runSync = () => gateway.handler(parsed as never, context);
              const rawEnv = env as unknown as { AGENT_DB?: unknown } | undefined;
              const result =
                gateway.execution === "supraflo" && rawEnv?.AGENT_DB && deps.submitQueued
                  ? await deps.submitQueued({
                      env,
                      ownerLogin: caller.userLogin,
                      toolName: gateway.mcpName,
                      payload: { toolName: gateway.mcpName, arguments: args ?? {} },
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
                message: error instanceof Error ? error.name : "gateway_error",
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
            ((event: GatewayAuditEvent) =>
              createStructuredLogger(createObservabilitySink(env), {
                component: "supravia.gateway",
                actorId: caller.userLogin,
              }).info("gateway.audit", {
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

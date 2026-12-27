/**
 * superseded-by: src/supra/supravia/gateway/registerMcpOperations.ts (registerMcpOperations)
 *
 * @deprecated DEPRECATED — hand-built door framework retired under #8769 (2026-12-26,
 * #CFO-qunso). Successor is the one Hono middleware gateway in
 * src/supra/supravia/gateway/, consumed by SupraTik/SupraTap REST+MCP and
 * every renamed definition family. Zero callers both ways proven by grep
 * for defineDoor/registerDoors/registerGatewayOperations/@supra/via/doors
 * across src/tests/scripts/config (only a neutrality baseline path string
 * remains, generator-owned). Archived path-mirrored, never deleted.
 */
/**
 * Issue #8167 (SupraVia #7677) — the ONE framework door wrapper.
 *
 * Every MCP door registers through here: direct server.registerTool
 * on the one canonical MCP server (transport stays Hono +
 * @hono/mcp StreamableHTTPTransport in src/mcps/v2/server.ts),
 * with the cross-cutting chain owned once instead of hand-rolled
 * per capability:
 *  - SupraSec gate: authorizeMcpToolCall with the production
 *    permission port. Registration refuses when the declared
 *    auth.scope disagrees with SupraSec's static scope for the
 *    tool name (resolveToolScope) — a door cannot widen, narrow,
 *    or invent its own gate, and an undeclared tool never
 *    registers. Public doors (explicit reason in the declaration)
 *    must have NO static scope; a scoped tool can never be
 *    redeclared public.
 *  - SDK zod validation of the declared input schema (the MCP
 *    SDK validates before the handler; no re-parse here or in
 *    the door handler — supravia-SW-11).
 *  - OTEL span per call (trace.getTracer, the verificationAspect
 *    idiom over src/observability/otelTraces.ts providers):
 *    door/capability/scope/hitl/execution attributes only — never
 *    arguments, payloads, or identities.
 *  - Audit exactly once: gate and handler audit events are
 *    collected and forwarded once each to the injected audit
 *    sink; the wrapper emits no generic event of its own, so a
 *    migrated door's audit parity is preserved (no double audit).
 *    Default sink is the real observability path (structured
 *    logger over createObservabilitySink) — the migrated path
 *    never audits into a no-op (supravia-SW-11).
 *  - Queued-vs-sync dispatch from the declaration: execution
 *    "supraflo" submits through the injected SupraFlo queue port
 *    when the D1 binding is present, exactly as the hand-rolled
 *    doors did; otherwise the handler runs synchronously. The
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
import { DoorDeclarationError, type AnyDoorDeclaration } from "./defineDoor";

export interface DoorCaller {
  userLogin: string;
  principalKind?: string;
}

/** One collected audit event, forwarded exactly once. */
export interface DoorAuditEvent {
  type: string;
  agent: string;
  payload: Record<string, unknown>;
}

/**
 * SupraFlo queue submission port, injected by the door's home
 * (which owns the job-store adapter). Returns the queued-job
 * payload the caller receives, verbatim.
 */
export type SubmitQueuedDoorJob = (input: {
  env: Env;
  ownerLogin: string;
  toolName: string;
  payload: { toolName: string; arguments: unknown };
  runner: () => Promise<unknown>;
}) => Promise<unknown>;

export interface RegisterDoorsDeps {
  /** Test seam; production is the SupraSec gate. */
  authorize?: typeof authorizeMcpToolCall;
  /** Test seam; production resolves SupraSec's static scope table. */
  resolveScope?: typeof resolveToolScope;
  /** Audit sink override (tests); default is the observability sink. */
  audit?: (event: DoorAuditEvent) => void;
  /** Required for execution:"supraflo" doors to queue (see header). */
  submitQueued?: SubmitQueuedDoorJob;
}

function assertRegistrable(
  door: AnyDoorDeclaration,
  resolveScope: typeof resolveToolScope,
): void {
  const staticScope = resolveScope(door.mcpName);
  if ("public" in door.auth) {
    if (staticScope !== null) {
      throw new DoorDeclarationError(
        `door ${door.mcpName}: declared public but SupraSec scopes it ${staticScope} — refusing to register an ungated scoped tool (${door.source})`,
      );
    }
    return;
  }
  if (staticScope === null) {
    throw new DoorDeclarationError(
      `door ${door.mcpName}: no SupraSec scope declaration — refusing to register an unscoped tool (${door.source})`,
    );
  }
  if (staticScope !== door.auth.scope) {
    throw new DoorDeclarationError(
      `door ${door.mcpName}: declared auth.scope ${door.auth.scope} disagrees with SupraSec ${staticScope} — generation never widens or narrows the gate (${door.source})`,
    );
  }
}

/**
 * Register declared doors directly on the one MCP server.
 * Duplicate names and gate disagreements throw at registration
 * (server construction), never at call time.
 */
export function registerDoors(
  server: McpServer,
  env: Env,
  caller: DoorCaller,
  doors: readonly AnyDoorDeclaration[],
  deps: RegisterDoorsDeps = {},
): void {
  const authorize = deps.authorize ?? authorizeMcpToolCall;
  const resolveScope = deps.resolveScope ?? resolveToolScope;
  const seen = new Set<string>();
  for (const door of doors) {
    if (seen.has(door.mcpName)) {
      throw new DoorDeclarationError(
        `door ${door.mcpName}: duplicate declaration in one registration (${door.source})`,
      );
    }
    seen.add(door.mcpName);
    assertRegistrable(door, resolveScope);

    server.registerTool(
      door.mcpName,
      { description: door.description, inputSchema: door.inputSchema },
      async (args: unknown) => {
        const auditEvents: DoorAuditEvent[] = [];
        const collectAudit = (type: string, agent: unknown, payload: Record<string, unknown>) => {
          auditEvents.push({ type, agent: typeof agent === "string" ? agent : String(agent), payload });
        };
        const tracer = trace.getTracer("supravia.doors");
        try {
          return await tracer.startActiveSpan(`door:${door.mcpName}`, async (span) => {
            span.setAttributes({
              "supravia.door.name": door.mcpName,
              "supravia.door.capability": door.capability,
              "supravia.door.auth_scope":
                "public" in door.auth ? "public" : door.auth.scope,
              "supravia.door.hitl": door.hitl,
              "supravia.door.execution": door.execution,
            });
            try {
              if (!("public" in door.auth)) {
                await authorize(
                  createProductionMcpPermissionPort(),
                  {
                    kind:
                      caller.principalKind === "session"
                        ? ("session" as const)
                        : ("api-key" as const),
                    login: caller.userLogin,
                  },
                  door.mcpName,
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
              const runSync = () => door.handler(parsed as never, context);
              const rawEnv = env as unknown as { AGENT_DB?: unknown } | undefined;
              const result =
                door.execution === "supraflo" && rawEnv?.AGENT_DB && deps.submitQueued
                  ? await deps.submitQueued({
                      env,
                      ownerLogin: caller.userLogin,
                      toolName: door.mcpName,
                      payload: { toolName: door.mcpName, arguments: args ?? {} },
                      runner: runSync,
                    })
                  : await runSync();
              span.setStatus({ code: SpanStatusCode.OK });
              return {
                content: [
                  {
                    type: "text" as const,
                    text:
                      typeof result === "string" ? result : JSON.stringify(result),
                  },
                ],
              };
            } catch (error) {
              span.setStatus({
                code: SpanStatusCode.ERROR,
                message: error instanceof Error ? error.name : "door_error",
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
            ((event: DoorAuditEvent) =>
              createStructuredLogger(createObservabilitySink(env), {
                component: "supravia.doors",
                actorId: caller.userLogin,
              }).info("door.audit", {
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

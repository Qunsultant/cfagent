/**
 * Issue #8769 (SupraVia #7677 / #8167) — the ONE Hono middleware
 * gateway registrar for REST/OpenAPI, evolved from the #8575
 * generated registrar. Not a parallel mechanism: the same
 * registrar reconformed into the middleware chain.
 *
 * Owner direction (#8523/#8769): doors deprecated/archived,
 * replaced by one Hono middleware gateway built once,
 * lossless/additive. One generated definition per operation —
 * operation, schema, permission, service — generates the API
 * endpoint here and the MCP tool in registerMcpOperations, same
 * identity, same schema. The middleware chain (middleware.ts)
 * applies error format, audit, user/tenant/broker checks,
 * limits/rate limit and input-size limit once, parameterized
 * from the definition; this registrar owns route construction,
 * input reading, validation and dispatch once. Capability route
 * modules keep only their definitions plus one registrar call.
 *
 * Patterns: GoF Facade (one registrar fronting route
 * construction + middleware + dispatch), Chain of Responsibility
 * (the middleware chain), Template Method (fixed registration
 * pipeline; definitions supply the varying steps), Adapter
 * (definition adapted onto createRoute/app.openapi). SOLID: SRP
 * (registration only; operations own behavior), OCP (a new
 * family registers by supplying definitions — this file does not
 * change), DIP (transport reading, error schema, audit and
 * rate-limit are injected ports), ISP (the definition interface
 * is only the fields registration needs). GRASP: Controller
 * (coordinates ingress), Information Expert (the definition owns
 * its schema/permission/limits), Low Coupling / High Cohesion.
 *
 * Identity comes only from the verified caller the upstream
 * caller middleware resolved; the registrar never trusts
 * client-supplied identity, never sees secrets, and refuses
 * duplicate method+path declarations at registration (fail
 * closed, never a silently shadowed route). Credentials stay
 * SupraSec; permission/HITL/execution/limits are copied from
 * the definition exactly and never widened here.
 */
import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import type { MiddlewareHandler } from "hono";
import { z } from "zod";
import {
  OperationDefinitionError,
  type AnyOperationDeclaration,
  type OperationMethod,
} from "./defineOperation";
import {
  gatewayMiddlewareChain,
  InMemoryGatewayRateLimiter,
  type GatewayCaller,
  type GatewayMiddlewareDeps,
  type GatewayRateLimitPort,
} from "./middleware";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import type { Env } from "../../../types";

/** Operation-input transport result (the injected readInput port). */
export type GatewayInputResult =
  { ok: true; input: Record<string, unknown> } | { ok: false; error: string };

export interface ApiRegistrarDeps extends GatewayMiddlewareDeps {
  /** OpenAPI tags for every generated operation in this family. */
  tags: readonly string[];
  /** The API family's error envelope schema (400/401 responses). */
  errorSchema: z.ZodTypeAny;
  /**
   * Transport port: reads body JSON / query parameters into one
   * input record. Injected so this framework module never
   * imports the API layer (ports-only, no cycle).
   */
  readInput: (req: {
    method: string;
    url: string;
    text(): Promise<string>;
  }) => Promise<GatewayInputResult>;
  /**
   * Methods whose OpenAPI route declares a JSON request body.
   * Defaults to POST only, preserving the generated OpenAPI
   * shape of the first proving family (SupraTik) exactly;
   * input reading itself is method-agnostic via readInput.
   */
  requestBodyMethods?: readonly OperationMethod[];
}

/**
 * Register the middleware chain as native Hono middleware, one
 * app.use per link behind a method guard, so operations sharing
 * a path never run each other's policy and Hono compose owns
 * finalization/error propagation. Chain of Responsibility:
 * each link either refuses with the one error envelope or
 * passes to the next.
 */
function registerOperationMiddleware<E extends object, V extends Record<string, unknown>>(
  app: OpenAPIHono<{ Bindings: E; Variables: V }>,
  operation: AnyOperationDeclaration,
  deps: ApiRegistrarDeps,
  limiter: GatewayRateLimitPort,
): void {
  for (const link of gatewayMiddlewareChain(operation, deps, limiter)) {
    app.use(operation.path, (async (c, next) => {
      if (c.req.method.toLowerCase() !== operation.method) return next();
      return link(c as never, next);
    }) as MiddlewareHandler<{ Bindings: E; Variables: V }>);
  }
}

/**
 * Register generated operation definitions on the existing
 * OpenAPIHono app: middleware chain first, then the generated
 * route. Duplicate method+path declarations throw at
 * registration (app construction), never at request time.
 */
export function registerApiOperations<
  E extends object,
  V extends Record<string, unknown> & { caller: GatewayCaller | null },
>(
  app: OpenAPIHono<{ Bindings: E; Variables: V }>,
  operations: readonly AnyOperationDeclaration[],
  deps: ApiRegistrarDeps,
): void {
  const requestBodyMethods = new Set<OperationMethod>(deps.requestBodyMethods ?? ["post"]);
  const limiter = deps.rateLimiter ?? new InMemoryGatewayRateLimiter();
  // Audit exactly once, never into a no-op: default sink is the
  // real observability path, same as MCP registration.
  const chainDeps: ApiRegistrarDeps = {
    ...deps,
    audit:
      deps.audit ??
      ((event, env) =>
        createStructuredLogger(createObservabilitySink(env as Env), {
          component: "supravia.gateway",
          actorId: event.caller ?? "anonymous",
        }).info("operation.audit", { ...event })),
  };
  const seen = new Set<string>();
  for (const operation of operations) {
    const routeKey = `${operation.method} ${operation.path}`;
    if (seen.has(routeKey)) {
      throw new OperationDefinitionError(
        `gateway operation ${routeKey}: duplicate declaration in one registration`,
      );
    }
    seen.add(routeKey);

    registerOperationMiddleware(app, operation, chainDeps, limiter);

    const outputSchema = operation.outputSchema ?? z.record(z.string(), z.unknown());
    app.openapi(
      createRoute({
        method: operation.method,
        path: operation.path,
        tags: [...deps.tags],
        summary: operation.description,
        ...(requestBodyMethods.has(operation.method)
          ? {
              request: {
                body: {
                  content: {
                    "application/json": { schema: operation.inputSchema },
                  },
                },
              },
            }
          : {}),
        responses: {
          200: {
            description: operation.description,
            content: {
              "application/json": { schema: operation.outputSchema },
            },
          },
          400: {
            description: "Invalid input",
            content: {
              "application/json": { schema: deps.errorSchema },
            },
          },
          401: {
            description: "Authentication required",
            content: {
              "application/json": { schema: deps.errorSchema },
            },
          },
          500: {
            description: "Internal error",
            content: {
              "application/json": { schema: deps.errorSchema },
            },
          },
        },
      }),
      async (c) => {
        try {
          // HonoRequest (not .raw): body reads go through Hono's cache,
          // so validation and input reading never double-consume.
          const parsedInput = await deps.readInput(c.req);
          if (parsedInput.ok === false) {
            return c.json(
              {
                ok: false as const,
                code: "invalid_json",
                error: parsedInput.error,
              },
              400,
            );
          }
          const input = operation.inputSchema.parse(parsedInput.input);
          const caller = c.get("caller");
          const output = outputSchema.parse(
            await operation.handler(
              input as never,
              {
                env: c.env,
                sessionId: caller?.userLogin ?? "anonymous",
                actingLogin: () => caller?.userLogin ?? "anonymous",
                audit: () => undefined,
              } as never,
            ),
          );
          return c.json(output as never, 200);
        } catch (err) {
          // Error format once: dispatch failures leave in the
          // one gateway envelope, never Hono's default text.
          if (err instanceof z.ZodError) {
            const first = err.issues[0];
            return c.json(
              {
                ok: false as const,
                code: "invalid_request",
                error: first
                  ? `${first.path.join(".") || "request"}: ${first.message}`
                  : "Validation failed",
              },
              400,
            );
          }
          const message = err instanceof Error ? err.message : "Unexpected internal error";
          return c.json({ ok: false as const, code: "internal_error", error: message }, 500);
        }
      },
    );
  }
}

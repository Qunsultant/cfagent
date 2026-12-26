/**
 * superseded-by: src/supra/supravia/gateway/registerApiOperations.ts (registerApiOperations) + middleware.ts
 *
 * DEPRECATED — hand-built door framework retired under #8769 (2026-12-26,
 * #CFO-qunso). Successor is the one Hono middleware gateway in
 * src/supra/supravia/gateway/, consumed by SupraTik/SupraTap REST+MCP and
 * every renamed definition family. Zero callers both ways proven by grep
 * for defineDoor/registerDoors/registerGatewayOperations/@supra/via/doors
 * across src/tests/scripts/config (only a neutrality baseline path string
 * remains, generator-owned). Archived path-mirrored, never deleted.
 */

/**
 * Issue #8575 (SupraVia #7677) — the ONE generated Hono gateway
 * registrar, the REST/OpenAPI sibling of registerDoors.
 *
 * Owner direction (#8523/#8530, docs/supra/supravia.md gateway
 * plan): hand-built doors are deprecated; one generated definition
 * per operation — operation, schema, permission, service —
 * generates the API endpoint and the MCP tool, and the gateway
 * applies its checks once, lossless/additive. Declared Doors
 * (#8167) already own that chain for MCP through registerDoors;
 * this registrar is its evolution for REST, not a parallel
 * mechanism: same doors home, same narrow @supra/via/doors
 * entrypoint, same declaration data (method/path/description/
 * inputSchema/outputSchema/handler from the capability's
 * generated operations registry).
 *
 * The registrar owns once, for every generated operation:
 * OpenAPI route construction on the existing OpenAPIHono app,
 * the caller-presence authentication refusal, door-input
 * reading, invalid-JSON error shaping, zod input parsing,
 * handler dispatch, and zod output parsing. Capability route
 * modules keep only their generated registry plus one registrar
 * call; the hand-repeated auth/parse/error block is deleted.
 *
 * Patterns: GoF Facade (one registrar fronting route
 * construction + auth + parse + dispatch), Template Method
 * (fixed registration pipeline; the registry supplies the
 * varying steps), Adapter (generated operation shape adapted
 * onto createRoute/app.openapi). SOLID: SRP (registration only;
 * operations own behavior), OCP (a new family registers by
 * supplying a registry — this file does not change), DIP
 * (transport reading and the error schema are injected ports,
 * so SupraVia imports no API-layer module), ISP (the operation
 * interface is only the fields registration needs). GRASP:
 * Controller (coordinates ingress), Information Expert (the
 * registry owns its schemas), Low Coupling / High Cohesion.
 *
 * Identity comes only from the verified caller the existing
 * caller middleware resolved upstream; the registrar never
 * trusts client-supplied identity, never sees secrets, and
 * refuses duplicate method+path declarations at registration
 * (fail closed, never a silently shadowed route). Credentials
 * stay SupraSec; scope/HITL/execution declarations are copied
 * from the registry exactly and are never widened here.
 */
import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import type { z } from "zod";
import { DoorDeclarationError, type DoorMethod } from "./defineDoor";

/**
 * One generated operation definition, as a capability registry
 * declares it. The handler receives the Worker env and the
 * zod-parsed input record; its result is zod-parsed against
 * outputSchema before it leaves the gateway.
 */
export interface GatewayOperation<E> {
  method: DoorMethod;
  /** API path under /api/v2/, recorded as declared. */
  path: string;
  description: string;
  /** Field-level zod contract, by reference — one schema, API + MCP. */
  inputSchema: z.ZodTypeAny;
  /** Field-level zod output contract. */
  outputSchema: z.ZodTypeAny;
  handler: (env: E, input: Record<string, unknown>) => Promise<unknown>;
}

/** Door-input transport result (the injected readInput port). */
export type GatewayInputResult =
  | { ok: true; input: Record<string, unknown> }
  | { ok: false; error: string };

export interface GatewayRegistrarDeps {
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
  requestBodyMethods?: readonly DoorMethod[];
}

/**
 * Register a generated operations registry on the existing
 * OpenAPIHono app. Duplicate method+path declarations throw at
 * registration (app construction), never at request time.
 */
export function registerGatewayOperations<
  E extends object,
  V extends Record<string, unknown> & { caller: unknown },
>(
  app: OpenAPIHono<{ Bindings: E; Variables: V }>,
  operations: readonly GatewayOperation<E>[],
  deps: GatewayRegistrarDeps,
): void {
  const requestBodyMethods = new Set<DoorMethod>(
    deps.requestBodyMethods ?? ["post"],
  );
  const seen = new Set<string>();
  for (const op of operations) {
    const routeKey = `${op.method} ${op.path}`;
    if (seen.has(routeKey)) {
      throw new DoorDeclarationError(
        `gateway operation ${routeKey}: duplicate declaration in one registration`,
      );
    }
    seen.add(routeKey);

    app.openapi(
      createRoute({
        method: op.method,
        path: op.path,
        tags: [...deps.tags],
        summary: op.description,
        ...(requestBodyMethods.has(op.method)
          ? {
              request: {
                body: {
                  content: {
                    "application/json": { schema: op.inputSchema },
                  },
                },
              },
            }
          : {}),
        responses: {
          200: {
            description: op.description,
            content: {
              "application/json": { schema: op.outputSchema },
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
        },
      }),
      async (c) => {
        if (!c.get("caller")) {
          return c.json(
            {
              ok: false as const,
              code: "unauthenticated",
              error: "Authentication required.",
            },
            401,
          );
        }
        const parsedInput = await deps.readInput(c.req.raw);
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
        const input = op.inputSchema.parse(parsedInput.input);
        const output = op.outputSchema.parse(
          await op.handler(c.env, input as Record<string, unknown>),
        );
        return c.json(output, 200);
      },
    );
  }
}

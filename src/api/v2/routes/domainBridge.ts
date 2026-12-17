/**
 * Shared OpenAPIHono domain bridging helpers (#7347 / #7352 Wave 3B).
 *
 * Allows every domain route module (`src/api/v2/routes/*.ts`) to register
 * declarative `@hono/zod-openapi` `createRoute` operations with real Zod
 * request/response schemas while preserving byte-exact Request cloning and
 * existing handler auth/status semantics.
 */
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { Context } from "hono";
import type { Env } from "../../../types";

export type DomainHonoEnv = {
  Bindings: Env;
  Variables: {
    rawSnapshot?: Request;
    domainHandler?: DomainHandlerFn;
    inHandler?: boolean;
  };
};

export type DomainHandlerFn = (
  request: Request,
  env: Env,
  url: URL,
  path: string,
  executionWaiter?: (promise: Promise<unknown>) => void,
) => Promise<Response | null>;

const UNMATCHED_HEADER = "x-v2-domain-unmatched";

/**
 * #7780: registered bridged routes per app, so a request whose path
 * matches a declared route with a different method reaches the
 * handler (which answers its own 405) instead of falling through to
 * a generic 404. Before the duplicate second dispatch was removed,
 * the legacy chain caught these; the unified dispatch is now the
 * one path and must preserve the method semantics itself.
 */
const BRIDGED_ROUTES = new WeakMap<
  object,
  Array<{ method: string; path: string; handler: DomainHandlerFn }>
>();

function bridgedPathMatches(pattern: string, path: string): boolean {
  const rx = new RegExp(
    "^" +
      pattern
        .split("/")
        .map((seg) =>
          seg.startsWith("{") && seg.endsWith("}")
            ? "[^/]+"
            : seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        )
        .join("/") +
      "$",
  );
  return rx.test(path);
}

/** Build an OpenAPIHono sub-app that tags unhandled paths cleanly for chainable dispatch. */
export function createDomainOpenApiApp(): OpenAPIHono<DomainHonoEnv> {
  const app = new OpenAPIHono<DomainHonoEnv>({
    // Domain handlers enforce their own auth-before-validation & legacy error
    // envelopes; capture rawSnapshot before Hono reads the body.
    defaultHook: () => undefined,
  });

  app.use("*", async (c, next) => {
    const method = c.req.raw.method;
    const rawSnapshot =
      method !== "GET" && method !== "HEAD" && !c.req.raw.bodyUsed
        ? (c.req.raw.clone() as unknown as Request)
        : (c.req.raw as unknown as Request);
    c.set("rawSnapshot", rawSnapshot);
    return next();
  });

  app.notFound((c) => {
    const res = c.json({ error: "Not found" }, 404);
    res.headers.set(UNMATCHED_HEADER, "1");
    return res;
  });

  app.onError((err, c) => {
    // If @hono/zod-openapi rejected a malformed body before the matched handler
    // ran, delegate to the bridged handler with rawSnapshot so legacy 400/401 semantics hold.
    const matchedHandler = c.get("domainHandler");
    if (matchedHandler && !c.get("inHandler")) {
      return invokeDomainHandler(c, matchedHandler);
    }
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: msg }, 500);
  });

  return app;
}

/** Dispatch an incoming Worker request into an OpenAPIHono domain sub-app; returns null if unmatched. */
export async function dispatchOpenApiDomainApp(
  app: OpenAPIHono<DomainHonoEnv>,
  request: Request,
  env: Env,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  const res = await app.fetch(request, env, ctx);
  if (res.headers.get(UNMATCHED_HEADER) === "1") {
    const url = new URL(request.url);
    const methodMismatch = (BRIDGED_ROUTES.get(app) ?? []).find(
      (r) =>
        r.method.toUpperCase() !== request.method.toUpperCase() &&
        bridgedPathMatches(r.path, url.pathname),
    );
    if (methodMismatch) {
      const waiter = ctx
        ? (p: Promise<unknown>) => {
            try {
              ctx.waitUntil(p);
            } catch {
              // No ExecutionContext in direct unit tests.
            }
          }
        : undefined;
      const handlerRes = await methodMismatch.handler(
        request,
        env,
        url,
        url.pathname,
        waiter,
      );
      // Null means the handler does not claim this method either;
      // fall through exactly as an unmatched path does.
      return handlerRes;
    }
    return null;
  }
  return res;
}

/** Safely invoke a stateless domain handler from a Hono route handler with waitUntil forwarding. */
export async function invokeDomainHandler(
  c: Context<DomainHonoEnv>,
  handler: DomainHandlerFn,
): Promise<Response> {
  c.set("inHandler", true);
  const waiter = (p: Promise<unknown>) => {
    try {
      c.executionCtx.waitUntil(p);
    } catch {
      // No ExecutionContext in direct unit tests.
    }
  };
  const snapshot = c.get("rawSnapshot");
  const req = snapshot && !snapshot.bodyUsed ? snapshot : c.req.raw;
  const url = new URL(req.url);
  const res = await handler(req, c.env, url, url.pathname, waiter);
  if (!res) {
    const notFound = c.json({ error: "Not found" }, 404);
    notFound.headers.set(UNMATCHED_HEADER, "1");
    return notFound;
  }
  return res;
}

const GenericErrorSchema = z.object({
  error: z.string(),
});

export interface BridgeRouteSpec {
  method: "get" | "post" | "put" | "patch" | "delete";
  path: string;
  tag: string;
  summary: string;
  description?: string;
  requestParams?: z.ZodTypeAny;
  requestQuery?: z.ZodTypeAny;
  requestBody?: z.ZodTypeAny;
  responseSchema: z.ZodTypeAny;
  handler: DomainHandlerFn;
  security?: Array<Record<string, string[]>>;
  /** OpenAPI operationId (registry-derived door name, #7877). */
  operationId?: string;
}

/**
 * Registers one declarative OpenAPIHono `createRoute` backed by an existing
 * stateless Worker handler with full OpenAPI 3.1 request & response schemas.
 */
export function registerBridgedDomainRoute(
  app: OpenAPIHono<DomainHonoEnv>,
  spec: BridgeRouteSpec,
): void {
  const registered = BRIDGED_ROUTES.get(app) ?? [];
  registered.push({ method: spec.method, path: spec.path, handler: spec.handler });
  BRIDGED_ROUTES.set(app, registered);
  const requestSection: Record<string, unknown> = {};
  if (spec.requestParams) requestSection.params = spec.requestParams;
  if (spec.requestQuery) requestSection.query = spec.requestQuery;
  if (spec.requestBody) {
    requestSection.body = {
      required: false,
      content: {
        "application/json": { schema: spec.requestBody },
      },
    };
  }

  const routeDef = createRoute({
    method: spec.method,
    path: spec.path,
    ...(spec.operationId ? { operationId: spec.operationId } : {}),
    tags: [spec.tag],
    summary: spec.summary,
    description: spec.description ?? spec.summary,
    ...(spec.security ? { security: spec.security } : {}),
    ...(Object.keys(requestSection).length > 0 ? { request: requestSection as never } : {}),
    responses: {
      200: {
        description: `${spec.summary} response`,
        content: {
          "application/json": {
            schema: spec.responseSchema,
          },
        },
      },
      400: {
        description: "Validation or request error",
        content: { "application/json": { schema: GenericErrorSchema } },
      },
      401: {
        description: "Unauthorized",
        content: { "application/json": { schema: GenericErrorSchema } },
      },
      403: {
        description: "Forbidden",
        content: { "application/json": { schema: GenericErrorSchema } },
      },
    },
  });

  const honoPath = spec.path.replace(/\{([^}]+)\}/g, ":$1");
  app.use(honoPath, async (c, next) => {
    if (c.req.method.toUpperCase() === spec.method.toUpperCase()) {
      c.set("domainHandler", spec.handler);
    }
    return next();
  });

  app.openapi(routeDef as never, (async (c: Context<DomainHonoEnv>) => {
    return invokeDomainHandler(c, spec.handler);
  }) as never);
}

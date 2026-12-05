/**
 * Issue #1024 P2 — the one Hono adapter.
 *
 * The single framework touchpoint for API routes. `mountContractRoutes`
 * registers contract route definitions (`src/api/contractRoutes.ts`)
 * on one chanfana app (`fromHono`, doc routes disabled, OpenAPI 3.0,
 * `passthroughErrors` — the hunt's settings, `src/api/huntHonoApp.ts`):
 * the adapter resolves the auth context once per request, validates
 * JSON bodies from the definition's zod schema before the handler
 * runs, and maps errors to the one coded shape. The mount
 * (`handleContractApiRoutes`) claims only the defined routes and
 * returns null for everything else, so dispatch falls through exactly
 * like the hunt mount. The served spec gains the mounted routes from
 * `contractOpenApiDocument()` (merged by `src/security/openapiSpec.ts`,
 * the hunt pattern) — components are NOT merged from this document;
 * the zod registry stays the one source for component schemas.
 *
 * No Durable Objects in the adapter path: the adapter runs in the
 * Worker; `env` flows through untouched and DO bindings are `env`
 * properties the adapter never reads, wraps, or forwards.
 */
import { Hono, type Context, type Next } from "hono";
import { fromHono, MultiException, OpenAPIRoute } from "chanfana";
import { z } from "zod";
import type { Env } from "../types";
import { resolveApiCaller } from "../server/resolveApiCaller";
import {
  ApiError,
  type ApiAuthContext,
  type ApiHandler,
  type ApiRequest,
} from "./handlerContract";
import { CONTRACT_ROUTES } from "./contractRoutes";

/**
 * One contract route definition. A family lane adds a route by adding
 * one of these (plus one framework-free handler) — no adapter change.
 */
export interface ContractRouteDef {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Hono path (`:id` params). */
  path: string;
  /** API family tags, for the spec. */
  tags: string[];
  summary: string;
  description: string;
  /** JSON body schema, validated by the adapter before the handler runs. */
  requestSchema?: z.ZodType;
  /** 200 response schema (spec). Must be the registry's schema object. */
  responseSchema: z.ZodType;
  /** The ROUTE_SCHEMAS key for responseSchema (one-registry pin). */
  responseSchemaName: string;
  responseDescription: string;
  /** Validation-failure code (default "invalid_request"). */
  validationCode?: string;
  /**
   * "required": no caller → 401. "optional": the handler answers for
   * anonymous callers itself (GET /api/me returns
   * `{ authenticated: false }` with 200, never a 401).
   */
  auth: "required" | "optional";
  handler: ApiHandler;
}

export type ContractAppContext = Context<{
  Bindings: Env;
  Variables: { auth: ApiAuthContext };
}>;

/**
 * The cached chanfana document (contractOpenApiDocument, below).
 * Declared here, with the other module state, because the document
 * is built at registration time — the same temporal-dead-zone reason
 * as the hunt's cachedDocument.
 */
let cachedDocument: ContractOpenApiDocument | null = null;

/** The module-level contract app: the one adapter, built once. */
const contractApp = createContractApp(CONTRACT_ROUTES);

function firstValidationMessage(err: unknown): string | null {
  if (err instanceof MultiException) {
    const first = (err.errors as unknown[] | undefined)?.[0];
    if (first instanceof Error) return first.message;
    return null;
  }
  if (err instanceof z.ZodError) return err.issues[0]?.message ?? null;
  return null;
}

/**
 * Map any failure to the one coded shape
 * (`{ ok: false, code, error }` + status). ApiError carries its own
 * code + status; chanfana/zod validation failures are 400; anything
 * else is an unexpected failure.
 */
function mapContractError(err: unknown, _path: string): Response {
  if (err instanceof ApiError) {
    return Response.json(
      { ok: false, code: err.code, error: err.message },
      { status: err.status },
    );
  }
  const validationMessage = firstValidationMessage(err);
  if (validationMessage !== null) {
    return Response.json(
      { ok: false, code: "invalid_request", error: validationMessage },
      { status: 400 },
    );
  }
  const message = err instanceof Error ? err.message : String(err);
  return Response.json(
    { ok: false, code: "internal_error", error: message },
    { status: 500 },
  );
}

/**
 * The auth middleware: resolve the caller once per request and carry
 * it on the Hono context. Handlers read it from `req.auth` and never
 * re-resolve auth.
 */
async function contractAuthMiddleware(
  c: ContractAppContext,
  next: Next,
): Promise<Response | void> {
  const caller = await resolveApiCaller(c.req.raw, c.env);
  c.set("auth", { caller });
  await next();
}

/**
 * Run one contract route: enforce its auth mode, validate the JSON
 * body against its zod schema, build the framework-independent
 * request, and convert the handler's response.
 */
async function handleContractRequest(
  c: ContractAppContext,
  def: ContractRouteDef,
): Promise<Response> {
  const auth = c.get("auth");
  if (def.auth === "required" && !auth.caller) {
    return Response.json(
      {
        ok: false,
        code: "unauthenticated",
        error: "A user login is required.",
      },
      { status: 401 },
    );
  }
  let body: unknown;
  if (def.requestSchema) {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      throw new ApiError(
        "invalid_request",
        400,
        "Request body must be valid JSON.",
      );
    }
    const parsed = def.requestSchema.safeParse(raw);
    if (!parsed.success) {
      throw new ApiError(
        def.validationCode ?? "invalid_request",
        400,
        parsed.error.issues[0]?.message ?? "Invalid request body.",
      );
    }
    body = parsed.data;
  }
  const req: ApiRequest = {
    method: c.req.method,
    path: c.req.path,
    params: c.req.param() as Record<string, string>,
    query: new URL(c.req.url).searchParams,
    headers: c.req.raw.headers,
    raw: c.req.raw,
    body,
    auth,
    env: c.env,
  };
  const res = await def.handler(req);
  return Response.json(res.body, {
    status: res.status,
    headers: res.headers,
  });
}

/**
 * Generate the chanfana route class for one definition: the schema is
 * the spec (tags, summary, description, request/response zod schemas)
 * and the handler is the adapter's request runner. The class never
 * calls `getValidatedData` — the adapter validates the body itself
 * with the same zod schema, so there is exactly one validation path.
 */
function routeClassFor(def: ContractRouteDef) {
  const routeSchema = {
    tags: def.tags,
    summary: def.summary,
    description: def.description,
    ...(def.requestSchema
      ? {
          request: {
            body: {
              content: {
                "application/json": { schema: def.requestSchema },
              },
            },
          },
        }
      : {}),
    responses: {
      "200": {
        description: def.responseDescription,
        content: {
          "application/json": { schema: def.responseSchema },
        },
      },
    },
  };
  return class extends OpenAPIRoute {
    schema = routeSchema;
    async handle(c: ContractAppContext): Promise<Response> {
      return handleContractRequest(c, def);
    }
  };
}

/**
 * Build the contract app for a set of definitions: one Hono app, the
 * auth middleware, then the routes. Production uses the module-level
 * app over CONTRACT_ROUTES; tests build probe apps over probe defs.
 */
export function createContractApp(defs: ContractRouteDef[]) {
  const rawApp = new Hono<{ Bindings: Env; Variables: { auth: ApiAuthContext } }>();
  rawApp.onError((err, c) => mapContractError(err, c.req.path));
  rawApp.notFound((c) =>
    c.json(
      {
        ok: false,
        code: "route_not_found",
        error: `No contract route for ${c.req.path}.`,
      },
      404,
    ),
  );
  const app = fromHono(rawApp, {
    openapi_url: null,
    docs_url: null,
    redoc_url: null,
    openapiVersion: "3",
    passthroughErrors: true,
  });
  app.use("*", contractAuthMiddleware);
  for (const def of defs) {
    const route = routeClassFor(def);
    if (def.method === "GET") app.get(def.path, route);
    else if (def.method === "POST") app.post(def.path, route);
    else if (def.method === "PUT") app.put(def.path, route);
    else if (def.method === "PATCH") app.patch(def.path, route);
    else app.delete(def.path, route);
  }
  return app;
}

/**
 * Does a request path match a Hono path pattern (`:param` segments
 * match one segment)? The mount gates on this so a path no contract
 * route defines falls through instead of hitting the app's notFound.
 */
function pathMatches(pattern: string, path: string): boolean {
  const regex = new RegExp(
    "^" +
      pattern
        .split("/")
        .map((seg) =>
          seg.startsWith(":")
            ? "[^/]+"
            : seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        )
        .join("/") +
      "$",
  );
  return regex.test(path);
}

/** The contract route definition for a request path, if one matches. */
export function matchContractRoute(path: string): ContractRouteDef | undefined {
  return CONTRACT_ROUTES.find((def) => pathMatches(def.path, path));
}

/**
 * The Worker mount: claims the defined contract routes before the
 * generic /api/* fallthrough to the DO. Returns null for any other
 * path so the dispatch falls through.
 */
export async function handleContractApiRoutes(
  request: Request,
  env: Env,
  path: string,
): Promise<Response | null> {
  if (!matchContractRoute(path)) return null;
  return contractApp.fetch(request, env);
}

export interface ContractOpenApiDocument {
  paths: Record<string, Record<string, unknown>>;
  components?: { schemas?: Record<string, unknown> };
}

/**
 * The chanfana-generated OpenAPI document for the contract routes
 * (paths + component schemas), merged into the worker's own spec by
 * src/security/openapiSpec.ts (contractPaths). Cached: the document
 * is pure schema generation, identical on every call. Components are
 * carried for inspection only — the spec merge takes paths, never
 * components; the zod registry stays the one source for components.
 */
export function contractOpenApiDocument(): ContractOpenApiDocument {
  if (!cachedDocument) {
    const doc = contractApp.schema as unknown as {
      paths?: Record<string, Record<string, unknown>>;
      components?: { schemas?: Record<string, unknown> };
    };
    cachedDocument = {
      paths: doc.paths ?? {},
      ...(doc.components?.schemas
        ? { components: { schemas: doc.components.schemas } }
        : {}),
    };
  }
  return cachedDocument;
}

/**
 * @deprecated Superseded by `src/api/v2/openApiFactory.ts` and `src/api/v2/app.ts`
 * (issue #7350, Round 2A of #7347). New domain routes belong in
 * `src/api/v2/routes/*.ts`; this module stays temporarily as a zero-`chanfana`
 * compatibility bridge for `CONTRACT_ROUTES` (`/api/v2/me`) until Round 3 (#7352).
 */
import type { Context, Next } from "hono";
import { z } from "zod";
import type { Env } from "../types";
import { resolveApiCaller } from "@supra/sec/gateway/resolveApiCaller";
import {
  ApiError,
  type ApiAuthContext,
  type ApiHandler,
  type ApiRequest,
} from "./handlerContract";
import { CONTRACT_ROUTES } from "./contractRoutes";
import { createUnifiedOpenApiHono } from "./v2/openApiFactory";

/**
 * One contract route definition.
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
   * anonymous callers itself (GET /api/v2/me returns
   * `{ authenticated: false }` with 200, never a 401).
   */
  auth: "required" | "optional";
  handler: ApiHandler;
}

export type ContractAppContext = Context<{
  Bindings: Env;
  Variables: { auth: ApiAuthContext };
}>;

let cachedDocument: ContractOpenApiDocument | null = null;

/** Map any failure to `{ ok: false, code, error }` + HTTP status. */
function mapContractError(err: unknown, _path: string): Response {
  if (err instanceof ApiError) {
    return Response.json(
      { ok: false, code: err.code, error: err.message },
      { status: err.status },
    );
  }
  if (err instanceof z.ZodError) {
    return Response.json(
      { ok: false, code: "invalid_request", error: err.issues[0]?.message ?? "Invalid request." },
      { status: 400 },
    );
  }
  const message = err instanceof Error ? err.message : String(err);
  return Response.json(
    { ok: false, code: "internal_error", error: message },
    { status: 500 },
  );
}

async function contractAuthMiddleware(
  c: ContractAppContext,
  next: Next,
): Promise<Response | void> {
  const caller = await resolveApiCaller(c.req.raw, c.env);
  c.set("auth", { caller });
  await next();
}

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

function toOpenApiPath(honoPath: string): string {
  return honoPath.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
}

/**
 * Build the `OpenAPIHono` adapter for a set of contract route definitions.
 * @deprecated Superseded by `src/api/v2/openApiFactory.ts`; prefer modular `createRoute` registrations on `src/api/v2/app.ts`.
 */
export function createContractApp(defs: ContractRouteDef[]) {
  const app = createUnifiedOpenApiHono<{
    Bindings: Env;
    Variables: { auth: ApiAuthContext };
  }>({
    onError: (err, path) => mapContractError(err, path),
    notFoundPrefix: "No contract route",
  });
  app.use("*", contractAuthMiddleware);

  for (const def of defs) {
    const method = def.method.toLowerCase() as "get" | "post" | "put" | "patch" | "delete";
    app.openAPIRegistry.registerPath({
      method,
      path: toOpenApiPath(def.path),
      tags: def.tags,
      summary: def.summary,
      description: def.description,
      ...(def.requestSchema
        ? {
            request: {
              body: {
                content: {
                  "application/json": { schema: def.requestSchema as never },
                },
              },
            },
          }
        : {}),
      responses: {
        200: {
          description: def.responseDescription,
          content: {
            "application/json": { schema: def.responseSchema as never },
          },
        },
      },
    });
    app.on(def.method, def.path, (c) =>
      handleContractRequest(c as unknown as ContractAppContext, def),
    );
  }
  return app;
}

const contractApp = createContractApp(CONTRACT_ROUTES);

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
 * @deprecated Superseded by `src/api/v2/app.ts`; Worker mount for contract routes until consolidated in Round 3 (#7352).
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
 * `@hono/zod-openapi`-generated OpenAPI 3.0.3 document for the contract routes.
 */
export function contractOpenApiDocument(): ContractOpenApiDocument {
  if (!cachedDocument) {
    const doc = contractApp.getOpenAPIDocument({
      openapi: "3.0.3",
      info: { title: "Contract API", version: "1.0.0" },
    }) as unknown as {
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

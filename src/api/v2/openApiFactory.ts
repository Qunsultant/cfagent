/**
 * Single shared `@hono/zod-openapi` app & Scalar UI factory (#7348 / #7350).
 *
 * One composition helper for `v2`, migrated contract routes (`honoAdapter.ts`),
 * migrated Opportunity Hunt routes (`opportunityHuntRoutes.ts`), and Scalar docs
 * (`/api/v2/docs` — the one designated docs surface, #7706).
 * Zero `chanfana` dependencies.
 */
import { OpenAPIHono } from "@hono/zod-openapi";
import { Scalar } from "@scalar/hono-api-reference";
import type { Env } from "../../types";
import { httpInstrumentationMiddleware } from "@hono/otel";
import { createOtelTracing } from "../../observability/otelTracesProvider";
import type { Tracer } from "@opentelemetry/api";

/**
 * #5828 — @hono/otel at the shared gateway layer, platform-wide:
 * automatic HTTP spans on every OpenAPIHono gateway app this factory
 * builds, feeding the ONE existing OTel pipeline (Grafana + R2
 * archive) through createOtelTracing. No second pipeline/exporter;
 * hand-written span creation in handlers is replaced by this.
 */
const tracerByEnv = new WeakMap<object, { tracer: Tracer; flush: () => Promise<void> }>();
function gatewayTracer(env: Env): { tracer: Tracer; flush: () => Promise<void> } {
  const key = (env ?? {}) as object;
  let hit = tracerByEnv.get(key);
  if (!hit) {
    const tracing = createOtelTracing(env);
    hit = { tracer: tracing.tracer, flush: tracing.flush };
    tracerByEnv.set(key, hit);
  }
  return hit;
}

export interface UnifiedOpenApiAppOptions {
  /** Override validation error `code` per request path (default `"invalid_request"`). */
  validationCodeFor?: (path: string) => string;
  /** Optional raw validation failure mapper (e.g. malformed JSON or typed status codes). */
  onError?: (err: unknown, path: string) => Response | null;
  /** Override not-found error code (default `"route_not_found"`). */
  notFoundCode?: string;
  /** Override not-found message prefix (default `"No v2 route"`). */
  notFoundPrefix?: string;
}

export function createUnifiedOpenApiHono<
  E extends { Bindings: Env; Variables?: Record<string, unknown> } = { Bindings: Env },
>(options: UnifiedOpenApiAppOptions = {}): OpenAPIHono<E> {
  const notFoundCode = options.notFoundCode ?? "route_not_found";
  const notFoundPrefix = options.notFoundPrefix ?? "No v2 route";

  const app = new OpenAPIHono<E>({
    defaultHook: (result, c) => {
      if (!result.success) {
        const firstIssue = result.error.issues[0];
        const code = options.validationCodeFor?.(c.req.path) ?? "invalid_request";
        return c.json(
          {
            ok: false as const,
            code,
            error: firstIssue
              ? `${firstIssue.path.join(".") || "request"}: ${firstIssue.message}`
              : "Validation failed",
            details: result.error.issues,
          },
          400,
        );
      }
      return undefined;
    },
  });

  app.use(async (c, next) => {
    const { tracer, flush } = gatewayTracer(c.env as Env);
    await httpInstrumentationMiddleware({ tracer })(c as never, next);
    // Export failure is catalog-logged inside the pipeline; it must
    // never fail the request or surface as an unhandled rejection.
    const safeFlush = () => flush().catch(() => undefined);
    try {
      c.executionCtx.waitUntil(safeFlush());
    } catch {
      await safeFlush();
    }
  });

  app.onError((err, c) => {
    if (options.onError) {
      const custom = options.onError(err, c.req.path);
      if (custom) return custom;
    }
    // Malformed JSON body is a client error, never a 500
    // (#7884: legacy social brief answered 400).
    if (
      err instanceof SyntaxError ||
      (err instanceof Error && /malformed json|unexpected token|not valid json/i.test(err.message))
    ) {
      return c.json(
        { ok: false as const, code: "invalid_request", error: "Request body must be valid JSON." },
        400,
      );
    }
    const message = err instanceof Error ? err.message : "Unexpected internal error";
    return c.json(
      { ok: false as const, code: "internal_error", error: message },
      500,
    );
  });

  app.notFound((c) =>
    c.json(
      { ok: false as const, code: notFoundCode, error: `${notFoundPrefix} for ${c.req.path}.` },
      404,
    ),
  );

  return app;
}

export interface UnifiedScalarMountOptions {
  path: string;
  title: string;
  specUrl?: string;
  specContent?: Record<string, unknown>;
}

/** Mount Scalar API Reference onto an `OpenAPIHono` instance using one shared helper. */
export function mountUnifiedScalarDocs<
  E extends { Bindings: Env; Variables?: Record<string, unknown> },
>(app: OpenAPIHono<E>, opts: UnifiedScalarMountOptions): void {
  app.get(
    opts.path,
    Scalar(
      opts.specContent
        ? { spec: { content: opts.specContent }, pageTitle: opts.title }
        : { url: opts.specUrl ?? "/api/v2/openapi.json", pageTitle: opts.title },
    ) as never,
  );
}

/**
 * Typed `openapi-fetch` v2 client SDK (#7348 / #7349).
 * Replaces hand-rolled `apiFetch` wrappers for all v2 OpenAPI endpoints.
 */
import createClient from "openapi-fetch";
import type { z } from "zod";
import type { paths as GeneratedPlatformPaths } from "../../../generated/openapi/platformV2";
import type {
  V2ErrorSchema,
  V2GetJobResponseSchema,
  V2HealthResponseSchema,
  V2ListJobsQuerySchema,
  V2ListJobsResponseSchema,
  V2MeResponseSchema,
  V2OAuthStartBodySchema,
  V2OAuthStartResponseSchema,
  V2ResolveIdQuerySchema,
  V2ResolveIdResponseSchema,
  V2SubmitJobBodySchema,
  V2SubmitJobResponseSchema,
  V2TokenSignRequestSchema,
  V2TokenSignResponseSchema,
  V2TokenVerifyRequestSchema,
  V2TokenVerifyResponseSchema,
} from "../../api/v2/schemas";

type ErrBody = z.infer<typeof V2ErrorSchema>;

export interface V2OpenApiPaths {
  "/api/v2/health": {
    get: {
      responses: {
        200: { content: { "application/json": z.infer<typeof V2HealthResponseSchema> } };
      };
    };
  };
  "/api/v2/me": {
    get: {
      responses: {
        200: { content: { "application/json": z.infer<typeof V2MeResponseSchema> } };
      };
    };
  };
  "/api/v2/tokens/sign": {
    post: {
      requestBody: { content: { "application/json": z.infer<typeof V2TokenSignRequestSchema> } };
      responses: {
        200: { content: { "application/json": z.infer<typeof V2TokenSignResponseSchema> } };
        401: { content: { "application/json": ErrBody } };
        503: { content: { "application/json": ErrBody } };
      };
    };
  };
  "/api/v2/tokens/verify": {
    post: {
      requestBody: { content: { "application/json": z.infer<typeof V2TokenVerifyRequestSchema> } };
      responses: {
        200: { content: { "application/json": z.infer<typeof V2TokenVerifyResponseSchema> } };
        401: { content: { "application/json": ErrBody } };
        503: { content: { "application/json": ErrBody } };
      };
    };
  };
  "/api/v2/auth/oauth/{provider}/start": {
    post: {
      parameters: { path: { provider: "github" | "google" } };
      requestBody: { content: { "application/json": z.infer<typeof V2OAuthStartBodySchema> } };
      responses: {
        200: { content: { "application/json": z.infer<typeof V2OAuthStartResponseSchema> } };
        400: { content: { "application/json": ErrBody } };
        503: { content: { "application/json": ErrBody } };
      };
    };
  };
  "/api/v2/jobs/submit": {
    post: {
      requestBody: { content: { "application/json": z.infer<typeof V2SubmitJobBodySchema> } };
      responses: {
        200: { content: { "application/json": z.infer<typeof V2SubmitJobResponseSchema> } };
        400: { content: { "application/json": ErrBody } };
        401: { content: { "application/json": ErrBody } };
      };
    };
  };
  "/api/v2/jobs": {
    get: {
      parameters: { query?: z.infer<typeof V2ListJobsQuerySchema> };
      responses: {
        200: { content: { "application/json": z.infer<typeof V2ListJobsResponseSchema> } };
        401: { content: { "application/json": ErrBody } };
      };
    };
  };
  "/api/v2/jobs/{runId}": {
    get: {
      parameters: { path: { runId: string } };
      responses: {
        200: { content: { "application/json": z.infer<typeof V2GetJobResponseSchema> } };
        401: { content: { "application/json": ErrBody } };
      };
    };
  };
  "/api/v2/ids/resolve": {
    get: {
      parameters: { query: z.infer<typeof V2ResolveIdQuerySchema> };
      responses: {
        200: { content: { "application/json": z.infer<typeof V2ResolveIdResponseSchema> } };
        401: { content: { "application/json": ErrBody } };
      };
    };
  };
}

export type { GeneratedPlatformPaths };

const RELATIVE_URL_SYM = Symbol("openapi.relativeUrl");
const RAW_INIT_SYM = Symbol("openapi.rawInit");

type TaggedRequest = Request & {
  [RELATIVE_URL_SYM]?: string;
  [RAW_INIT_SYM]?: RequestInit;
};

function createRelativeAwareRequestCtor(): typeof globalThis.Request {
  const NativeRequest = globalThis.Request;
  const Wrapper = function RelativeAwareRequest(input: RequestInfo | URL, init?: RequestInit) {
    if (typeof input === "string" && input.startsWith("/")) {
      try {
        return new NativeRequest(input, init);
      } catch {
        const origin =
          typeof window !== "undefined" &&
          window.location?.origin &&
          window.location.origin !== "null"
            ? window.location.origin
            : "http://localhost";
        const req = new NativeRequest(`${origin}${input}`, init) as TaggedRequest;
        req[RELATIVE_URL_SYM] = input;
        req[RAW_INIT_SYM] = init;
        return req;
      }
    }
    return new NativeRequest(input, init);
  };
  return Wrapper as unknown as typeof globalThis.Request;
}

const RelativeAwareRequest = createRelativeAwareRequestCtor();

/** Create a typed `openapi-fetch` client spanning ALL platform OpenAPI 3.1 paths. CSRF protection is the server-side Hono `csrf` middleware (#7387); the client attaches no token header. */
export function createPlatformApiClient(options: {
  baseUrl?: string;
  fetch?: typeof globalThis.fetch;
  headers?: Record<string, string>;
} = {}) {
  const customFetch: typeof globalThis.fetch = async (input, init) => {
    const req = (input instanceof Request ? input : new RelativeAwareRequest(input, init)) as TaggedRequest;
    // Issue #7387: no CSRF header is attached here anymore — Hono's
    // built-in `csrf` middleware (origin-based) is the one mechanism
    // and needs no token header.
    const mergedHeaders = new Headers(req.headers);
    const baseFetch = options.fetch ?? globalThis.fetch;
    const relUrl = req[RELATIVE_URL_SYM];
    const response = relUrl
      ? await baseFetch(relUrl, {
          ...(req[RAW_INIT_SYM] ?? init ?? {}),
          method: req.method,
          headers: mergedHeaders,
        })
      : await baseFetch(new globalThis.Request(req, { headers: mergedHeaders }));

    // Minimal fetch mocks in unit tests (e.g. okJson) omit .headers / .text(); openapi-fetch reads both.
    if (response && (!response.headers || typeof response.text !== "function")) {
      const normalizedHeaders = response.headers ?? new Headers({ "content-type": "application/json" });
      const textFn =
        typeof response.text === "function"
          ? response.text.bind(response)
          : async () => JSON.stringify(await response.json());
      const proto = Object.getPrototypeOf(response) ?? Object.prototype;
      const wrapped: Response = Object.assign(Object.create(proto), response, {
        headers: normalizedHeaders,
        text: textFn,
        clone: typeof response.clone === "function" ? response.clone.bind(response) : () => wrapped,
      });
      return wrapped;
    }
    return response;
  };

  return createClient<GeneratedPlatformPaths>({
    baseUrl: options.baseUrl ?? "",
    Request: RelativeAwareRequest,
    fetch: customFetch,
    ...(options.headers ? { headers: options.headers } : {}),
  });
}

export const platformApiClient = createPlatformApiClient();

/** Create a typed `openapi-fetch` client for `/api/v2/*`. */
export function createV2ApiClient(options: {
  baseUrl?: string;
  fetch?: typeof globalThis.fetch;
  headers?: Record<string, string>;
} = {}) {
  return createClient<V2OpenApiPaths>({
    baseUrl: options.baseUrl ?? "",
    Request: RelativeAwareRequest,
    ...(options.fetch ? { fetch: options.fetch } : {}),
    ...(options.headers ? { headers: options.headers } : {}),
  });
}

// Legacy schedules/workflow routes archived (#7865): their paths are no longer
// in the generated OpenAPI schema, so panels still calling them at runtime use
// this untyped shim instead of the typed client.
export interface ArchivedPlatformApiResult {
  data?: Record<string, unknown>;
  error?: unknown;
  response: Response;
}

export function platformApiClientArchived(
  method: "GET" | "POST",
  path: string,
  init?: unknown,
): Promise<ArchivedPlatformApiResult> {
  const fn = platformApiClient[method] as unknown as (
    p: string,
    i?: unknown,
  ) => Promise<ArchivedPlatformApiResult>;
  return fn(path, init);
}

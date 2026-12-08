/**
 * Typed `openapi-fetch` v2 client SDK (#7348 / #7349).
 * Replaces hand-rolled `apiFetch` wrappers for all v2 OpenAPI endpoints.
 */
import createClient from "openapi-fetch";
import type { z } from "zod";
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

/** Create a typed `openapi-fetch` client for `/api/v2/*`. */
export function createV2ApiClient(options: {
  baseUrl?: string;
  fetch?: typeof globalThis.fetch;
  headers?: Record<string, string>;
} = {}) {
  return createClient<V2OpenApiPaths>({
    baseUrl: options.baseUrl ?? "",
    ...(options.fetch ? { fetch: options.fetch } : {}),
    ...(options.headers ? { headers: options.headers } : {}),
  });
}

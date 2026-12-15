/**
 * Unified Zod OpenAPI schemas for all v2 API routes (#7347 / #7348 / #7349).
 * Uses `@hono/zod-openapi`'s `z` so route validation and OpenAPI 3.1 emission
 * share one contract.
 */
import { z } from "@hono/zod-openapi";

export const V2ErrorSchema = z
  .object({
    ok: z.literal(false),
    code: z.string(),
    error: z.string(),
    details: z.unknown().optional(),
  })
  .openapi("V2Error");

export const V2HealthResponseSchema = z
  .object({
    ok: z.literal(true),
    service: z.string(),
    version: z.string(),
    runtime: z.enum(["cloudflare-workers", "node"]),
    bindings: z.object({
      d1: z.boolean(),
      supraFloWorkflow: z.boolean(),
      tokenSecret: z.boolean(),
    }),
    timestampIso: z.string(),
  })
  .openapi("V2HealthResponse");

export const V2MeResponseSchema = z
  .object({
    authenticated: z.boolean(),
    userLogin: z.string().nullable(),
    // #7780: fields carried over from the removed duplicate
    // GET /api/me contract route (present only for session callers).
    login: z.string().nullable().optional(),
    name: z.string().nullable().optional(),
    avatar: z.string().nullable().optional(),
    internalUserId: z.string().optional(),
    principalKind: z.string().nullable(),
    provider: z
      .object({
        id: z.string(),
        name: z.string(),
        issuer: z.string(),
      })
      .nullable(),
  })
  .openapi("V2MeResponse");

export const V2TokenSignRequestSchema = z
  .object({
    subject: z.string().min(1).max(128),
    ttlSeconds: z.number().int().min(30).max(86400).optional(),
    claims: z.record(z.string(), z.unknown()).optional(),
  })
  .openapi("V2TokenSignRequest");

export const V2TokenSignResponseSchema = z
  .object({
    ok: z.literal(true),
    token: z.string(),
    issuer: z.string(),
    audience: z.string(),
    expiresAtIso: z.string(),
  })
  .openapi("V2TokenSignResponse");

export const V2TokenVerifyRequestSchema = z
  .object({
    token: z.string().min(10),
  })
  .openapi("V2TokenVerifyRequest");

export const V2TokenVerifyResponseSchema = z
  .object({
    ok: z.literal(true),
    subject: z.string(),
    issuer: z.string(),
    expiresAtIso: z.string().nullable(),
    claims: z.record(z.string(), z.unknown()),
  })
  .openapi("V2TokenVerifyResponse");

export const V2OAuthStartParamsSchema = z.object({
  provider: z.enum(["github", "google"]).openapi({
    param: { name: "provider", in: "path" },
    example: "github",
  }),
});

export const V2OAuthStartBodySchema = z
  .object({
    redirectUri: z.string().url(),
    scope: z.string().min(1).max(256).optional(),
  })
  .openapi("V2OAuthStartRequest");

export const V2OAuthStartResponseSchema = z
  .object({
    ok: z.literal(true),
    provider: z.enum(["github", "google"]),
    authorizationUrl: z.string().url(),
    stateToken: z.string(),
    codeChallengeMethod: z.literal("S256"),
    expiresAtIso: z.string(),
  })
  .openapi("V2OAuthStartResponse");

export const V2SubmitJobBodySchema = z
  .object({
    job: z.string().min(1).max(128),
    trigger: z.enum(["scheduled", "manual", "triggered", "copilot", "autopilot"]).optional(),
    scheduleId: z.string().min(1).max(128).optional(),
  })
  .openapi("V2SubmitJobRequest");

export const V2SubmitJobResponseSchema = z
  .object({
    ok: z.literal(true),
    runId: z.string(),
    job: z.string(),
    engine: z.enum(["supraflo-workflow", "supraflo-executor"]),
    status: z.enum(["queued", "success", "failure", "skipped"]),
    descriptor: z.string().optional(),
    workflowInstanceId: z.string().optional(),
  })
  .openapi("V2SubmitJobResponse");

export const V2JobViewSchema = z
  .object({
    runId: z.string(),
    jobId: z.string(),
    system: z.string(),
    operation: z.string(),
    outcome: z.string(),
    trigger: z.string(),
    started: z.string(),
    finished: z.string(),
    descriptor: z.string().nullable(),
    error: z.string().nullable(),
  })
  .openapi("V2JobView");

export const V2ListJobsQuerySchema = z.object({
  jobId: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const V2ListJobsResponseSchema = z
  .object({
    ok: z.literal(true),
    storeAvailable: z.boolean(),
    jobs: z.array(V2JobViewSchema),
  })
  .openapi("V2ListJobsResponse");

export const V2GetJobParamsSchema = z.object({
  runId: z.string().min(1).openapi({
    param: { name: "runId", in: "path" },
    example: "run:1796688282463-1",
  }),
});

export const V2GetJobResponseSchema = z
  .object({
    ok: z.literal(true),
    found: z.boolean(),
    job: V2JobViewSchema.nullable(),
    workflowStatus: z.string().nullable().optional(),
  })
  .openapi("V2GetJobResponse");

export const V2ResolveIdQuerySchema = z.object({
  id: z.string().min(1),
});

export const V2ResolveIdResponseSchema = z
  .object({
    ok: z.literal(true),
    storeAvailable: z.boolean(),
    resolution: z.record(z.string(), z.unknown()),
  })
  .openapi("V2ResolveIdResponse");

/**
 * Domain-level OpenAPI Zod schemas shared across the 11 unified OpenAPIHono
 * domain route modules (`src/api/v2/routes/*.ts`, #7347 / #7352 Wave 3B).
 *
 * Reuses `ROUTE_SCHEMAS` (`src/api/routeSchemas.ts`), `cboSchemasFor`
 * (`src/api/commercialSchemas.ts`), and `opportunityHuntSchemas.ts` directly
 * without re-declaring any existing schema.
 */
import { z } from "@hono/zod-openapi";
import { ROUTE_SCHEMAS } from "../routeSchemas";

export { ROUTE_SCHEMAS };

export const GenericDomainRecordSchema = z.record(z.string(), z.unknown());

export const GenericDomainRequestSchema = z.record(z.string(), z.unknown());

export const OkStatusResponseSchema = z.object({
  ok: z.boolean().optional(),
  status: z.string().optional(),
}).catchall(z.unknown());

export const MarketQuotesQuerySchema = z.object({
  symbols: z.string().optional(),
  symbol: z.string().optional(),
  env: z.string().optional(),
});

export const MarketQuotesResponseSchema = z.object({
  quotes: z.array(z.record(z.string(), z.unknown())).optional(),
  source: z.string().optional(),
}).catchall(z.unknown());

export const ScheduleItemSchema = z.object({
  id: z.string(),
  name: z.string().optional(),
  callback: z.string().optional(),
  cron: z.string().optional(),
  status: z.string().optional(),
}).catchall(z.unknown());

export const SchedulesListResponseSchema = z.object({
  schedules: z.array(ScheduleItemSchema).optional(),
}).catchall(z.unknown());

export const ScheduleMutationBodySchema = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  callback: z.string().optional(),
  cron: z.string().optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
}).catchall(z.unknown());

export const AsyncJobSummarySchema = z.object({
  jobId: z.string(),
  status: z.string(),
  capability: z.string().optional(),
  displayName: z.string().optional(),
  statusUrl: z.string().optional(),
}).catchall(z.unknown());

export const AsyncJobsListResponseSchema = z.object({
  jobs: z.array(AsyncJobSummarySchema),
  status: z.string().optional(),
});

export const ChainStatusResponseSchema = z.object({
  chainId: z.string().optional(),
  jobs: z.array(z.record(z.string(), z.unknown())).optional(),
}).catchall(z.unknown());

export const IaaaAccessRequestsResponseSchema = z.object({
  requests: z.array(z.record(z.string(), z.unknown())).optional(),
}).catchall(z.unknown());

export const IaaaMembershipMutationBodySchema = z.object({
  membershipId: z.string().optional(),
  internalUserId: z.string().optional(),
  tenantId: z.string().optional(),
  role: z.string().optional(),
  scope: z.string().optional(),
}).catchall(z.unknown());

export const GovernanceSeedHaltResponseSchema = z.object({
  halted: z.boolean().optional(),
  reason: z.string().optional(),
}).catchall(z.unknown());

/**
 * Issue #6731 — Opportunity Hunt API schemas (Hono in the Worker).
 *
 * The zod schemas are the SINGLE schema source for the hunt API: the
 * Hono routes validate requests against them (chanfana) and the OpenAPI
 * spec is generated from them (chanfana fromHono), so the documented
 * shapes and the enforced shapes cannot drift apart. They are a zod
 * translation of the shapes the DO route enforced by hand
 * (isOpportunityHuntResult in src/server/routes/handlers/opportunityHunt.ts)
 * plus the nested fields that check only ever implied — a result whose
 * setup is missing `detail`, or whose holdings status is missing
 * `available`, is malformed and is refused (400), never rendered into
 * a report of invented data.
 *
 * The strategy ids stay single-sourced from SANDBOX_STRATEGY_IDS
 * (src/services/patternSignals.ts): the schema accepts exactly the
 * four ids the evaluator can emit, nothing else.
 */
import { z } from "zod";
import {
  SANDBOX_STRATEGY_IDS,
  type SandboxStrategyId,
} from "../services/patternSignals";

/** The hunt's dispatch modes (the API layer's sync-vs-async seam). */
export const HUNT_EXECUTION_MODES = ["sync", "async"] as const;
export type HuntExecutionMode = (typeof HUNT_EXECUTION_MODES)[number];

export const OpportunityHuntDirectionSchema = z.enum(["entry", "exit"]);

export const OpportunityHuntStrategySchema = z.enum(
  SANDBOX_STRATEGY_IDS as unknown as [
    SandboxStrategyId,
    ...SandboxStrategyId[],
  ],
);

export const OpportunityHuntPriceLevelsSchema = z.object({
  entryLow: z.number(),
  entryHigh: z.number(),
  stopLoss: z.number(),
  takeProfit: z.number(),
});

export const OpportunityHuntHoldingsStatusSchema = z.object({
  available: z.boolean(),
  broker: z.string().optional(),
  reason: z.string().optional(),
});

export const OpportunityHuntSetupSchema = z.object({
  symbol: z.string(),
  strategy: OpportunityHuntStrategySchema,
  direction: OpportunityHuntDirectionSchema,
  lastClose: z.number(),
  detail: z.string(),
  entryPrice: z.number().optional(),
  levels: OpportunityHuntPriceLevelsSchema.optional(),
});

export const OpportunityHuntResultSchema = z.object({
  scanned: z.number().int(),
  skipped: z.number().int(),
  setups: z.array(OpportunityHuntSetupSchema),
  summary: z.string(),
  asOf: z.string(),
  holdingsStatus: OpportunityHuntHoldingsStatusSchema,
  seriesBySymbol: z.record(z.string(), z.array(z.number())),
});

/** The run's 200 body: the hunt result with the ok flag. */
export const OpportunityHuntRunResponseSchema =
  OpportunityHuntResultSchema.extend({
    ok: z.literal(true),
  });

/**
 * POST /api/opportunity-hunt/run body. The panel posts with NO body
 * (runOpportunityHuntNow sends only { method: "POST" }), so the whole
 * body is optional and defaults to sync — today's behavior. Absent
 * executionMode means sync (the job definition's delivery); an
 * explicit "async" is refused with a coded 501 — async has no
 * executor in this phase, never a silent queue into the DO async-job
 * path.
 */
export const OpportunityHuntRunRequestBodySchema = z.object({
  executionMode: z.enum(HUNT_EXECUTION_MODES).optional(),
});

export const OpportunityHuntRunRequestSchema =
  OpportunityHuntRunRequestBodySchema.optional();

/** POST /api/opportunity-hunt/report body: the panel's current result. */
export const OpportunityHuntReportRequestSchema = z.object({
  result: OpportunityHuntResultSchema,
});

/** POST /api/opportunity-hunt/report 200 body. */
export const OpportunityHuntReportResponseSchema = z.object({
  ok: z.literal(true),
  pdfKey: z.string(),
  generationId: z.string(),
  reportUrl: z.string(),
});

/**
 * GET /api/opportunity-hunt/report.pdf query. `key` is optional here
 * on purpose: the handler answers a missing key with the exact
 * `missing_key` 400 (and a wrong prefix with `invalid_key`), the same
 * codes the DO route returned — chanfana validation alone could only
 * give a generic 400.
 */
export const OpportunityHuntReportPdfQuerySchema = z.object({
  key: z.string().optional(),
});

/** The hunt routes' error body: { ok: false, code, error }. */
export const OpportunityHuntErrorSchema = z.object({
  ok: z.literal(false),
  code: z.string(),
  error: z.string(),
});

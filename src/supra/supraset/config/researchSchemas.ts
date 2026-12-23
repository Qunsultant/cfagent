/**
 * #7577 (Thin Orchestrator slice 3, #7456) — research-config schemas.
 * One responsibility: the research-config contract.
 *
 * A thin zod wrapper over the existing RESEARCH_CONFIG_SCHEMA +
 * validators in src/services/researchConfig.ts (one config owner —
 * this file defines no second shape). The nested blocks (stageModes,
 * rules, stageTimeouts, stageRetryBuckets) are records at the zod
 * boundary; their owning validators run in the service (validate
 * stageModes/rules/timeouts/retryBuckets), so a bad nested value is
 * refused with the validator's error, never stored.
 */
import { z } from "zod";

const NestedBlockSchema = z.record(z.string(), z.unknown());

/** Full research config (GET response shape — mirrors ResearchConfig). */
export const ResearchConfigSchema = z.object({
  marketCapMin: z.number(),
  priceCap: z.number().nullable(),
  universe: z.string(),
  etfsIncluded: z.boolean(),
  maxIdeas: z.number().int().min(1).max(5),
  quoteFreshnessSeconds: z.number(),
  maxQuoteAgeSeconds: z.number(),
  maxSpreadPct: z.number(),
  minOptionVolume: z.number(),
  minOpenInterest: z.number(),
  minDte: z.number(),
  nearExpiryMinDte: z.number(),
  nearExpiryMaxDte: z.number(),
  leapsExpiryMinDte: z.number(),
  maxExpiriesPerBand: z.number(),
  calibratedNearMaxDte: z.number(),
  calibratedLeapsMaxDte: z.number(),
  assignmentRiskDte: z.number(),
  ownershipStrategiesAllowed: z.boolean(),
  pmccEnabled: z.boolean(),
  autoEmail: z.boolean(),
  emailTo: z.string(),
  riskFreeRate: z.number(),
  dividendYield: z.number(),
  feePerContract: z.number(),
  slippagePerContract: z.number(),
  maxCandidates: z.number(),
  maxChainsPerRun: z.number(),
  oodaMaxIterations: z.number(),
  rulesVersion: z.string(),
  stageModes: NestedBlockSchema,
  rules: NestedBlockSchema,
  stageTimeouts: NestedBlockSchema,
  stageRetryBuckets: NestedBlockSchema,
  settlementWaitMs: z.number().nullable(),
}).strict();
export type ResearchConfigShape = z.infer<typeof ResearchConfigSchema>;

/** PATCH shape (POST body): partial, strict — an unknown key is a
 *  400, never silently persisted (#6029). */
export const ResearchConfigPatchSchema = ResearchConfigSchema.partial().strict();
export type ResearchConfigPatch = z.infer<typeof ResearchConfigPatchSchema>;

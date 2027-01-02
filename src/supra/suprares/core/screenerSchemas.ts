/**
 * Issue #7835 — the ONE schema home for the 13 stock-screener
 * operations (SupraVia reference implementation, supravia-SW-2/3/5).
 *
 * Every screener operation is defined once in screenerRoutes.ts
 * from the strict zod schemas here; the REST route, the generated
 * `mcp_screener_screen_run` tool schema, the OpenAPI document and the
 * generated catalogue all derive from that one definition. No
 * screener schema lives in src/api/routeSchemas.ts,
 * src/api/v2/domainSchemas.ts or the MCP command any more.
 *
 * Preset shapes are drizzle-zod projections of the
 * mas_screener_presets table (pick/extend): the raw row
 * (userLogin, tenantId, criteriaJson) is never the wire shape.
 * Everything else is plain strict zod. Request fields the handler
 * enforces itself stay optional here (auth-first: schemas
 * document, handlers enforce — a required route field would newly
 * 400 an unauthenticated call instead of the handler's 401).
 *
 * Server-only module (imports the screening filter vocabulary and
 * the Drizzle table); client code reads the generated spec types.
 */
import { z } from "zod";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { masScreenerPresets } from "../../../data/drizzleSchema";
import { screenerUniverseSpellings } from "@supra/flo/vocabulary";
import {
  optionScreenerFilterFields,
  stockScreenerFilterFields,
} from "../../../trading/screeningSchemas";
import { UNIVERSES, type UniverseId } from "../../../trading/universes";
import { STOCK_SCREEN_PROVIDERS } from "@supra/reg/providers";

/** Generic coded error envelope every screener operation can answer. */
export const ScreenerErrorResponseSchema = z.object({
  error: z.string(),
  code: z.string().optional(),
  message: z.string().optional(),
  success: z.boolean().optional(),
  // 429 detail contract (#832): retryable + run/quota linkage must
  // survive response projection on the v2 door.
  retryable: z.boolean().optional(),
  runId: z.string().nullable().optional(),
  status: z.string().optional(),
  limit: z.number().nullable().optional(),
  usage: z.number().nullable().optional(),
  window: z.string().nullable().optional(),
  resetAt: z.string().nullable().optional(),
  resetAtMs: z.number().nullable().optional(),
  // Provider-mismatch 409 detail (#4431) must survive projection.
  requestedProvider: z.string().optional(),
  selectedProvider: z.string().optional(),
});

/**
 * A strict JSON value (no untyped fields in screener
 * definitions, #7949): stored run sub-shapes that span schema
 * generations are typed as JSON values, never untyped.
 */
const ScreenerJsonScalarSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);

const ScreenerJsonRecordSchema = z.record(
  z.string(),
  z.union([
    ScreenerJsonScalarSchema,
    z.array(ScreenerJsonScalarSchema),
    z.array(z.record(z.string(), ScreenerJsonScalarSchema)),
    z.record(z.string(), ScreenerJsonScalarSchema),
  ]),
);

export const ScreenerJsonValueSchema = z.union([
  ScreenerJsonScalarSchema,
  z.array(ScreenerJsonScalarSchema),
  z.array(ScreenerJsonRecordSchema),
  ScreenerJsonRecordSchema,
]);

/** MCP input for operations that take no arguments. */
export const ScreenerEmptyInputSchema = z.strictObject({});

/* ------------------------------------------------------------------ */
/* Screen run (POST+GET /api/v2/screener/screens)                       */
/* ------------------------------------------------------------------ */

/**
 * The screen request body IS the filter object plus envelope
 * fields. The filter vocabulary is the one strict parser
 * vocabulary (stockScreenerFilterFields, #959) — reused, never
 * re-declared — with the universe narrowed to the vocabulary's
 * screener spellings (#6683: TECH is a sector, not a universe).
 */
export const StockScreenRequestSchema = z
  .strictObject({
    ...stockScreenerFilterFields,
    universe: z
      .enum(screenerUniverseSpellings() as [string, ...string[]])
      .describe("Universe to screen; ALL shards across universes.")
      .optional(),
    symbols: z.array(z.string()).min(1).optional(),
    minScore: z.number().optional(),
    emailTo: z.string().optional(),
    pushToSlack: z.boolean().optional(),
    slackChannel: z.string().optional(),
    webhookUrl: z.string().optional(),
    generatePdf: z.boolean().optional(),
    patternRef: z
      .strictObject({
        patternId: z.string().min(1),
        version: z.string().min(1),
      })
      .optional(),
    patternQualifications: z.array(z.string().min(1)).optional(),
    providerId: z
      .enum(STOCK_SCREEN_PROVIDERS)
      .describe("Per-run market-data provider option; absent uses the tenant-resolved provider.")
      .optional(),
    brokerId: z.string().optional(),
    dataMode: z
      .enum(["broker-yahoo", "yahoo-only"])
      .describe(
        "broker-yahoo: Yahoo data with broker execution context. yahoo-only: Yahoo data, no broker involved.",
      )
      .optional(),
    async: z
      .boolean()
      .describe("True enqueues the screen as a workflow run (202); stripped before spec building.")
      .optional(),
    email: z
      .string()
      .describe("Checkout contact for the paid path only (monetization ON); stripped like async.")
      .optional(),
    screenMode: z
      .enum(["deterministic", "non-deterministic"])
      .describe("Per-run mode (#2530 dual-mode admission).")
      .optional(),
    screenIntent: z
      .string()
      .describe(
        "Non-deterministic intent; requires SCREENER_ND_MODE open and a non-blank intent, else 400.",
      )
      .optional(),
  })
  .describe(
    "The market-data screen request body. The body IS the filter object (plus the stripped envelope fields). The shared spec builder validates it with the strict stock-screen parser and rejects unknown/invalid values (400), never silently dropping them.",
  )
  .meta({ id: "StockScreenRequest" });

/** GET /api/v2/screener/screens query — every param is read as a string. */
export const MarketScreenQuerySchema = z.strictObject({
  sector: z.string().optional(),
  search: z.string().optional(),
  maxRsi: z.string().optional(),
  minRsi: z.string().optional(),
  maxPeRatio: z.string().optional(),
  gainersOnly: z.string().optional(),
  losersOnly: z.string().optional(),
  universe: z.string().optional(),
  async: z.string().optional(),
  email: z.string().optional(),
});

const gradeSchema = z
  .enum(["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "D-", "F"])
  .nullable();
export const ScreenedIndicatorsSchema = z
  .object({
    sentiment: z.string().nullable(),
    dayAction: z.string(),
    sentimentSource: z.string().nullable(),
    directional: z.boolean(),
    rangeZone: z.string(),
    valueZone: z.string(),
    screenScore: z.number(),
    intradayPosition: z.number().nullable(),
    rangePosition: z.number().nullable(),
    summary: z.string(),
  })
  .meta({ id: "ScreenedIndicators" });
export const StockTechnicalsSchema = z
  .object({
    rsi14: z.number().nullable(),
    macdLine: z.number().nullable(),
    macdSignalLine: z.number().nullable(),
    macdHistogram: z.number().nullable(),
    macdSignal: z.string().nullable(),
    atr14: z.number().nullable(),
    gapPercent: z.number().nullable(),
    gapDirection: z.enum(["up", "down", "flat"]).nullable(),
    historyBars: z.number().int(),
    historySource: z.string().nullable(),
  })
  .meta({ id: "StockTechnicals" });
export const FactorGradesSchema = z
  .object({
    value: gradeSchema,
    momentum: gradeSchema,
    growth: z.null(),
    profitability: z.null(),
    revisions: z.null(),
    quantRating: z.enum(["Strong Buy", "Buy", "Hold", "Sell", "Strong Sell"]).nullable(),
    valueScore: z.number().nullable(),
    momentumScore: z.number().nullable(),
    compositeScore: z.number().nullable(),
    gradedFactors: z.array(z.string()),
  })
  .meta({ id: "FactorGrades" });
const stockRowFields = {
  symbol: z.string().min(1),
  companyName: z.string(),
  signal: z.string(),
  momentumScore: z.number(),
  lastPrice: z.number(),
  changePercent: z.number(),
  indicators: ScreenedIndicatorsSchema,
  factorGrades: FactorGradesSchema,
  technicals: StockTechnicalsSchema,
};
export const StockRowSchema = z
  .object({
    ...stockRowFields,
    rsi14: z.number().nullable(),
    source: z.string(),
    peRatio: z.number().nullable().optional(),
    sector: z.string().optional(),
  })
  .describe("One screened row (ScannedStock), field-level typed.")
  .meta({ id: "StockRow" });
export const StockStandoutSchema = z
  .object(stockRowFields)
  .describe("One standout opportunity (OpportunityStock), field-level typed.")
  .meta({ id: "StockStandout" });

const StockScreenUniverseResultSchema = z
  .object({
    universe: z.string(),
    provider: z
      .string()
      .meta({ examples: ["yahoo"] })
      .optional(),
    totalScanned: z.number().int(),
    matchedCount: z.number().int(),
    opportunities: z.array(StockStandoutSchema).optional(),
    stocks: z.array(StockRowSchema).optional(),
    results: z.array(StockRowSchema).describe("Alias of stocks.").optional(),
    discoveryMessage: z.string().optional(),
    scannedAt: z.string().datetime().optional(),
    reportUrl: z.string().optional(),
    success: z.boolean(),
    error: z.string().optional(),
  })
  .meta({ id: "StockScreenUniverseResult" });

/**
 * The screen answer in every variant the handler emits: the
 * single-universe result, the sharded ALL result (sharded +
 * universes), and the async accepted receipt (jobId/workflowId/
 * statusUrl, 202). Fields are variant-optional so response
 * projection can strip undeclared fields from any variant
 * without dropping a declared one; the handler owns which
 * variant a given run answers.
 */
export const StockScreenResponseSchema = z
  .object({
    universe: z.string().optional(),
    provider: z
      .string()
      .meta({ examples: ["yahoo"] })
      .optional(),
    dataMode: z.enum(["broker-yahoo", "yahoo-only"]).nullable().optional(),
    brokerInvolved: z.boolean().optional(),
    totalScanned: z.number().int().optional(),
    matchedCount: z.number().int().optional(),
    opportunities: z.array(StockStandoutSchema).optional(),
    stocks: z.array(StockRowSchema).describe("The full scanned set.").optional(),
    results: z.array(StockRowSchema).describe("Alias of stocks.").optional(),
    filterApplied: StockScreenRequestSchema.describe("The filters this run applied.").optional(),
    filterSummary: z.string().optional(),
    discoveryMessage: z.string().optional(),
    scannedAt: z.string().datetime().optional(),
    pdfKey: z.string().optional(),
    pdfStatus: z.string().optional(),
    pdfError: z.string().optional(),
    reportUrl: z
      .string()
      .describe("/api/v2/screener/reports.pdf?key=… when a PDF exists.")
      .optional(),
    xlsxKey: z.string().optional(),
    xlsxStatus: z.string().optional(),
    xlsxUrl: z
      .string()
      .describe("/api/v2/screener/reports.xlsx?key=… when an XLSX exists.")
      .optional(),
    sharded: z
      .boolean()
      .meta({ examples: [true] })
      .optional(),
    universes: z.array(StockScreenUniverseResultSchema).optional(),
    jobId: z.string().optional(),
    workflowId: z.string().optional(),
    status: z.string().optional(),
    existing: z
      .boolean()
      .describe("True when the run adopted an existing workflow instance (idempotent retry).")
      .optional(),
    statusUrl: z.string().optional(),
    runRequestId: z.string().optional(),
  })
  .meta({ id: "StockScreenResponse" });

/* ------------------------------------------------------------------ */
/* Presets (GET+POST /api/v2/screener/presets, DELETE …/{id})             */
/* ------------------------------------------------------------------ */

const stockPresetCriteriaSchema = z
  .strictObject({
    ...stockScreenerFilterFields,
    universe: z.enum(screenerUniverseSpellings() as [string, ...string[]]).optional(),
  })
  .describe(
    "Parser-normalized stock screener criteria, field-level typed from the one filter vocabulary.",
  );

const optionsPresetCriteriaSchema = z
  .strictObject({ ...optionScreenerFilterFields })
  .describe(
    "Parser-normalized options screener criteria, field-level typed from optionScreenerFilterFields — never the stock vocabulary.",
  );

const presetRowProjection = createSelectSchema(masScreenerPresets)
  .pick({
    id: true,
    name: true,
    createdAt: true,
    updatedAt: true,
    scope: true,
    clonedFrom: true,
  })
  .extend({
    name: z.string().max(100),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
    // #8015: system catalogue default vs user own/clone — declared
    // so response projection never strips it.
    scope: z.enum(["system", "user"]),
    clonedFrom: z.string().nullable(),
  });

/**
 * The preset wire shape: a drizzle-zod projection of
 * mas_screener_presets — id/name/timestamps picked from the
 * table, criteria the parsed criteriaJson, discriminated by
 * assetClass so an options preset projects through the options
 * filter vocabulary and a stocks preset through the stock one.
 * userLogin/tenantId/criteriaJson never surface.
 */
export const ScreenerPresetSchema = z
  .discriminatedUnion("assetClass", [
    presetRowProjection.extend({
      assetClass: z.literal("stocks"),
      criteria: stockPresetCriteriaSchema,
    }),
    presetRowProjection.extend({
      assetClass: z.literal("options"),
      criteria: optionsPresetCriteriaSchema,
    }),
  ])
  .meta({ id: "ScreenerPreset" });

/** Pattern catalogue rows: derived from the externalized SupraRes
 * pattern definition files (assets/equity/patterns/*.json). */
export const ScreenerPatternSchema = z
  .object({
    pattern: z.string(),
    id: z.string(),
    description: z.string(),
    status: z.string(),
  })
  .meta({ id: "ScreenerPattern" });

export const PatternsListResponseSchema = z
  .object({ patterns: z.array(ScreenerPatternSchema) })
  .meta({ id: "PatternsListResponse" });

export const PresetsListResponseSchema = z
  .object({ presets: z.array(ScreenerPresetSchema) })
  .meta({ id: "PresetsListResponse" });

/**
 * Create body: drizzle-zod insert projection (name from the
 * table) discriminated by assetClass, criteria in the matching
 * filter vocabulary. The route registers the partial variant
 * (auth-first); the service enforces presence and validates
 * criteria with the run path's strict parsers.
 */
const presetInsertProjection = createInsertSchema(masScreenerPresets)
  .pick({ name: true })
  .extend({ name: z.string().max(100) });

export const PresetCreateRequestSchema = z
  .discriminatedUnion("assetClass", [
    presetInsertProjection.extend({
      assetClass: z.literal("stocks"),
      criteria: stockPresetCriteriaSchema.describe(
        "Criteria validated by the run path's strict parsers.",
      ),
    }),
    presetInsertProjection.extend({
      assetClass: z.literal("options"),
      criteria: optionsPresetCriteriaSchema.describe(
        "Criteria validated by the run path's strict parsers.",
      ),
    }),
  ])
  .meta({ id: "PresetCreateRequest" });

/** Auth-first route variant: every field optional, service enforces. */
export const PresetCreateRequestPartialSchema = z.strictObject({
  name: z.string().max(100).optional(),
  assetClass: z.enum(["stocks", "options"]).optional(),
  criteria: z.union([stockPresetCriteriaSchema, optionsPresetCriteriaSchema]).optional(),
});

export const PresetCreateResponseSchema = z
  .object({ preset: ScreenerPresetSchema })
  .meta({ id: "PresetCreateResponse" });

export const PresetDeleteResponseSchema = z
  .object({ deleted: z.boolean().meta({ examples: [true] }) })
  .meta({ id: "PresetDeleteResponse" });

export const PresetIdParamsSchema = z.strictObject({ id: z.string() });

/* ------------------------------------------------------------------ */
/* Report regenerate + downloads                                       */
/* ------------------------------------------------------------------ */

export const RegenerateReportResponseSchema = z
  .object({
    pdfStatus: z.string().describe('"generated" on success.'),
    pdfKey: z.string().optional(),
    pdfError: z.string().optional(),
    timestamp: z.string().datetime().describe("The regenerated run's timestamp.").optional(),
    reportUrl: z
      .string()
      .describe("/api/v2/screener/reports.pdf?key=… when a PDF exists.")
      .optional(),
  })
  .meta({ id: "RegenerateReportResponse" });

/** GET /api/v2/screener/reports.pdf|report_xlsx|report_csv query — the download key. */
export const ScreenerReportDownloadQuerySchema = z.strictObject({
  key: z.string().optional(),
});

/**
 * Binary download answer (PDF/XLSX/CSV bytes): no JSON shape to
 * declare; documented as the open object the spec has always
 * carried, projection never touches binary bodies.
 */
export const ScreenerReportDownloadResponseSchema = z
  .strictObject({})
  .describe("Binary report bytes (application/pdf, spreadsheet, or text/csv).");

/* ------------------------------------------------------------------ */
/* Latest / history / tasks (SupraRes door reads)                      */
/* ------------------------------------------------------------------ */

/**
 * One stored screener run result, projected to its declared
 * top-level fields. Nested rows are the persisted shape (loose);
 * every top-level field is optional because stored runs span
 * schema generations — projection strips undeclared top-level
 * fields without dropping a declared one.
 */
/** One collated opportunity row (#7146 parent/child read shape). */
export const ScreenerRunOpportunitySchema = z.object({
  symbol: z.string(),
  companyName: z.string(),
  signal: z.string(),
  momentumScore: z.number(),
  lastPrice: z.number(),
  changePercent: z.number(),
});

/** One collated all-stocks row (#7146 standalone read shape). */
export const ScreenerRunStockSchema = ScreenerRunOpportunitySchema.extend({
  rsi14: z.number().nullable(),
  source: z.string(),
});

export const ScreenerRunResultSchema = z.object({
  timestamp: z.string().optional(),
  trigger: z.string().optional(),
  provider: z.string().optional(),
  broker: z.string().optional(),
  environment: z.string().optional(),
  mode: z.string().optional(),
  modeSource: z.string().optional(),
  yahooDataMode: z.string().optional(),
  universe: z.string().optional(),
  sector: z.string().optional(),
  success: z.boolean().optional(),
  totalScanned: z.number().optional(),
  expectedCount: z.number().optional(),
  matchedCount: z.number().optional(),
  opportunities: z.array(ScreenerRunOpportunitySchema).optional(),
  allStocks: z.array(ScreenerRunStockSchema).optional(),
  pareto: ScreenerJsonValueSchema.optional(),
  discoveryMessage: z.string().optional(),
  filterSummary: z.string().optional(),
  criteria: z.record(z.string(), ScreenerJsonValueSchema).optional(),
  partial: ScreenerJsonValueSchema.optional(),
  rejections: z.array(z.object({ symbol: z.string(), reason: z.string() })).optional(),
  portfolioContext: ScreenerJsonValueSchema.optional(),
  pdfKey: z.string().optional(),
  reportUrl: z.string().optional(),
  pdfStatus: z.string().optional(),
  pdfError: z.string().optional(),
  xlsxKey: z.string().optional(),
  xlsxStatus: z.string().optional(),
  xlsxError: z.string().optional(),
  csvKey: z.string().optional(),
  csvStatus: z.string().optional(),
  csvError: z.string().optional(),
  technicalsCoverage: ScreenerJsonValueSchema.optional(),
  sentimentCoverage: ScreenerJsonValueSchema.optional(),
  quoteTrace: ScreenerJsonValueSchema.optional(),
  error: z.string().optional(),
  skippedDuplicate: z.boolean().optional(),
  taskId: z.string().optional(),
  runId: z.string().optional(),
  appliedLearnings: z.array(z.string()).optional(),
});

/** One screener task-ledger record, projected (owner login stripped). */
export const ScreenerTaskSchema = z.object({
  id: z.string(),
  idempotencyKey: z.string(),
  trigger: z.string(),
  universe: z.string(),
  sector: z.string(),
  status: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  heartbeatAt: z.string(),
  runTimestamp: z.string().optional(),
  totalScanned: z.number().optional(),
  matchedCount: z.number().optional(),
  opportunitiesCount: z.number().optional(),
  partial: z.boolean().optional(),
  error: z.string().optional(),
  evaluation: z
    .object({
      verdict: z.string(),
      evaluatedAt: z.string(),
      checks: z.array(z.object({ name: z.string(), ok: z.boolean(), detail: z.string() })),
    })
    .optional(),
  history: z.array(
    z.object({
      status: z.string(),
      at: z.string(),
      note: z.string().optional(),
    }),
  ),
});

export const ScreenerLatestResponseSchema = z.object({
  ok: z.literal(true),
  result: ScreenerRunResultSchema.nullable(),
});

export const ScreenerHistoryResponseSchema = z.object({
  ok: z.literal(true),
  result: z.array(ScreenerRunResultSchema),
});

export const ScreenerTasksResponseSchema = z.object({
  ok: z.literal(true),
  result: z.array(ScreenerTaskSchema),
});

/** Parameterized run lookup: identity in the path (runs/{runId}). */
export const ScreenerRunIdParamsSchema = z.strictObject({
  runId: z.string().min(1),
});

/** One run's live stages: the task ledger's transitions, projected. */
export const ScreenerRunStageSchema = z.object({
  status: z.string(),
  at: z.string(),
  note: z.string().optional(),
});

/**
 * GET /api/v2/screener/runs/{runId} — status/stages/error/results
 * from the ledger (task ledger + canonical run collation). A run
 * still in flight answers results: null; a completed run carries
 * its collated result; an unknown or another owner's runId is a
 * coded 404 (SCREENER_RUN_NOT_FOUND), never an empty success.
 */
export const ScreenerRunLookupResponseSchema = z.object({
  ok: z.literal(true),
  result: z.object({
    runId: z.string(),
    status: z.string(),
    stages: z.array(ScreenerRunStageSchema),
    error: z.string().nullable(),
    universe: z.string().optional(),
    sector: z.string().optional(),
    trigger: z.string().optional(),
    createdAt: z.string().optional(),
    updatedAt: z.string().optional(),
    totalScanned: z.number().optional(),
    matchedCount: z.number().optional(),
    results: ScreenerRunResultSchema.nullable(),
  }),
});

/** limit query shared by history/tasks (handler-clamped). */
export const ScreenerLimitQuerySchema = z.strictObject({
  limit: z.string().optional(),
});

/** GET /api/v2/screener/runs query — view + limit (views are queries, never path segments). */
export const ScreenerRunsQuerySchema = z.strictObject({
  view: z.enum(["latest"]).optional(),
  limit: z.string().optional(),
});

/* ------------------------------------------------------------------ */
/* MCP mcp_screener_screen_run input (generated tool schema)                  */
/* ------------------------------------------------------------------ */

const SCREEN_UNIVERSE_IDS = Object.keys(UNIVERSES) as UniverseId[];

/**
 * The MCP tool's input, defined here once with the operation it
 * serves; the command carries this schema and the catalogue
 * derives its inputSchema from it (supravia-SW-2).
 */
export const ScreenerScreenRunInputSchema = z.object({
  universe: z
    .enum(SCREEN_UNIVERSE_IDS as [UniverseId, ...UniverseId[]])
    .optional()
    .describe("The universe to screen (default NASDAQ100)"),
  filters: z
    .object({
      sector: z.string().min(1).optional().describe("Sector filter"),
      minPrice: z.number().nonnegative().optional().describe("Minimum last price"),
      maxPrice: z.number().positive().optional().describe("Maximum last price"),
      exchange: z.enum(["ALL", "NASDAQ", "NYSE", "AMEX"]).optional().describe("Exchange filter"),
      minMarketCap: z.number().nonnegative().optional().describe("Minimum market cap"),
      minRsi: z.number().min(0).max(100).optional().describe("Minimum 14-period RSI"),
      maxRsi: z.number().min(0).max(100).optional().describe("Maximum 14-period RSI"),
    })
    .optional()
    .describe("Optional structured screener filters"),
  executionMode: z
    .object({
      concurrency: z.enum(["sequential", "parallel"]).optional(),
      pacing: z.enum(["batch", "online"]).optional(),
      delivery: z.enum(["sync", "async"]).optional(),
      shape: z.enum(["monolith", "sharded"]).optional(),
    })
    .optional()
    .describe(
      "Issue #4363 — the run's execution mode; online+sync is refused. Issue #5921 — delivery async returns promptly with the run id and status link",
    ),
  presetId: z
    .string()
    .min(1)
    .optional()
    .describe("Issue #4434 — a stored screener preset id (the acting user's own preset)"),
  screenMode: z
    .enum(["deterministic", "non-deterministic"])
    .optional()
    .describe("Issue #4434 — the per-run mode selection; non-deterministic requires screenIntent"),
  screenIntent: z
    .string()
    .optional()
    .describe("Issue #4434 — the free-form screening intent for a non-deterministic run"),
  receiptEmail: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      "Issue #4435 — the receipt email for a paid screen, supplied by the user in the chat turn. When monetization is on and no receipt email is known, ask the user for it instead of calling without it; pass the address the user replies with.",
    ),
});

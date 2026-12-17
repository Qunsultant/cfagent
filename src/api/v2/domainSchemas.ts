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
import {
  SCHEDULE_LIST_ALL_FILTER,
  SCHEDULE_LIST_KIND_IDS,
} from "../../config/scheduleListModes";

export { ROUTE_SCHEMAS };

/**
 * @deprecated Temporary bridge placeholder (#7388). Use the per-field z.object schemas in this file instead.
 * Deleted at the end of #7388 Phase A once no route file references it (see
 * docs/architecture/transition/deprecations.md).
 */
export const GenericDomainRecordSchema = z.record(z.string(), z.unknown());

/**
 * @deprecated Temporary bridge placeholder (#7388). Use the per-field z.object schemas in this file instead.
 * Deleted at the end of #7388 Phase A once no route file references it (see
 * docs/architecture/transition/deprecations.md).
 */
export const GenericDomainRequestSchema = z.record(z.string(), z.unknown());

export const OkStatusResponseSchema = z.object({
  ok: z.boolean().optional(),
  status: z.string().optional(),
}).catchall(z.unknown());

export const MarketQuotesQuerySchema = z.object({
  symbols: z.string().optional(),
  symbol: z.string().optional(),
  env: z.string().optional(),
  // #7388 slice 2: the quotes handler also reads these as a header or
  // a query param (src/server/routes/trading.ts) — header first, then
  // query, then env. Both are plain strings here; the handler resolves
  // invalid values fail-closed to its defaults.
  httpProviderMode: z.string().optional(),
  expiryMode: z.string().optional(),
});

export const MarketQuotesResponseSchema = z.object({
  quotes: z.array(z.record(z.string(), z.unknown())).optional(),
  source: z.string().optional(),
  // #7388 slice 2: the handler always returns these alongside quotes
  // (src/services/marketStream.ts handleMarketQuotesHttp).
  unavailable: z.array(z.string()).optional(),
  dataUnavailable: z.boolean().optional(),
  timestamp: z.number().int().optional(),
}).catchall(z.unknown());

/**
 * Superseded by the slice-6 per-route schemas below (#7388 slice 6):
 * the list shape never matched the handler (`name` / `status` are not
 * list-item fields). Kept exported for compat; no route file
 * references it.
 */
export const ScheduleItemSchema = z.object({
  id: z.string(),
  name: z.string().optional(),
  callback: z.string().optional(),
  cron: z.string().optional(),
  status: z.string().optional(),
}).catchall(z.unknown());

/**
 * Superseded by the slice-6 per-route bodies below (#7388 slice 6):
 * create / cancel / update carry different bodies (see
 * ScheduleCreateBodySchema, ScheduleCancelBodySchema,
 * ScheduleUpdateBodySchema). Kept exported for compat; no route
 * file references it.
 */
export const ScheduleMutationBodySchema = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  callback: z.string().optional(),
  cron: z.string().optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
}).catchall(z.unknown());

// SchedulesListResponseSchema, AsyncJobSummarySchema,
// AsyncJobsListResponseSchema and ChainStatusResponseSchema live in
// the #7388 slice-6 section at the end of this file, defined against
// the handlers they document (the previous shapes did not match the
// handlers: the list carries count/creatableCallbacks/timestamp, the
// chain status carries projected/chain/schedule, the jobs list carries
// projected D1 rows).

// (Slice-7 reshapes live in the slice-7 section at the end of this
// file: IaaaAccessRequestsResponseSchema, IaaaMembershipMutationBodySchema,
// GovernanceSeedHaltResponseSchema — moved, not duplicated.)

// ---------------------------------------------------------------------------
// #7388 slice 1 — strict per-field schemas for the saga, auth & public,
// and messaging & social bridged routes. Every schema is derived from
// the handler it documents (see the route files); fields the handler
// only sometimes emits are optional. Responses carry
// `.catchall(z.unknown())` transitionally so undocumented handler
// fields still render; requests are strict `z.object({...})`.
// ---------------------------------------------------------------------------

/**
 * No documented JSON body: redirects, HTML pages, and opaque
 * orchestrator dispatches. Renders free-form in the spec by design —
 * there is nothing per-field to document.
 */
export const PassthroughResponseSchema = z.object({}).catchall(z.unknown());

/**
 * #5828 screener door envelope: GET /api/screener/latest|history|tasks
 * answer `{ ok: true, result }` where result is the SupraRes door's
 * D1 run-record / task-ledger payload. The envelope is strict; the
 * payload is the door's own record shape.
 */
export const ScreenerDoorResponseSchema = z.object({
  ok: z.literal(true),
  result: z.unknown(),
});

// --- Saga (#2041 handlers: src/server/routes/handlers/saga*.ts) ---

export const SagaRiskLimitsSchema = z.object({
  maxPlannedLoss: z.number().positive(),
  minRewardRisk: z.number().nonnegative(),
}).catchall(z.unknown());

export const SagaTradeIntentSchema = z.object({
  kind: z.enum(["stock", "options"]),
  symbol: z.string(),
  action: z.enum(["buy", "sell"]),
  quantity: z.number().positive(),
  orderType: z.string().optional(),
  limitPrice: z.number().optional(),
  stopPrice: z.number().optional(),
  // Required by the handler only for kind "options"; optional here,
  // the handler enforces the conditional.
  optionLegs: z.array(z.record(z.string(), z.unknown())).optional(),
  strategyNetDebit: z.number().optional(),
  provider: z.string().optional(),
  riskLimits: SagaRiskLimitsSchema.optional(),
}).catchall(z.unknown());

export const SagaEntryBodySchema = z.object({
  // Server-minted when absent.
  sagaId: z.string().optional(),
  // Defaults to sagaId when absent.
  runRequestId: z.string().optional(),
  // Optional at the route layer (#7388 slice 1): the entry handler
  // returns 401 without a session (then 403 with the monetization
  // flag off) BEFORE reading the body, so a required field would
  // newly 400 an unauthenticated call. Presence is enforced by the
  // handler's validateSagaEntryBody with its own statuses.
  screenerCommand: z.object({
    jobId: z.string(),
    userLogin: z.string(),
  }).catchall(z.unknown()).optional(),
  tradeIntent: SagaTradeIntentSchema.optional(),
  email: z.string().optional(),
  // The handler accepts only "goal" when present (goal-only saga).
  family: z.literal("goal").optional(),
  rail: z.enum(["stripe", "x402"]).optional(),
  // Defaults to "manual" when absent.
  trigger: z.enum(["manual", "scheduled"]).optional(),
  scheduleKind: z.string().optional(),
  authorizedAtSubmission: z.boolean().optional(),
}).catchall(z.unknown());

export const SagaStartResponseSchema = z.object({
  sagaId: z.string(),
  runRequestId: z.string(),
  workflowId: z.string(),
  existing: z.boolean(),
  statusUrl: z.string(),
  disclosure: z.string(),
}).catchall(z.unknown());

export const JourneyGateCopySchema = z.object({
  title: z.string(),
  body: z.string(),
  compensationLine: z.string(),
}).catchall(z.unknown());

export const PendingJourneyGateSchema = z.object({
  sagaId: z.string(),
  runRequestId: z.string(),
  family: z.string(),
  rail: z.enum(["stripe", "x402"]).optional(),
  promptedAt: z.string(),
  copy: JourneyGateCopySchema,
}).catchall(z.unknown());

export const JourneyGatesResponseSchema = z.object({
  gates: z.array(PendingJourneyGateSchema),
}).catchall(z.unknown());

export const SagaJobRowSchema = z.object({
  stage: z.string(),
  status: z.string(),
  detail: z.string(),
  updatedAtMs: z.number().optional(),
  resultJson: z.record(z.string(), z.unknown()).optional(),
}).catchall(z.unknown());

export const SagaStatusParamsSchema = z.object({
  id: z.string(),
});

export const SagaStatusResponseSchema = z.object({
  sagaId: z.string(),
  jobs: z.array(SagaJobRowSchema),
  instanceStatus: z.string().optional(),
  instanceError: z.string().optional(),
  outcomeCode: z.string().optional(),
  tradeWorkflowId: z.string().optional(),
}).catchall(z.unknown());

// --- Auth & public OAuth (src/supra/suprasec/doors/authHandlers.ts,
// src/supra/suprasec/core/identity/etradeOAuth.ts, src/supra/suprasec/core/identity/publicOAuth.ts) ---

export const PublicClientMetadataResponseSchema = z.object({
  iss: z.string(),
  client_name: z.string(),
  response_types: z.array(z.string()),
  grant_types: z.array(z.string()),
  token_endpoint_auth_method: z.string(),
  redirect_uris: z.array(z.string()),
  scope: z.string(),
}).catchall(z.unknown());

export const AuthProviderParamsSchema = z.object({
  provider: z.string(),
});

export const PublicConnectBodySchema = z.object({
  // Optional at the route layer (#7388 slice 1): the handler returns
  // 401 without a session BEFORE reading the body, so a required
  // token would newly 400 an unauthenticated call. Presence is
  // enforced by the handler ("A personal access token is required.", 400).
  token: z.string().optional(),
}).catchall(z.unknown());

export const PublicConnectResponseSchema = z.object({
  ok: z.literal(true),
  toolCount: z.number(),
  tools: z.array(z.string()),
}).catchall(z.unknown());

export const PublicDisconnectResponseSchema = z.object({
  ok: z.literal(true),
}).catchall(z.unknown());

export const PublicConnectionStatusResponseSchema = z.object({
  connected: z.boolean(),
  // Unauthenticated callers get only { connected: false }; the rest
  // of the shape comes from getPublicConnectionStatus.
  verified: z.boolean().optional(),
  method: z.enum(["oauth", "personal", "deployment"]).nullable().optional(),
  source: z.enum(["user", "deployment"]).nullable().optional(),
  tokenHint: z.string().nullable().optional(),
  mcpUrl: z.string().optional(),
  verifiedAt: z.string().nullable().optional(),
  toolCount: z.number().optional(),
  tools: z.array(z.string()).optional(),
}).catchall(z.unknown());

export const ETradeRequestTokenResponseSchema = z.object({
  requestToken: z.string(),
  requestTokenSecret: z.string(),
  authorizeUrl: z.string(),
}).catchall(z.unknown());

export const ETradeStartQuerySchema = z.object({
  callback: z.string().optional(),
  mode: z.string().optional(),
});

export const ETradeCallbackQuerySchema = z.object({
  oauth_verifier: z.string().optional(),
});

export const ETradeTokenScopePresenceSchema = z.object({
  loginScoped: z.boolean(),
  unscoped: z.boolean(),
  internalId: z.boolean(),
  aliasLogin: z.boolean(),
}).catchall(z.unknown());

export const ETradeAuthStatusResponseSchema = z.object({
  authenticated: z.boolean(),
  // Unauthenticated callers get only { authenticated: false }.
  userLogin: z.string().optional(),
  environment: z.string().optional(),
  storedAt: z.string().optional(),
  expiresAtEt: z.string().optional(),
  expired: z.boolean().optional(),
  renewable: z.boolean().optional(),
  tokenScopes: ETradeTokenScopePresenceSchema.optional(),
}).catchall(z.unknown());

export const ETradeDiagnosticsQuerySchema = z.object({
  env: z.string().optional(),
});

export const ETradeDiagnosticsResponseSchema = z.object({
  status: z.enum(["healthy", "upstream_error", "auth_required"]),
  environment: z.string().optional(),
  isLive: z.boolean().optional(),
  apiUrl: z.string().optional(),
  userLogin: z.string().optional(),
  credentials: z.object({
    apiKeyConfigured: z.boolean(),
    apiKeyMasked: z.string(),
  }).catchall(z.unknown()).optional(),
  oauthToken: z.object({
    present: z.boolean(),
    storedAt: z.string().nullable().optional(),
    environment: z.string().optional(),
    validUntilMidnightEt: z.string().optional(),
  }).catchall(z.unknown()).optional(),
  upstreamAccounts: z.object({
    count: z.number(),
    accounts: z.array(z.record(z.string(), z.unknown())),
  }).catchall(z.unknown()).optional(),
  // Untyped upstream balance payload (ETradeRestClient.fetchBalance).
  upstreamBalance: z.unknown().optional(),
  lastError: z.string().nullable().optional(),
  timestamp: z.string().optional(),
}).catchall(z.unknown());

export const ETradeVerifierBodySchema = z.object({
  // Optional at the route layer (#7388 slice 1): the handler returns
  // 401 without a session (then 403 from the PEP gate) BEFORE reading
  // the body, so a required verifier would newly 400 an unauthenticated
  // call. Presence is enforced by the handler ("Verifier PIN is required", 400).
  verifier: z.string().optional(),
  requestToken: z.string().optional(),
  requestTokenSecret: z.string().optional(),
}).catchall(z.unknown());

export const ETradeVerifierResponseSchema = z.object({
  success: z.literal(true),
  environment: z.string(),
  storedAt: z.string(),
}).catchall(z.unknown());

export const ETradeRenewResponseSchema = z.object({
  success: z.literal(true),
  storedAt: z.string(),
}).catchall(z.unknown());

export const ETradeRevokeResponseSchema = z.object({
  success: z.boolean(),
  deleted: z.boolean(),
  message: z.string(),
}).catchall(z.unknown());

export const PublicCallbackQuerySchema = z.object({
  code: z.string().optional(),
  state: z.string().optional(),
  error: z.string().optional(),
  error_description: z.string().optional(),
});

// --- Messaging & social (src/server/routes/messaging.ts,
// src/agents/social/*) ---

export const SocialChannelSchema = z.enum(["threads", "x", "facebook", "instagram", "linkedin"]);

export const SocialDateQuerySchema = z.object({
  date: z.string().optional(),
});

export const SocialBriefResponseSchema = z.object({
  ok: z.literal(true),
  date: z.string(),
  brief: z.string().nullable(),
}).catchall(z.unknown());

export const SocialBriefBodySchema = z.object({
  // Optional at the route layer (#7388 slice 1): the handler returns
  // 401 without a session BEFORE reading the body, so a required text
  // would newly 400 an unauthenticated call. Presence is enforced by
  // the handler ("text must be a non-empty string.", 400).
  text: z.string().optional(),
  date: z.string().optional(),
}).catchall(z.unknown());

export const SocialBriefCreateResponseSchema = z.object({
  ok: z.literal(true),
  date: z.string(),
}).catchall(z.unknown());

export const SocialApprovalBodySchema = z.object({
  // Optional at the route layer (#7388 slice 1): the handler returns
  // 401 without a session BEFORE reading the body, so required fields
  // would newly 400 an unauthenticated call. Presence/shape is enforced
  // by the handler (400 "date must be YYYY-MM-DD, channel must be a
  // known social channel, action must be approve or reject.").
  date: z.string().optional(),
  channel: SocialChannelSchema.optional(),
  action: z.enum(["approve", "reject"]).optional(),
}).catchall(z.unknown());

export const ChannelPublishResultSchema = z.object({
  channel: z.string(),
  disposition: z.enum(["autonomous", "approval"]),
  draftId: z.string().nullable(),
  outcome: z.enum(["posted", "skipped", "error"]),
  platformPostId: z.string().optional(),
  reason: z.string().optional(),
}).catchall(z.unknown());

export const SocialApprovalResponseSchema = z.object({
  ok: z.literal(true),
  // Approve returns approved + publish; reject returns rejected.
  approved: z.literal(true).optional(),
  rejected: z.literal(true).optional(),
  date: z.string(),
  channel: SocialChannelSchema,
  publish: ChannelPublishResultSchema.optional(),
}).catchall(z.unknown());

export const SocialApprovalRecordSchema = z.object({
  approver: z.string(),
  approvedAtMs: z.number(),
}).catchall(z.unknown());

export const SocialDraftStatusSchema = z.enum(["draft", "approved", "posted", "failed", "dry-run-posted"]);

export const SocialApprovalItemSchema = z.object({
  date: z.string(),
  channel: SocialChannelSchema,
  draftId: z.string(),
  requestedAtMs: z.number(),
  text: z.string(),
  status: SocialDraftStatusSchema,
}).catchall(z.unknown());

export const SocialApprovalsResponseSchema = z.object({
  ok: z.literal(true),
  date: z.string(),
  approvals: z.array(SocialApprovalItemSchema),
}).catchall(z.unknown());

export const SocialPostItemSchema = z.object({
  channel: SocialChannelSchema,
  draftId: z.string(),
  date: z.string(),
  status: SocialDraftStatusSchema,
  text: z.string(),
  platformPostId: z.string().nullable(),
  submissionEndpoint: z.string(),
  postUrl: z.string().nullable(),
  createdAtMs: z.number(),
  approval: SocialApprovalRecordSchema.optional(),
}).catchall(z.unknown());

export const SocialPostsResponseSchema = z.object({
  ok: z.literal(true),
  date: z.string(),
  posts: z.array(SocialPostItemSchema),
}).catchall(z.unknown());

export const ChannelTokenHealthSchema = z.object({
  channel: SocialChannelSchema,
  tokenEnvVar: z.string(),
  accountEnvVar: z.string().optional(),
  presence: z.enum(["configured", "unconfigured"]),
  accountPresence: z.enum(["configured", "unconfigured"]).optional(),
  validity: z.enum(["valid", "invalid", "unknown"]),
  validated: z.boolean(),
  validationEndpoint: z.string().nullable(),
  validationEndpointConfirmed: z.boolean(),
  validationDetail: z.enum(["unexpected-status", "transport-error"]).optional(),
  validationStatus: z.number().optional(),
}).catchall(z.unknown());

export const SocialTokenHealthResponseSchema = z.object({
  ok: z.literal(true),
  channels: z.array(ChannelTokenHealthSchema),
}).catchall(z.unknown());

export const SlackUrlVerificationResponseSchema = z.object({
  // url_verification returns { challenge }; any other event is an
  // opaque orchestrator dispatch (covered by the catchall).
  challenge: z.string().optional(),
}).catchall(z.unknown());

export const SlackInteractionResponseSchema = z.object({
  // Social card answers return this shape; any other action_id is an
  // opaque orchestrator dispatch (covered by the catchall).
  response_type: z.string().optional(),
  replace_original: z.boolean().optional(),
  text: z.string().optional(),
  blocks: z.array(z.record(z.string(), z.unknown())).optional(),
}).catchall(z.unknown());

export const NlqPlanSchema = z.object({
  operation: z.string().optional(),
  domain: z.string().optional(),
  tradingData: z.object({ action: z.string().optional() }).catchall(z.unknown()).optional(),
  scheduleData: z.object({ action: z.string().optional() }).catchall(z.unknown()).optional(),
  agenticPaymentsData: z.object({ action: z.string().optional() }).catchall(z.unknown()).optional(),
}).catchall(z.unknown());

export const NlqWebhookResponseSchema = z.object({
  // The orchestrator's NLQ result, passed through; the handler names
  // summary/rows/plan and adds emailDelivery for action requests.
  summary: z.string().optional(),
  rows: z.array(z.unknown()).optional(),
  plan: NlqPlanSchema.optional(),
  emailDelivery: z.string().optional(),
}).catchall(z.unknown());

// ---------------------------------------------------------------------------
// #7388 slice 2 — strict per-field schemas for the marketData (feeds)
// bridged routes. Every schema is derived from the handler it documents
// (see src/api/v2/routes/marketDataRoutes.ts); fields the handler only
// sometimes emits are optional. Responses carry `.catchall(z.unknown())`
// transitionally so undocumented handler fields still render; requests
// are strict `z.object({...})`.
//
// Auth-first rule (slice 1, recorded in #7388): on routes whose handler
// authenticates first and enforces presence with its own statuses and
// messages, the route schema documents field names/types but does NOT
// enforce presence — presence stays with the handler. That is done
// here with `.partial()` at the ROUTE site (the NLQ slice-1 pattern),
// never by weakening the schema itself, and each such route carries a
// comment naming the handler enforcement. Where a handler enforces a
// VALUE with its own 400 message (quote source, research mode, stage
// op), the request field is a plain `z.string()` with the valid values
// in `.describe()` — an enum would pre-empt the handler's message
// with a ZodError body at the same status. Enums are used only in
// RESPONSE schemas, where the handler can only ever emit those values.
// ---------------------------------------------------------------------------

// --- Market-data screen / quotes (handlers: marketDataResearch.ts, trading.ts, marketStream.ts) ---

/** GET /api/market-data/screen query — every param is read as a string. */
export const MarketScreenQuerySchema = z.object({
  sector: z.string().optional(),
  search: z.string().optional(),
  maxRsi: z.string().optional(),
  minRsi: z.string().optional(),
  maxPeRatio: z.string().optional(),
  gainersOnly: z.string().optional(),
  losersOnly: z.string().optional(),
  universe: z.string().optional(),
  async: z.string().optional(),
});

/**
 * POST /api/market/quotes/source body. `source` is a plain string, not
 * an enum: the handler 400s `{ error: "invalid source" }` for anything
 * outside the three valid sources (documented in the describe below),
 * and an enum would pre-empt that message with a ZodError body. The
 * handler authenticates first (401), so an absent body reaches the
 * handler, not a route-layer 400.
 */
export const QuoteSourceBodySchema = z.object({
  source: z.string().describe("Quote provider source: auto | alpaca | yahoo.").optional(),
});

/** GET /api/market/quotes/source response — the handler only ever emits these three values. */
export const QuoteSourceResponseSchema = z.object({
  source: z.enum(["auto", "alpaca", "yahoo"]),
}).catchall(z.unknown());


// --- Market-data research / compare / providers (#7706: handlers
// marketDataResearch.ts; payload interfaces in src/types.ts).
// Request fields optional (auth-first); mode/provider plain strings.

export const MarketDataProvenanceSchema = z.enum(["live", "cached", "static", "generated"]);

export const MarketDataQuoteSchema = z.object({
  symbol: z.string(),
  provider: z.enum(["yfinance", "alpaca", "hybrid"]),
  provenance: MarketDataProvenanceSchema,
  note: z.string().optional(),
  fromCache: z.boolean().optional(),
  cacheAgeMs: z.number().optional(),
  companyName: z.string().optional(),
  name: z.string().optional(),
  price: z.number(),
  lastPrice: z.number().optional(),
  change: z.number(),
  changePercent: z.number(),
  bid: z.number().optional(),
  ask: z.number().optional(),
  bidSize: z.number().optional(),
  askSize: z.number().optional(),
  volume: z.number(),
  open: z.number(),
  high: z.number(),
  low: z.number(),
  dayHigh: z.number().optional(),
  dayLow: z.number().optional(),
  previousClose: z.number(),
  vwap: z.number().optional(),
  trailingPE: z.number().optional(),
  peRatio: z.number().optional(),
  marketCap: z.number().optional(),
  rsi14: z.number().optional(),
  macdSignal: z.string().optional(),
  marketState: z.string().optional(),
  timestamp: z.string(),
  currency: z.string().optional(),
  error: z.string().optional(),
}).catchall(z.unknown());

export const MarketDataBarSchema = z.object({
  provenance: MarketDataProvenanceSchema,
  timestamp: z.string(),
  open: z.number(),
  high: z.number(),
  low: z.number(),
  close: z.number(),
  volume: z.number(),
  vwap: z.number().optional(),
  tradeCount: z.number().optional(),
}).catchall(z.unknown());

export const MarketDataFundamentalsSchema = z.object({
  provenance: MarketDataProvenanceSchema,
  note: z.string().optional(),
  symbol: z.string(),
  companyName: z.string(),
  sector: z.string(),
  industry: z.string(),
  description: z.string(),
  marketCap: z.number(),
  enterpriseValue: z.number().optional(),
  peTrailing: z.number().optional(),
  peForward: z.number().optional(),
  pegRatio: z.number().optional(),
  priceToBook: z.number().optional(),
  beta: z.number().optional(),
  fiftyTwoWeekHigh: z.number(),
  fiftyTwoWeekLow: z.number(),
  targetMeanPrice: z.number().optional(),
  targetHighPrice: z.number().optional(),
  targetLowPrice: z.number().optional(),
  recommendationKey: z.enum(["strong_buy", "buy", "hold", "underperform", "sell"]).optional(),
  recommendationMean: z.number().optional(),
  numberOfAnalystOpinions: z.number().optional(),
  dividendYield: z.number().optional(),
  profitMargins: z.number().optional(),
  operatingMargins: z.number().optional(),
  returnOnEquity: z.number().optional(),
  revenue: z.number().optional(),
  grossProfits: z.number().optional(),
  ebitda: z.number().optional(),
  freeCashflow: z.number().optional(),
  error: z.string().optional(),
}).catchall(z.unknown());

export const MarketDataQuoteQuerySchema = z.object({
  symbol: z.string().describe("Ticker; defaults to NVDA in rest mode, required in mcp mode.").optional(),
  provider: z.string().describe("Quote provider: yfinance | alpaca | hybrid (default hybrid).").optional(),
  mode: z.string().describe("Mode switch: rest | mcp (invalid fails closed to rest).").optional(),
});
export const MarketDataQuoteResponseSchema = MarketDataQuoteSchema;

export const MarketDataFundamentalsQuerySchema = z.object({
  symbol: z.string().describe("Ticker; defaults to NVDA in rest mode, required in mcp mode.").optional(),
  mode: z.string().describe("Mode switch: rest | mcp (invalid fails closed to rest).").optional(),
});
export const MarketDataFundamentalsResponseSchema = MarketDataFundamentalsSchema;

export const MarketDataBarsQuerySchema = z.object({
  symbol: z.string().describe("Ticker; defaults to NVDA in rest mode, required in mcp mode.").optional(),
  timeframe: z.string().describe("Bar timeframe (default 1D).").optional(),
  limit: z.string().describe("Max bars, parsed as a number (default 30).").optional(),
  provider: z.string().describe("Bars provider: yfinance | alpaca | hybrid (default yfinance; ignored in mcp mode).").optional(),
  mode: z.string().describe("Mode switch: rest | mcp (invalid fails closed to rest).").optional(),
});

export const MarketDataBarsResponseSchema = z.object({
  symbol: z.string(),
  provider: z.string().optional(),
  timeframe: z.string().optional(),
  count: z.number().int(),
  bars: z.array(MarketDataBarSchema),
  provenance: MarketDataProvenanceSchema,
  source: z.string().optional(),
  timestamp: z.string().optional(),
  error: z.string().optional(),
}).catchall(z.unknown());

export const MarketDataResearchQuerySchema = z.object({
  symbol: z.string().describe("Ticker; defaults to NVDA in rest mode, required in mcp mode.").optional(),
  mode: z.string().describe("Mode switch: rest | mcp (invalid fails closed to rest).").optional(),
});

export const MarketDataResearchResponseSchema = z.object({
  symbol: z.string(),
  provider: z.enum(["yfinance", "alpaca", "hybrid"]),
  provenance: MarketDataProvenanceSchema,
  quote: MarketDataQuoteSchema,
  fundamentals: MarketDataFundamentalsSchema,
  bars: z.array(MarketDataBarSchema),
  technicalSummary: z.object({
    rsi14: z.number(),
    macd: z.string(),
    trend50vs200SMA: z.string(),
    support: z.number(),
    resistance: z.number(),
    heuristic: z.boolean(),
  }).catchall(z.unknown()),
  aiAnalysis: z.string(),
  analystRating: z.string(),
  agentAttestation: z.object({
    did: z.string(),
    signature: z.string(),
    timestamp: z.string(),
    provenance: MarketDataProvenanceSchema,
  }).catchall(z.unknown()),
  error: z.string().optional(),
}).catchall(z.unknown());

export const MarketDataCompareQuerySchema = z.object({
  symbols: z.string().describe("Comma-separated tickers (default NVDA,AAPL,MSFT; capped at 6).").optional(),
});

export const MarketDataCompareBodySchema = z.object({
  symbols: z.array(z.string()).optional(),
});

export const MarketDataCompareResponseSchema = z.object({
  count: z.number().int(),
  comparison: z.array(z.object({
    symbol: z.string(),
    quote: MarketDataQuoteSchema,
    fundamentals: MarketDataFundamentalsSchema,
  }).catchall(z.unknown())),
  error: z.string().optional(),
}).catchall(z.unknown());

export const MarketDataProvidersResponseSchema = z.object({
  providers: z.array(z.object({
    provider: z.enum(["yfinance", "alpaca", "hybrid"]),
    name: z.string(),
    configured: z.boolean(),
    mode: z.enum(["live_api", "market_data_open_data", "simulated_engine", "not_configured"]),
    capabilities: z.array(z.string()),
  }).catchall(z.unknown())),
  error: z.string().optional(),
}).catchall(z.unknown());

// --- Reports / runs (handlers: reports.ts, runDetails.ts, auditReportRoute.ts) ---

/** GET /api/reports query. */
export const ReportsQuerySchema = z.object({
  q: z.string().optional(),
  source: z.string().optional(),
  limit: z.string().optional(),
});

/** GET /api/reports/list query — the projection is keyed by reportId. */
export const ReportsListProjectionQuerySchema = z.object({
  reportId: z.string().optional(),
});

/**
 * GET /api/reports/list response. NOTE: this is NOT ReportsListResponse
 * — that shape ({ count, reports: ReportListItem[], timestamp }) is
 * what GET /api/reports returns. The /list projection returns only
 * `{ reports: [...] }` with a different item shape (reportId, runId,
 * generationId, title, source, summary, version, updatedAtMs); the
 * route previously declared the wrong shape.
 */
export const ReportsListProjectionItemSchema = z.object({
  reportId: z.string(),
  runId: z.string(),
  generationId: z.string().optional(),
  title: z.string(),
  source: z.string(),
  summary: z.string(),
  version: z.number().optional(),
  updatedAtMs: z.number().optional(),
}).catchall(z.unknown());

export const ReportsListProjectionResponseSchema = z.object({
  reports: z.array(ReportsListProjectionItemSchema),
}).catchall(z.unknown());

/**
 * POST /api/reports/seed-canonical response. The route is a RETIRED
 * 410 Gone tombstone (#6101 step 8): auth/admin gating still runs
 * first (401 unauthenticated), then 410 `{ error, reason:
 * "reports-seed-retired-6101" }`. The handler reads no body, so the
 * route declares no requestBody.
 */
export const SeedCanonicalTombstoneResponseSchema = z.object({
  error: z.string(),
  reason: z.string(),
}).catchall(z.unknown());

/** GET /api/reports/research/browse query. */
export const ResearchBrowseQuerySchema = z.object({
  kind: z.string().optional(),
  gate: z.string().optional(),
  q: z.string().optional(),
});

/** One browse entry (src/services/researchBrowse.ts ResearchBrowseEntry). */
export const ResearchBrowseEntrySchema = z.object({
  kind: z.enum(["watchlist", "rejected"]),
  symbol: z.string(),
  outlook: z.string(),
  structure: z.string(),
  thesis: z.string(),
  reason: z.string(),
  gate: z.string(),
  triggerCondition: z.string(),
  reportId: z.string(),
  reportTitle: z.string(),
  runCreatedAt: z.string(),
}).catchall(z.unknown());

export const ResearchBrowseResponseSchema = z.object({
  count: z.number().int(),
  gates: z.array(z.string()),
  entries: z.array(ResearchBrowseEntrySchema),
}).catchall(z.unknown());

/** GET /api/reports/semantic-search query. */
export const SemanticSearchQuerySchema = z.object({
  q: z.string().optional(),
});

/** One hybrid search hit (src/services/reportSemanticIndex.ts HybridHit). */
export const SemanticSearchHitSchema = z.object({
  reportId: z.string(),
  rank: z.number(),
  via: z.enum(["lexical", "semantic", "both"]),
}).catchall(z.unknown());

export const SemanticSearchResponseSchema = z.object({
  hits: z.array(SemanticSearchHitSchema),
  semantic: z.boolean(),
  timestamp: z.string().optional(),
  error: z.string().optional(),
}).catchall(z.unknown());

/** GET /api/runs query — kind/limit plus the binding filter params. */
export const RunsListQuerySchema = z.object({
  kind: z.string().optional(),
  limit: z.string().optional(),
  broker: z.string().optional(),
  mode: z.string().optional(),
  accountType: z.string().optional(),
  accountId: z.string().optional(),
  bindingScope: z.string().optional(),
});

export const RunsListResponseSchema = z.object({
  count: z.number().int(),
  kind: z.string(),
  runs: z.array(z.record(z.string(), z.unknown())),
  storeErrors: z.unknown().optional(),
  timestamp: z.string(),
}).catchall(z.unknown());

/** GET /api/runs/details query — runId wins over id in the handler. */
export const RunDetailsQuerySchema = z.object({
  runId: z.string().optional(),
  id: z.string().optional(),
});

/** GET /api/runs/details response — the traceability model (src/services/runDetails.ts RunDetail). */
export const RunDetailResponseSchema = z.object({
  detail: z.object({
    catalogVersion: z.string(),
    id: z.string(),
    runId: z.string(),
    kind: z.string(),
    source: z.string(),
    title: z.string(),
    createdAt: z.string(),
    status: z.string().nullable(),
    resultCount: z.number().nullable(),
    store: z.string(),
  }).catchall(z.unknown()),
}).catchall(z.unknown());

// --- Screener presets (handler: screenerPresets.ts) ---
//
// The registered ROUTE_SCHEMAS names PresetsListResponse,
// PresetCreateRequest, PresetCreateResponse and PresetDeleteResponse
// are reused here (the route file previously referenced the
// UNREGISTERED names ScreenerPresetsListResponse,
// ScreenerPresetCreateRequest and ScreenerPresetItemResponse, which
// silently missed — ROUTE_SCHEMAS is Record<string, z.ZodType> — and
// left the spec free-form). No new preset schemas are declared.

// --- Research / OODA (handler: screenerResearch.ts) ---

/**
 * POST /api/research/run body. Both fields optional; `mode` is a plain
 * string, not an enum: the handler 400s a misspelt mode (or an
 * unsupported broker/mode pair) with its own message, and an enum
 * would pre-empt it with a ZodError body.
 */
export const ResearchRunBodySchema = z.object({
  brokerId: z.string().describe("Broker whose venue the run uses; defaults when absent.").optional(),
  mode: z.string().describe("Run mode (live | paper); defaults when absent.").optional(),
});

export const ResearchRunResponseSchema = z.object({
  engineJobId: z.string().optional(),
  runId: z.string().optional(),
  trigger: z.string().optional(),
  stages: z.unknown().optional(),
  storageMode: z.string().optional(),
  cutoverMode: z.string().optional(),
  success: z.boolean().optional(),
  error: z.string().optional(),
}).catchall(z.unknown());

export const ResearchLatestResponseSchema = z.object({
  latest: z.unknown().nullable().optional(),
}).catchall(z.unknown());

export const ResearchHistoryResponseSchema = z.object({
  history: z.array(z.record(z.string(), z.unknown())),
}).catchall(z.unknown());

/** One pipeline stage row as returned by withRequestedStageOutput. */
export const ResearchStageRowSchema = z.object({
  stageId: z.string(),
  status: z.string().optional(),
  output: z.unknown().optional(),
}).catchall(z.unknown());

/** GET /api/research/runs/{runId}/stages query. */
export const ResearchStagesQuerySchema = z.object({
  includeOutput: z.string().optional(),
});

export const ResearchStagesResponseSchema = z.object({
  stages: z.array(ResearchStageRowSchema),
  workflowInstanceId: z.string().nullable().optional(),
  runStartedAt: z.string().nullable().optional(),
}).catchall(z.unknown());

/**
 * POST /api/research/runs/{runId}/stages/{stageId} body. `op` is a
 * plain string, not an enum: the handler defaults an absent op to
 * "status" and validates the value itself. Valid values:
 * status | run | rerun | stop | resume | cancel | replay.
 */
export const ResearchStageControlBodySchema = z.object({
  op: z.string().describe("Stage operation: status | run | rerun | stop | resume | cancel | replay. Defaults to status.").optional(),
});

export const ResearchStageControlResponseSchema = z.object({
  op: z.string().optional(),
  runId: z.string().optional(),
  stageId: z.string().optional(),
  engineJobId: z.string().optional(),
  storageMode: z.string().optional(),
  ephemeralFallback: z.boolean().optional(),
  ephemeralReason: z.string().optional(),
  jobState: z.string().optional(),
  // Verified from ExecuteResearchStageControlResult
  // (src/workflows/researchScreenEngine.ts): the replay's new run id,
  // and the stage's own view (its status is what the panel reports).
  engineRunId: z.string().nullable().optional(),
  stage: z.object({
    status: z.string().optional(),
  }).catchall(z.unknown()).nullable().optional(),
}).catchall(z.unknown());

/**
 * The canonical research config (src/services/researchConfig.ts
 * ResearchConfig). Required fields here match the interface; the
 * POST /api/research/settings route uses `.partial()` (auth-first
 * rule — the handler 400s an unknown universe with its own message).
 * The structured sub-objects (stageModes, rules, stageTimeouts,
 * stageRetryBuckets) are loose objects: their inner vocabularies are
 * config detail, not route contract.
 */
export const ResearchConfigSchema = z.object({
  marketCapMin: z.number(),
  priceCap: z.number().nullable(),
  universe: z.string(),
  etfsIncluded: z.boolean(),
  maxIdeas: z.number().int(),
  quoteFreshnessSeconds: z.number().int(),
  maxQuoteAgeSeconds: z.number().int(),
  maxSpreadPct: z.number(),
  minOptionVolume: z.number(),
  minOpenInterest: z.number(),
  minDte: z.number().int(),
  nearExpiryMinDte: z.number().int(),
  nearExpiryMaxDte: z.number().int(),
  leapsExpiryMinDte: z.number().int(),
  maxExpiriesPerBand: z.number().int(),
  calibratedNearMaxDte: z.number().int(),
  calibratedLeapsMaxDte: z.number().int(),
  assignmentRiskDte: z.number().int(),
  ownershipStrategiesAllowed: z.boolean(),
  pmccEnabled: z.boolean(),
  autoEmail: z.boolean(),
  emailTo: z.string(),
  riskFreeRate: z.number(),
  dividendYield: z.number(),
  feePerContract: z.number(),
  slippagePerContract: z.number(),
  maxCandidates: z.number().int(),
  maxChainsPerRun: z.number().int(),
  oodaMaxIterations: z.number().int(),
  rulesVersion: z.string(),
  stageModes: z.looseObject({}),
  rules: z.looseObject({}),
  stageTimeouts: z.looseObject({}),
  stageRetryBuckets: z.looseObject({}),
  settlementWaitMs: z.number().nullable(),
}).catchall(z.unknown());

export const ResearchSettingsResponseSchema = z.object({
  config: ResearchConfigSchema.optional(),
  universes: z.unknown().optional(),
  execution: z.unknown().optional(),
  error: z.string().optional(),
}).catchall(z.unknown());

/**
 * POST /api/research/evaluate body. `runId` is required by the
 * handler (400 "runId is required"); the route uses `.partial()`
 * (auth-first rule — the handler authenticates first).
 */
export const ResearchEvaluateBodySchema = z.object({
  runId: z.string(),
});

export const ResearchEvaluateResponseSchema = z.object({
  evaluation: z.unknown().optional(),
}).catchall(z.unknown());

export const ResearchTrackRecordResponseSchema = z.object({
  trackRecord: z.object({
    ideas: z.array(z.record(z.string(), z.unknown())).optional(),
  }).catchall(z.unknown()).optional(),
  error: z.string().optional(),
}).catchall(z.unknown());

export const ResearchCalibrationResponseSchema = z.object({
  calibration: z.unknown().optional(),
  error: z.string().optional(),
}).catchall(z.unknown());

/** GET /api/reports/report.pdf|xlsx|csv query — the download key. */
export const ReportDownloadQuerySchema = z.object({
  key: z.string().optional(),
});

/** Path parameters for the slice-2 {param} routes (slice-1 idiom: named schemas). */
export const ReportIdParamsSchema = z.object({
  id: z.string(),
});

export const PresetIdParamsSchema = z.object({
  id: z.string(),
});

export const ResearchRunStagesParamsSchema = z.object({
  runId: z.string(),
});

export const ResearchStageControlParamsSchema = z.object({
  runId: z.string(),
  stageId: z.string(),
});

// --- Retrieval (handler: platform.ts, populateMarketGraphRoute.ts) ---

/**
 * POST /api/retrieval/populate-market-graph response. The handler
 * reads no body, so the route declares no requestBody; the call is
 * platform-admin gated (401 unauthenticated, 403 non-admin) before
 * any population runs.
 */
export const PopulateMarketGraphResponseSchema = z.object({
  ok: z.boolean(),
  nodes: z.number().int(),
  edges: z.number().int(),
  symbols: z.number().int(),
}).catchall(z.unknown());

// ---------------------------------------------------------------------------
// #7388 slice 3 — strict per-field schemas for the privacyUser +
// commercial bridged routes. Every schema is derived from the handler
// it documents (see the route files); fields the handler only
// sometimes emits are optional. Responses carry
// `.catchall(z.unknown())` transitionally so undocumented handler
// fields still render; requests are strict `z.object({...})`.
// ---------------------------------------------------------------------------

// --- Privacy, user & personal (handlers: src/privacy/privacyRoutes.ts,
// src/privacy/privacyDsar.ts, src/supra/suprasec/doors/authHandlers.ts,
// src/server/routes/handlers/memoryReset.ts, src/server/routes/messaging.ts) ---

/** Stored privacy preferences (PrivacyPreferences, privacyDsar.ts). */
export const PrivacyPreferencesSchema = z.object({
  saleSharingOptOut: z.boolean(),
  admtOptOut: z.boolean(),
});

/**
 * POST /api/privacy/preferences body. Both fields optional: the
 * handler accepts only boolean fields and keeps the stored value
 * for anything absent or non-boolean — it enforces nothing, so no
 * `.partial()` is needed at the route site.
 */
export const PrivacyPreferencesBodySchema = z.object({
  saleSharingOptOut: z.boolean().optional(),
  admtOptOut: z.boolean().optional(),
});

/** The ADMT pre-use notice (AdmtNotice, privacyDsar.ts). */
export const AdmtNoticeSchema = z.object({
  version: z.string(),
  logic: z.string(),
  consequentialUses: z.array(z.string()),
  optOutRight: z.string(),
  optOutRoute: z.string(),
  effectiveRoute: z.enum(["admt", "static"]),
}).catchall(z.unknown());

/** GET /api/privacy/status response. */
export const PrivacyStatusResponseSchema = z.object({
  subject: z.string(),
  gpcOptOut: z.boolean(),
  preferences: PrivacyPreferencesSchema,
  admtNotice: AdmtNoticeSchema,
}).catchall(z.unknown());

/** GET/POST /api/privacy/preferences response. */
export const PrivacyPreferencesResponseSchema = z.object({
  subject: z.string(),
  preferences: PrivacyPreferencesSchema,
}).catchall(z.unknown());

/** One source's coverage in the export payload (ExportSourceCoverage). */
export const ExportSourceCoverageSchema = z.object({
  source: z.string(),
  status: z.enum(["included", "not_wired"]),
  note: z.string(),
}).catchall(z.unknown());

/**
 * GET /api/privacy/export response (ExportPayload, privacyDsar.ts).
 * The handler serves GET only — the route file's old POST
 * declaration was dead (the handler 405s any non-GET method).
 */
export const PrivacyExportResponseSchema = z.object({
  subject: z.string(),
  generatedAt: z.number(),
  session: z.unknown(),
  messages: z.array(z.unknown()),
  researchRuns: z.array(z.unknown()),
  screenerRuns: z.array(z.unknown()),
  preferences: PrivacyPreferencesSchema,
  coverage: z.array(ExportSourceCoverageSchema).optional(),
}).catchall(z.unknown());

/** One leg of the erasure cascade report (ErasureLegResult). */
export const ErasureLegResultSchema = z.object({
  name: z.string(),
  status: z.enum(["erased", "failed", "deferred"]),
  deleted: z.number(),
  residual: z.number(),
  deferredReason: z.string().optional(),
  error: z.string().optional(),
}).catchall(z.unknown());

/** POST /api/privacy/erasure response (ErasureReport). */
export const PrivacyErasureResponseSchema = z.object({
  subject: z.string(),
  legs: z.array(ErasureLegResultSchema),
  complete: z.boolean(),
  residualTotal: z.number(),
  deferred: z.array(z.string()),
  failed: z.array(z.string()),
}).catchall(z.unknown());

/**
 * POST /api/user/email-destination body. `email` is required by the
 * handler (400 on invalid/missing with its own message); the route
 * uses `.partial()` (auth-first rule — the handler enforces
 * presence, the schema documents the field).
 */
export const EmailDestinationBodySchema = z.object({
  email: z.string(),
});

/** GET/POST /api/user/email-destination response. */
export const EmailDestinationResponseSchema = z.object({
  email: z.string().nullable(),
  fallbackConfigured: z.boolean(),
}).catchall(z.unknown());

/** GET /api/features response — the evaluated flag map (featureFlags.ts). */
export const FeaturesResponseSchema = z.object({
  features: z.record(z.string(), z.boolean()),
}).catchall(z.unknown());

/**
 * POST /api/qa/investigate body. `operation`, `errorClass` and
 * `detail` are required by the handler (400 with its own message);
 * the route uses `.partial()` (auth-first rule).
 */
export const QaInvestigateBodySchema = z.object({
  operation: z.string(),
  errorClass: z.string(),
  detail: z.string(),
  runLink: z.string().optional(),
});

/** POST /api/qa/investigate response. */
export const QaInvestigateResponseSchema = z.object({
  ok: z.boolean(),
  investigation: z.unknown(),
}).catchall(z.unknown());

/**
 * POST /api/memory/search body. `query` is required by the handler
 * (400 "query is required"); the route uses `.partial()`
 * (auth-first rule). `topK` defaults to 10 server-side.
 */
export const MemorySearchBodySchema = z.object({
  query: z.string(),
  topK: z.number().optional(),
  operationFilter: z.string().optional(),
});

/** POST /api/memory/search response. */
export const MemorySearchResponseSchema = z.object({
  ok: z.boolean(),
  chunks: z.array(z.unknown()),
  graph: z.array(z.unknown()),
  graphDegraded: z.boolean(),
}).catchall(z.unknown());

/** One stored semantic-memory entry (memoryReset.ts MemoryRecord). */
export const MemoryRecordSchema = z.object({
  key: z.string(),
  value: z.string(),
  updatedAt: z.string(),
}).catchall(z.unknown());

/**
 * GET /api/memory query. `mode` is a plain string, not an enum: the
 * handler fails an invalid value closed to "capped" with its own
 * audit. Valid values: capped | uncapped.
 */
export const MemoryListQuerySchema = z.object({
  mode: z.string().describe("Memory read mode: capped | uncapped. Invalid values fail closed to capped.").optional(),
});

/** GET /api/memory response. */
export const MemoryListResponseSchema = z.object({
  count: z.number(),
  memories: z.array(MemoryRecordSchema),
}).catchall(z.unknown());

// --- Commercial extra routes (handlers/adsRevenueReferrals.ts,
// handlers/payments.ts, handlers/productCatalogRoute.ts,
// handlers/paymentAssuranceLive.ts) ---

/** One marketplace category (CategoryRecord, src/types.ts). */
export const CategoryRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  description: z.string(),
  icon: z.string(),
  isActive: z.boolean(),
  sortOrder: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
}).catchall(z.unknown());

/** GET /api/categories response. */
export const CategoriesListResponseSchema = z.object({
  count: z.number(),
  categories: z.array(CategoryRecordSchema),
}).catchall(z.unknown());

/**
 * POST /api/categories body. `name` is required by the handler
 * (400 "Category name is required"); the route uses `.partial()`
 * (auth-first rule). `id` selects update-over-create.
 */
export const CategoryBodySchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  slug: z.string().optional(),
  description: z.string().optional(),
  icon: z.string().optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().optional(),
});

/** POST /api/categories response. */
export const CategorySaveResponseSchema = z.object({
  success: z.boolean(),
  category: CategoryRecordSchema,
}).catchall(z.unknown());

/** One revenue cut by screener family (RevenueFamilyCut). */
export const RevenueFamilyCutSchema = z.object({
  family: z.string(),
  revenue: z.number(),
  runs: z.number(),
}).catchall(z.unknown());

/** One revenue cut by run coverage (RevenueCoverageCut). */
export const RevenueCoverageCutSchema = z.object({
  coverage: z.enum(["paid", "subscription_included", "credits", "unknown"]),
  runs: z.number(),
  revenue: z.number(),
  listValue: z.number(),
}).catchall(z.unknown());

/** GET /api/revenue response (RevenueSummary, src/types.ts). */
export const RevenueSummaryResponseSchema = z.object({
  grossRevenue: z.number(),
  adNetworkRevenue: z.number(),
  marketplaceRevenue: z.number(),
  paymentPlatformFees: z.number(),
  referralPayouts: z.number(),
  netRevenue: z.number(),
  totalImpressions: z.number(),
  totalAdClicks: z.number(),
  averageRPM: z.number(),
  subscriptionRevenue: z.number(),
  subscriptionCount: z.number(),
  payPerRunRevenue: z.number(),
  payPerRunByFamily: z.array(RevenueFamilyCutSchema),
  runRevenueByCoverage: z.array(RevenueCoverageCutSchema),
  costPerRun: z.number().nullable(),
}).catchall(z.unknown());

/** One referral link (ReferralRecord, src/types.ts). */
export const ReferralRecordSchema = z.object({
  id: z.string(),
  userLogin: z.string(),
  title: z.string(),
  url: z.string(),
  category: z.string(),
  rewardText: z.string(),
  clicks: z.number(),
  signups: z.number(),
  createdAt: z.string(),
}).catchall(z.unknown());

/** GET /api/referrals response. */
export const ReferralsListResponseSchema = z.object({
  count: z.number(),
  referrals: z.array(ReferralRecordSchema),
}).catchall(z.unknown());

/**
 * POST /api/referrals body. `title` and `url` are required by the
 * handler (400 "Title and Target URL are required"); the route uses
 * `.partial()` (auth-first rule).
 */
export const ReferralBodySchema = z.object({
  title: z.string(),
  url: z.string(),
  category: z.string().optional(),
  rewardText: z.string().optional(),
});

/** POST /api/referrals response. */
export const ReferralCreateResponseSchema = z.object({
  success: z.boolean(),
  referral: ReferralRecordSchema,
}).catchall(z.unknown());

/** One sponsored ad (AdRecord, src/types.ts). */
export const AdRecordSchema = z.object({
  id: z.string(),
  title: z.string(),
  tagline: z.string(),
  sponsor: z.string(),
  badge: z.string(),
  url: z.string(),
  ctaText: z.string(),
  accentColor: z.string(),
  impressions: z.number(),
  clicks: z.number(),
  createdAt: z.string(),
}).catchall(z.unknown());

/** GET /api/ads response. */
export const AdsListResponseSchema = z.object({
  count: z.number(),
  ads: z.array(AdRecordSchema),
}).catchall(z.unknown());

/**
 * POST /api/ads body. `title` and `url` are required by the handler
 * (400 "Title and Target URL are required"); the route uses
 * `.partial()` (auth-first rule). The other fields carry the
 * handler's defaults (sponsor "Community Partner", badge
 * "PROMOTED", ctaText "Claim Deal →", accentColor "#38bdf8").
 */
export const AdBodySchema = z.object({
  title: z.string(),
  url: z.string(),
  tagline: z.string().optional(),
  sponsor: z.string().optional(),
  badge: z.string().optional(),
  ctaText: z.string().optional(),
  accentColor: z.string().optional(),
});

/** POST /api/ads response. */
export const AdSaveResponseSchema = z.object({
  success: z.boolean(),
  ad: AdRecordSchema,
}).catchall(z.unknown());

/** One external ad-network placement (ExternalAdRecord, src/types.ts). */
export const ExternalAdRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  network: z.enum(["direct", "ethicalads", "carbon", "adsense", "google", "amazon"]),
  placement: z.enum(["header_leaderboard", "in_stream", "footer_deck", "sidebar"]),
  title: z.string(),
  tagline: z.string(),
  ctaText: z.string(),
  targetUrl: z.string(),
  bannerImageUrl: z.string().optional(),
  cpmRate: z.number(),
  cpcRate: z.number(),
  impressions: z.number(),
  clicks: z.number(),
  earnings: z.number(),
  isActive: z.boolean(),
  createdAt: z.string(),
}).catchall(z.unknown());

/** GET /api/external-ads response. */
export const ExternalAdsListResponseSchema = z.object({
  count: z.number(),
  ads: z.array(ExternalAdRecordSchema),
}).catchall(z.unknown());

/**
 * POST /api/external-ads body. `title` and `targetUrl` are required
 * by the handler (400 "Title and targetUrl are required"); the route
 * uses `.partial()` (auth-first rule). `id` selects update-over-create.
 */
export const ExternalAdBodySchema = z.object({
  id: z.string().optional(),
  title: z.string(),
  targetUrl: z.string(),
  name: z.string().optional(),
  network: z.enum(["direct", "ethicalads", "carbon", "adsense", "google", "amazon"]).optional(),
  placement: z.enum(["header_leaderboard", "in_stream", "footer_deck", "sidebar"]).optional(),
  tagline: z.string().optional(),
  ctaText: z.string().optional(),
  bannerImageUrl: z.string().optional(),
  cpmRate: z.number().optional(),
  cpcRate: z.number().optional(),
  isActive: z.boolean().optional(),
});

/** POST /api/external-ads response. */
export const ExternalAdSaveResponseSchema = z.object({
  success: z.boolean(),
  ad: ExternalAdRecordSchema,
}).catchall(z.unknown());

/**
 * POST /api/payments/webhook + /payments/webhook query. The webhook
 * body is raw and signature-verified (handlers/payments.ts reads
 * `request.text()`), so the route declares no requestBody — the
 * query is the only structured input. `provider` is a plain string,
 * not an enum: the handler 401s an unsupported provider with its
 * own message.
 */
export const PaymentWebhookQuerySchema = z.object({
  provider: z.string().describe("Webhook provider: stripe | paypal | lemonsqueezy. Defaults to stripe.").optional(),
});

/**
 * POST /api/payments/webhook + /payments/webhook response — the
 * settlement receipt. A verified webhook with no draft id answers
 * `{received: true}`; a settled draft adds `settled` + `draftId`;
 * a native screener draft adds `native` + `recorded`; an
 * unmatched settlement answers `received: false` + `unmatched`.
 */
export const PaymentWebhookResponseSchema = z.object({
  received: z.boolean(),
  settled: z.boolean().optional(),
  unmatched: z.boolean().optional(),
  draftId: z.string().optional(),
  native: z.boolean().optional(),
  recorded: z.boolean().optional(),
  duplicate: z.boolean().optional(),
  reason: z.string().optional(),
  error: z.string().optional(),
}).catchall(z.unknown());

/**
 * GET /api/payments/webhook response. No GET branch serves the
 * webhook anywhere (handlers/payments.ts is POST-only); the chain
 * answers 404 `{error: "Not found"}`. Kept declared with the
 * honest error shape — deleting the declaration is a later
 * slice's decision, as with the slice-2 dead GET /api/research.
 */
export const PaymentWebhookStatusResponseSchema = z.object({
  error: z.string(),
}).catchall(z.unknown());

/** One purchase path on a catalog display row (PurchasePath). */
export const CatalogPurchasePathSchema = z.object({
  label: z.string(),
  route: z.string(),
  note: z.string(),
}).catchall(z.unknown());

/**
 * One catalog display row (CatalogDisplayEntry, productMarketing.ts).
 * `family`, `tier` and `availability` are plain strings: their
 * server unions (PriceFamily, ProductTier, ProductAvailability)
 * are display vocabularies, not route contract.
 */
export const CatalogDisplayEntrySchema = z.object({
  id: z.string(),
  family: z.string().nullable(),
  tier: z.string(),
  canonicalName: z.string(),
  servingAgent: z.string().nullable(),
  priceUSD: z.number().nullable(),
  priceSource: z.string().nullable(),
  priceLabel: z.string().nullable(),
  periodDays: z.number().nullable(),
  availability: z.string(),
  listed: z.boolean(),
  unlistedReasons: z.array(z.string()),
  parityVerdict: z.string().nullable(),
  parityNotes: z.array(z.string()),
  purchasePath: CatalogPurchasePathSchema.nullable(),
  purchasePathReason: z.string().nullable(),
  realVsSimulated: z.string().nullable(),
}).catchall(z.unknown());

/** GET /api/products/catalog response. */
export const ProductCatalogResponseSchema = z.object({
  products: z.array(CatalogDisplayEntrySchema),
}).catchall(z.unknown());

/**
 * GET /api/assurance/payment-workflow/status query. All optional:
 * the handler 403s a non-live-test `workflowId` with its own
 * message (auth-first rule — presence stays with the handler).
 */
export const PaymentWorkflowStatusQuerySchema = z.object({
  workflowId: z.string().optional(),
  sessionId: z.string().optional(),
  checkoutId: z.string().optional(),
});

/** GET /api/assurance/payment-workflow/status response. */
export const PaymentWorkflowStatusResponseSchema = z.object({
  workflowId: z.string(),
  instanceStatus: z.unknown(),
  checkout: z.unknown(),
}).catchall(z.unknown());

// --- Commercial + platform path parameters (slice-3 {param} routes) ---

/** POST /api/payments/agentic/commercial/subscriptions/{subscriptionId}/move */
export const SubscriptionMoveParamsSchema = z.object({
  subscriptionId: z.string(),
});

/** POST /api/payments/agentic/commercial/accounts/{userId}/segment */
export const AccountSegmentParamsSchema = z.object({
  userId: z.string(),
});

/** Product-scoped commercial routes ({productId} only). */
export const ProductIdParamsSchema = z.object({
  productId: z.string(),
});

/** Product-version routes ({productId} + {versionId}). */
export const ProductVersionParamsSchema = z.object({
  productId: z.string(),
  versionId: z.string(),
});

/** Product bulk-move detail ({productId} + {bulkMoveId}). */
export const ProductBulkMoveDetailParamsSchema = z.object({
  productId: z.string(),
  bulkMoveId: z.string(),
});

/** Platform tenant + channel routes ({tenantId} only). */
export const TenantIdParamsSchema = z.object({
  tenantId: z.string(),
});
// #7388 slice 4 — strict per-field schemas for the agentsChat bridged
// routes. Every schema is derived from the handler it documents (see
// src/api/v2/routes/agentsChatRoutes.ts); fields the handler only
// sometimes emits are optional. Responses carry `.catchall(z.unknown())`
// transitionally so undocumented handler fields still render; requests
// are strict `z.object({...})`.
//
// Auth-first rule (slice 1, recorded in #7388): on routes whose handler
// authenticates first and enforces presence with its own statuses and
// messages, the route schema documents field names/types but does NOT
// enforce presence — presence stays with the handler. That is done
// here with `.partial()` at the ROUTE site (the NLQ slice-1 pattern),
// never by weakening the schema itself, and each such route carries a
// comment naming the handler enforcement. Where a handler enforces a
// VALUE with its own 400 message (killswitch state), the request field
// is a plain `z.string()` with the valid values in `.describe()` — an
// enum would pre-empt the handler's message with a ZodError body at
// the same status. Enums are used only in RESPONSE schemas, where the
// handler can only ever emit those values.
//
// Dead declarations kept (slice-2 precedent — deletion is a later
// slice's decision, not this slice's): POST /a2a/rpc (no agent named
// "rpc" exists in the dispatch map, so the edge answers 404
// "Unknown agent: rpc"; the name appears nowhere else in src/) and
// GET /api/mcp/servers + GET /api/mcp/tools (no handler branch serves
// either path anywhere in src/; the chat/NLQ handler returns null for
// them). Both stay declared with PassthroughResponseSchema and no
// requestBody, and are named in the strict pin's passthrough set.
// ---------------------------------------------------------------------------

// --- A2A discovery (handler: src/a2a/index.ts handleA2A, agent-cards.ts) ---

/** One discovery card, field-for-field the AgentCard interface. */
export const AgentCardSchema = z.object({
  name: z.string(),
  description: z.string(),
  version: z.string(),
  endpoint: z.string(),
  cardPath: z.string(),
  capabilities: z.array(z.string()),
  operations: z.array(z.string()),
});

/** GET /.well-known/agent.json response — the card list, nothing else. */
export const AgentCardsResponseSchema = z.object({
  agents: z.array(AgentCardSchema),
}).catchall(z.unknown());

// --- Conversational turn (handler: src/server/routes/handlers/mcpChatNlq.ts) ---

/**
 * POST /api/chat body. The handler reads the last user message out of
 * `messages` and 400s when none carries text; the route site applies
 * `.partial()` so presence stays with the handler.
 */
export const ChatBodySchema = z.object({
  messages: z.array(z.object({
    role: z.string(),
    content: z.string(),
  })),
});

/** POST /api/chat response — the completed turn as JSON (streaming stays on the socket). */
export const ChatResponseSchema = z.object({
  reply: z.string(),
  route: z.object({
    agent: z.string(),
    confidence: z.number(),
    reason: z.string(),
    needsConfirmation: z.boolean(),
  }).optional(),
  model: z.string().optional(),
  streaming: z.boolean().optional(),
  fallback: z.boolean().optional(),
}).catchall(z.unknown());

// --- Natural-language query (handler: src/server/routes/handlers/mcpChatNlq.ts, src/agents/nlq/) ---

/**
 * POST /api/nlq body. The handler 400s a missing/blank query and 401s
 * a missing login with its own messages; the route site applies
 * `.partial()` so presence stays with the handler. `mode` is the
 * run-body mode value the handler resolves (invalid fails closed to
 * "rest"); it is documented as unknown because the handler accepts
 * any JSON value there and resolves it itself.
 */
export const NlqBodySchema = z.object({
  query: z.string(),
  context: z.string().optional(),
  validateWithLLM: z.boolean().optional(),
  mode: z.unknown().optional(),
});

/**
 * POST /api/nlq response — the NLQQueryResult the executor returns
 * (src/agents/nlq/types.ts). The plan reuses the slice-1
 * NlqPlanSchema; the opaque executor details (validation, ledger,
 * discovery, rejections) are recorded as records, never invented.
 */
export const NlqResponseSchema = z.object({
  plan: NlqPlanSchema,
  count: z.number(),
  domain: z.string(),
  targetTable: z.string().optional(),
  summary: z.string().optional(),
  rows: z.array(z.record(z.string(), z.unknown())),
  executedAt: z.string(),
  status: z.string().optional(),
  reconciled: z.boolean().optional(),
  planSource: z.enum(["llm", "fastpath", "fallback", "llm_validated"]).optional(),
  llmValidation: z.record(z.string(), z.unknown()).optional(),
  discrepancy: z.record(z.string(), z.unknown()).optional(),
  provenance: z.record(z.string(), z.unknown()).optional(),
  scanRunId: z.string().optional(),
  discoveryRunId: z.string().optional(),
  persisted: z.boolean().optional(),
  profileRef: z.object({
    id: z.string().optional(),
    name: z.string().optional(),
    version: z.number().optional(),
  }).catchall(z.unknown()).nullable().optional(),
  scanLedger: z.record(z.string(), z.unknown()).optional(),
  discovery: z.record(z.string(), z.unknown()).optional(),
  validationError: z.string().optional(),
  quoteQuality: z.object({
    maxAgeSeconds: z.number().optional(),
    referenceAgeSeconds: z.number().optional(),
    staleContractsReturned: z.number(),
    unknownFreshnessContracts: z.number(),
    freshestStaleQuoteAgeSeconds: z.number().optional(),
  }).optional(),
  rejections: z.array(z.record(z.string(), z.unknown())).optional(),
  fetchErrors: z.array(z.object({
    symbol: z.string(),
    reason: z.string(),
  })).optional(),
  warnings: z.array(z.string()).optional(),
  displayMarkdown: z.string().optional(),
  movers: z.record(z.string(), z.unknown()).optional(),
}).catchall(z.unknown());

// --- Search hub (handler: src/server/routes/handlers/searchHub.ts) ---

/**
 * POST /api/search/agent body. The handler 400s a missing/blank query
 * and 401s a missing login with its own messages; the route site
 * applies `.partial()` so presence stays with the handler.
 */
export const SearchAgentBodySchema = z.object({
  query: z.string(),
  limit: z.number().optional(),
});

/** One index result, field-for-field the AISearchResultItem interface. */
export const AiSearchResultItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string().optional(),
  snippet: z.string(),
  score: z.number().optional(),
  category: z.enum(["sec_filing", "broker_rules", "options_disclosure", "market_education"]).optional(),
  bucketKey: z.string().optional(),
  servedFileLink: z.string().optional(),
  indexingState: z.enum(["indexed", "indexing", "unknown"]).optional(),
});

/** POST /api/search/agent response — the service-native AISearchQueryResponse. */
export const AiSearchQueryResponseSchema = z.object({
  query: z.string(),
  results: z.array(AiSearchResultItemSchema),
  totalMatches: z.number(),
  provider: z.enum(["cloudflare_ai_search", "vectorize"]),
  timestamp: z.string(),
  degraded: z.enum(["endpoint_not_configured", "upstream_unreachable", "upstream_http_error", "upstream_invalid_response", "invalid_query"]).optional(),
}).catchall(z.unknown());

/**
 * POST /api/search/knowledge body. The handler 400s a missing/blank
 * query and 401s a missing login with its own messages; the route site
 * applies `.partial()` so presence stays with the handler.
 */
export const KnowledgeSearchBodySchema = z.object({
  query: z.string(),
  category: z.string().optional(),
  maxResults: z.number().optional(),
});

/** One catalog result, field-for-field the KnowledgeSearchResult interface. */
export const KnowledgeSearchResultSchema = z.object({
  id: z.string(),
  title: z.string(),
  type: z.enum(["workflow", "faq", "decisioning", "capability"]),
  category: z.string(),
  summary: z.string(),
  details: z.string(),
  howToUse: z.array(z.string()),
  targetTab: z.string(),
  apiEndpoint: z.string().optional(),
  samplePrompt: z.string().optional(),
  relevanceScore: z.number(),
});

/** POST /api/search/knowledge response — the catalog-native searchPlatformKnowledge shape. */
export const KnowledgeSearchResponseSchema = z.object({
  query: z.string(),
  count: z.number(),
  results: z.array(KnowledgeSearchResultSchema),
  formattedAnswer: z.string(),
}).catchall(z.unknown());

/**
 * POST /api/search/ai-agent body. The handler 400s a missing/blank
 * query and 401s a missing login with its own messages; the route site
 * applies `.partial()` so presence stays with the handler.
 */
export const AiSearchAgentBodySchema = z.object({
  query: z.string(),
  limit: z.number().optional(),
});

/** One agent result, field-for-field the AiSearchAgentResultItem interface. */
export const AiSearchAgentResultItemSchema = z.object({
  title: z.string().optional(),
  snippet: z.string().optional(),
  source: z.string().optional(),
  score: z.number().optional(),
  category: z.enum(["sec_filing", "broker_rules", "options_disclosure", "market_education"]).optional(),
  bucketKey: z.string().optional(),
  servedFileLink: z.string().optional(),
  indexingState: z.enum(["indexed", "indexing", "unknown"]).optional(),
});

/** POST /api/search/ai-agent response — the SearchHubAiAgentResponse shape. */
export const AiSearchAgentResponseSchema = z.object({
  ok: z.boolean(),
  path: z.enum(["namespace", "mcp"]).optional(),
  degraded: z.string().optional(),
  results: z.array(AiSearchAgentResultItemSchema),
  code: z.enum(["invalid_input", "not_configured", "all_paths_failed"]).optional(),
  errorToken: z.string().optional(),
  error: z.string().optional(),
  correlationId: z.string(),
}).catchall(z.unknown());

// --- Enrichment (handler: src/server/routes/handlers/enrichment.ts) ---

/**
 * The enrichment provider id. Declared once here and reused by every
 * enrichment schema below, so the provider vocabulary appears on
 * exactly one line per enum in this file (neutrality census: the
 * domainSchemas.ts provider rows move 2 -> 4 in this slice).
 */
export const EnrichmentProviderSchema = z.enum(["yahoo", "alpaca"]);

/** The enrichment selection mode — same single-line vocabulary rule as above. */
export const EnrichmentModeSchema = z.enum(["yahoo", "alpaca-fallback"]);

/** The killswitch state the store records. */
export const EnrichmentKillswitchStateSchema = z.enum(["halted", "clear"]);

/** One run's dashboard list shape — coverage + accounting only, no per-symbol detail. */
export const EnrichmentRunSummarySchema = z.object({
  id: z.string(),
  jobId: z.string(),
  stage: z.enum(["feed", "gather"]),
  provider: EnrichmentProviderSchema,
  mode: EnrichmentModeSchema,
  symbolsRequested: z.number(),
  symbolsServed: z.number(),
  barsFetched: z.number(),
  fallbacks: z.number(),
  partial: z.boolean(),
  stopped: z.boolean(),
  createdAt: z.string(),
});

/** One per-symbol outcome inside a stored run record. */
export const EnrichmentSymbolResultSchema = z.object({
  symbol: z.string(),
  served: z.boolean(),
  complete: z.boolean(),
  quote: z.boolean(),
  fundamentals: z.boolean(),
  fundamentalsProvider: EnrichmentProviderSchema.nullable(),
  dailyBars: z.number(),
  minuteBars: z.number(),
  provider: EnrichmentProviderSchema.nullable(),
  fallbackUsed: z.boolean(),
  error: z.string().optional(),
});

/** One stored run record, field-for-field the EnrichmentRunRecord interface. */
export const EnrichmentRunRecordSchema = z.object({
  id: z.string(),
  jobId: z.string(),
  stage: z.enum(["feed", "gather"]),
  provider: EnrichmentProviderSchema,
  mode: EnrichmentModeSchema,
  minuteTimeframe: z.string(),
  symbolsRequested: z.number(),
  symbolsServed: z.number(),
  barsFetched: z.number(),
  dailyBars: z.number(),
  minuteBars: z.number(),
  fallbacks: z.number(),
  errors: z.array(z.string()),
  partial: z.boolean(),
  stopped: z.boolean(),
  stopReason: z.string().optional(),
  breakerState: z.array(z.object({
    providerId: z.string(),
    state: z.string(),
  })),
  killswitchState: EnrichmentKillswitchStateSchema,
  createdAt: z.string(),
  results: z.array(EnrichmentSymbolResultSchema),
}).catchall(z.unknown());

/** Quality telemetry over run records, field-for-field the EnrichmentQualitySummary interface. */
export const EnrichmentQualitySummarySchema = z.object({
  runs: z.number(),
  symbolsRequested: z.number(),
  symbolsServed: z.number(),
  barsFetched: z.number(),
  fallbacks: z.number(),
  partialRuns: z.number(),
  stoppedRuns: z.number(),
  coveragePct: z.number(),
  byProvider: z.record(z.string(), z.object({
    runs: z.number(),
    successes: z.number(),
    failures: z.number(),
    barsFetched: z.number(),
    coveragePct: z.number(),
  })),
}).catchall(z.unknown());

/** GET /api/enrichment/status response — the dashboard surface. */
export const EnrichmentStatusResponseSchema = z.object({
  ok: z.boolean(),
  provider: EnrichmentProviderSchema,
  mode: EnrichmentModeSchema,
  selectionReason: z.string(),
  flag: z.record(z.string(), z.boolean()),
  alpacaConfigured: z.boolean(),
  killswitch: EnrichmentKillswitchStateSchema,
  globalHalt: z.boolean(),
  stopped: z.boolean(),
  breakerState: z.array(z.object({
    providerId: z.string(),
    state: z.string(),
  })),
  quality: EnrichmentQualitySummarySchema,
  recentRuns: z.array(EnrichmentRunSummarySchema),
}).catchall(z.unknown());

/** GET /api/enrichment/runs query — every param is read as a string. */
export const EnrichmentRunsQuerySchema = z.object({
  limit: z.string().optional(),
});

/** GET /api/enrichment/runs response. */
export const EnrichmentRunsResponseSchema = z.object({
  ok: z.boolean(),
  runs: z.array(EnrichmentRunSummarySchema),
}).catchall(z.unknown());

/** GET /api/enrichment/runs/{id} path parameters. */
export const EnrichmentRunIdParamsSchema = z.object({
  id: z.string(),
});

/** GET /api/enrichment/runs/{id} response — the stored run record. */
export const EnrichmentRunDetailResponseSchema = z.object({
  ok: z.boolean(),
  run: EnrichmentRunRecordSchema,
}).catchall(z.unknown());

/**
 * POST /api/enrichment/run body. The handler 400s a missing jobId and
 * a missing/empty symbols array with its own messages; the route site
 * applies `.partial()` so presence stays with the handler. `stage` is
 * a plain string: the handler defaults anything but "gather" to
 * "feed" and never 400s on it.
 */
export const EnrichmentRunBodySchema = z.object({
  jobId: z.string(),
  stage: z.string().optional(),
  symbols: z.array(z.string()),
  minuteTimeframe: z.string().optional(),
});

/** POST /api/enrichment/run response. */
export const EnrichmentRunResponseSchema = z.object({
  ok: z.boolean(),
  stopped: z.boolean(),
  run: EnrichmentRunSummarySchema,
}).catchall(z.unknown());

/**
 * POST /api/enrichment/killswitch body. `state` is a plain string, not
 * an enum: the handler 400s anything but "halted" / "clear" with its
 * own message.
 */
export const EnrichmentKillswitchBodySchema = z.object({
  state: z.string().describe("halted or clear"),
  reason: z.string().optional(),
});

/** POST /api/enrichment/killswitch response. */
export const EnrichmentKillswitchResponseSchema = z.object({
  ok: z.boolean(),
  state: EnrichmentKillswitchStateSchema,
  setBy: z.string(),
}).catchall(z.unknown());

/** A governed calibration proposal — proposed only, never applied. */
export const EnrichmentCalibrationProposalSchema = z.object({
  id: z.string(),
  action: z.literal("consider-provider-flip"),
  fromProvider: EnrichmentProviderSchema,
  toProvider: EnrichmentProviderSchema,
  reason: z.string(),
  proposedAtMs: z.number(),
  status: z.literal("proposed"),
});

/** GET /api/enrichment/calibration response — the proposal (null when none clears the floor) plus quality. */
export const EnrichmentCalibrationResponseSchema = z.object({
  ok: z.boolean(),
  proposal: EnrichmentCalibrationProposalSchema.nullable(),
  quality: EnrichmentQualitySummarySchema,
}).catchall(z.unknown());

// --- Agent mesh registry (handler: src/server/routes/privacy.ts, view: src/services/meshRegistryView.ts) ---

/** One fleet class, field-for-field the MeshAgentEntry interface. */
export const MeshAgentEntrySchema = z.object({
  className: z.string(),
  kind: z.enum(["agent", "durable-object", "mcp-agent"]),
  base: z.enum(["PortThink", "DurableObject", "McpAgent"]),
  bindings: z.array(z.string()),
  sourceFile: z.string(),
  role: z.string(),
  status: z.enum(["live", "degraded", "retired"]),
  statusReason: z.string(),
  notes: z.string().optional(),
});

/** One capability x door census cell, field-for-field the MeshCapabilityDoorEntry interface. */
export const MeshCapabilityDoorEntrySchema = z.object({
  className: z.string(),
  door: z.enum(["chat-turn", "http-routes", "mcp", "a2a", "agent-as-a-tool"]),
  status: z.enum(["exposed", "not-exposed"]),
  operations: z.array(z.string()),
  gate: z.string().optional(),
  reason: z.string().optional(),
  notes: z.string().optional(),
});

/** One class's identity record, field-for-field the MeshIdentityRecord interface. */
export const MeshIdentityRecordSchema = z.object({
  className: z.string(),
  did: z.string().nullable(),
  identitySource: z.string(),
  a2aSurfaces: z.array(z.string()),
  meshCredentials: z.array(z.string()),
  credentialPosture: z.string(),
  attribution: z.string(),
  notes: z.string().optional(),
});

/** One capability entry inside a manifest, field-for-field the CapabilityEntry interface. */
export const MeshCapabilityEntrySchema = z.object({
  state: z.string(),
  note: z.string(),
  prerequisite: z.string().optional(),
  unavailableReason: z.string().optional(),
  disabledBy: z.string().optional(),
}).catchall(z.unknown());

/** A class's capability manifest, field-for-field the AgentCapabilityManifest interface. */
export const AgentCapabilityManifestSchema = z.object({
  className: z.string(),
  bindings: z.array(z.string()),
  channels: z.record(z.string(), MeshCapabilityEntrySchema),
  capabilities: z.record(z.string(), MeshCapabilityEntrySchema),
  tools: z.record(z.string(), MeshCapabilityEntrySchema),
  configIssues: z.array(z.string()),
  refusals: z.array(z.string()),
}).catchall(z.unknown());

/** One fleet class as the view serves it — the registry entry plus its census cells, identity, and manifest. */
export const MeshAgentViewSchema = z.object({
  className: z.string(),
  kind: z.enum(["agent", "durable-object", "mcp-agent"]),
  base: z.enum(["PortThink", "DurableObject", "McpAgent"]),
  bindings: z.array(z.string()),
  sourceFile: z.string(),
  role: z.string(),
  status: z.enum(["live", "degraded", "retired"]),
  statusReason: z.string(),
  notes: z.string().optional(),
  doors: z.array(MeshCapabilityDoorEntrySchema),
  identity: MeshIdentityRecordSchema.nullable(),
  capabilities: AgentCapabilityManifestSchema.nullable(),
}).catchall(z.unknown());

/** One A2A surface, field-for-field the MeshSurfaceEntry interface. */
export const MeshSurfaceEntrySchema = z.object({
  name: z.string(),
  ownerClass: z.string(),
  card: z.boolean(),
  dispatch: z.boolean(),
});

/** One door, field-for-field the MeshDoorEntry interface. */
export const MeshDoorEntrySchema = z.object({
  id: z.enum(["chat-turn", "http-routes", "mcp", "a2a", "agent-as-a-tool"]),
  name: z.string(),
  entryPoint: z.string(),
  gate: z.string(),
});

/** One door's cost-budget record, field-for-field the MeshDoorCostBudgetEntry interface. */
export const MeshDoorCostBudgetEntrySchema = z.object({
  door: z.enum(["chat-turn", "http-routes", "mcp", "a2a", "agent-as-a-tool"]),
  unit: z.string(),
  caps: z.object({
    perCall: z.number().optional(),
    perDay: z.number().optional(),
  }).nullable(),
  accountingSource: z.string().nullable(),
  accountingScope: z.string().nullable(),
  enforcement: z.enum(["enforced", "accounting-only", "not-measurable"]),
  enforcingSurface: z.string().nullable(),
  gaps: z.array(z.string()),
});

/** One door with its cost-budget record attached. */
export const MeshDoorViewSchema = z.object({
  id: z.enum(["chat-turn", "http-routes", "mcp", "a2a", "agent-as-a-tool"]),
  name: z.string(),
  entryPoint: z.string(),
  gate: z.string(),
  budget: MeshDoorCostBudgetEntrySchema,
}).catchall(z.unknown());

/** One workflow, field-for-field the MeshWorkflowEntry interface. */
export const MeshWorkflowEntrySchema = z.object({
  className: z.string(),
  binding: z.string(),
  sourceFile: z.string(),
  starters: z.array(z.string()),
  role: z.string(),
});

/** One channel, field-for-field the MeshChannelEntry interface. */
export const MeshChannelEntrySchema = z.object({
  id: z.enum(["web-chat", "slack", "email", "voice", "webhook", "nlq-webhook", "schedule-webhook"]),
  name: z.string(),
  ingress: z.string(),
  terminatesAt: z.string(),
  posture: z.enum(["FORWARDER", "MIXED"]),
  identity: z.string(),
  gate: z.string(),
  parity: z.string(),
  adapter: z.string(),
  notes: z.string().optional(),
});

/** One tool family, field-for-field the MeshToolFamilyEntry interface. */
export const MeshToolFamilyEntrySchema = z.object({
  id: z.string(),
  name: z.string(),
  source: z.string(),
  status: z.enum(["live", "degraded", "absent"]),
  commands: z.array(z.string()),
  commandSources: z.array(z.object({
    file: z.string(),
    kind: z.enum(["readonly-name", "deprecated-alias"]),
  })).optional(),
  toolNames: z.array(z.string()).optional(),
  notes: z.string().optional(),
});

/** One mechanism behind a platform capability term. */
export const PlatformCapabilityMechanismSchema = z.object({
  module: z.string(),
  exportName: z.string(),
  member: z.string().optional(),
  note: z.string(),
});

/** One door a platform capability is served through. */
export const PlatformCapabilitySurfaceSchema = z.object({
  id: z.string(),
  door: z.string(),
  module: z.string(),
  exportName: z.string(),
});

/** One platform capability, field-for-field the PlatformCapability interface. */
export const PlatformCapabilitySchema = z.object({
  id: z.string(),
  name: z.string(),
  owner: z.string(),
  capabilities: z.record(z.string(), PlatformCapabilityMechanismSchema),
  surfaces: z.array(PlatformCapabilitySurfaceSchema),
  consumption: z.object({
    adoptions: z.string(),
    tenantInstantiation: z.string(),
    absorbs: z.literal(false),
  }),
}).catchall(z.unknown());

/** One trace-spine hop, field-for-field the MeshTraceSpineEntry interface. */
export const MeshTraceSpineEntrySchema = z.object({
  hop: z.string(),
  status: z.enum(["carried", "break"]),
  carrier: z.string().optional(),
  evidence: z.string().optional(),
  consequence: z.string().optional(),
});

/** GET /api/agents/registry response — the mesh registry view, field-for-field the MeshRegistryView interface. */
export const MeshRegistryResponseSchema = z.object({
  source: z.literal("src/agents/registry.ts"),
  counts: z.object({
    agents: z.number().int(),
    surfaces: z.number().int(),
    doors: z.number().int(),
    workflows: z.number().int(),
    channels: z.number().int(),
    toolFamilies: z.number().int(),
    censusCells: z.number().int(),
    censusExposed: z.number().int(),
  }),
  agents: z.array(MeshAgentViewSchema),
  surfaces: z.array(MeshSurfaceEntrySchema),
  doors: z.array(MeshDoorViewSchema),
  workflows: z.array(MeshWorkflowEntrySchema),
  platformCapabilities: z.array(PlatformCapabilitySchema),
  channels: z.array(MeshChannelEntrySchema),
  toolFamilies: z.array(MeshToolFamilyEntrySchema),
  programme: z.object({
    g12Proof: z.object({
      status: z.literal("proven"),
      issue: z.number(),
      catalog: z.string(),
      suites: z.array(z.string()),
      store: z.string(),
      doors: z.array(z.string()),
      scope: z.string(),
    }).catchall(z.unknown()),
    skillsAssessment: z.object({
      issue: z.number(),
      question: z.string(),
      recommendation: z.string(),
      adoptionState: z.string(),
      fits: z.array(z.string()),
      doesNotFit: z.array(z.string()),
      controlPoint: z.string(),
      consistency: z.string(),
    }).catchall(z.unknown()),
    traceSpine: z.array(MeshTraceSpineEntrySchema),
    traceBreaks: z.array(MeshTraceSpineEntrySchema),
    credentialEnvNames: z.array(z.string()),
  }),
}).catchall(z.unknown());

// ---------------------------------------------------------------------------
// #7388 slice 6 — strict per-field schemas for the schedules, jobs & runs
// bridged routes (src/api/v2/routes/schedulesRunsRoutes.ts). Every schema
// is derived from the handler it documents (see the route file); fields
// the handler only sometimes emits are optional. Responses carry
// `.catchall(z.unknown())` transitionally so undocumented handler fields
// still render; requests are strict `z.object({...})`, applied
// `.partial()` at the route site for auth-first routes (schemas document
// field names/types, handlers enforce presence with their own statuses).
//
// Handler homes:
// - /api/schedule/* — src/server/routes/trading.ts
//   handleTradingScheduleRoutes (session-gated 401 before any body read;
//   goal CRUD through the D1 goal service, ticks + runs through D1).
// - /api/schedules* — src/server/routes/handlers/schedules.ts
//   handleSchedulesRoutes via the Worker + D1 copilot router
//   (src/server/routes/copilotSchedulesWorkerApi.ts, zero DO forwarding
//   per its header; live-alarm arming fails closed from the factory).
// - /api/jobs*, /api/chains/*, /api/traces, /api/retention/purge —
//   src/server/routes/privacy.ts handlePrivacyChainsRoutes (D1
//   projection reads; the jobs reconcile leg dispatches to the
//   ORCHESTRATOR_AGENT DO stub — flagged for Venus's ruling, §15).
// - /api/workflow-runs — src/server/routes/handlers/workflowRuns.ts
//   handleWorkflowRunsRoutes (D1 ledgers only, #6101/#6103).
// ---------------------------------------------------------------------------

/** Creation provenance, stamped by the creating route (src/schedule.ts). */
export const ScheduleProvenanceSchema = z.object({
  origin: z.enum(["user", "system", "agent"]),
  createdBy: z.string().nullable(),
  agentId: z.string().optional(),
  reason: z.string().optional(),
  createdAt: z.string(),
}).catchall(z.unknown());

/** One scheduled goal (src/schedule.ts ScheduledGoal). */
export const ScheduleGoalSchema = z.object({
  id: z.string(),
  name: z.string(),
  cron: z.string(),
  operation: z.string(),
  budgetCents: z.number(),
  enabled: z.boolean(),
  executionMode: z.enum(["deterministic", "agentic-loop"]).optional(),
  lastRun: z.string().optional(),
  timeZone: z.string().optional(),
  subDailyOptIn: z.boolean().optional(),
  provenance: ScheduleProvenanceSchema.optional(),
}).catchall(z.unknown());

/** GET /api/schedule/goals response: `{ok, goals}` from the D1 goal service. */
export const ScheduleGoalsListResponseSchema = z.object({
  ok: z.boolean().optional(),
  goals: z.array(ScheduleGoalSchema),
}).catchall(z.unknown());

/**
 * POST /api/schedule/goals body (AddGoalInput,
 * src/services/goalScheduleService.ts). The handler 400s a missing body
 * and the service validates every field; provenance/actor are
 * server-stamped from the session, never caller-supplied.
 */
export const ScheduleGoalCreateBodySchema = z.object({
  id: z.string(),
  name: z.string(),
  cron: z.string(),
  operation: z.string(),
  budgetCents: z.number(),
  enabled: z.boolean().optional(),
  executionMode: z.enum(["deterministic", "agentic-loop"]).optional(),
  timeZone: z.string().optional(),
  subDailyOptIn: z.boolean().optional(),
});

/** POST /api/schedule/goals response: `{ok, goal}`. */
export const ScheduleGoalCreateResponseSchema = z.object({
  ok: z.boolean().optional(),
  goal: ScheduleGoalSchema.optional(),
}).catchall(z.unknown());

/** GET /api/schedule/builtin-goals response (verified correction: handler serves it, spec did not declare it). */
export const ScheduleBuiltinGoalsResponseSchema = z.object({
  ok: z.boolean().optional(),
  goals: z.array(ScheduleGoalSchema),
  removedBuiltinGoalIds: z.array(z.string()),
}).catchall(z.unknown());

/** One operation-catalog entry as the goals dropdown reads it. */
export const ScheduleOperationCatalogItemSchema = z.object({
  operation: z.string(),
  agent: z.string(),
  blurb: z.string(),
}).catchall(z.unknown());

/** GET /api/schedule/operations response: `{ok, operations}`. */
export const ScheduleOperationsResponseSchema = z.object({
  ok: z.boolean().optional(),
  operations: z.array(ScheduleOperationCatalogItemSchema),
}).catchall(z.unknown());

/** One schedule tick (src/schedule.ts ScheduleTick, D1 tick history). */
export const ScheduleTickSchema = z.object({
  timestamp: z.string(),
  goalsEvaluated: z.number(),
  jobsCreated: z.number(),
  jobsSkipped: z.number(),
  errors: z.array(z.string()),
}).catchall(z.unknown());

/** GET /api/schedule/ticks response: `{ok, ticks}`. */
export const ScheduleTicksResponseSchema = z.object({
  ok: z.boolean().optional(),
  ticks: z.array(ScheduleTickSchema),
}).catchall(z.unknown());

/** GET /api/schedule/ticks query: `limit` (default 20 in the handler). */
export const ScheduleTicksQuerySchema = z.object({
  limit: z.string().optional(),
});

/** One rule a run executed (src/data/jobRunRecordPorts.ts HuntRuleReference). */
export const JobRunRuleReferenceSchema = z.object({
  ruleId: z.string(),
  ruleVersion: z.string().nullable(),
  parameters: z.record(z.string(), z.unknown()).nullable().optional(),
}).catchall(z.unknown());

/** One D1 run-ledger row (src/data/jobRunRecordPorts.ts JobRunRecord). */
export const JobRunRecordSchema = z.object({
  system: z.enum([
    "scheduled-agent-goal",
    "orchestrator-schedule",
    "job-pipeline",
    "worker-cron",
    "worker-api",
    "job-outcome",
  ]),
  jobId: z.string(),
  operation: z.string(),
  started: z.string(),
  finished: z.string(),
  outcome: z.enum(["success", "failure", "skipped"]),
  triggeredBy: z.enum(["scheduled", "manual", "triggered", "copilot", "autopilot"]),
  trigger: z.string().optional(),
  scheduleId: z.string().nullable().optional(),
  asyncJobId: z.string().nullable().optional(),
  workflowId: z.string().nullable().optional(),
  kind: z.enum(["original", "re-run", "resume", "replay"]).optional(),
  originRunId: z.string().nullable().optional(),
  definitionVersion: z.number().nullable().optional(),
  error: z.string().optional(),
  detail: z.string().optional(),
  descriptor: z.string().optional(),
  artifactRefs: z.array(z.string()).optional(),
  brokerId: z.string().nullable().optional(),
  dataProviderId: z.string().nullable().optional(),
  mode: z.enum(["live", "paper"]).nullable().optional(),
  modeSource: z.enum(["pin", "selection", "inference"]).nullable().optional(),
  accountType: z.string().nullable().optional(),
  accountId: z.string().nullable().optional(),
  bindingScope: z.string().nullable().optional(),
  bindingSource: z.string().nullable().optional(),
  tenantId: z.string().nullable().optional(),
  platformId: z.string().nullable().optional(),
  userId: z.string().nullable().optional(),
  sessionId: z.string().nullable().optional(),
  correlationId: z.string().nullable().optional(),
  traceId: z.string().nullable().optional(),
  codedError: z.string().nullable().optional(),
  origin: z.string().nullable().optional(),
  scanned: z.number().nullable().optional(),
  matched: z.number().nullable().optional(),
  deliveryStates: z.record(z.string(), z.string()).nullable().optional(),
  pdfKey: z.string().nullable().optional(),
  xlsxKey: z.string().nullable().optional(),
  csvKey: z.string().nullable().optional(),
  reportUrl: z.string().nullable().optional(),
  rules: z.array(JobRunRuleReferenceSchema).nullable().optional(),
  barsAsOf: z.string().nullable().optional(),
  barsStale: z.boolean().nullable().optional(),
}).catchall(z.unknown());

/**
 * GET /api/schedule/runs response: the one merged ledger read
 * (`{ok, runs, partial}` — `partial:true` when a half failed).
 */
export const MergedLedgerRunsResponseSchema = z.object({
  ok: z.boolean().optional(),
  runs: z.array(JobRunRecordSchema),
  partial: z.boolean().optional(),
}).catchall(z.unknown());

/** GET /api/schedule/runs query: `jobId` filters to one goal, `limit` (default 50). */
export const MergedLedgerRunsQuerySchema = z.object({
  jobId: z.string().optional(),
  limit: z.string().optional(),
});

/** One schedule system (src/client/jobsApi.ts ScheduleSystemInfo). */
export const ScheduleSystemInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  owner: z.string(),
  storage: z.string(),
  creation: z.string(),
  execution: z.string(),
}).catchall(z.unknown());

/** One unified schedule record (src/data/unifiedSchedulePorts.ts). */
export const UnifiedScheduleRecordSchema = z.object({
  id: z.string(),
  kind: z.string(),
  state: z.string(),
  callback: z.string().optional(),
  operation: z.string().optional(),
  definition: z.record(z.string(), z.unknown()),
  ownerLogin: z.string().nullable().optional(),
  provenance: z.unknown().optional(),
  alarmId: z.string().nullable().optional(),
  pausedAt: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
}).catchall(z.unknown());

/**
 * GET /api/schedule/systems response: the inventory plus the Worker
 * cron triggers plus the worker duties as unified records.
 */
export const ScheduleSystemsResponseSchema = z.object({
  ok: z.boolean().optional(),
  systems: z.array(ScheduleSystemInfoSchema),
  cronTriggers: z.array(z.string()),
  workerDuties: z.array(UnifiedScheduleRecordSchema).optional(),
}).catchall(z.unknown());

/** A schedule row's derived source (src/config/scheduleSourceModes.ts). */
export const ScheduleSourceSchema = z.object({
  kind: z.enum([
    "seeded",
    "declared-task",
    "sweep-alarm",
    "user-created",
    "agent-created",
    "pipeline-job",
    "worker-duty",
    "workflow",
    "ticker-push",
    "system",
    "unknown",
  ]),
  job: z.string(),
  origin: z.string(),
  agent: z.string().optional(),
  workflow: z.string().optional(),
}).catchall(z.unknown());

/**
 * One unified schedule list item
 * (src/services/unifiedScheduleManagement.ts unifiedRecordToListItem,
 * plus the ticker-push row's feed facts and the system rows' last-run
 * join). `nextRun` is a number on unified rows; the admin queue view
 * reads it as a string, so both are accepted.
 */
export const ScheduleListItemSchema = z.object({
  id: z.string(),
  callback: z.string(),
  type: z.string().optional(),
  cron: z.string().optional(),
  intervalSeconds: z.number().optional(),
  time: z.number().optional(),
  delayInSeconds: z.number().optional(),
  payload: z.unknown().optional(),
  paused: z.boolean().optional(),
  pausedAt: z.string().optional(),
  nextRun: z.union([z.number(), z.string()]).optional(),
  kind: z.string().optional(),
  jobId: z.string().optional(),
  stageId: z.string().optional(),
  lastPushAt: z.string().optional(),
  armed: z.boolean().optional(),
  health: z.enum(["healthy", "idle", "stale"]).optional(),
  lastRunAt: z.string().optional(),
  lastRunOutcome: z.string().optional(),
  lastRunDetail: z.string().optional(),
  source: ScheduleSourceSchema.optional(),
  provenance: ScheduleProvenanceSchema.optional(),
  state: z.string().optional(),
  createdAt: z.string().optional(),
}).catchall(z.unknown());

/**
 * GET /api/schedules response: `{count, schedules, creatableCallbacks,
 * timestamp}` (the previous shape named only `schedules`).
 */
export const SchedulesListResponseSchema = z.object({
  count: z.number().optional(),
  schedules: z.array(ScheduleListItemSchema),
  creatableCallbacks: z.array(z.string()).optional(),
  timestamp: z.string().optional(),
}).catchall(z.unknown());

/** GET /api/schedules query: `type` filters by list kind. */
export const SchedulesListQuerySchema = z.object({
  type: z.string().optional(),
});

/**
 * POST /api/schedules/create body. The handler 400s a missing
 * callback / an allow-list refusal / a sub-daily timing without the
 * opt-in / a below-floor timing, 401s an anonymous create, and 409s
 * a missing broker credential — all with its own messages, so the
 * route layer must not pre-empt them (auth-first: `.partial()` at
 * the route site). `payload` is the criteria blob the shared
 * schedule builder validates; identity keys in it are stripped and
 * re-stamped from the trusted context server-side.
 */
export const ScheduleCreateBodySchema = z.object({
  scheduleType: z.string(),
  callback: z.string(),
  payload: z.record(z.string(), z.unknown()).optional(),
  delayInSeconds: z.number().optional(),
  intervalSeconds: z.number().optional(),
  cron: z.string().optional(),
  date: z.string().optional(),
  idempotent: z.boolean().optional(),
  subDailyOptIn: z.boolean().optional(),
});

/** POST /api/schedules/create response: `{success, schedule, duplicate?, paused?}`. */
export const ScheduleCreateResponseSchema = z.object({
  success: z.boolean().optional(),
  schedule: ScheduleListItemSchema.optional(),
  duplicate: z.boolean().optional(),
  paused: z.boolean().optional(),
}).catchall(z.unknown());

/**
 * POST /api/schedules/cancel body. The handler reads the id from
 * `scheduleId` || `id` || the `?id=` query || the `/cancel/{id}`
 * path, and 400s when none names a schedule.
 */
export const ScheduleCancelBodySchema = z.object({
  scheduleId: z.string().optional(),
  id: z.string().optional(),
});

/** POST /api/schedules/cancel query: `?id=`. */
export const ScheduleCancelQuerySchema = z.object({
  id: z.string().optional(),
});

/** POST /api/schedules/cancel + DELETE /api/schedules/{id} response. */
export const ScheduleCancelResponseSchema = z.object({
  scheduleId: z.string().optional(),
  cancelled: z.boolean().optional(),
}).catchall(z.unknown());

/**
 * POST /api/schedules/cancel-all body. Without `{confirm: true}`
 * the handler answers the preview and cancels nothing (fail-closed).
 */
export const ScheduleCancelAllBodySchema = z.object({
  confirm: z.boolean().optional(),
});

/** POST /api/schedules/cancel-all response: preview or result. */
export const ScheduleCancelAllResponseSchema = z.object({
  cancelled: z.number().optional(),
  confirmRequired: z.boolean().optional(),
  wouldCancel: z.array(z.object({
    id: z.string(),
    callback: z.string(),
  }).catchall(z.unknown())).optional(),
  wouldCancelCount: z.number().optional(),
  pausedPreserved: z.number().optional(),
  cancelledIds: z.array(z.string()).optional(),
  failed: z.array(z.object({
    id: z.string(),
    error: z.string(),
  }).catchall(z.unknown())).optional(),
}).catchall(z.unknown());

/**
 * Bulk pause / resume / trigger body. `scope` is `all` or one
 * schedule kind (src/config/scheduleListModes.ts); the handler 400s
 * anything else, and 401/403s the level-rule gate before it.
 */
export const BulkScheduleBodySchema = z.object({
  // #7523 compose: derived from the one schedule vocabulary, never a
  // hand-copied list — slice 6's copy predated the "feeds" kind and
  // refused the SupraTik feeds bulk actions at the schema door.
  scope: z.enum([SCHEDULE_LIST_ALL_FILTER, ...SCHEDULE_LIST_KIND_IDS]),
});

/** One row's outcome in a bulk summary. */
export const BulkScheduleRowResultSchema = z.object({
  id: z.string(),
  kind: z.string(),
  outcome: z.enum([
    "paused",
    "already-paused",
    "resumed",
    "already-active",
    "triggered",
    "refused",
  ]),
  reason: z.string().optional(),
}).catchall(z.unknown());

/** Bulk pause / resume / trigger response: counts + per-row results + the service-composed outcome. */
export const BulkScheduleResponseSchema = z.object({
  success: z.boolean().optional(),
  verb: z.enum(["pause", "resume", "trigger"]).optional(),
  scope: z.string().optional(),
  total: z.number().optional(),
  applied: z.number().optional(),
  already: z.number().optional(),
  refused: z.number().optional(),
  results: z.array(BulkScheduleRowResultSchema).optional(),
  code: z.string().optional(),
  message: z.string().optional(),
}).catchall(z.unknown());

/** One pending schedule approval (src/services/agentScheduleCapability.ts). */
export const PendingScheduleApprovalSchema = z.object({
  id: z.string(),
  kind: z.enum(["sdk", "goal", "workflow-stage", "agentic-loop"]),
  requestedBy: z.string(),
  agentId: z.string(),
  requestedAt: z.string(),
  definition: z.unknown().optional(),
  approvalReasons: z.array(z.string()),
  status: z.enum(["pending", "approved", "rejected"]),
  decidedBy: z.string().optional(),
  decidedAt: z.string().optional(),
}).catchall(z.unknown());

/** GET /api/schedules/approvals response: `{count, approvals}` (D1 port, pending only). */
export const ScheduleApprovalsResponseSchema = z.object({
  count: z.number().optional(),
  approvals: z.array(PendingScheduleApprovalSchema),
}).catchall(z.unknown());

/** POST /api/schedules/approvals/{id}/approve|reject response. */
export const ScheduleApprovalDecisionResponseSchema = z.object({
  approvalId: z.string().optional(),
  status: z.string().optional(),
  scheduleId: z.string().optional(),
}).catchall(z.unknown());

/** GET /api/schedule/goals/approvals response: `{ok, approvals}` (SCHEDULED_AGENT stub list). */
export const GoalApprovalsResponseSchema = z.object({
  ok: z.boolean().optional(),
  approvals: z.array(PendingScheduleApprovalSchema),
}).catchall(z.unknown());

/**
 * POST /api/schedule/goals/approvals/{id}/approve|reject response:
 * `{ok, approval, scheduleId?}` — the approve leg arms through the
 * stub and returns its result; the reject leg returns the approval.
 */
export const GoalApprovalDecisionResponseSchema = z.object({
  ok: z.boolean().optional(),
  approval: PendingScheduleApprovalSchema.optional(),
  scheduleId: z.string().optional(),
}).catchall(z.unknown());

/** One schedules-home flag row (src/features/scheduleChannelFlags.ts). */
export const ScheduleHomeFlagSchema = z.object({
  flag: z.string(),
  channel: z.string().nullable().optional(),
  label: z.string(),
  defaultValue: z.boolean().nullable().optional(),
  toggleable: z.boolean(),
  enabled: z.boolean(),
}).catchall(z.unknown());

/** The resolved on/off state of both scheduling channels. */
export const ScheduleChannelStateSchema = z.object({
  chatEnabled: z.boolean(),
  nlqEnabled: z.boolean(),
}).catchall(z.unknown());

/** GET /api/schedules/flags response: the view plus the caller's toggle rights. */
export const ScheduleFlagsResponseSchema = z.object({
  flags: z.array(ScheduleHomeFlagSchema),
  channels: ScheduleChannelStateSchema,
  writable: z.boolean().optional(),
  canToggle: z.boolean().optional(),
  managedBy: z.string().optional(),
}).catchall(z.unknown());

/**
 * POST /api/schedules/flags body. The handler 401s an unauthenticated
 * caller and 403s a non-admin before reading the body, and 400s a
 * missing flag / non-boolean enabled with its own message.
 */
export const ScheduleFlagsBodySchema = z.object({
  flag: z.string(),
  enabled: z.boolean(),
});

/** One firing-rate slice of the controls view. */
export const ScheduleControlsFiringRateSchema = z.object({
  count: z.number(),
  threshold: z.number(),
  windowMinutes: z.number(),
  exceeded: z.boolean(),
  thresholdSource: z.string(),
  windowSource: z.string(),
  managedThreshold: z.number().nullable().optional(),
  envThreshold: z.number().nullable().optional(),
  defaultThreshold: z.number(),
  managedWindowMinutes: z.number().nullable().optional(),
  envWindowMinutes: z.number().nullable().optional(),
  defaultWindowMinutes: z.number(),
}).catchall(z.unknown());

/** One armed-schedule inventory row of the controls view. */
export const ArmedScheduleInventoryItemSchema = z.object({
  id: z.string(),
  callback: z.string(),
  intervalSeconds: z.number().nullable().optional(),
  cron: z.string().nullable().optional(),
  owner: z.string().nullable().optional(),
  state: z.string(),
}).catchall(z.unknown());

/** GET /api/schedules/controls response: the full managed-controls view (src/services/scheduleControls.ts). */
export const ScheduleControlsResponseSchema = z.object({
  minIntervalSeconds: z.number(),
  minIntervalSource: z.string(),
  managedMinIntervalSeconds: z.number().nullable().optional(),
  envMinIntervalSeconds: z.number().nullable().optional(),
  defaultMinIntervalSeconds: z.number(),
  firingEnabled: z.boolean(),
  firingEnabledSource: z.string(),
  managedFiringEnabled: z.boolean().nullable().optional(),
  envFiringEnabled: z.boolean().nullable().optional(),
  defaultFiringEnabled: z.boolean(),
  startPaused: z.boolean(),
  startPausedSource: z.string(),
  managedStartPaused: z.boolean().nullable().optional(),
  envStartPaused: z.boolean().nullable().optional(),
  defaultStartPaused: z.boolean(),
  firingRate: ScheduleControlsFiringRateSchema,
  heartbeatIntervalSeconds: z.number(),
  heartbeatIntervalSource: z.string(),
  managedHeartbeatIntervalSeconds: z.number().nullable().optional(),
  envHeartbeatIntervalSeconds: z.number().nullable().optional(),
  defaultHeartbeatIntervalSeconds: z.number(),
  heartbeatWatchdogStaleAfterMinutes: z.number(),
  heartbeatWatchdogStaleAfterSource: z.string(),
  managedHeartbeatWatchdogStaleAfterMinutes: z.number().nullable().optional(),
  envHeartbeatWatchdogStaleAfterMinutes: z.number().nullable().optional(),
  defaultHeartbeatWatchdogStaleAfterMinutes: z.number(),
  missedScheduleGraceMinutes: z.number(),
  missedScheduleGraceSource: z.string(),
  managedMissedScheduleGraceMinutes: z.number().nullable().optional(),
  envMissedScheduleGraceMinutes: z.number().nullable().optional(),
  defaultMissedScheduleGraceMinutes: z.number(),
  dueGuardMs: z.number(),
  dueGuardSource: z.string(),
  managedDueGuardMs: z.number().nullable().optional(),
  envDueGuardMs: z.number().nullable().optional(),
  defaultDueGuardMs: z.number(),
  staleRunningReapMs: z.number(),
  staleRunningReapSource: z.string(),
  managedStaleRunningReapMs: z.number().nullable().optional(),
  envStaleRunningReapMs: z.number().nullable().optional(),
  defaultStaleRunningReapMs: z.number(),
  staleSweepBatchLimit: z.number(),
  staleSweepBatchLimitSource: z.string(),
  managedStaleSweepBatchLimit: z.number().nullable().optional(),
  envStaleSweepBatchLimit: z.number().nullable().optional(),
  defaultStaleSweepBatchLimit: z.number(),
  researchScheduleUtcHour: z.number(),
  researchScheduleUtcHourSource: z.string(),
  managedResearchScheduleUtcHour: z.number().nullable().optional(),
  envResearchScheduleUtcHour: z.number().nullable().optional(),
  defaultResearchScheduleUtcHour: z.number(),
  jobRunRecordCap: z.number(),
  jobRunRecordCapSource: z.string(),
  managedJobRunRecordCap: z.number().nullable().optional(),
  envJobRunRecordCap: z.number().nullable().optional(),
  defaultJobRunRecordCap: z.number(),
  tickHistoryCap: z.number(),
  tickHistoryCapSource: z.string(),
  managedTickHistoryCap: z.number().nullable().optional(),
  envTickHistoryCap: z.number().nullable().optional(),
  defaultTickHistoryCap: z.number(),
  inventory: z.array(ArmedScheduleInventoryItemSchema),
  canToggle: z.boolean().optional(),
}).catchall(z.unknown());

/**
 * POST /api/schedules/controls body: one controls patch — the handler
 * 400s when no known field is present, and 401/403s the admin gate
 * before it. Values are nullable in the panel's patch (an explicit
 * null clears to the managed default), so nulls are accepted here.
 */
export const ScheduleControlsPatchBodySchema = z.object({
  minIntervalSeconds: z.number().nullable().optional(),
  firingEnabled: z.boolean().nullable().optional(),
  startPaused: z.boolean().nullable().optional(),
  firingRateAlertThreshold: z.number().nullable().optional(),
  firingRateAlertWindowMinutes: z.number().nullable().optional(),
  heartbeatIntervalSeconds: z.number().nullable().optional(),
  heartbeatWatchdogStaleAfterMinutes: z.number().nullable().optional(),
  missedScheduleGraceMinutes: z.number().nullable().optional(),
  dueGuardMs: z.number().nullable().optional(),
  staleRunningReapMs: z.number().nullable().optional(),
  staleSweepBatchLimit: z.number().nullable().optional(),
  researchScheduleUtcHour: z.number().nullable().optional(),
  jobRunRecordCap: z.number().nullable().optional(),
  tickHistoryCap: z.number().nullable().optional(),
});

/**
 * POST /api/schedules/workflow-stages body: one engine job stage on
 * its own schedule. The handler 401s an unauthenticated caller and
 * 400s an invalid stage input with its own messages.
 */
export const ScheduleWorkflowStageBodySchema = z.object({
  jobId: z.string(),
  nodePath: z.string(),
  scheduleType: z.enum(["cron", "interval"]),
  cron: z.string().optional(),
  intervalSeconds: z.number().optional(),
  reason: z.string().optional(),
});

/** POST /api/schedules/workflow-stages response: `{success, schedule}`. */
export const ScheduleWorkflowStageResponseSchema = z.object({
  success: z.boolean().optional(),
  schedule: ScheduleListItemSchema.optional(),
}).catchall(z.unknown());

/**
 * POST /api/schedules/trigger-discovery body: the saved discovery
 * criteria, re-run verbatim through the discovery pipeline. The
 * three input models are `saved-request` (requests), `profile-derived`
 * (profileId + symbols or watchlistName), `no-view` (constraintSets
 * only); the shared schedule builder validates them and 400s with its
 * own messages, and the handler 401s a missing account identity
 * first. Nested criteria objects are records, so the route validator
 * cannot pre-empt the handler's auth-first 401 with a nested 400
 * (the slice-5 transaction-snap lesson).
 */
export const ScheduleTriggerDiscoveryBodySchema = z.object({
  inputModel: z.enum(["saved-request", "profile-derived", "no-view"]).optional(),
  profileId: z.string().optional(),
  symbols: z.array(z.string()).optional(),
  watchlistName: z.string().optional(),
  constraintSets: z.array(z.record(z.string(), z.unknown())).optional(),
  requests: z.array(z.record(z.string(), z.unknown())).optional(),
  universe: z.string().optional(),
  maxItems: z.number().optional(),
});

/** POST /api/schedules/trigger-discovery response: the discovery run's ScheduledTaskResult. */
export const ScheduleTriggerDiscoveryResponseSchema = z.object({
  success: z.boolean().optional(),
  taskType: z.string().optional(),
  data: z.object({
    runId: z.string(),
    status: z.string(),
    requestCount: z.number(),
    completedCount: z.number(),
    failedCount: z.number(),
    symbols: z.array(z.string()),
    failures: z.array(z.object({
      symbol: z.string(),
      error: z.string(),
    }).catchall(z.unknown())),
    abstained: z.array(z.object({
      symbol: z.string(),
      reason: z.string(),
    }).catchall(z.unknown())).optional(),
  }).catchall(z.unknown()).optional(),
  error: z.string().optional(),
  timestamp: z.string().optional(),
}).catchall(z.unknown());

/**
 * PUT /api/schedules/{id} body: change the cron/interval and/or
 * payload atomically (cancel + recreate under the hood; paused jobs
 * update in place). The handler 400s a cron timing on the live feed
 * and a below-floor re-arm with its own messages.
 */
export const ScheduleUpdateBodySchema = z.object({
  scheduleType: z.string().optional(),
  cron: z.string().optional(),
  intervalSeconds: z.number().optional(),
  delayInSeconds: z.number().optional(),
  date: z.string().optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
  callback: z.string().optional(),
  idempotent: z.boolean().optional(),
  subDailyOptIn: z.boolean().optional(),
});

/** PUT /api/schedules/{id} response: `{success, previousId?, schedule, code, message}`. */
export const ScheduleUpdateResponseSchema = z.object({
  success: z.boolean().optional(),
  previousId: z.string().optional(),
  schedule: ScheduleListItemSchema.optional(),
  code: z.string().optional(),
  message: z.string().optional(),
}).catchall(z.unknown());

/** POST /api/schedules/{id}/pause response: `{success, schedule}`. */
export const SchedulePauseResponseSchema = z.object({
  success: z.boolean().optional(),
  schedule: ScheduleListItemSchema.optional(),
}).catchall(z.unknown());

/** POST /api/schedules/{id}/resume response: `{success, previousId?, schedule}`. */
export const ScheduleResumeResponseSchema = z.object({
  success: z.boolean().optional(),
  previousId: z.string().optional(),
  schedule: ScheduleListItemSchema.optional(),
}).catchall(z.unknown());

/** POST /api/schedules/{id}/trigger response: the service-composed trigger outcome. */
export const ScheduleTriggerResponseSchema = z.object({
  success: z.boolean().optional(),
  scheduleId: z.string().optional(),
  callback: z.string().optional(),
  code: z.string().optional(),
  message: z.string().optional(),
}).catchall(z.unknown());

/** POST /api/schedule/goals/{id}/enabled body. */
export const ScheduleGoalEnabledBodySchema = z.object({
  enabled: z.boolean().optional(),
});

/** POST /api/schedule/goals/{id}/trigger response: `{ok, tick}`. */
export const ScheduleGoalTriggerResponseSchema = z.object({
  ok: z.boolean().optional(),
  tick: ScheduleTickSchema.optional(),
}).catchall(z.unknown());

/** GET /api/schedules/callbacks response: `{ok, callbacks}` (verified correction: handler serves it, spec did not declare it). */
export const ScheduleCallbacksResponseSchema = z.object({
  ok: z.boolean().optional(),
  callbacks: z.array(z.string()),
}).catchall(z.unknown());

/** Path parameters for every `{id}` route in this area. */
export const ScheduleIdParamsSchema = z.object({
  id: z.string(),
});

/** Path parameters for GET /api/jobs/{jobId}. */
export const AsyncJobIdParamsSchema = z.object({
  jobId: z.string(),
});

/** One projected async-job row (src/services/workflowRuns.ts WorkflowRunJobRow, D1 projection). */
export const AsyncJobProjectedRowSchema = z.object({
  job_id: z.string(),
  capability: z.string(),
  display_name: z.string(),
  status: z.string(),
  payload_json: z.string().nullable().optional(),
  result_json: z.string().nullable().optional(),
  error: z.string().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string().nullable().optional(),
  started_at: z.string().nullable().optional(),
  completed_at: z.string().nullable().optional(),
  parent_job_id: z.string().nullable().optional(),
  job_kind: z.string().nullable().optional(),
  channel: z.string().nullable().optional(),
  not_before: z.string().nullable().optional(),
  stage: z.string().nullable().optional(),
  chain_id: z.string().nullable().optional(),
  stuck_alerted_at: z.string().nullable().optional(),
  attempts_json: z.string().nullable().optional(),
  trigger: z.string().nullable().optional(),
  triggered_by: z.string().nullable().optional(),
  schedule_id: z.string().nullable().optional(),
  last_activity_at: z.string().nullable().optional(),
  error_code: z.string().nullable().optional(),
}).catchall(z.unknown());

/** GET /api/jobs response: `{jobs, status}` — the tenant's projected async jobs, newest first. */
export const AsyncJobsListResponseSchema = z.object({
  jobs: z.array(AsyncJobProjectedRowSchema),
  status: z.string().optional(),
}).catchall(z.unknown());

/** GET /api/jobs query: `limit` (default 30, clamped 1..100 in the handler). */
export const AsyncJobsListQuerySchema = z.object({
  limit: z.string().optional(),
});

/**
 * GET /api/jobs/{jobId} response: one async job by id — the async-job
 * row, or the D1 job-run-record fallback (status = outcome,
 * startedAt = started, completedAt = finished).
 */
export const AsyncJobSummarySchema = z.object({
  jobId: z.string(),
  status: z.string(),
  capability: z.string().optional(),
  displayName: z.string().optional(),
  statusUrl: z.string().optional(),
  stage: z.string().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  startedAt: z.string().optional(),
  completedAt: z.string().optional(),
  error: z.string().nullable().optional(),
  errorCode: z.string().optional(),
  result: z.unknown().optional(),
  historyUrl: z.string().nullable().optional(),
  workflowId: z.string().nullable().optional(),
  asyncJobId: z.string().nullable().optional(),
  descriptor: z.string().nullable().optional(),
}).catchall(z.unknown());

/** One job-history row (src/data/shardJobRoute.ts handleJobHistoryRoute). */
export const JobHistoryEntrySchema = z.object({
  jobKey: z.string(),
  status: z.string(),
  stage: z.string(),
  capabilityId: z.string(),
  detail: z.string(),
  version: z.number(),
  updatedAtMs: z.number(),
  resultJson: z.string().nullable().optional(),
}).catchall(z.unknown());

/** GET /api/jobs/history response: `{chainId, jobs}`. */
export const JobHistoryResponseSchema = z.object({
  chainId: z.string().optional(),
  jobs: z.array(JobHistoryEntrySchema),
}).catchall(z.unknown());

/** GET /api/jobs/history + GET /api/chains/status query: `chainId`. */
export const ChainIdQuerySchema = z.object({
  chainId: z.string().optional(),
});

/**
 * GET /api/chains/status response (src/data/chainStatusRoute.ts
 * ChainStatusResponseBody): the tenant-scoped AgentDB projection
 * read — the previous shape (`chainId` + `jobs`) matched nothing
 * the handler emits.
 */
export const ChainStatusResponseSchema = z.object({
  projected: z.boolean(),
  chain: z.object({
    chainId: z.string(),
    status: z.string(),
    version: z.number(),
    goal: z.string(),
    updatedAtMs: z.number(),
  }).catchall(z.unknown()).nullable(),
  schedule: z.object({
    scheduleId: z.string(),
    status: z.string(),
    version: z.number(),
    kind: z.string(),
    cron: z.string().nullable(),
    updatedAtMs: z.number(),
  }).catchall(z.unknown()).nullable(),
}).catchall(z.unknown());

/**
 * POST /api/chains/reconcile + POST /api/jobs/reconcile response: the
 * reconcile report, returned directly by both route handlers. Neither
 * handler reads a request body (slice-3 versionApprove precedent).
 */
export const ReconcileReportSchema = z.object({
  checked: z.number(),
  reconciled: z.number(),
  alreadyCurrent: z.number(),
  errors: z.array(z.string()),
}).catchall(z.unknown());

/** One mesh trace hop (src/data/meshTracePorts.ts MeshTraceHop). */
export const MeshTraceHopSchema = z.object({
  traceId: z.string(),
  spanId: z.string(),
  parentSpanId: z.string().optional(),
  kind: z.string(),
  operation: z.string(),
  timestampMs: z.number(),
  tenantId: z.string().nullable().optional(),
  caller: z.string().optional(),
  agent: z.string().optional(),
  jobId: z.string().optional(),
  note: z.string().optional(),
}).catchall(z.unknown());

/** GET /api/traces response: the assembled trace (src/observability/meshTrace.ts MeshTraceAssembly). */
export const MeshTraceResponseSchema = z.object({
  traceId: z.string().optional(),
  complete: z.boolean().optional(),
  hops: z.array(MeshTraceHopSchema),
  breaks: z.array(z.string()).optional(),
  jobIds: z.array(z.string()).optional(),
}).catchall(z.unknown());

/** GET /api/traces query: `traceId` (32 lowercase hex). */
export const TracesQuerySchema = z.object({
  traceId: z.string().optional(),
});

/**
 * POST /api/retention/purge response: the purge report
 * (src/data/retentionPorts.ts RetentionPurgeReport), returned
 * directly. The handler reads no request body. `auditOk:false`
 * means the audit append failed and the run must not be reported
 * as audited.
 */
export const RetentionPurgeReportSchema = z.object({
  table: z.string(),
  tenantId: z.string(),
  cutoffMs: z.number().nullable().optional(),
  agedPruned: z.number(),
  capPruned: z.number(),
  pruned: z.number(),
  capped: z.boolean(),
  skipped: z.boolean(),
  auditOk: z.boolean().optional(),
}).catchall(z.unknown());

/** One workflow-run stage row (src/services/workflowRuns.ts WorkflowRunStage). */
export const WorkflowRunStageSchema = z.object({
  key: z.string(),
  order: z.number(),
  stage: z.string(),
  label: z.string(),
  status: z.string(),
  recordedBy: z.enum(["job", "stage-transition", "unified-record", "engine-checkpoint"]),
}).catchall(z.unknown());

/** One workflow-run artifact link. */
export const WorkflowRunArtifactSchema = z.object({
  kind: z.enum(["pdf", "xlsx", "csv", "report"]),
  label: z.string(),
  url: z.string(),
}).catchall(z.unknown());

/** A run's schedule provenance (src/services/workflowLifecycle.ts WorkflowRunSchedule). */
export const WorkflowRunScheduleSchema = z.object({
  mechanism: z.enum(["cron-trigger", "queue", "agent-scheduler", "workflow-binding", "manual", "unknown"]),
  identity: z.string().nullable(),
  reason: z.string().nullable(),
  nextFiringAt: z.string().nullable(),
  delaySeconds: z.number().nullable(),
}).catchall(z.unknown());

/** A run's Docs columns, from its canonical mas_reports row when one exists. */
export const WorkflowRunDocumentsSchema = z.object({
  reportId: z.string(),
  family: z.enum(["stock", "options", "goal", "strategy"]).optional(),
  bodyR2Key: z.string().nullable().optional(),
  pdfUrl: z.string().nullable().optional(),
  pdfStatus: z.string().nullable().optional(),
  pdfError: z.string().nullable().optional(),
  xlsxUrl: z.string().nullable().optional(),
  xlsxStatus: z.string().nullable().optional(),
  xlsxError: z.string().nullable().optional(),
  csvUrl: z.string().nullable().optional(),
  csvStatus: z.string().nullable().optional(),
  csvError: z.string().nullable().optional(),
}).catchall(z.unknown());

/** One grouped workflow run (src/services/workflowRuns.ts WorkflowRun). */
export const WorkflowRunSchema = z.object({
  id: z.string(),
  runId: z.string(),
  engineJobId: z.string().nullable().optional(),
  workflow: z.string(),
  family: z.enum([
    "stock", "options", "goal", "discovery", "delivery", "feed",
    "tool", "nlq", "research", "ads", "trading", "other",
  ]),
  title: z.string(),
  source: z.enum(["job-chain", "job-outcome", "report", "schedule"]),
  trigger: z.enum([
    "manual", "scheduled", "triggered", "copilot", "autopilot",
    "webhook", "agent", "unknown",
  ]),
  triggerDetail: z.string(),
  stranded: z.boolean().optional(),
  triggeredBy: z.string().nullable().optional(),
  status: z.enum([
    "queued", "running", "completed", "partial", "failed",
    "skipped", "awaiting", "unknown",
  ]),
  stuck: z.boolean().optional(),
  lifecycle: z.enum(["scheduled", "in-progress", "done", "cancelled"]).optional(),
  schedule: WorkflowRunScheduleSchema.nullable().optional(),
  workflowId: z.string().nullable().optional(),
  scheduleId: z.string().nullable().optional(),
  asyncJobId: z.string().nullable().optional(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  durationMs: z.number().nullable(),
  lastActivityAt: z.string().nullable().optional(),
  heartbeatAgeMs: z.number().nullable().optional(),
  brokerId: z.string().nullable().optional(),
  dataProviderId: z.string().nullable().optional(),
  mode: z.enum(["live", "paper"]).nullable().optional(),
  modeSource: z.enum(["pin", "selection", "inference"]).nullable().optional(),
  accountType: z.string().nullable().optional(),
  accountId: z.string().nullable().optional(),
  bindingScope: z.string().nullable().optional(),
  bindingSource: z.string().nullable().optional(),
  stageCount: z.number(),
  completedStages: z.number(),
  failedStages: z.number(),
  stages: z.array(WorkflowRunStageSchema),
  inputs: z.unknown().optional(),
  outputs: z.unknown().optional(),
  artifacts: z.array(WorkflowRunArtifactSchema),
  deliveryStates: z.record(z.string(), z.string()),
  error: z.string().nullable(),
  documents: WorkflowRunDocumentsSchema.nullable().optional(),
  fanoutCapReason: z.string().nullable(),
  resumedSkippedUnits: z.array(z.string()),
}).catchall(z.unknown());

/** The workflow-runs summary counts. */
export const WorkflowRunsSummarySchema = z.object({
  total: z.number(),
  completed: z.number(),
  partial: z.number(),
  failed: z.number(),
  active: z.number(),
  scheduled: z.number(),
  byTrigger: z.record(z.string(), z.number()),
}).catchall(z.unknown());

/** GET /api/workflow-runs response. `storeErrors` values are a message or a list of messages. */
export const WorkflowRunsListResponseSchema = z.object({
  count: z.number().optional(),
  runs: z.array(WorkflowRunSchema),
  summary: WorkflowRunsSummarySchema.optional(),
  hiddenTraceCount: z.number().optional(),
  totalMatched: z.number().optional(),
  offset: z.number().optional(),
  limit: z.number().optional(),
  storeErrors: z.record(z.string(), z.union([z.string(), z.array(z.string())])).optional(),
  generatedAt: z.string().optional(),
}).catchall(z.unknown());

/** GET /api/workflow-runs query: paging + server-side filters + the binding filter. */
export const WorkflowRunsQuerySchema = z.object({
  limit: z.string().optional(),
  offset: z.string().optional(),
  traces: z.string().optional(),
  trigger: z.string().optional(),
  status: z.string().optional(),
  lifecycle: z.string().optional(),
  schedule: z.string().optional(),
  search: z.string().optional(),
  reports: z.string().optional(),
  family: z.string().optional(),
  jobId: z.string().optional(),
  scheduleId: z.string().optional(),
  broker: z.string().optional(),
  mode: z.string().optional(),
  accountType: z.string().optional(),
  accountId: z.string().optional(),
  bindingScope: z.string().optional(),
});

// #7388 slice 5 — strict per-field schemas for the ops + trading
// bridged routes (src/api/v2/routes/opsRoutes.ts and
// src/api/v2/routes/tradingRoutes.ts); fields the handler only
// sometimes emits are optional. Responses carry
// `.catchall(z.unknown())` transitionally so undocumented handler
// fields still render; requests are strict `z.object({...})`.
//
// Auth-first rule (slice 1, recorded in #7388): on routes whose
// handler authenticates first and enforces presence with its own
// statuses and messages, the route schema documents field
// names/types but does NOT enforce presence — presence stays with
// the handler. That is done here with `.partial()` at the ROUTE
// site (the NLQ slice-1 pattern), never by weakening the schema
// itself, and each such route carries a comment naming the handler
// enforcement. Where a handler enforces a VALUE with its own 400
// message (telemetry verdict, strategy-request enums), the request
// field is a plain `z.string()` with the valid values in
// `.describe()` — an enum would pre-empt the handler's message
// with a ZodError body at the same status. Enums are used only in
// RESPONSE schemas, where the handler can only ever emit those
// values. Broker ids are plain `z.string()` everywhere: the
// handlers resolve the broker from the path/query and refuse an
// unknown one with their own coded message.
//
// Dead declarations kept (slice-2 precedent — deletion is a later
// slice's decision, not this slice's): GET /api/broker/gate, GET
// /api/trading/options/provider-gate, GET + POST /api/watchlists,
// GET + POST /api/environment, GET /api/integrations (no handler
// branch serves any of them anywhere in src/). They stay declared
// with PassthroughResponseSchema and no requestBody, and are named
// in the strict pin's passthrough set. GET /api/options/chains is
// NOT dead: the worker router answers every /api/options/* path
// except flows with the 503 store-unavailable envelope, so it
// carries that envelope as its response schema.
// ---------------------------------------------------------------------------

// --- Navigation availability (handler: src/server/routes/nav.ts) ---

/** GET /api/platform/nav-availability response. */
export const NavAvailabilityResponseSchema = z.object({
  ok: z.literal(true),
  visibleTabs: z.record(z.string(), z.boolean()),
  availablePresets: z.array(z.string()),
  personaDefault: z.string(),
  persona: z.string(),
  tier: z.string(),
  userClass: z.string(),
}).catchall(z.unknown());

// --- Telemetry (handler: src/telemetry/telemetryRoute.ts) ---

/** One metric slice (telemetryPorts MetricSlice). */
export const TelemetryMetricSliceSchema = z.object({
  key: z.string(),
  evaluated: z.number(),
  hits: z.number(),
  hitRate: z.number().nullable(),
  falsificationRate: z.number().nullable(),
}).catchall(z.unknown());

/** One circuit-breaker snapshot (breakerPorts BreakerSnapshot). */
export const TelemetryBreakerSnapshotSchema = z.object({
  providerId: z.string(),
  state: z.enum(["closed", "open", "half-open"]),
  consecutiveFailures: z.number(),
  totalCalls: z.number(),
  totalSuccesses: z.number(),
  totalFailures: z.number(),
  totalTrips: z.number(),
  totalFallbacks: z.number(),
  totalRejected: z.number(),
  openedAtMs: z.number().nullable(),
  lastFailureAtMs: z.number().nullable(),
}).catchall(z.unknown());

/** Retrieval stats snapshot (retrievalStats RetrievalStatsSnapshot). */
export const TelemetryRetrievalStatsSchema = z.object({
  totalRetrievals: z.number(),
  totalDense: z.number(),
  totalGraph: z.number(),
  degradedCount: z.number(),
  lastCompletedAtMs: z.number().nullable(),
}).catchall(z.unknown());

/** Gateway stats snapshot (gatewayPorts GatewayStatsSnapshot). */
export const TelemetryGatewayStatsSchema = z.object({
  requests: z.number(),
  cacheHits: z.number(),
  fallbacks: z.number(),
  failures: z.number(),
  rateLimited: z.number(),
  attemptsByModel: z.record(z.string(), z.number()),
}).catchall(z.unknown());

/** One provider's enrichment quality (enrichmentPorts ProviderQuality). */
export const EnrichmentProviderQualitySchema = z.object({
  runs: z.number(),
  successes: z.number(),
  failures: z.number(),
  barsFetched: z.number(),
  coveragePct: z.number(),
}).catchall(z.unknown());

// NOTE (rebase onto slice 4): slice 5 also defined EnrichmentQualitySummarySchema
// here; dropped as a duplicate of slice 4's definition above (identical scalar
// fields; byProvider differs only inline-object vs the named
// EnrichmentProviderQualitySchema ref just above — slice 4's form is kept to
// preserve declaration order for its consumers). EnrichmentProviderQualitySchema
// stays as the named ProviderQuality shape.

/** GET /api/telemetry/summary response. */
export const TelemetrySummaryResponseSchema = z.object({
  tenantId: z.string(),
  realizations: z.object({
    total: z.number(),
  }).catchall(z.unknown()),
  metrics: z.object({
    byThesis: z.array(TelemetryMetricSliceSchema),
    byAgent: z.array(TelemetryMetricSliceSchema),
    byStructure: z.array(TelemetryMetricSliceSchema),
    byRegime: z.array(TelemetryMetricSliceSchema),
    byMonth: z.array(TelemetryMetricSliceSchema),
  }).catchall(z.unknown()),
  activeCalibrations: z.array(z.object({
    actorKey: z.string(),
    promptKey: z.string(),
    note: z.string(),
    appliedAtMs: z.number().nullable(),
  }).catchall(z.unknown())),
  breakerHealth: z.array(TelemetryBreakerSnapshotSchema),
  retrieval: TelemetryRetrievalStatsSchema,
  gateway: TelemetryGatewayStatsSchema.optional(),
  enrichment: EnrichmentQualitySummarySchema.optional(),
}).catchall(z.unknown());

/**
 * GET /api/telemetry/decisions query. All optional: the handler
 * 400s an unknown `status` with its own message (auth-first rule —
 * presence and value stay with the handler).
 */
export const TelemetryDecisionsQuerySchema = z.object({
  status: z.string().optional(),
  actorKey: z.string().optional(),
  promptKey: z.string().optional(),
});

/** One calibration decision row (telemetryPorts CalibrationDecisionRow). */
export const CalibrationDecisionRowSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  actorKey: z.string(),
  promptKey: z.string(),
  dimension: z.enum(["thesis", "agent", "structure", "regime", "month"]),
  sliceKey: z.string(),
  snapshot: TelemetryMetricSliceSchema,
  falsifyingOutcomeIds: z.array(z.string()),
  calibrationNote: z.string(),
  proposedBy: z.string(),
  proposedAtMs: z.number(),
  status: z.enum(["proposed", "approved", "rejected", "applied", "superseded", "expired"]),
  decidedBy: z.string().nullable().optional(),
  decidedAtMs: z.number().nullable().optional(),
  appliedBy: z.string().nullable().optional(),
  appliedAtMs: z.number().nullable().optional(),
  priorNote: z.string().nullable().optional(),
}).catchall(z.unknown());

/** GET /api/telemetry/decisions response. */
export const TelemetryDecisionsResponseSchema = z.object({
  count: z.number(),
  decisions: z.array(CalibrationDecisionRowSchema),
}).catchall(z.unknown());

/**
 * POST /api/telemetry/decisions/{id}/decide body. The handler 400s
 * any verdict other than approved/rejected with its own message, so
 * the field is a plain string with the valid values in `.describe()`
 * (slice-4 value-enforcement rule); the route site applies
 * `.partial()` so presence stays with the handler.
 */
export const TelemetryDecideBodySchema = z.object({
  verdict: z.string().describe("approved | rejected"),
});

/** POST /api/telemetry/decisions/{id}/decide response. */
export const TelemetryDecideResponseSchema = z.object({
  decision: CalibrationDecisionRowSchema,
}).catchall(z.unknown());

/**
 * POST /api/telemetry/reconcile response (telemetryRoute
 * TelemetryReconcileReport). The route carries no requestBody:
 * its handler reads no body.
 */
export const TelemetryReconcileResponseSchema = z.object({
  userLogin: z.string(),
  total: z.number(),
  alreadyRecorded: z.number(),
  imported: z.number(),
  deferred: z.number(),
  pendingSkipped: z.number(),
  calibrationsCreated: z.number().optional(),
  calibrationError: z.string().nullable().optional(),
}).catchall(z.unknown());

// --- Audit history (handler: src/data/auditReportRoute.ts) ---

/**
 * GET /api/audit/history query. The handler 400s a missing
 * `chainId` with its own message (auth-first rule — presence stays
 * with the handler).
 */
export const AuditHistoryQuerySchema = z.object({
  chainId: z.string().optional(),
});

/** GET /api/audit/history response. */
export const AuditHistoryResponseSchema = z.object({
  chainId: z.string(),
  events: z.array(z.object({
    eventKind: z.string(),
    subjectType: z.string(),
    subjectId: z.string(),
    actor: z.string(),
    detailJson: z.string(),
    occurredAtMs: z.number(),
  }).catchall(z.unknown())),
}).catchall(z.unknown());

// --- Id resolution (handler: src/server/routes/handlers/idResolve.ts) ---

/**
 * GET /api/ids/resolve query. Mirrors the /api/v2 route's
 * V2ResolveIdQuerySchema with presence left to the handler (the
 * handler 400s a missing/empty `id` with its own message).
 */
export const IdsResolveQuerySchema = z.object({
  id: z.string().optional(),
});

/**
 * GET /api/ids/resolve response — the id resolution itself
 * (idResolution toIdResolution), NOT the /api/v2 wrapper shape
 * (ok/storeAvailable/resolution): this handler returns the
 * resolution object directly.
 */
export const IdsResolveResponseSchema = z.object({
  found: z.boolean(),
  kind: z.enum(["unknown", "alias", "derived", "run"]),
  id: z.string(),
  canonicalId: z.string().optional(),
  runId: z.string().optional(),
  level: z.string().optional(),
  type: z.string().nullable().optional(),
  family: z.string().optional(),
  jobKind: z.string().optional(),
  trigger: z.string().optional(),
  createdAt: z.string().optional(),
  alias: z.string().optional(),
}).catchall(z.unknown());

// --- Schema introspection (handler: src/server/routes/handlers/schema.ts) ---

/** One table's metadata (client/chat/types TableMetadataItem). */
export const SchemaTableMetadataSchema = z.object({
  name: z.string(),
  description: z.string(),
  rowCount: z.number(),
  columns: z.array(z.object({
    name: z.string(),
    type: z.string(),
    isPrimary: z.boolean(),
  }).catchall(z.unknown())),
}).catchall(z.unknown());

/** GET /api/schema/tables response. */
export const SchemaTablesResponseSchema = z.object({
  count: z.number(),
  tables: z.array(SchemaTableMetadataSchema),
}).catchall(z.unknown());

/**
 * POST /api/schema/query body. The handler defaults `table` to the
 * categories table and clamps limit/offset itself; the route site
 * applies `.partial()` so presence stays with the handler.
 */
export const SchemaQueryBodySchema = z.object({
  table: z.string(),
  search: z.string(),
  limit: z.number(),
  offset: z.number(),
});

/** POST /api/schema/query response — table rows, newest first. */
export const SchemaQueryResponseSchema = z.object({
  tableName: z.string(),
  total: z.number(),
  rows: z.array(z.object({}).catchall(z.unknown())),
}).catchall(z.unknown());

// --- Admin tenants + KV wipe (handlers: adminTenantQueues.ts, kvWipe.ts) ---

/** GET /api/admin/tenants response. */
export const AdminTenantsResponseSchema = z.object({
  tenants: z.array(z.object({
    tenantId: z.string(),
    memberCount: z.number(),
  }).catchall(z.unknown())),
}).catchall(z.unknown());

/**
 * POST /api/maintenance/kv-wipe body. `rows` names the wipeable
 * row kinds; the handler refuses an unconfirmed wipe with its own
 * shape, so the route site applies `.partial()`.
 */
export const KvWipeBodySchema = z.object({
  rows: z.array(z.string()),
  confirm: z.boolean(),
});

/** POST /api/maintenance/kv-wipe response. */
export const KvWipeResponseSchema = z.object({
  confirmed: z.boolean(),
  confirmRequired: z.boolean().optional(),
  rows: z.array(z.object({
    row: z.string(),
    count: z.number(),
    coupled: z.boolean().optional(),
    error: z.string().optional(),
  }).catchall(z.unknown())),
}).catchall(z.unknown());

// --- Usage-events reconcile (handler: src/services/privacyReconcileService.ts) ---

/**
 * POST /api/ops/usage-events-reconcile body. `instance` selects
 * the source instance; the route site applies `.partial()` so
 * presence stays with the handler.
 */
export const UsageEventsReconcileBodySchema = z.object({
  instance: z.string(),
  limit: z.number(),
});

/** POST /api/ops/usage-events-reconcile response (SupraLin ReconcileUsageEventsResult). */
export const UsageEventsReconcileResponseSchema = z.object({
  checked: z.number(),
  reconciled: z.number(),
  alreadyCurrent: z.number(),
  tenantDeterministic: z.number(),
  tenantApproximate: z.number(),
  tenantUnattributed: z.number(),
  prunedDo: z.number(),
  prunedMirror: z.number(),
  errors: z.array(z.object({
    id: z.string(),
    error: z.string(),
  }).catchall(z.unknown())),
  refused: z.string().optional(),
}).catchall(z.unknown());

// --- OTel ingestion, archive, config, SLO (handlers: otel.ts, otelArchive.ts, otelConfig.ts, otelSlo.ts) ---

/**
 * POST /api/otel/v1/logs body — one OTLP JSON logs payload. The
 * handler parses the raw body and requires the `resourceLogs`
 * array; each entry is an OTLP ResourceLogs record, carried as a
 * loose object (its inner shape is the OTLP contract, not this
 * platform's). The route site applies `.partial()` so presence
 * stays with the handler.
 */
export const OtelLogsBodySchema = z.object({
  resourceLogs: z.array(z.object({}).catchall(z.unknown())),
});

/** POST /api/otel/v1/logs response (ingestion receipt). */
export const OtelLogsResponseSchema = z.object({
  received: z.boolean(),
  stored: z.boolean(),
  key: z.string().optional(),
  fallback: z.string().optional(),
  error: z.string().optional(),
  code: z.string().optional(),
}).catchall(z.unknown());

/**
 * GET /api/otel/v1/archive query. `limit` is clamped by the
 * handler; the route site applies no presence (both optional).
 */
export const OtelArchiveQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.string().optional(),
});

/** One archived object (otelArchive OtelArchiveObjectInfo). */
export const OtelArchiveObjectSchema = z.object({
  key: z.string(),
  date: z.string(),
  signal: z.string(),
  sizeBytes: z.number(),
  lines: z.number(),
}).catchall(z.unknown());

/** GET /api/otel/v1/archive response. */
export const OtelArchiveResponseSchema = z.object({
  archivingEnabled: z.boolean(),
  objects: z.array(OtelArchiveObjectSchema),
  truncated: z.boolean(),
  cursor: z.string().optional(),
  pageSize: z.number(),
  maxObjects: z.number(),
}).catchall(z.unknown());

/**
 * GET /api/otel/v1/archive/object query. The handler serves the
 * named object's bytes (not JSON), so the route carries
 * PassthroughResponseSchema; the query documents the key.
 */
export const OtelArchiveObjectQuerySchema = z.object({
  key: z.string().optional(),
});

/** One OTel catalog entry (otelMessages ObsCatalogEntry). */
export const OtelCatalogEntrySchema = z.object({
  code: z.string(),
  name: z.string(),
  template: z.string(),
  severity: z.enum(["info", "warning", "error", "critical"]),
}).catchall(z.unknown());

/** One overridable config key (otelConfigPort OtelRuntimeOverrideKey). */
export const OtelConfigKeySchema = z.object({
  key: z.string(),
  kind: z.enum(["boolean", "exporter", "level", "sampling", "positiveInt", "nonNegativeInt", "ratio", "severity"]),
  description: z.string(),
  envName: z.string().optional(),
}).catchall(z.unknown());

/** One stored runtime override (otelConfigPort OtelRuntimeOverrideRecord). */
export const OtelRuntimeOverrideSchema = z.object({
  key: z.string(),
  value: z.unknown(),
  version: z.number(),
  updatedBy: z.string(),
  updatedAtMs: z.number(),
  reason: z.string(),
}).catchall(z.unknown());

/** GET /api/otel/v1/config response. */
export const OtelConfigResponseSchema = z.object({
  catalog: z.array(OtelCatalogEntrySchema),
  keys: z.array(OtelConfigKeySchema),
  overrides: z.array(OtelRuntimeOverrideSchema),
  effective: z.record(z.string(), z.object({
    value: z.unknown(),
    source: z.string(),
  }).catchall(z.unknown())),
}).catchall(z.unknown());

/**
 * POST /api/otel/v1/config body. The handler 400s a missing `key`
 * with its own message; the route site applies `.partial()` so
 * presence stays with the handler. `value` is the override's raw
 * JSON value, normalized by its key's kind server-side.
 */
export const OtelConfigBodySchema = z.object({
  key: z.string(),
  value: z.unknown(),
  reason: z.string(),
});

/** POST /api/otel/v1/config response. */
export const OtelConfigWriteResponseSchema = z.object({
  record: OtelRuntimeOverrideSchema,
}).catchall(z.unknown());

/**
 * GET /api/otel/v1/slo query. The handler defaults `tenantId` to
 * the primary tenant; presence stays with the handler.
 */
export const OtelSloQuerySchema = z.object({
  tenantId: z.string().optional(),
});

/** GET /api/otel/v1/slo response. */
export const OtelSloResponseSchema = z.object({
  tenantId: z.string(),
  evaluatedAtMs: z.number(),
  sample: z.object({
    totalRequests: z.number(),
    failedRequests: z.number(),
    // The count of latency samples behind the p95, not the samples
    // themselves (otelMetricsRecorder stamps the length).
    latencySamples: z.number(),
  }).catchall(z.unknown()),
  uptime: z.object({
    status: z.enum(["within", "breached", "unconfigured", "no-data"]),
    value: z.number().nullable(),
    target: z.number().nullable(),
  }).catchall(z.unknown()),
  p95Latency: z.object({
    status: z.enum(["within", "breached", "unconfigured", "no-data"]),
    valueMs: z.number().nullable(),
    targetMs: z.number().nullable(),
  }).catchall(z.unknown()),
}).catchall(z.unknown());

// --- Browser snapshots (handler: src/services/browserAgent.ts) ---

/**
 * POST /api/browser/snapshot body. The handler defaults the
 * caption/channel from the environment; the route site applies
 * `.partial()` so presence stays with the handler.
 */
export const BrowserSnapshotBodySchema = z.object({
  url: z.string(),
  webhookUrl: z.string(),
  caption: z.string(),
  channel: z.string(),
});

/** POST /api/browser/snapshot response. */
export const BrowserSnapshotResponseSchema = z.object({
  success: z.boolean(),
  url: z.string(),
  error: z.string().optional(),
  timestamp: z.string(),
}).catchall(z.unknown());

/**
 * One transaction snapshot (types TransactionSnapData). The
 * handler accepts the transaction inline or under `transaction`;
 * `action`, `orderType` and `status` are open strings (the
 * handler validates the symbol itself and 400s without one).
 */
export const TransactionSnapDataSchema = z.object({
  transactionId: z.string(),
  symbol: z.string(),
  action: z.string(),
  quantity: z.number(),
  price: z.number().optional(),
  orderType: z.string().optional(),
  status: z.string(),
  totalValue: z.number().optional(),
  environment: z.string().optional(),
  accountKey: z.string().optional(),
  commission: z.number().optional(),
  timestamp: z.string().optional(),
  humanApproved: z.boolean().optional(),
}).catchall(z.unknown());

/**
 * POST /api/browser/transaction-snap body. The handler reads
 * `body.transaction || body`, so the transaction fields may ride
 * at the top level; the route site applies `.partial()`. The nested
 * transaction is `.partial()` too: the handler auth-checks FIRST
 * (401 before any body validation) and only then 400s a transaction
 * without a symbol with its own message — a partial transaction must
 * reach the handler, not 400 at the validator
 * (tests/browser_snapshot_auth.test.ts posts `{transaction: {symbol}}`
 * unauthenticated and expects 401).
 */
export const BrowserTransactionSnapBodySchema = z.object({
  transaction: TransactionSnapDataSchema.partial().optional(),
  transactionId: z.string().optional(),
  symbol: z.string().optional(),
  action: z.string().optional(),
  quantity: z.number().optional(),
  price: z.number().optional(),
  orderType: z.string().optional(),
  status: z.string().optional(),
  totalValue: z.number().optional(),
  environment: z.string().optional(),
  accountKey: z.string().optional(),
  commission: z.number().optional(),
  timestamp: z.string().optional(),
  humanApproved: z.boolean().optional(),
  webhookUrl: z.string().optional(),
  channel: z.string().optional(),
  caption: z.string().optional(),
});

/** POST /api/browser/transaction-snap response (BrowserAgentSnapResult). */
export const BrowserTransactionSnapResponseSchema = z.object({
  success: z.boolean(),
  transactionId: z.string().optional(),
  symbol: z.string().optional(),
  url: z.string().optional(),
  slackWebhookUrl: z.string().optional(),
  channel: z.string().optional(),
  caption: z.string().optional(),
  screenshotBase64: z.string().optional(),
  error: z.string().optional(),
  timestamp: z.string(),
}).catchall(z.unknown());

// --- API keys (handler: src/supra/suprasec/doors/authHandlers.ts, security/apiKeys.ts) ---

/** One key's public metadata (security/apiKeys ApiKeyMetadata). */
export const ApiKeyMetadataSchema = z.object({
  id: z.string(),
  label: z.string(),
  prefix: z.string(),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
}).catchall(z.unknown());

/** DELETE /api/v2/sec/api-keys/{id} response. */
export const ApiKeyRevokeResponseSchema = z.object({
  ok: z.boolean(),
}).catchall(z.unknown());

/** POST /api/v2/sec/admin/service-user/revoke response. */
export const IaaaServiceUserRevokeResponseSchema = z.object({
  ok: z.boolean().optional(),
  revoked: z.array(z.string()).optional(),
}).catchall(z.unknown());

/** GET /api/v2/sec/api-keys response. */
export const ApiKeysResponseSchema = z.object({
  keys: z.array(ApiKeyMetadataSchema),
}).catchall(z.unknown());

/**
 * POST /api/v2/sec/api-keys body. The handler defaults a missing label
 * to ""; the route site applies `.partial()` so presence stays
 * with the handler.
 */
export const ApiKeyMintBodySchema = z.object({
  label: z.string(),
});

/**
 * POST /api/v2/sec/api-keys response — the minted key and its plaintext
 * secret, returned exactly once (the handler answers 201; the
 * spec documents the body under 200, the saga-202 precedent).
 */
export const ApiKeyMintResponseSchema = z.object({
  key: z.string(),
  secret: z.string(),
}).catchall(z.unknown());

// --- Ops path parameters ({param} routes) ---

/** POST /api/telemetry/decisions/{id}/decide */
export const TelemetryDecisionIdParamsSchema = z.object({
  id: z.string(),
});

// --- Broker reads (handler: src/server/routes/handlers/brokerReads.ts) ---

/**
 * GET /api/broker/quote query. The handler 400s a missing `symbol`
 * with its own message (auth-first rule — presence stays with the
 * handler).
 */
export const BrokerQuoteQuerySchema = z.object({
  symbol: z.string().optional(),
});

/**
 * GET /api/broker/accounts + GET /api/broker/positions response.
 * `result` is the selected platform's account/position list
 * (account/position records, shape-owned by the platform).
 */
export const BrokerReadResultResponseSchema = z.object({
  broker: z.string(),
  environment: z.string(),
  result: z.array(z.object({}).catchall(z.unknown())),
}).catchall(z.unknown());

/** GET /api/broker/status response. */
export const BrokerStatusResponseSchema = z.object({
  broker: z.string(),
  environment: z.string(),
  status: z.object({}).catchall(z.unknown()),
}).catchall(z.unknown());

/** GET /api/broker/quote response. */
export const BrokerQuoteResponseSchema = z.object({
  broker: z.string(),
  environment: z.string(),
  symbol: z.string(),
  quote: z.object({}).catchall(z.unknown()),
}).catchall(z.unknown());

/**
 * GET /api/broker/orders response — the stored order drafts, each
 * stamped with its payload hash. `orders` is the legacy listing
 * shape the client still reads as a fallback; the handler today
 * returns `trades` only.
 */
export const BrokerOrdersResponseSchema = z.object({
  count: z.number(),
  trades: z.array(z.object({}).catchall(z.unknown())),
  orders: z.array(z.object({}).catchall(z.unknown())).optional(),
}).catchall(z.unknown());

/** One position risk row (portfolioRisk PositionRiskRow). */
export const PositionRiskRowSchema = z.object({
  symbol: z.string(),
  kind: z.enum(["equity", "option"]),
  signedQuantity: z.number(),
  deltaShares: z.number().nullable(),
  deltaDollars: z.number().nullable(),
  betaWeightedDeltaDollars: z.number().nullable(),
  betaWeightedSpyShares: z.number().nullable(),
  gammaSharesPerDollar: z.number().nullable(),
  thetaDollarsPerDay: z.number().nullable(),
  vegaDollarsPerVolPoint: z.number().nullable(),
  rhoDollarsPerRatePoint: z.number().nullable(),
  beta: z.number().nullable(),
  betaSource: z.string(),
  definedMaxLoss: z.number().nullable(),
}).catchall(z.unknown());

/** Portfolio risk totals (portfolioRisk PortfolioRiskTotals). */
export const PortfolioRiskTotalsSchema = z.object({
  deltaShares: z.number(),
  deltaDollars: z.number(),
  betaWeightedDeltaDollars: z.number().nullable(),
  betaWeightedSpyShares: z.number().nullable(),
  gammaSharesPerDollar: z.number(),
  thetaDollarsPerDay: z.number(),
  vegaDollarsPerVolPoint: z.number(),
  rhoDollarsPerRatePoint: z.number(),
  definedMaxLoss: z.number(),
  definedMaxLossPctOfNav: z.number().nullable(),
  betaCoverage: z.object({
    covered: z.number(),
    total: z.number(),
    computedLive: z.number(),
    unavailable: z.number(),
  }).catchall(z.unknown()),
}).catchall(z.unknown());

/** GET /api/broker/portfolio-risk response (portfolioRisk PortfolioRiskReport). */
export const PortfolioRiskResponseSchema = z.object({
  broker: z.string(),
  environment: z.string(),
  asOf: z.string(),
  nav: z.number(),
  spyPrice: z.number().nullable(),
  totals: PortfolioRiskTotalsSchema,
  rows: z.array(PositionRiskRowSchema),
  excluded: z.array(z.object({
    symbol: z.string(),
    reason: z.string(),
  }).catchall(z.unknown())),
  partial: z.array(z.object({
    symbol: z.string(),
    reason: z.string(),
  }).catchall(z.unknown())),
  undefinedRiskPositions: z.array(z.string()),
}).catchall(z.unknown());

// --- Broker connect / disconnect (handler: src/server/routes/handlers/brokerConnect.ts) ---

/** Broker connect/disconnect routes ({broker} only). */
export const BrokerConnectParamsSchema = z.object({
  broker: z.string(),
});

/**
 * GET /api/broker/connect/{broker} query. The handler reads
 * `environment` first, then `side`, to resolve the credential
 * side; both are plain strings (the handler resolves an invalid
 * value to its default).
 */
export const BrokerConnectQuerySchema = z.object({
  environment: z.string().optional(),
  side: z.string().optional(),
});

/**
 * GET /api/broker/connect/{broker} response — the stored
 * credential status. The two served brokers share the
 * configured/signedIn/source family; the public-credential read
 * adds its token-set fields, all optional here.
 */
export const BrokerConnectStatusResponseSchema = z.object({
  broker: z.string(),
  side: z.string().optional(),
  configured: z.boolean(),
  signedIn: z.boolean(),
  source: z.string(),
  keyIdLast4: z.string().nullable().optional(),
  storedAt: z.string().nullable().optional(),
  method: z.string().optional(),
  tokenHint: z.string().optional(),
  mcpUrl: z.string().optional(),
  verified: z.boolean().optional(),
  verifiedAt: z.string().optional(),
  toolCount: z.number().optional(),
  tools: z.array(z.string()).optional(),
}).catchall(z.unknown());

/**
 * POST /api/broker/connect/{broker} body. The handler 400s a
 * missing key id / secret key with its own messages; the route
 * site applies `.partial()` so presence stays with the handler.
 * The public-credential paste is NOT handled here (it lives at
 * the public connect route), so this body documents the
 * credential-pair submit only.
 */
export const BrokerConnectBodySchema = z.object({
  apiKey: z.string(),
  secretKey: z.string(),
  environment: z.string(),
  side: z.string(),
});

/** POST /api/broker/connect/{broker} response. */
export const BrokerConnectResponseSchema = z.object({
  broker: z.string(),
  side: z.string(),
  configured: z.boolean(),
  signedIn: z.boolean(),
  source: z.string(),
  keyIdLast4: z.string(),
  storedAt: z.string(),
  accountId: z.string().optional(),
}).catchall(z.unknown());

/** POST /api/broker/disconnect/{broker} response. */
export const BrokerDisconnectResponseSchema = z.object({
  broker: z.string(),
  side: z.string(),
  disconnected: z.boolean(),
  configured: z.boolean(),
  signedIn: z.boolean(),
  source: z.string(),
  keyIdLast4: z.string().nullable().optional(),
}).catchall(z.unknown());

// --- Broker orders (handler: src/server/routes/handlers/brokerOrders.ts, via the broker order worker API) ---

/**
 * One option contract leg on an order body. The handler infers
 * the asset class from legs whose security type is the option
 * marker; legs are otherwise passed through to the platform.
 */
export const BrokerOrderLegSchema = z.object({
  securityType: z.string(),
}).catchall(z.unknown());

/**
 * POST /api/broker/order/preview body. The handler validates the
 * broker, asset class, action, time-in-force and account binding
 * with its own coded 400/409 messages; the route site applies
 * `.partial()` so presence and values stay with the handler.
 * `orderAction`/`action`, `accountId`/`accountKey` are the two
 * accepted spellings for the same fields.
 */
export const BrokerOrderPreviewBodySchema = z.object({
  broker: z.string(),
  mode: z.string(),
  symbol: z.string(),
  quantity: z.number(),
  orderAction: z.string(),
  action: z.string(),
  orderType: z.string(),
  limitPrice: z.union([z.string(), z.number()]),
  stopPrice: z.union([z.string(), z.number()]),
  timeInForce: z.string(),
  optionLegs: z.array(BrokerOrderLegSchema),
  assetClass: z.string(),
  strategyNetDebit: z.number(),
  accountId: z.string(),
  accountKey: z.string(),
  accountType: z.string(),
  bindingScope: z.string(),
});

/**
 * POST /api/broker/order/preview response — the previewed draft
 * (platform preview + broker + policy verdict + expiry arm).
 * The policy verdict is the autopilot envelope verdict object,
 * shape-owned by the autopilot module.
 */
export const BrokerOrderPreviewResponseSchema = z.object({
  orderId: z.string(),
  symbol: z.string(),
  orderAction: z.string(),
  quantity: z.number(),
  orderType: z.string(),
  estimatedPrice: z.number().optional(),
  estimatedTotal: z.number().optional(),
  proposerDid: z.string().optional(),
  broker: z.string().optional(),
  optionLegs: z.array(BrokerOrderLegSchema).optional(),
  strategyNetDebit: z.number().optional(),
  policyVerdict: z.object({}).catchall(z.unknown()).optional(),
  expirationScheduleId: z.string().optional(),
  expiresAt: z.string().optional(),
}).catchall(z.unknown());

/**
 * POST /api/broker/order/execute body. The handler 400s a missing
 * orderId and a decision other than approved/rejected with its own
 * messages; the route site applies `.partial()` so presence and
 * values stay with the handler.
 */
export const BrokerOrderExecuteBodySchema = z.object({
  orderId: z.string(),
  draftId: z.string(),
  decision: z.string().describe("approved | rejected"),
  broker: z.string(),
  action: z.string(),
  symbol: z.string(),
  quantity: z.number(),
  orderType: z.string(),
  limitPrice: z.union([z.string(), z.number()]),
  previewId: z.string(),
});

/**
 * POST /api/broker/order/execute response (types
 * BrokerOrderExecutionResult, plus the executing broker). The
 * rejection tail answers the same shape with status "rejected".
 */
export const BrokerOrderExecuteResponseSchema = z.object({
  success: z.boolean(),
  orderId: z.string(),
  executionId: z.string().optional(),
  brokerOrderRef: z.string().optional(),
  authorizerDid: z.string().optional(),
  status: z.enum(["executed", "submitted", "rejected", "failed"]).optional(),
  symbol: z.string().optional(),
  action: z.string().optional(),
  quantity: z.number().optional(),
  executionPrice: z.number().optional(),
  totalSettled: z.number().optional(),
  didAttestation: z.object({
    proposerDid: z.string(),
    authorizerDid: z.string(),
    signature: z.string(),
  }).catchall(z.unknown()).optional(),
  message: z.string().optional(),
  timestamp: z.string().optional(),
  broker: z.string().optional(),
}).catchall(z.unknown());

/**
 * POST /api/broker/order/cancel body. The handler 400s a missing
 * orderId with its own message; the route site applies
 * `.partial()` so presence stays with the handler.
 */
export const BrokerOrderCancelBodySchema = z.object({
  orderId: z.string(),
  id: z.string(),
  reason: z.string(),
});

/**
 * POST /api/broker/order/cancel response — the cancel receipt
 * (platform receipt + order id + timestamp).
 */
export const BrokerOrderCancelResponseSchema = z.object({
  success: z.boolean(),
  orderId: z.string(),
  timestamp: z.string(),
  target: z.object({}).catchall(z.unknown()).optional(),
  message: z.string().optional(),
}).catchall(z.unknown());

// --- Options chains 503 envelope (handler: src/server/routes/brokerScreenerWorkerApi.ts) ---

/**
 * GET /api/options/chains response. The worker router answers
 * every /api/options/* path except flows with this named 503
 * until the D1 options-run store lands — the route documents the
 * envelope the caller actually receives.
 */
export const OptionsChainsUnavailableResponseSchema = z.object({
  error: z.string(),
  code: z.string(),
}).catchall(z.unknown());

// --- Omnichannel trading: email, Slack, voice (handler: src/server/routes/trading.ts) ---

/**
 * POST /api/trading/email/inbound body — the inbound email
 * payload (types InboundEmailPayload). The route site applies
 * `.partial()` so presence stays with the handler.
 */
export const TradingEmailInboundBodySchema = z.object({
  from: z.string(),
  to: z.string(),
  subject: z.string(),
  text: z.string(),
  html: z.string(),
  messageId: z.string(),
  authenticationResults: z.string(),
});

/** POST /api/trading/email/inbound response (types EmailTradingResult). */
export const TradingEmailInboundResponseSchema = z.object({
  success: z.boolean(),
  actionType: z.enum(["quote", "screener", "preview", "approval", "rejection", "portfolio", "general", "error", "refusal"]),
  from: z.string(),
  to: z.string(),
  responseSubject: z.string(),
  responseHtml: z.string(),
  responseText: z.string(),
  orderId: z.string().optional(),
  orderStatus: z.string().optional(),
  proposerDid: z.string(),
  authorizerDid: z.string().optional(),
  timestamp: z.string(),
}).catchall(z.unknown());

/**
 * POST /api/trading/slack/test body — a Slack event envelope,
 * forwarded as-is to the agent's Slack event handler. The
 * `event` is the Slack event record (type/text/channel/user/ts
 * plus the event's own fields), carried as a loose object.
 */
export const TradingSlackTestBodySchema = z.object({
  type: z.string(),
  event: z.object({}).catchall(z.unknown()),
});

/** POST /api/trading/slack/test response (types SlackEventResult). */
export const TradingSlackTestResponseSchema = z.object({
  handled: z.boolean(),
  actionType: z.enum(["quote", "screener", "options_research", "preview", "approval", "rejection", "portfolio", "general", "challenge", "ignored", "snap", "refusal", "link"]),
  response: z.object({}).catchall(z.unknown()).optional(),
  orderId: z.string().optional(),
  challenge: z.string().optional(),
  proposerDid: z.string().optional(),
  authorizerDid: z.string().optional(),
  timestamp: z.string(),
}).catchall(z.unknown());

/**
 * POST /api/trading/slack/link body. The code names the Slack
 * user; the session names the account — no request field can
 * name the login. The route site applies `.partial()`.
 */
export const TradingSlackLinkBodySchema = z.object({
  code: z.string(),
});

/** POST /api/trading/slack/link response (channels/intake ConfirmSlackLinkResult). */
export const TradingSlackLinkResponseSchema = z.object({
  ok: z.boolean(),
  teamId: z.string().optional(),
  userId: z.string().optional(),
  login: z.string().optional(),
  tier: z.string().optional(),
  error: z.string().optional(),
}).catchall(z.unknown());

/**
 * POST /api/trading/voice/turn + POST /api/trading/voice/test
 * body (types VoiceTradingTurnRequest). The route site applies
 * `.partial()` so presence stays with the handler.
 */
export const TradingVoiceTurnBodySchema = z.object({
  transcript: z.string(),
  rawTranscript: z.string(),
  audioBase64: z.string(),
  audioFormat: z.string().describe("pcm16 | wav | mp3 | opus"),
  sampleRate: z.number(),
  sessionId: z.string(),
  userLogin: z.string(),
  sourceTab: z.string(),
  broker: z.string(),
});

/** POST /api/trading/voice/turn response (types VoiceTradingTurnResponse). */
export const TradingVoiceTurnResponseSchema = z.object({
  success: z.boolean(),
  spokenText: z.string(),
  displayMarkdown: z.string(),
  actionType: z.enum(["quote", "screener", "options_screener", "options_research", "watchlist", "preview", "approval", "rejection", "portfolio", "schedule", "agentic_payment", "capabilities", "general", "error"]),
  orderId: z.string().optional(),
  orderDraft: z.object({}).catchall(z.unknown()).optional(),
  orderStatus: z.enum(["previewed", "executed", "rejected", "not_found"]).optional(),
  brokerOrderRef: z.string().optional(),
  marketQuote: z.object({}).catchall(z.unknown()).optional(),
  screenedStocks: z.array(z.object({}).catchall(z.unknown())).optional(),
  audioBase64: z.string().optional(),
  audioFormat: z.string().optional(),
  metrics: z.object({
    sttMs: z.number().optional(),
    llmMs: z.number().optional(),
    ttsMs: z.number().optional(),
  }).catchall(z.unknown()).optional(),
  proposerDid: z.string(),
  authorizerDid: z.string().optional(),
  timestamp: z.string(),
}).catchall(z.unknown());

/** GET /api/trading/voice/greeting response. */
export const TradingVoiceGreetingResponseSchema = z.object({
  spokenText: z.string(),
  displayMarkdown: z.string(),
}).catchall(z.unknown());

// --- Options catalog + config (handler: the options routes handler) ---

/** One catalog strategy row. */
export const OptionsCatalogStrategySchema = z.object({
  id: z.string(),
  name: z.string(),
  label: z.string(),
  category: z.string(),
  description: z.string(),
  aliases: z.array(z.string()),
  theses: z.array(z.string()),
  usesStock: z.boolean(),
  multiExpiry: z.boolean(),
}).catchall(z.unknown());

/** GET /api/trading/options/catalog response. */
export const OptionsCatalogResponseSchema = z.object({
  success: z.boolean(),
  count: z.number(),
  total: z.number(),
  strategies: z.array(OptionsCatalogStrategySchema),
  aliases: z.array(z.string()),
  demoCalibratedChainsEnabled: z.boolean(),
}).catchall(z.unknown());

/**
 * The options configuration document (config EtapiConfig): its
 * eleven sections, each a settings object shape-owned by its
 * section module. The document is read and written whole; the
 * sections are named here so a reader can see the document's
 * shape without opening the config module.
 */
export const OptionsConfigDocumentSchema = z.object({
  screener: z.object({}).catchall(z.unknown()),
  strategyEngine: z.object({}).catchall(z.unknown()),
  opportunityScanner: z.object({}).catchall(z.unknown()),
  discovery: z.object({}).catchall(z.unknown()),
  llmIdeas: z.object({}).catchall(z.unknown()),
  client: z.object({}).catchall(z.unknown()),
  cache: z.object({}).catchall(z.unknown()),
  ai: z.object({}).catchall(z.unknown()),
  voice: z.object({}).catchall(z.unknown()),
  tradingConstraints: z.object({}).catchall(z.unknown()),
  externalApis: z.object({}).catchall(z.unknown()),
}).catchall(z.unknown());

/** GET /api/trading/options/config response. */
export const OptionsConfigResponseSchema = z.object({
  success: z.boolean(),
  environment: z.string(),
  config: OptionsConfigDocumentSchema,
}).catchall(z.unknown());

/**
 * POST /api/trading/options/config body. `overrides` is a partial
 * config document (any subset of sections, each a partial
 * section); `reset` restores defaults. The route site applies
 * `.partial()` so presence stays with the handler.
 */
export const OptionsConfigBodySchema = z.object({
  reset: z.boolean(),
  overrides: z.object({
    screener: z.object({}).catchall(z.unknown()).optional(),
    strategyEngine: z.object({}).catchall(z.unknown()).optional(),
    opportunityScanner: z.object({}).catchall(z.unknown()).optional(),
    discovery: z.object({}).catchall(z.unknown()).optional(),
    llmIdeas: z.object({}).catchall(z.unknown()).optional(),
    client: z.object({}).catchall(z.unknown()).optional(),
    cache: z.object({}).catchall(z.unknown()).optional(),
    ai: z.object({}).catchall(z.unknown()).optional(),
    voice: z.object({}).catchall(z.unknown()).optional(),
    tradingConstraints: z.object({}).catchall(z.unknown()).optional(),
    externalApis: z.object({}).catchall(z.unknown()).optional(),
  }).catchall(z.unknown()),
});

/** POST /api/trading/options/config response. */
export const OptionsConfigWriteResponseSchema = z.object({
  success: z.boolean(),
  environment: z.string(),
  config: OptionsConfigDocumentSchema,
  message: z.string().optional(),
}).catchall(z.unknown());

// --- Options strategy recommendation (handler: the options routes handler) ---

/**
 * POST /api/trading/options/recommend body (strategyEngine
 * StrategyRequest). The handler normalizes the body, then
 * validates it with its own 400 naming the offending field, and
 * overwrites the event calendar server-side — so the enum-valued
 * fields are plain strings with the valid values in `.describe()`
 * (slice-4 value-enforcement rule) and the route site applies
 * `.partial()` so presence stays with the handler.
 */
export const OptionsRecommendBodySchema = z.object({
  symbol: z.string(),
  thesis: z.string().describe("bullish | bearish | range_bound | large_move"),
  targetPrice: z.number(),
  targetDate: z.string(),
  expectedIvDirection: z.string().describe("rise | unchanged | fall"),
  maxPlannedLoss: z.number(),
  minRewardRisk: z.number(),
  optimizationBias: z.number().optional(),
  dataMode: z.string().describe("live | calibrated-demo").optional(),
  minDte: z.number().optional(),
  maxDte: z.number().optional(),
  minVolume: z.number().optional(),
  minOpenInterest: z.number().optional(),
  maxSpreadPct: z.number().optional(),
  maxQuoteAgeSeconds: z.number().optional(),
  contractLimit: z.number().optional(),
  candidateLimit: z.number().optional(),
  maxStrikesPerSide: z.number().optional(),
  maxIronCondors: z.number().optional(),
  allowedStrategies: z.array(z.string()),
  evaluateAllStrategies: z.boolean().optional(),
  strategyMode: z.string().describe("thesis | all | no-view").optional(),
  farDated: z.boolean().optional(),
  expirationDteBands: z.array(z.object({
    minDte: z.number(),
    maxDte: z.number(),
    maxExpirations: z.number().optional(),
  }).catchall(z.unknown())).optional(),
  eventPolicy: z.string().describe("warn | exclude").optional(),
  eventCalendar: z.object({}).catchall(z.unknown()).optional(),
  riskFreeRate: z.number().optional(),
  dividendYield: z.number().optional(),
  feesPerContract: z.number().optional(),
});

/** One recommended strategy candidate (strategyEngine StrategyCandidate). */
export const StrategyCandidateSchema = z.object({
  id: z.string(),
  rank: z.number(),
  type: z.string(),
  label: z.string(),
  symbol: z.string(),
  underlyingPrice: z.number(),
  expirationDate: z.string(),
  dataFreshness: z.enum(["FRESH", "STALE", "UNKNOWN"]),
  legs: z.array(z.object({}).catchall(z.unknown())),
  netDebit: z.number(),
  estimatedFees: z.number(),
  maxProfit: z.number().nullable(),
  maxProfitUnbounded: z.boolean(),
  maxLoss: z.number(),
  breakevens: z.array(z.number()),
  targetPnl: z.number(),
  targetRewardRisk: z.number(),
  modelImpliedProbabilityOfProfit: z.number(),
  netGreeks: z.object({
    delta: z.number(),
    gamma: z.number(),
    theta: z.number(),
    vega: z.number(),
  }).catchall(z.unknown()),
  liquidityScore: z.number(),
  score: z.number(),
  scoreBreakdown: z.object({}).catchall(z.unknown()),
  payoffCurve: z.array(z.object({
    underlyingPrice: z.number(),
    pnl: z.number(),
  }).catchall(z.unknown())),
  scenarios: z.array(z.object({}).catchall(z.unknown())),
  explanations: z.array(z.string()),
}).catchall(z.unknown());

/**
 * POST /api/trading/options/recommend response — the ranked
 * recommendation result, the screened contracts, the screen
 * report, and the contract rejections (capped at 50 by the
 * handler). `request` echoes the normalized request.
 */
export const OptionsRecommendResponseSchema = z.object({
  status: z.enum(["ranked_candidates", "no_candidates"]),
  request: z.object({}).catchall(z.unknown()),
  generatedAt: z.string(),
  modelVersion: z.string(),
  dataSource: z.string(),
  assumptions: z.array(z.string()),
  scoreWeights: z.object({}).catchall(z.unknown()),
  candidates: z.array(StrategyCandidateSchema),
  excluded: z.array(z.object({
    reason: z.string(),
    count: z.number(),
  }).catchall(z.unknown())),
  evaluations: z.array(z.object({}).catchall(z.unknown())),
  nameLedger: z.array(z.object({}).catchall(z.unknown())),
  contracts: z.array(z.object({}).catchall(z.unknown())),
  screen: z.object({
    scannedAt: z.string(),
    underlyingsScanned: z.number(),
    contractsEvaluated: z.number(),
    contractsMatched: z.number(),
    quoteQuality: z.object({}).catchall(z.unknown()),
    fetchErrors: z.array(z.string()),
    warnings: z.array(z.string()),
    validationError: z.string().nullable().optional(),
    status: z.string(),
  }).catchall(z.unknown()),
  contractRejections: z.array(z.object({}).catchall(z.unknown())),
}).catchall(z.unknown());

// --- Options flows summary (handler: src/server/routes/trading.ts) ---

/** One flows leaderboard row (flows/types FlowLeaderboardItem). */
export const FlowLeaderboardItemSchema = z.object({
  symbol: z.string(),
  tradeCount: z.number(),
  premiumFormatted: z.string(),
  premiumRaw: z.number(),
  pctWidth: z.number(),
}).catchall(z.unknown());

/** The flows summary (flows/types FlowSummary). */
export const FlowSummarySchema = z.object({
  provenance: z.object({
    provenances: z.array(z.string()),
    counts: z.record(z.string(), z.number()),
    isModelled: z.boolean(),
  }).catchall(z.unknown()),
  totalTrades: z.number(),
  totalPremium: z.number(),
  callPremium: z.number(),
  putPremium: z.number(),
  bullishSentimentRatio: z.number(),
  sweepCount: z.number(),
  blockCount: z.number(),
  topBullishSymbols: z.array(z.object({
    symbol: z.string(),
    callPremium: z.number(),
    tradeCount: z.number(),
  }).catchall(z.unknown())),
  topBearishSymbols: z.array(z.object({
    symbol: z.string(),
    putPremium: z.number(),
    tradeCount: z.number(),
  }).catchall(z.unknown())),
  bullishLeaderboard: z.array(FlowLeaderboardItemSchema),
  bearishLeaderboard: z.array(FlowLeaderboardItemSchema),
  largestTrades: z.array(z.object({}).catchall(z.unknown())),
}).catchall(z.unknown());

/** GET /api/options/flows/summary response. */
export const FlowSummaryResponseSchema = z.object({
  success: z.boolean(),
  summary: FlowSummarySchema,
  dataUnavailable: z.boolean().optional(),
  unavailableReason: z.string().optional(),
  isDynamic: z.boolean(),
}).catchall(z.unknown());

// --- Ledger runs (handler: src/server/routes/trading.ts) ---

/**
 * GET /api/ledger/runs query. `limit` is parsed as a number by
 * the handler (default 50); presence stays with the handler.
 */
export const LedgerRunsQuerySchema = z.object({
  jobId: z.string().optional(),
  limit: z.string().optional(),
});

/** GET /api/ledger/runs response — the merged run ledger. */
export const LedgerRunsResponseSchema = z.object({
  ok: z.boolean(),
  runs: z.array(z.object({}).catchall(z.unknown())),
  partial: z.boolean(),
}).catchall(z.unknown());

// --- Trading path parameters ({param} routes) ---

/** POST /api/broker/disconnect/{broker} (shares the connect params shape). */
export const BrokerDisconnectParamsSchema = BrokerConnectParamsSchema;
// ---------------------------------------------------------------------------
// #7388 slice 7 — strict per-field schemas for the iaaa bridged routes
// (the LAST slice). Every schema is derived from the handler it documents
// (see src/supra/suprasec/doors/iaaaRoutes.ts); fields the handler only
// sometimes emits are optional. Responses carry `.catchall(z.unknown())`
// transitionally so undocumented handler fields still render; requests
// are strict `z.object({...})`.
//
// Auth-first rule (slice 1, recorded in #7388): on routes whose handler
// authenticates first and enforces presence with its own statuses and
// messages, the route schema documents field names/types but does NOT
// enforce presence — presence stays with the handler. That is done
// here with `.partial()` at the ROUTE site (the NLQ slice-1 pattern),
// never by weakening the schema itself, and each such route carries a
// comment naming the handler enforcement. Nested objects in auth-first
// bodies are presence-free too (the slice-5 transaction-snap lesson):
// the snapshot input is `.partial().optional()`, the role-binding
// input items carry optional fields, and the delegation budget input
// is optional. Where a handler enforces a VALUE with its own 400
// message (decision approve|deny, windowKind, action add|remove,
// tier, confirm "deactivate"), the request field is a plain
// `z.string()` with the valid values in `.describe()` — an enum would
// pre-empt the handler's message with a ZodError body at the same
// status. Enums are used only in RESPONSE schemas, where the handler
// can only ever emit those values.
//
// Verified corrections in this slice (handler code, not docs):
// - GovernanceSeedHaltResponseSchema reshaped: the old {halted,
//   reason} matched nothing the handler emits — the handler answers
//   {seeded, state: "halted" | "clear"} (src/data/seedGovernanceRoute.ts).
// - POST /api/v2/sec/iaaa/delegations as declared is wrong: the handler
//   treats the bare path as list-only and 405s POST. It becomes POST
//   /api/v2/sec/iaaa/delegations/create, with POST /api/v2/sec/iaaa/delegations/revoke
//   added as its pair.
// - Nine handler-served + UI-called service-user sub-paths are added
//   (status, provision, tokens, tokens/rotate, tokens/revoke,
//   etrade/start, etrade/verifier, etrade/revoke).
// - GET + POST /api/v2/sec/admin/service-user are dead declarations — no
//   handler branch serves the bare path anywhere in src/
//   (handleServiceUserRoutes returns null for it; the sub-paths carry
//   the real surface). Kept declared with PassthroughResponseSchema
//   and no requestBody, the slice-2 dead-route precedent; deletion is
//   Phase C.
//
// The 202 question was checked, not assumed: three handlers answer
// 202 with {ok, pending, proposalId, approvers} and NO jobId/statusUrl
// (role-grants/grant, membership/grant, membership/edit), so apiFetch's
// #3309 polling never engages for them — and openapi-fetch returns any
// 2xx body as `data`, so the typed client surfaces the pending receipt
// identically. The provision 202 is dead: provisionServiceUser never
// answers 202 anywhere in its chain, so the client's raw-fetch comment
// claiming otherwise was stale; provision migrates and keeps its
// `response.status === 202` branch as a guard for the #3309 receipt
// contract (the jobId field below documents that contract).
//
// DO inventory (verified from live code; two legs flagged for Venus's
// ruling, nothing moved): POST /api/v2/sec/governance/seed-halt threads the
// ORCHESTRATOR_AGENT DO stub (seedGovernanceHalt — writes the halt
// mirror row only, never the DO setting); GET|POST
// /api/v2/sec/iaaa/identity-profile/config threads the same stub
// (get/setIdpProfileConfig — values live in the shared orchestrator
// instance's mas_settings). Everything else in this area is Worker +
// D1/KV: platformAdminApi + serviceUser + delegations handlers,
// iaaaAdminOverview, iaaaLifecycleWiring, grantRules, stale cleanup,
// membership-index repair (explicitly D1-only per #7036), the D1 quota
// port, and PDP/PEP/PIP (frozen tables + D1/KV stores).
// ---------------------------------------------------------------------------

// --- Shared shapes (handler: src/supra/suprasec/doors/authHandlers.ts) ---

/** The session-rotation report every privilege-change response carries. */
export const IaaaSessionRotationSchema = z.object({
  rotatedCount: z.number(),
  unavailable: z.boolean(),
});

/** One role binding as the handlers emit it (see RoleBinding in routeSchemas). */
export const IaaaRoleBindingSchema = z.object({
  role: z.enum([
    "platform-admin",
    "tenant-admin",
    "store-operator",
    "workspace-admin",
    "member",
    "approver",
    "auditor",
  ]),
  scope: z.enum(["platform", "tenant", "workspace", "resource"]),
  workspaceId: z.string().optional(),
  resourceId: z.string().optional(),
  grantedBy: z.string(),
  // #6164 (F6) — granter login resolved server-side; emitted by the PIP
  // attribute read, not by the membership list.
  grantedByLogin: z.string().nullable().optional(),
  expiresAtMs: z.number().optional(),
});

/**
 * One role binding as a mutation INPUT. All fields optional (the
 * slice-5 nested-object lesson): the handler validates roles/scopes
 * and enforces the no-self-grant rule with its own statuses.
 */
export const IaaaRoleBindingInputSchema = z.object({
  role: z.string().optional(),
  scope: z.string().optional(),
  workspaceId: z.string().optional(),
  resourceId: z.string().optional(),
  grantedBy: z.string().optional(),
  expiresAtMs: z.number().optional(),
});

/** The granter-revocation pass report (src/supra/suprasec/core/membership/grantRules.ts). */
export const IaaaGranterRevocationPassSchema = z.object({
  reviewed: z.number(),
  revokedBindings: z.number(),
  revokedMemberships: z.array(z.string()),
  skipped: z.boolean(),
});

/** One membership record as the handlers emit it. */
export const IaaaMembershipSchema = z.object({
  membershipId: z.string(),
  internalUserId: z.string(),
  // #6164 — login resolved server-side via the alias record, or null
  // when no alias exists.
  login: z.string().nullable().optional(),
  tenantId: z.string(),
  workspaceId: z.string().optional(),
  roleBindings: z.array(IaaaRoleBindingSchema),
  createdBy: z.string(),
  createdAtMs: z.number(),
  revokedAtMs: z.number().optional(),
  // Captured at grant time (#2661); the list handler spreads the record.
  email: z.string().optional(),
}).catchall(z.unknown());

// --- Access requests (handler: src/supra/suprasec/doors/authHandlers.ts handleAuthIaaaRoutes) ---

/** One access-request record, field-for-field the store record. */
export const IaaaAccessRequestSchema = z.object({
  requestId: z.string(),
  requesterInternalUserId: z.string(),
  // #6164 (F4) — requester login resolved server-side, null when no alias exists.
  requesterLogin: z.string().nullable().optional(),
  requestedRole: z.string(),
  scope: z.string().optional(),
  tenantId: z.string().optional(),
  status: z.enum(["pending", "approved", "denied"]),
  createdAtMs: z.number(),
  decidedAtMs: z.number().optional(),
  decidedBy: z.string().optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/iaaa/access-request body. The handler 400s a non-tenant-admin role with its own message. */
export const IaaaAccessRequestBodySchema = z.object({
  requestedRole: z.string().optional(),
});

/** POST /api/v2/sec/iaaa/access-request + decision response. */
export const IaaaAccessRequestResponseSchema = z.object({
  ok: z.boolean().optional(),
  request: IaaaAccessRequestSchema.optional(),
  // #3155 (Q9): the first approve records the approver and leaves the
  // request pending — a 202 with no grant, not an error.
  pendingSecondApproval: z.boolean().optional(),
  sessionRotation: IaaaSessionRotationSchema.optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/iaaa/access-request/decision body. The handler 400s a missing requestId/decision with its own message. */
export const IaaaAccessRequestDecisionBodySchema = z.object({
  requestId: z.string().optional(),
  decision: z.string().describe("approve | deny").optional(),
});

/** GET /api/v2/sec/iaaa/access-requests response (reshaped slice 7: the record list, not free-form records). */
export const IaaaAccessRequestsResponseSchema = z.object({
  ok: z.boolean().optional(),
  requests: z.array(IaaaAccessRequestSchema).optional(),
}).catchall(z.unknown());

// --- Memberships (handler: src/supra/suprasec/doors/authHandlers.ts handleAuthIaaaRoutes) ---

/** GET /api/v2/sec/iaaa/memberships response. */
export const IaaaMembershipsResponseSchema = z.object({
  ok: z.boolean().optional(),
  memberships: z.array(IaaaMembershipSchema).optional(),
}).catchall(z.unknown());

/**
 * Membership mutation body (grant / revoke / edit), reshaped slice 7:
 * the old {membershipId, internalUserId, tenantId, role, scope} never
 * named the login/email/roleBindings the handlers read. All fields
 * optional — the handlers enforce presence with their own statuses.
 */
export const IaaaMembershipMutationBodySchema = z.object({
  membershipId: z.string().optional(),
  internalUserId: z.string().optional(),
  // #6164 (A2) — a login target resolves server-side via the alias record.
  login: z.string().optional(),
  email: z.string().optional(),
  tenantId: z.string().optional(),
  role: z.string().optional(),
  scope: z.string().optional(),
  roleBindings: z.array(IaaaRoleBindingInputSchema).optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/iaaa/membership/grant response (201, or 202 pending — see the header note). */
export const IaaaMembershipGrantResponseSchema = z.object({
  ok: z.boolean().optional(),
  membership: IaaaMembershipSchema.optional(),
  welcome: z.object({
    sent: z.boolean(),
    reason: z.string().optional(),
  }).catchall(z.unknown()).optional(),
  pending: z.boolean().optional(),
  proposalId: z.string().optional(),
  approvers: z.array(z.string()).optional(),
  alreadyProvisioned: z.boolean().optional(),
  sessionRotation: IaaaSessionRotationSchema.optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/iaaa/membership/revoke response. */
export const IaaaMembershipRevokeResponseSchema = z.object({
  ok: z.boolean().optional(),
  membershipId: z.string().optional(),
  revoked: z.boolean().optional(),
  granterRevocationPass: IaaaGranterRevocationPassSchema.optional(),
  sessionRotation: IaaaSessionRotationSchema.optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/iaaa/membership/edit response (or 202 pending — see the header note). */
export const IaaaMembershipEditResponseSchema = z.object({
  ok: z.boolean().optional(),
  membership: IaaaMembershipSchema.optional(),
  oldRevoked: z.boolean().optional(),
  warning: z.string().optional(),
  pending: z.boolean().optional(),
  proposalId: z.string().optional(),
  approvers: z.array(z.string()).optional(),
  sessionRotation: IaaaSessionRotationSchema.optional(),
}).catchall(z.unknown());

// --- Permission denials (handler: src/supra/suprasec/doors/authHandlers.ts handleAuthIaaaRoutes) ---

/** POST /api/v2/sec/iaaa/permission/deny + /clear body. */
export const IaaaPermissionDenialBodySchema = z.object({
  internalUserId: z.string().optional(),
  permission: z.string().optional(),
  tenantId: z.string().optional(),
});

/** One permission denial as the handlers emit it. */
export const IaaaPermissionDenialSchema = z.object({
  denialId: z.string(),
  internalUserId: z.string(),
  tenantId: z.string(),
  permission: z.string(),
  deniedBy: z.string(),
  // #6164 (F6) — denier login resolved server-side, null when no alias exists.
  deniedByLogin: z.string().nullable().optional(),
  deniedAtMs: z.number(),
}).catchall(z.unknown());

/** POST /api/v2/sec/iaaa/permission/deny response. */
export const IaaaPermissionDenyResponseSchema = z.object({
  ok: z.boolean().optional(),
  denial: IaaaPermissionDenialSchema.optional(),
  alreadyDenied: z.boolean().optional(),
  sessionRotation: IaaaSessionRotationSchema.optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/iaaa/permission/clear response. */
export const IaaaPermissionClearResponseSchema = z.object({
  ok: z.boolean().optional(),
  cleared: z.boolean().optional(),
  denialId: z.string().optional(),
  sessionRotation: IaaaSessionRotationSchema.optional(),
}).catchall(z.unknown());

// --- Governance seed halt (handler: src/data/seedGovernanceRoute.ts) ---

/**
 * POST /api/v2/sec/governance/seed-halt response, reshaped slice 7: the old
 * {halted, reason} matched nothing the handler emits — the handler
 * answers {seeded, state}. The route declares no requestBody: the
 * handler reads no body.
 */
export const GovernanceSeedHaltResponseSchema = z.object({
  seeded: z.boolean().optional(),
  state: z.enum(["halted", "clear"]).optional(),
}).catchall(z.unknown());

// --- Role grants (handler: src/supra/suprasec/doors/authHandlers.ts handleAuthIaaaRoutes) ---

/** GET /api/v2/sec/iaaa/role-grants query (?review=true returns the review queue instead). */
export const IaaaRoleGrantsQuerySchema = z.object({
  review: z.string().optional(),
});

/** One flattened role grant, field-for-field the client parser. */
export const IaaaRoleGrantSchema = z.object({
  grantId: z.string(),
  membershipId: z.string(),
  bindingIndex: z.number(),
  internalUserId: z.string(),
  // #6164 — grantee login resolved server-side, null when no alias exists.
  login: z.string().nullable().optional(),
  // issuer:subject from the identity binding, or null when unbound.
  identity: z.string().nullable().optional(),
  // Grantee email captured at grant time, or null.
  email: z.string().nullable().optional(),
  tenantId: z.string(),
  role: z.string(),
  scope: z.string(),
  grantedBy: z.string(),
  // #6164 — granter login resolved server-side, null when no alias exists.
  grantedByLogin: z.string().nullable().optional(),
  grantedAtMs: z.number(),
  revoked: z.boolean().optional(),
  expiresAtMs: z.number().optional(),
}).catchall(z.unknown());

/** One granter-review queue item (src/supra/suprasec/core/membership/grantRules.ts listGrantsForReview). */
export const IaaaReviewQueueItemSchema = z.object({
  membershipId: z.string(),
  internalUserId: z.string(),
  tenantId: z.string(),
  roleBindings: z.array(IaaaRoleBindingSchema),
  createdBy: z.string(),
  createdAtMs: z.number(),
  reason: z.string(),
  // #6164 (F8) — grantee + granter logins resolved server-side.
  login: z.string().nullable().optional(),
  createdByLogin: z.string().nullable().optional(),
}).catchall(z.unknown());

/** GET /api/v2/sec/iaaa/role-grants response (grants, or the review queue when ?review=true). */
export const IaaaRoleGrantsResponseSchema = z.object({
  ok: z.boolean().optional(),
  grants: z.array(IaaaRoleGrantSchema).optional(),
  reviewQueue: z.array(IaaaReviewQueueItemSchema).optional(),
}).catchall(z.unknown());

/**
 * POST /api/v2/sec/iaaa/role-grants/grant body. Deprecated alias (#6165 — one
 * admin-creation path, superseded by POST /api/v2/sec/iaaa/membership/grant);
 * kept functional, so it keeps its strict schema.
 */
export const IaaaRoleGrantBodySchema = z.object({
  internalUserId: z.string().optional(),
  // #6164 (A2) — a login target resolves server-side via the alias record.
  login: z.string().optional(),
  role: z.string().optional(),
  tenantId: z.string().optional(),
  email: z.string().optional(),
});

/** POST /api/v2/sec/iaaa/role-grants/grant response (201, or 202 pending — see the header note). */
export const IaaaRoleGrantGrantResponseSchema = z.object({
  ok: z.boolean().optional(),
  grant: IaaaRoleGrantSchema.optional(),
  alreadyGranted: z.boolean().optional(),
  pending: z.boolean().optional(),
  proposalId: z.string().optional(),
  approvers: z.array(z.string()).optional(),
  sessionRotation: IaaaSessionRotationSchema.optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/iaaa/role-grants/revoke body (deprecated alias, #6165). */
export const IaaaRoleGrantRevokeBodySchema = z.object({
  membershipId: z.string().optional(),
  bindingIndex: z.number().optional(),
});

/** POST /api/v2/sec/iaaa/role-grants/revoke response. */
export const IaaaRoleGrantRevokeResponseSchema = z.object({
  ok: z.boolean().optional(),
  grantId: z.string().optional(),
  alreadyRevoked: z.boolean().optional(),
  emptied: z.boolean().optional(),
  revoked: z.boolean().optional(),
  granterRevocationPass: IaaaGranterRevocationPassSchema.optional(),
  sessionRotation: IaaaSessionRotationSchema.optional(),
}).catchall(z.unknown());

// --- Logged-in users (handler: src/supra/suprasec/doors/authHandlers.ts handleAuthIaaaRoutes) ---

/** One session row in the logged-in-users listing. */
export const IaaaLoggedInSessionSchema = z.object({
  sessionId: z.string(),
  internalUserId: z.string().optional(),
  displayLogin: z.string(),
  displayName: z.string(),
  identity: z.string().nullable().optional(),
  provider: z.string().nullable().optional(),
  providerId: z.string().nullable().optional(),
  providerIssuer: z.string().nullable().optional(),
  createdMs: z.number(),
  firstCreatedMs: z.number(),
  lastSeenMs: z.number(),
  expiresMs: z.number(),
  authTimeMs: z.number().optional(),
}).catchall(z.unknown());

/** One user row in the logged-in-users listing. */
export const IaaaLoggedInUserSchema = z.object({
  internalUserId: z.string().nullable().optional(),
  displayLogin: z.string(),
  identity: z.string().nullable().optional(),
  tenantIds: z.array(z.string()),
  // #6164 (F9) — active-membership ids, sorted; [] when the user holds none.
  membershipIds: z.array(z.string()).optional(),
  // Null for legacy sessions, which cannot be attributed to login events.
  loginCount: z.number().nullable().optional(),
  // #6837 / #6812 — D1 lifetime counts (iaaa_user_login_counts).
  totalLogins: z.number().nullable().optional(),
  totalSessions: z.number().nullable().optional(),
  activeSessions: z.number().nullable().optional(),
  firstLoginMs: z.number().nullable().optional(),
  mostRecentLoginMs: z.number().nullable().optional(),
  recentLoginMs: z.array(z.number()),
  firstSeenMs: z.number().nullable().optional(),
  sessions: z.array(IaaaLoggedInSessionSchema),
}).catchall(z.unknown());

/** The coverage note block — the count's basis, stated in the payload. */
export const IaaaLoggedInUsersCoverageSchema = z.object({
  loginCountBasis: z.string(),
  loginCountNote: z.string(),
  lastSeenNote: z.string(),
  firstSeenNote: z.string(),
});

/** GET /api/v2/sec/iaaa/logged-in-users response. */
export const IaaaLoggedInUsersResponseSchema = z.object({
  ok: z.boolean().optional(),
  scope: z.string().optional(),
  tenantId: z.string().optional(),
  users: z.array(IaaaLoggedInUserSchema).optional(),
  coverage: IaaaLoggedInUsersCoverageSchema.optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/iaaa/logged-in-users/revoke body. */
export const IaaaLoggedInUsersRevokeBodySchema = z.object({
  sessionId: z.string().optional(),
});

/** POST /api/v2/sec/iaaa/logged-in-users/revoke response. */
export const IaaaLoggedInUsersRevokeResponseSchema = z.object({
  ok: z.boolean().optional(),
  revokedSessionId: z.string().optional(),
  audited: z.boolean().optional(),
  revokeBoundMs: z.number().optional(),
  revokeBoundNote: z.string().optional(),
}).catchall(z.unknown());

// --- Quota usage (handler: src/supra/suprasec/doors/authHandlers.ts handleAuthIaaaRoutes) ---

/** GET /api/v2/sec/iaaa/quota-usage query. */
export const IaaaQuotaUsageQuerySchema = z.object({
  userLogin: z.string().optional(),
  tenantId: z.string().optional(),
});

/** One quota override grant. */
export const IaaaQuotaOverrideSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  userLogin: z.string(),
  windowKind: z.string(),
  windowKey: z.string(),
  extraRuns: z.number(),
  grantedBy: z.string(),
  reason: z.string(),
  createdMs: z.number(),
  expiresMs: z.number().nullable(),
}).catchall(z.unknown());

/** One quota window (daily / weekly / monthly). */
export const IaaaQuotaWindowSchema = z.object({
  window: z.string(),
  limit: z.number(),
  usage: z.number(),
  remaining: z.number(),
  resetAtMs: z.number(),
  resetAtIso: z.string(),
  overrides: z.array(IaaaQuotaOverrideSchema),
}).catchall(z.unknown());

/** GET /api/v2/sec/iaaa/quota-usage response. */
export const IaaaQuotaUsageResponseSchema = z.object({
  ok: z.boolean().optional(),
  scope: z.string().optional(),
  userLogin: z.string().optional(),
  tenantPartition: z.string().optional(),
  usage: z.object({
    daily: IaaaQuotaWindowSchema.optional(),
    weekly: IaaaQuotaWindowSchema.optional(),
    monthly: IaaaQuotaWindowSchema.optional(),
  }).catchall(z.unknown()).optional(),
  overrides: z.array(IaaaQuotaOverrideSchema).optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/iaaa/quota-usage/override body. The handler 400s a missing userLogin/windowKind/extraRuns/reason with its own messages. */
export const IaaaQuotaOverrideBodySchema = z.object({
  userLogin: z.string().optional(),
  windowKind: z.string().describe("daily | weekly | monthly").optional(),
  extraRuns: z.number().optional(),
  reason: z.string().optional(),
  tenantId: z.string().optional(),
});

/** POST /api/v2/sec/iaaa/quota-usage/override response. */
export const IaaaQuotaOverrideResponseSchema = z.object({
  ok: z.boolean().optional(),
  override: IaaaQuotaOverrideSchema.optional(),
  audited: z.boolean().optional(),
}).catchall(z.unknown());

// --- Policy proposals (handler: src/supra/suprasec/doors/authHandlers.ts handleAuthIaaaRoutes) ---

/** One policy snapshot (version + permissions + role grants). */
export const IaaaPolicySnapshotSchema = z.object({
  version: z.string(),
  permissions: z.array(z.string()),
  roleGrants: z.record(z.string(), z.array(z.string())),
}).catchall(z.unknown());

/**
 * One policy snapshot as a proposal INPUT. All fields optional (the
 * slice-5 nested-object lesson): createProposal validates the snapshot
 * structurally with its own 400.
 */
export const IaaaPolicySnapshotInputSchema = IaaaPolicySnapshotSchema.partial();

/** One policy proposal, field-for-field the store record. */
export const IaaaPolicyProposalSchema = z.object({
  proposalId: z.string(),
  status: z.enum(["proposed", "approved", "rejected", "promoted"]),
  proposer: z.string(),
  // #6164 (F10) — proposer login resolved server-side, null when no alias exists.
  proposerLogin: z.string().nullable().optional(),
  approver: z.string().optional(),
  // #6164 (F10) — approver login resolved server-side, null when no alias exists.
  approverLogin: z.string().nullable().optional(),
  exceptionReason: z.string().optional(),
  proposedSnapshot: IaaaPolicySnapshotSchema,
  beforeRef: z.string(),
  afterRef: z.string(),
  tenantScope: z.string(),
  correlationId: z.string(),
  createdAtMs: z.number(),
  reviewedAtMs: z.number().optional(),
  promotedAtMs: z.number().optional(),
}).catchall(z.unknown());

/** GET /api/v2/sec/iaaa/policy-proposals response. */
export const IaaaPolicyProposalsResponseSchema = z.object({
  ok: z.boolean().optional(),
  proposals: z.array(IaaaPolicyProposalSchema).optional(),
  skippedCorrupt: z.number().optional(),
}).catchall(z.unknown());

/** GET /api/v2/sec/iaaa/policy-proposals/active response. */
export const IaaaActivePolicyResponseSchema = z.object({
  ok: z.boolean().optional(),
  active: IaaaPolicySnapshotSchema.optional(),
  source: z.string().optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/iaaa/policy-proposals/propose + /preview body. */
export const IaaaPolicyProposeBodySchema = z.object({
  snapshot: IaaaPolicySnapshotInputSchema.optional(),
  correlationId: z.string().optional(),
});

/** POST /api/v2/sec/iaaa/policy-proposals/approve + /reject + /promote body. */
export const IaaaPolicyDecisionBodySchema = z.object({
  proposalId: z.string().optional(),
  exceptionReason: z.string().optional(),
});

/** POST /api/v2/sec/iaaa/policy-proposals/propose + /approve + /reject response (201 on propose). */
export const IaaaPolicyProposalResponseSchema = z.object({
  ok: z.boolean().optional(),
  proposal: IaaaPolicyProposalSchema.optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/iaaa/policy-proposals/promote response. */
export const IaaaPolicyPromoteResponseSchema = z.object({
  ok: z.boolean().optional(),
  proposal: IaaaPolicyProposalSchema.optional(),
  active: IaaaPolicySnapshotSchema.optional(),
}).catchall(z.unknown());

/** One grant change in a policy-preview diff. */
export const IaaaPolicyGrantChangeSchema = z.object({
  role: z.string(),
  permission: z.string(),
  change: z.enum(["added", "removed"]),
});

/** One changed decision in a policy-preview diff. */
export const IaaaPolicyDecisionChangeSchema = z.object({
  role: z.string(),
  permission: z.string(),
  before: z.string(),
  after: z.string(),
  changed: z.boolean(),
});

/** POST /api/v2/sec/iaaa/policy-proposals/preview response. */
export const IaaaPolicyPreviewResponseSchema = z.object({
  ok: z.boolean().optional(),
  beforeRef: z.string().optional(),
  afterRef: z.string().optional(),
  diff: z.array(IaaaPolicyGrantChangeSchema).optional(),
  changedDecisions: z.array(IaaaPolicyDecisionChangeSchema).optional(),
}).catchall(z.unknown());

// --- Bootstrap proposals (handler: src/supra/suprasec/doors/authHandlers.ts handleAuthIaaaRoutes) ---

/** One bootstrap proposal, field-for-field the store record. */
export const IaaaBootstrapProposalSchema = z.object({
  proposalId: z.string(),
  status: z.enum(["proposed", "approved", "rejected", "applied"]),
  action: z.enum(["add", "remove"]),
  identifier: z.string(),
  reason: z.string(),
  proposer: z.string(),
  // #6164 (F5) — proposer login resolved server-side, null when no alias exists.
  proposerLogin: z.string().nullable().optional(),
  approver: z.string().optional(),
  // #6164 (F5) — approver login resolved server-side, null when no alias exists.
  approverLogin: z.string().nullable().optional(),
  exceptionReason: z.string().optional(),
  retained: z.object({
    internalUserId: z.string(),
    membershipId: z.string(),
    login: z.string().nullable().optional(),
  }).catchall(z.unknown()).optional(),
  correlationId: z.string(),
  createdAtMs: z.number(),
  reviewedAtMs: z.number().optional(),
  appliedAtMs: z.number().optional(),
  appliedBy: z.string().optional(),
  // #6164 (F5) — applier login resolved server-side, null when no alias exists.
  appliedByLogin: z.string().nullable().optional(),
  applicationNote: z.string().optional(),
}).catchall(z.unknown());

/** GET /api/v2/sec/iaaa/bootstrap-proposals response. */
export const IaaaBootstrapProposalsResponseSchema = z.object({
  ok: z.boolean().optional(),
  proposals: z.array(IaaaBootstrapProposalSchema).optional(),
  skippedCorrupt: z.number().optional(),
}).catchall(z.unknown());

/** One divergence row in the current-bootstrap report. */
export const IaaaBootstrapDivergenceSchema = z.object({
  internalUserId: z.string(),
  // #6164 (F5) — login resolved server-side, null when no alias exists.
  login: z.string().nullable().optional(),
  membershipId: z.string(),
  roles: z.array(z.string()),
  grantedVia: z.string(),
}).catchall(z.unknown());

/** GET /api/v2/sec/iaaa/bootstrap-proposals/current response. */
export const IaaaBootstrapCurrentResponseSchema = z.object({
  ok: z.boolean().optional(),
  entries: z.array(z.string()).optional(),
  resolvedInternalUserIds: z.array(z.string()).optional(),
  // #6164 (F5) — logins parallel to resolvedInternalUserIds, null when no alias exists.
  resolvedLogins: z.array(z.string().nullable()).optional(),
  unresolvedEntries: z.array(z.string()).optional(),
  forwardResolved: z.array(z.object({
    from: z.string(),
    to: z.string(),
  })).optional(),
  divergence: z.array(IaaaBootstrapDivergenceSchema).optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/iaaa/bootstrap-proposals/propose body. */
export const IaaaBootstrapProposeBodySchema = z.object({
  action: z.string().describe("add | remove").optional(),
  identifier: z.string().optional(),
  reason: z.string().optional(),
  correlationId: z.string().optional(),
});

/** POST /api/v2/sec/iaaa/bootstrap-proposals/approve + /reject + /confirm-applied body. */
export const IaaaBootstrapDecisionBodySchema = z.object({
  proposalId: z.string().optional(),
  exceptionReason: z.string().optional(),
  applicationNote: z.string().optional(),
});

/** Bootstrap mutation response (201 on propose). */
export const IaaaBootstrapProposalResponseSchema = z.object({
  ok: z.boolean().optional(),
  proposal: IaaaBootstrapProposalSchema.optional(),
}).catchall(z.unknown());

// --- Stale identities + membership-index repair (handler: src/supra/suprasec/doors/authHandlers.ts) ---

/** One stale-cleanup item (src/supra/suprasec/core/identity/iaaaStaleCleanup.ts). */
export const IaaaStaleCleanupItemSchema = z.object({
  kind: z.enum([
    "stale-alias-row",
    "stale-reverse-index",
    "revoked-membership-retained",
    "active-grant-under-retired-id",
    "orphan-alias-row",
    "orphan-reverse-index",
    "corrupt-alias-row",
    "corrupt-reverse-index",
  ]),
  key: z.string(),
  internalUserId: z.string().nullable(),
  detail: z.string(),
  disposition: z.enum([
    "deleted",
    "retained-audit-history",
    "retained-forward-pointer",
    "reported-only",
  ]),
}).catchall(z.unknown());

/** The stale-cleanup report. */
export const IaaaStaleCleanupReportSchema = z.object({
  mode: z.enum(["dry-run", "execute"]),
  dryRun: z.boolean(),
  scanned: z.object({
    aliasRows: z.number(),
    reverseIndexEntries: z.number(),
    memberships: z.number(),
  }),
  items: z.array(IaaaStaleCleanupItemSchema),
  deletedCount: z.number(),
  retainedCount: z.number(),
  reportedOnlyCount: z.number(),
  auditFailures: z.array(z.string()),
  errors: z.array(z.string()),
  ranAtMs: z.number(),
}).catchall(z.unknown());

/** GET /api/v2/sec/iaaa/stale-identities + POST /api/v2/sec/iaaa/stale-identities/cleanup response. */
export const IaaaStaleIdentitiesResponseSchema = z.object({
  ok: z.boolean().optional(),
  mode: z.string().optional(),
  dryRun: z.boolean().optional(),
  report: IaaaStaleCleanupReportSchema.optional(),
  bootstrapForwardResolved: z.array(z.object({
    from: z.string(),
    to: z.string(),
  })).optional(),
  verifiedLive: z.array(z.object({
    internalUserId: z.string(),
    platformAdmin: z.boolean(),
    tenantAdmin: z.boolean(),
  })).optional(),
}).catchall(z.unknown());

/**
 * POST /api/v2/sec/iaaa/membership-index/repair response. The route declares no
 * requestBody: the mode never comes from the request body (GET is always
 * a dry-run report; POST runs in the configured mode). Memberships live
 * on D1 (#7036), so the report scans memberships and repairs nothing.
 */
export const IaaaMembershipIndexRepairResponseSchema = z.object({
  ok: z.boolean().optional(),
  mode: z.string().optional(),
  dryRun: z.boolean().optional(),
  scannedMemberships: z.number().optional(),
  scannedIndexKeys: z.number().optional(),
  users: z.array(z.record(z.string(), z.unknown())).optional(),
  addedCount: z.number().optional(),
  removedCount: z.number().optional(),
  indexesDeleted: z.number().optional(),
  errors: z.array(z.string()).optional(),
  ranAtMs: z.number().optional(),
  note: z.string().optional(),
}).catchall(z.unknown());

// --- Identity lookup + profile (handler: src/supra/suprasec/doors/authHandlers.ts handleAuthIaaaRoutes) ---

/** GET /api/v2/sec/iaaa/identity/lookup query. */
export const IaaaIdentityLookupQuerySchema = z.object({
  attribute: z.string().optional(),
  value: z.string().optional(),
  tenantId: z.string().optional(),
});

/** One identity matching an attribute lookup. */
export const IaaaIdentityLookupMatchSchema = z.object({
  internalUserId: z.string(),
  tenantId: z.string(),
  source: z.string(),
}).catchall(z.unknown());

/** GET /api/v2/sec/iaaa/identity/lookup response. */
export const IaaaIdentityLookupResponseSchema = z.object({
  ok: z.boolean().optional(),
  code: z.string().optional(),
  matches: z.array(IaaaIdentityLookupMatchSchema).optional(),
  ambiguous: z.boolean().optional(),
}).catchall(z.unknown());

/** GET /api/v2/sec/iaaa/identity/profile query. */
export const IaaaIdentityProfileQuerySchema = z.object({
  internalUserId: z.string().optional(),
  tenantId: z.string().optional(),
});

/** One identity profile view (src/services/userProfile.ts toUserProfileView). */
export const IaaaUserProfileViewSchema = z.object({
  userLogin: z.string(),
  displayName: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  updatedAtMs: z.number().nullable().optional(),
  tenantId: z.string().nullable().optional(),
  idpDisplayName: z.string().nullable().optional(),
  idpPhone: z.string().nullable().optional(),
  idpEmail: z.string().nullable().optional(),
  diverged: z.array(z.string()).optional(),
  provenance: z.record(z.string(), z.unknown()).optional(),
  internalUserId: z.string().optional(),
}).catchall(z.unknown());

/** GET /api/v2/sec/iaaa/identity/profile response. */
export const IaaaIdentityProfileResponseSchema = z.object({
  ok: z.boolean().optional(),
  profile: IaaaUserProfileViewSchema.nullable().optional(),
}).catchall(z.unknown());

// --- Identity profile config (handler: src/supra/suprasec/doors/authHandlers.ts handleAuthIaaaRoutes) ---

/**
 * The IDP profile config. GET returns the effective config; POST
 * validates structurally first (a bad value is a coded 400, never
 * stored). The route site applies `.partial()` so presence stays
 * with the handler. Values live in the shared orchestrator
 * instance's mas_settings; the worker reaches them through the
 * orchestrator RPC (DO leg — flagged for Venus's ruling, see the
 * header note).
 */
export const IaaaIdpProfileConfigSchema = z.object({
  storeAll: z.boolean(),
  excludedAttributes: z.array(z.string()),
  retentionDays: z.number(),
}).catchall(z.unknown());

/** GET|POST /api/v2/sec/iaaa/identity-profile/config response. */
export const IaaaIdentityProfileConfigResponseSchema = z.object({
  ok: z.boolean().optional(),
  code: z.string().optional(),
  config: IaaaIdpProfileConfigSchema.optional(),
}).catchall(z.unknown());

// --- Deactivate + offboard (handler: src/supra/suprasec/doors/authHandlers.ts handleAuthIaaaRoutes) ---

/** POST /api/v2/sec/iaaa/deactivate body. The handler 400s anything but { confirm: "deactivate" }. */
export const IaaaDeactivateBodySchema = z.object({
  confirm: z.string().describe('"deactivate"').optional(),
});

/** One offboard step (src/supra/suprasec/core/membership/iaaaLifecycleWiring.ts OffboardReport). */
export const IaaaOffboardStepSchema = z.object({
  action: z.string(),
  status: z.enum(["done", "failed", "not-applicable"]),
  detail: z.string(),
});

/** The offboard report — the deactivation/offboard response body, spread. */
export const IaaaOffboardReportSchema = z.object({
  principalId: z.string().optional(),
  actorInternalUserId: z.string().optional(),
  offboarded: z.boolean().optional(),
  verified: z.boolean().optional(),
  steps: z.array(IaaaOffboardStepSchema).optional(),
  residuals: z.array(z.string()).optional(),
  sessionsRevoked: z.array(z.string()).optional(),
  membershipsRevoked: z.array(z.string()).optional(),
  delegationsRevoked: z.array(z.string()).optional(),
  apiKeysRevoked: z.array(z.string()).optional(),
  etradeLogins: z.array(z.string()).optional(),
  mailSuppressed: z.boolean().optional(),
  auditEmitted: z.boolean().optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/iaaa/deactivate response (200 with the full report even when verification fails). */
export const IaaaDeactivateResponseSchema = IaaaOffboardReportSchema.extend({
  ok: z.boolean().optional(),
  subscriptionGate: z.object({
    checked: z.boolean(),
    loginsWithActive: z.array(z.string()),
    unverified: z.array(z.object({
      login: z.string().optional(),
      reason: z.string(),
    })),
  }).catchall(z.unknown()).optional(),
  commercialSuppression: z.object({
    suppressed: z.array(z.string()),
    noRow: z.array(z.string()),
    failed: z.array(z.object({
      login: z.string(),
      error: z.string(),
    })),
  }).catchall(z.unknown()).optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/iaaa/offboard body. */
export const IaaaOffboardBodySchema = z.object({
  internalUserId: z.string().optional(),
  login: z.string().optional(),
});

/** POST /api/v2/sec/iaaa/offboard response (200 with the full report even when verification fails). */
export const IaaaOffboardResponseSchema = IaaaOffboardReportSchema.extend({
  ok: z.boolean().optional(),
}).catchall(z.unknown());

// --- Security PDP / PEP / PIP (handler: src/supra/suprasec/doors/authHandlers.ts handleAuthIaaaRoutes) ---

/** GET /api/v2/sec/pdp response. */
export const IaaaPdpResponseSchema = z.object({
  ok: z.boolean().optional(),
  policySource: z.object({
    source: z.enum(["code", "snapshot"]),
    invalid: z.boolean(),
  }).catchall(z.unknown()).optional(),
  obligations: z.array(z.object({
    permission: z.string(),
    obligations: z.array(z.string()),
    advice: z.array(z.object({
      kind: z.string(),
      message: z.string(),
    })),
  })).optional(),
  coverage: z.array(z.object({
    permission: z.string(),
    status: z.enum(["enforced", "residual"]),
    enforcementPoints: z.array(z.string()),
  })).optional(),
}).catchall(z.unknown());

/** GET /api/v2/sec/pep response. */
export const IaaaPepResponseSchema = z.object({
  ok: z.boolean().optional(),
  enforcement: z.object({
    pdpEnabled: z.boolean(),
    enforced: z.boolean(),
    graceExpired: z.boolean(),
    sessionKind: z.enum(["wired", "legacy"]),
    legacyGraceWindowSeconds: z.number(),
  }).catchall(z.unknown()).optional(),
  gates: z.array(z.object({
    route: z.string(),
    method: z.enum(["GET", "POST"]),
    permission: z.string(),
    gateway: z.enum(["evaluateRoutePep", "evaluateAgentSchedulePdp"]),
    source: z.string(),
    denied: z.string(),
  })).optional(),
  // No decisions record exists yet — the endpoint reports null, never invented rows.
  decisions: z.null().optional(),
  decisionsAvailable: z.boolean().optional(),
}).catchall(z.unknown());

/** GET /api/v2/sec/pip response. */
export const IaaaPipResponseSchema = z.object({
  ok: z.boolean().optional(),
  schema: z.object({
    membership: z.object({ fields: z.array(z.string()) }),
    roleBinding: z.object({ fields: z.array(z.string()) }),
    permissionDenial: z.object({ fields: z.array(z.string()) }),
  }).catchall(z.unknown()).optional(),
  sources: z.array(z.object({
    id: z.string(),
    name: z.string(),
    via: z.string(),
    available: z.boolean(),
  })).optional(),
  attributes: z.object({
    memberships: z.array(z.object({
      membershipId: z.string(),
      internalUserId: z.string(),
      // #6164 (F6) — login resolved server-side, null when no alias exists.
      login: z.string().nullable().optional(),
      tenantId: z.string(),
      workspaceId: z.string().optional(),
      roleBindings: z.array(IaaaRoleBindingSchema),
      createdBy: z.string(),
      createdAtMs: z.number(),
      revokedAtMs: z.number().optional(),
      email: z.string().optional(),
    }).catchall(z.unknown())),
    denials: z.array(IaaaPermissionDenialSchema),
    denialsAvailable: z.boolean(),
  }).catchall(z.unknown()).optional(),
}).catchall(z.unknown());

// --- Delegations (handler: src/supra/suprasec/doors/delegations.ts) ---

/** One delegation, field-for-field the store record (src/supra/suprasec/core/authz/delegation.ts). */
export const IaaaDelegationSchema = z.object({
  id: z.string(),
  delegatorInternalUserId: z.string(),
  delegateAgentId: z.string(),
  tenantId: z.string(),
  allowedActions: z.array(z.string()),
  // Empty = not resource-restricted within the tenant.
  resourceScope: z.array(z.string()),
  expiresAtMs: z.number(),
  budget: z.object({
    maxActions: z.number().optional(),
  }).catchall(z.unknown()).optional(),
  usedActions: z.number(),
  reDelegationAllowed: z.boolean(),
  revoked: z.boolean(),
  revokedAtMs: z.number().optional(),
  createdAtMs: z.number(),
  taskId: z.string().optional(),
}).catchall(z.unknown());

/**
 * GET /api/v2/sec/iaaa/delegations response. Note: the list handler answers
 * {delegations} with NO ok flag — the schema documents that exactly.
 */
export const IaaaDelegationsResponseSchema = z.object({
  delegations: z.array(IaaaDelegationSchema).optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/iaaa/delegations/create body. */
export const IaaaDelegationCreateBodySchema = z.object({
  delegateAgentId: z.string().optional(),
  tenantId: z.string().optional(),
  allowedActions: z.array(z.string()).optional(),
  resourceScope: z.array(z.string()).optional(),
  budget: z.object({
    maxActions: z.number().optional(),
  }).catchall(z.unknown()).optional(),
  expiresAtMs: z.number().optional(),
  reDelegationAllowed: z.boolean().optional(),
  taskId: z.string().optional(),
});

/** POST /api/v2/sec/iaaa/delegations/create response (201). */
export const IaaaDelegationCreateResponseSchema = z.object({
  ok: z.boolean().optional(),
  delegation: IaaaDelegationSchema.optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/iaaa/delegations/revoke body. */
export const IaaaDelegationRevokeBodySchema = z.object({
  delegationId: z.string().optional(),
});

/** POST /api/v2/sec/iaaa/delegations/revoke response. */
export const IaaaDelegationRevokeResponseSchema = z.object({
  ok: z.boolean().optional(),
  alreadyRevoked: z.boolean().optional(),
  revoked: z.boolean().optional(),
  delegationId: z.string().optional(),
  grantsRevoked: z.number().optional(),
}).catchall(z.unknown());

// --- Service user (handler: src/supra/suprasec/doors/serviceUser.ts) ---

/** GET /api/v2/sec/admin/service-user/status response. */
export const IaaaServiceUserStatusResponseSchema = z.object({
  ok: z.boolean().optional(),
  serviceUser: z.string().optional(),
  serviceInternalUserId: z.string().optional(),
  platform: z.object({
    membershipId: z.string(),
    roles: z.array(z.string()),
  }).catchall(z.unknown()).nullable().optional(),
  tenants: z.array(z.string()).optional(),
  provisioning: z.object({
    complete: z.boolean(),
    checklist: z.array(z.object({
      id: z.string(),
      label: z.string(),
      status: z.enum(["pass", "fail", "unknown"]),
      detail: z.string().optional(),
    })),
    ownerActions: z.array(z.string()),
  }).catchall(z.unknown()).optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/admin/service-user/provision body. */
export const IaaaServiceUserProvisionBodySchema = z.object({
  tier: z.string().describe("platform | tenant").optional(),
  tenantId: z.string().optional(),
});

/**
 * POST /api/v2/sec/admin/service-user/provision response. The jobId field
 * documents the #3309 async receipt contract the client guards for
 * (response.status === 202); the handler is synchronous today and
 * never emits it — the provision mints the membership inline.
 */
export const IaaaServiceUserProvisionResponseSchema = z.object({
  ok: z.boolean().optional(),
  membershipId: z.string().optional(),
  alreadyProvisioned: z.boolean().optional(),
  serviceUser: z.string().optional(),
  serviceInternalUserId: z.string().optional(),
  tier: z.string().optional(),
  tenantId: z.string().optional(),
  jobId: z.string().optional(),
}).catchall(z.unknown());

/** One service token, field-for-field the store record. */
export const IaaaServiceTokenSchema = z.object({
  id: z.string(),
  label: z.string(),
  // Non-secret display prefix, e.g. "svc_Ab3dEf7h".
  prefix: z.string(),
  serviceLogin: z.string(),
  serviceInternalUserId: z.string(),
  tier: z.enum(["platform", "tenant"]),
  tenantId: z.string().nullable(),
  roles: z.array(z.string()),
  expiresAtMs: z.number(),
  revokedAtMs: z.number().nullable(),
  createdBy: z.string(),
  // #6164 (F7) — minter login resolved server-side, null when no alias exists.
  createdByLogin: z.string().nullable().optional(),
  createdAtMs: z.number(),
  lastUsedAtMs: z.number().nullable(),
}).catchall(z.unknown());

/** GET /api/v2/sec/admin/service-user/tokens response. */
export const IaaaServiceTokensResponseSchema = z.object({
  ok: z.boolean().optional(),
  tokens: z.array(IaaaServiceTokenSchema).optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/admin/service-user/tokens body. */
export const IaaaServiceTokenMintBodySchema = z.object({
  label: z.string().optional(),
  tier: z.string().describe("platform | tenant").optional(),
  tenantId: z.string().optional(),
  roles: z.array(z.string()).optional(),
  expiresAtMs: z.number().optional(),
});

/** POST /api/v2/sec/admin/service-user/tokens + /tokens/rotate response (201 on mint). */
export const IaaaServiceTokenSecretResponseSchema = z.object({
  ok: z.boolean().optional(),
  token: IaaaServiceTokenSchema.optional(),
  // The plaintext secret, returned exactly once.
  secret: z.string().optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/admin/service-user/tokens/rotate body. */
export const IaaaServiceTokenRotateBodySchema = z.object({
  tokenId: z.string().optional(),
  expiresAtMs: z.number().optional(),
});

/** POST /api/v2/sec/admin/service-user/tokens/revoke body. */
export const IaaaServiceTokenRevokeBodySchema = z.object({
  tokenId: z.string().optional(),
});

/** POST /api/v2/sec/admin/service-user/tokens/revoke response. */
export const IaaaServiceTokenRevokeResponseSchema = z.object({
  ok: z.boolean().optional(),
  revoked: z.boolean().optional(),
  tokenId: z.string().optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/admin/service-user/etrade/start response. */
export const IaaaEtradeStartResponseSchema = z.object({
  ok: z.boolean().optional(),
  authorizeUrl: z.string().optional(),
  serviceUser: z.string().optional(),
  serviceInternalUserId: z.string().optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/admin/service-user/etrade/verifier body. */
export const IaaaEtradeVerifierBodySchema = z.object({
  verifier: z.string().optional(),
});

/** POST /api/v2/sec/admin/service-user/etrade/verifier response. */
export const IaaaEtradeVerifierResponseSchema = z.object({
  ok: z.boolean().optional(),
  serviceUser: z.string().optional(),
  serviceInternalUserId: z.string().optional(),
  environment: z.string().optional(),
  storedAt: z.string().optional(),
}).catchall(z.unknown());

/** POST /api/v2/sec/admin/service-user/etrade/revoke response. */
export const IaaaEtradeRevokeResponseSchema = z.object({
  ok: z.boolean().optional(),
  deleted: z.boolean().optional(),
  serviceUser: z.string().optional(),
  serviceInternalUserId: z.string().optional(),
  message: z.string().optional(),
}).catchall(z.unknown());

// --- #7706 legacy-only registrations (etrade, ads/payments, saga/meter,
// webhooks): strict per-field schemas, auth-first optional requests.

export const BrokerLegacyStatusQuerySchema = z.object({
  mode: z.string().describe("Status mode: rest | mcp. Invalid values fail closed to rest.").optional(),
});
export const BrokerLegacyStatusResponseSchema = z.object({
  broker: z.string(), name: z.string(), configured: z.boolean(),
  mode: z.string(), protocol: z.string(), environment: z.string(),
  activeEnvironment: z.string().optional(), mcpServerUrl: z.string().optional(),
  apiUrl: z.string().optional(), configuredApiUrl: z.string().optional(),
  urlMismatch: z.boolean().optional(), hasApiKey: z.boolean().optional(),
  credentialSource: z.string().optional(), keyIdLast4: z.string().optional(),
  oauthAuthenticated: z.boolean().optional(), oauthExpiresAtEt: z.string().optional(),
  oauthRenewable: z.boolean().optional(), capabilities: z.array(z.string()),
}).catchall(z.unknown());

export const BrokerLegacyAccountSchema = z.object({
  accountId: z.string(), accountKey: z.string(), accountIdKey: z.string().optional(),
  accountDesc: z.string(), accountName: z.string().optional(), accountType: z.string(),
  accountMode: z.string().optional(), accountStatus: z.string().optional(),
  institutionType: z.string().optional(), shareWorksAccount: z.boolean().optional(),
  fcCheckMkt: z.boolean().optional(), lineOfCredit: z.boolean().optional(),
  openDate: z.number().optional(), closedDate: z.number().optional(),
  netAccountValue: z.number(), totalAccountValue: z.number(),
  cashAvailableForInvestment: z.number(), marginBuyingPower: z.number().optional(),
  dayTraderStatus: z.boolean(),
}).catchall(z.unknown());

export const BrokerLegacyAccountsQuerySchema = z.object({
  mode: z.string().describe("Discovery mode: rest | mcp. mcp adds asOf.").optional(),
});
export const BrokerLegacyAccountsResponseSchema = z.object({
  count: z.number(), accounts: z.array(BrokerLegacyAccountSchema), asOf: z.string().optional(),
}).catchall(z.unknown());

export const BrokerLegacyPositionSchema = z.object({
  symbol: z.string(), description: z.string(), quantity: z.number(),
  securityType: z.string().optional(),
  positionType: z.enum(["LONG", "SHORT"]).optional(),
  optionType: z.enum(["CALL", "PUT"]).optional(),
  strikePrice: z.number().optional(), expirationDate: z.string().optional(),
  costBasisKnown: z.boolean().optional(), pricePaid: z.number(), costBasis: z.number(),
  currentPrice: z.number(), marketPrice: z.number(), marketValue: z.number(),
  totalGain: z.number(), unrealizedGainLoss: z.number(), totalGainPercent: z.number(),
  unrealizedGainLossPercent: z.number(), daysGain: z.number(), daysGainPercent: z.number(),
}).catchall(z.unknown());

export const BrokerLegacyPositionsQuerySchema = z.object({
  mode: z.string().describe("Positions mode: rest | mcp.").optional(),
});
export const BrokerLegacyPositionsResponseSchema = z.object({
  account: BrokerLegacyAccountSchema,
  accounts: z.array(BrokerLegacyAccountSchema).optional(),
  positions: z.array(BrokerLegacyPositionSchema),
  totalPortfolioValue: z.number().optional(), totalCash: z.number().optional(),
  positionsCount: z.number().optional(), asOf: z.string().optional(),
  error: z.string().optional(),
}).catchall(z.unknown());

export const BrokerLegacyQuoteQuerySchema = z.object({
  symbol: z.string().optional(),
  mode: z.string().describe("Quote mode: rest | mcp.").optional(),
});
export const BrokerLegacyQuoteResponseSchema = z.object({
  symbol: z.string(), companyName: z.string(), lastPrice: z.number(),
  price: z.number().optional(), change: z.number(), changePercent: z.number(),
  bid: z.number(), ask: z.number(), bidSize: z.number().optional(),
  askSize: z.number().optional(), volume: z.number(), averageVolume: z.number().optional(),
  open: z.number(), high: z.number(), low: z.number(), previousClose: z.number().optional(),
  peRatio: z.number().optional(), marketCap: z.number().optional(),
  week52High: z.number().optional(), week52Low: z.number().optional(),
  high52: z.number().optional(), low52: z.number().optional(), rsi: z.number().optional(),
  macdSignal: z.string().optional(), sector: z.string().optional(),
  listingExchange: z.string().optional(), source: z.string().optional(),
  quoteStatus: z.string().optional(), dateTime: z.string().optional(), timestamp: z.string(),
}).catchall(z.unknown());

export const BrokerLegacyScreenQuerySchema = z.object({
  sector: z.string().optional(), maxRsi: z.string().optional(), minRsi: z.string().optional(),
  gainersOnly: z.string().describe('"true" enables.').optional(),
  losersOnly: z.string().describe('"true" enables.').optional(),
  universe: z.string().optional(),
  async: z.string().describe('"1" starts an async workflow screen (202).').optional(),
  mode: z.string().describe("Scan mode: screened | listings.").optional(),
  screenMode: z.string().describe("deterministic | non-deterministic (async only).").optional(),
  screenIntent: z.string().optional(),
  email: z.string().describe("Checkout contact, required only when monetization is on.").optional(),
});

export const BrokerLegacyScreenBodySchema = z.object({
  sector: z.string(), minPrice: z.number(), maxPrice: z.number(),
  exchange: z.string().describe("ALL | NASDAQ | NYSE | AMEX"),
  minMarketCap: z.number(), maxPeRatio: z.number(), maxRsi: z.number(), minRsi: z.number(),
  maxPercentB: z.number(), minPercentB: z.number(), requireSqueezeGate: z.boolean(),
  requireAboveAnchoredVwap: z.boolean(), minAtrPct: z.number(), maxAtrPct: z.number(),
  regimeFilter: z.string().describe("UP | DN | RNG"), minCompositeBiasScore: z.number(),
  requireNoRecentDeathCross: z.boolean(), requireOrbBreakout: z.boolean(),
  minAbsGapPct: z.number(), requirePreMarketMomentumGap: z.boolean(),
  gainersOnly: z.boolean(), losersOnly: z.boolean(),
  rsiFilter: z.string().describe("oversold | overbought | neutral | any"),
  momentum: z.string().describe("bullish_breakout | bearish_pullback | high_relative_volume | any"),
  gainersLosers: z.string().describe("gainers | losers | active | all | movers"),
  minVolume: z.number(), search: z.string(), limit: z.number(),
  universe: z.string().describe('Known screening universe name, or "ALL" for the sharded run.'),
  symbols: z.array(z.string()), minScore: z.number(), emailTo: z.string(),
  pushToSlack: z.boolean(), slackChannel: z.string(), webhookUrl: z.string(),
  generatePdf: z.boolean(),
  patternRef: z.object({ patternId: z.string(), version: z.string() }),
  patternQualifications: z.array(z.string()), providerId: z.string(), brokerId: z.string(),
  async: z.boolean(), email: z.string(),
  screenMode: z.string().describe("deterministic | non-deterministic (async only)"),
  screenIntent: z.string(), mode: z.string().describe("screened | listings"),
});

export const BrokerLegacyScreenResponseSchema = z.object({
  universe: z.string().optional(), totalScanned: z.number().optional(),
  totalScreened: z.number().optional(), matchedCount: z.number().optional(),
  opportunities: z.array(z.object({}).catchall(z.unknown())).optional(),
  stocks: z.array(z.object({}).catchall(z.unknown())).optional(),
  discoveryMessage: z.string().optional(), scannedAt: z.string().optional(),
  pdfKey: z.string().optional(), pdfStatus: z.string().optional(), pdfError: z.string().optional(),
  reportUrl: z.string().optional(), xlsxKey: z.string().optional(),
  xlsxStatus: z.string().optional(), xlsxUrl: z.string().optional(),
  sharded: z.boolean().optional(),
  universes: z.array(z.object({
    universe: z.string(), totalScanned: z.number(), matchedCount: z.number(),
    opportunities: z.array(z.object({}).catchall(z.unknown())),
    stocks: z.array(z.object({}).catchall(z.unknown())),
    discoveryMessage: z.string().optional(), scannedAt: z.string().optional(),
    reportUrl: z.string().optional(), success: z.boolean(), error: z.string().optional(),
  }).catchall(z.unknown())).optional(),
  filterApplied: z.object({}).catchall(z.unknown()).optional(),
  filterSummary: z.string().optional(), status: z.string().optional(),
  validationError: z.string().optional(), jobId: z.string().optional(),
  workflowId: z.string().optional(), existing: z.boolean().optional(),
  statusUrl: z.string().optional(), runRequestId: z.string().optional(),
}).catchall(z.unknown());

export const BrokerLegacyOrderPreviewBodySchema = z.object({
  symbol: z.string(), quantity: z.union([z.string(), z.number()]),
  orderAction: z.string().describe("BUY | SELL | BUY_TO_COVER | SELL_SHORT"),
  action: z.string().describe("BUY | SELL | BUY_TO_COVER | SELL_SHORT"),
  orderType: z.string().describe("MARKET | LIMIT | STOP | STOP_LIMIT"),
  limitPrice: z.union([z.string(), z.number()]),
  stopPrice: z.union([z.string(), z.number()]),
  optionLegs: z.array(BrokerOrderLegSchema),
  assetClass: z.string().describe("equity | options"),
  strategyNetDebit: z.number(), mode: z.string().describe("broker | local"),
});

export const BrokerLegacyOrderExecuteBodySchema = z.object({
  orderId: z.string(), draftId: z.string(),
  decision: z.string().describe("approved | rejected"),
  action: z.string(), orderAction: z.string(), symbol: z.string(),
  quantity: z.union([z.string(), z.number()]), previewId: z.string(),
});

export const ApiKeyIdParamsSchema = z.object({ id: z.string() });

export const AdsBannerConfigResponseSchema = z.object({
  tier: z.enum(["Free", "Subscribed"]), adsAllowed: z.boolean(),
  googleUnitsAllowed: z.boolean(), amazonUnitsAllowed: z.boolean(),
  sponsorSpotlightAllowed: z.boolean(), adNetworkStripAllowed: z.boolean(),
  googlePublisherId: z.string(), googleAdSlots: z.record(z.string(), z.string()),
  amazonPublisherId: z.string(), amazonAdSlots: z.record(z.string(), z.string()),
  associatesTrackingId: z.string(),
}).catchall(z.unknown());

export const AdClickBodySchema = z.object({ id: z.string() });
export const ClickBeaconBodySchema = z.object({
  id: z.string(), mode: z.string().describe("rest | mcp").optional(),
});
export const ClickBeaconResponseSchema = z.object({
  success: z.boolean(), clicks: z.number().optional(),
  impressions: z.number().optional(), earnings: z.number().optional(),
  error: z.string().optional(),
}).catchall(z.unknown());

export const PaymentGatewayStatusSchema = z.object({
  id: z.string().describe("stripe | paypal | lemonsqueezy"), name: z.string(),
  configured: z.boolean(),
  mode: z.enum(["live", "sandbox", "simulated", "mcp_remote"]),
  capabilities: z.array(z.string()), mcpServerUrl: z.string().optional(),
  protocol: z.enum(["mcp_json_rpc", "rest_api", "sandbox_simulated"]),
}).catchall(z.unknown());

export const PaymentsStatusResponseSchema = z.object({
  gateways: z.array(PaymentGatewayStatusSchema),
  agentDids: z.record(z.string(), z.string()), userDid: z.string(),
}).catchall(z.unknown());

export const PaymentTransactionSchema = z.object({
  id: z.string(), sessionId: z.string(), action: z.string(), amount: z.number(),
  currency: z.string(), customer: z.string(), gateway: z.string(),
  gatewayRef: z.string(), status: z.string(), checkoutUrl: z.string(),
  proposerDid: z.string(), authorizerDid: z.string().optional(),
  proofSignature: z.string(), note: z.string(), createdAt: z.string(), updatedAt: z.string(),
}).catchall(z.unknown());

export const PaymentsTransactionsQuerySchema = z.object({
  mode: z.string().describe("rest | mcp").optional(),
  limit: z.string().optional(), status: z.string().optional(),
});
export const PaymentsTransactionsResponseSchema = z.object({
  count: z.number(), transactions: z.array(PaymentTransactionSchema),
  summary: z.object({
    totalVolume: z.number(), completedCount: z.number(),
    pendingCount: z.number(), verifiedDidCount: z.number(),
  }).catchall(z.unknown()).optional(),
}).catchall(z.unknown());

export const PaymentCreateBodySchema = z.object({
  amount: z.number(), currency: z.string().optional(), customer: z.string().optional(),
  action: z.string().describe("charge | refund | invoice; defaults to charge").optional(),
  gateway: z.string().describe("stripe | paypal | lemonsqueezy | sandbox; defaults to stripe").optional(),
  description: z.string().optional(), mode: z.string().describe("rest | mcp").optional(),
});
export const PaymentCreateResponseSchema = z.object({
  success: z.boolean(), transaction: PaymentTransactionSchema.optional(),
  error: z.string().optional(), code: z.string().optional(),
}).catchall(z.unknown());

export const PaymentConfirmBodySchema = z.object({
  draftId: z.string(),
  decision: z.string().describe("approved | rejected; defaults to approved").optional(),
  note: z.string().optional(), mode: z.string().describe("rest | mcp").optional(),
});
export const PaymentConfirmResponseSchema = z.object({
  success: z.boolean(), status: z.string().describe("completed | rejected"),
  draftId: z.string(), checkoutUrl: z.string().optional(),
  gatewayRef: z.string().optional(), authorizerDid: z.string().optional(),
  decision: z.string().optional(), executorDid: z.string().optional(),
  executedAt: z.string().optional(), transaction: PaymentTransactionSchema.optional(),
}).catchall(z.unknown());

export const JourneyDecisionBodySchema = z.object({
  sagaId: z.string(), decision: z.string().describe("approved | denied"),
  surface: z.string().describe("panel | chat; defaults to panel").optional(),
});
export const JourneyDecisionResponseSchema = z.object({
  accepted: z.boolean(), superseded: z.boolean().optional(),
  decidedBy: z.string().optional(), error: z.string().optional(),
}).catchall(z.unknown());

export const MeterEventBodySchema = z.object({
  receiptId: z.string(), protocol: z.string().describe("stripe | x402"),
  userLogin: z.string(), priceUSD: z.number(), category: z.string().describe("saga"),
  tenantId: z.string().nullable().optional(),
});
export const MeterEventResponseSchema = z.object({
  id: z.string(), duplicate: z.boolean(),
}).catchall(z.unknown());

export const ManagedWebhookParamsSchema = z.object({ endpointId: z.string() });
export const ManagedWebhookResponseSchema = z.object({
  receiptId: z.string().optional(), eventType: z.string().optional(),
  outcome: z.string().describe("queued").optional(),
  error: z.string().optional(), code: z.string().optional(),
}).catchall(z.unknown());

export const ScheduleWebhookFollowupResponseSchema = z.object({
  jobId: z.string(), status: z.literal("queued"), statusUrl: z.string(),
  capability: z.enum(["followup.report", "followup.deliver", "followup.notify"]),
  runAt: z.string(), workflowId: z.string(), scheduleId: z.string().nullable(),
}).catchall(z.unknown());

// --- Options panel ops (#7706; etradeOptions.ts branches) ---
export const OptionsPanelScreenSchema = z.object({
  scannedAt: z.string().optional(), underlyingsScanned: z.number(),
  contractsEvaluated: z.number(), contractsMatched: z.number(),
  quoteQuality: z.object({}).catchall(z.unknown()).optional(),
  fetchErrors: z.array(z.object({ symbol: z.string(), reason: z.string() }).catchall(z.unknown())).optional(),
  warnings: z.array(z.string()).optional(),
}).catchall(z.unknown());

export const RankedStrategySchema = z.object({
  candidate: StrategyCandidateSchema, rank: z.number(), compositeScore: z.number(),
  components: z.object({
    engineScore: z.number(), probability: z.number(), rewardRisk: z.number(),
    capitalSafety: z.number(), liquidity: z.number(),
  }).catchall(z.unknown()),
}).catchall(z.unknown());

export const StrategyRiskReportSchema = z.object({
  id: z.string(), maxLoss: z.number(), maxProfit: z.number().nullable(),
  maxProfitUnbounded: z.boolean(), breakevens: z.array(z.number()),
  probabilityOfProfit: z.number(), netGreeks: z.object({}).catchall(z.unknown()),
  budgetUsedPct: z.number(), withinBudget: z.boolean(),
  worstScenario: z.object({}).catchall(z.unknown()),
  bestScenario: z.object({}).catchall(z.unknown()), isCredit: z.boolean(),
}).catchall(z.unknown());

export const OptionsBestTradePickSchema = z.object({
  status: z.string().describe("recommended | research_only | no_trade"),
  riskProfile: z.string().optional(), confidence: z.string().optional(),
  best: RankedStrategySchema.optional(),
  alternatives: z.array(RankedStrategySchema).optional(),
  tradePlan: z.array(z.object({}).catchall(z.unknown())).optional(),
  rationale: z.array(z.string()).optional(), blockers: z.array(z.string()).optional(),
  humanApprovalRequired: z.boolean().optional(), disclaimer: z.string().optional(),
}).catchall(z.unknown());

export const OptionsLlmIdeasBodySchema = z.object({
  symbol: z.string(), question: z.string(), refresh: z.boolean().optional(),
});
export const OptionsLlmIdeasResponseSchema = z.object({
  mode: z.enum(["llm_evaluation_of_quant_candidates"]), error: z.string().optional(),
  isSynthetic: z.boolean().optional(), notice: z.string().optional(),
  llm: z.object({
    status: z.enum(["complete", "error"]), model: z.string(),
    answer: z.string().optional(), error: z.string().optional(),
    contractSymbols: z.array(z.string()).optional(),
  }).catchall(z.unknown()),
  quant: z.object({
    ranked: z.array(RankedStrategySchema),
    scoreWeights: z.object({}).catchall(z.unknown()), candidateCount: z.number(),
  }).catchall(z.unknown()).optional(),
  groups: z.array(z.object({}).catchall(z.unknown())).optional(),
  finalAnalysis: z.object({}).catchall(z.unknown()).optional(),
  llmInput: z.object({}).catchall(z.unknown()).optional(),
  retrievedData: z.object({
    symbol: z.string(), question: z.string(), dataSource: z.string(),
    expirations: z.array(z.object({}).catchall(z.unknown())),
    optionChains: z.array(z.unknown()),
  }).catchall(z.unknown()),
  dataCoverage: z.object({
    expirationCount: z.number(), chainCount: z.number(), contractCount: z.number(),
    sentContractCount: z.number(), estimatedInputTokens: z.number(),
    inputTruncated: z.boolean(), cached: z.boolean().optional(),
    fetchedAt: z.number().optional(),
  }).catchall(z.unknown()),
}).catchall(z.unknown());

export const OptionsCompareBodySchema = OptionsRecommendBodySchema.extend({
  riskProfile: z.string().describe("conservative | balanced | aggressive").optional(),
  alternatives: z.number().optional(),
});
export const OptionsCompareResponseSchema = z.object({
  mode: z.enum(["same_candidate_ranking"]),
  quant: z.object({
    ranked: z.array(RankedStrategySchema),
    scoreWeights: z.object({}).catchall(z.unknown()), candidateCount: z.number(),
  }).catchall(z.unknown()),
  llm: z.object({
    status: z.enum(["complete", "error"]), model: z.string(),
    ranked: z.array(z.object({
      candidateId: z.string(), rank: z.number().optional(), score: z.number(),
      rationale: z.string(), risks: z.array(z.string()),
    }).catchall(z.unknown())).optional(),
    error: z.string().optional(),
  }).catchall(z.unknown()),
  llmInput: z.object({}).catchall(z.unknown()),
  quantStrategyPool: z.array(z.object({
    type: z.string(), label: z.string(), generated: z.number(), bestScore: z.number(),
  }).catchall(z.unknown())),
  screen: OptionsPanelScreenSchema,
  contracts: z.array(z.object({}).catchall(z.unknown())),
  contractRejections: z.array(z.object({}).catchall(z.unknown())),
}).catchall(z.unknown());

export const OptionsDiscoveryBodySchema = OptionsRecommendBodySchema
  .omit({ expirationDteBands: true, candidateLimit: true })
  .extend({
    candidateLimit: z.union([z.number(), z.literal("all")]).optional(),
    strategyFilter: z.object({
      strategyTypes: z.array(z.string()).optional(),
      minProbabilityOfProfit: z.number().optional(), maxNetDebit: z.number().optional(),
      minNetCredit: z.number().optional(), minTargetPnl: z.number().optional(),
      minMaxProfit: z.number().optional(), minRewardRisk: z.number().optional(),
      maxProfitGreaterThanMaxLoss: z.boolean().optional(),
      maxBreakevenDistancePct: z.number().optional(), maxLegs: z.number().optional(),
      requireFresh: z.boolean().optional(),
    }).optional(),
    riskProfile: z.string().describe("conservative | balanced | aggressive").optional(),
    alternatives: z.number().optional(),
  });
export const OptionsStrategiesBodySchema = OptionsDiscoveryBodySchema.extend({
  minProbabilityOfProfit: z.number().optional(),
});

export const OptionsComparisonResponseSchema = z.object({
  status: z.enum(["compared", "no_candidates"]), reason: z.string().optional(),
  artifact: z.object({}).catchall(z.unknown()).optional(),
  generationNotes: z.object({}).catchall(z.unknown()).optional(),
  symbol: z.string(), dataSource: z.string(), screen: OptionsPanelScreenSchema,
  contractRejections: z.array(z.object({}).catchall(z.unknown())),
  snapshotError: z.string().optional(), timestamp: z.string().optional(),
}).catchall(z.unknown());

export const OptionsComparisonOutcomesQuerySchema = z.object({ runId: z.string().optional() });
export const OptionsComparisonOutcomesResponseSchema = z.object({
  runId: z.string(),
  outcomes: z.array(z.object({
    id: z.string(), run_id: z.string(), arm: z.string(), candidate_id: z.string(),
    structure: z.string(), symbol: z.string(), status: z.string(),
    provenance: z.string(), created_at: z.string(),
  }).catchall(z.unknown())),
}).catchall(z.unknown());

export const OptionsStrategiesResponseSchema = z.object({
  status: z.enum(["ranked_candidates", "no_candidates"]),
  strategyMode: z.string().optional(), scoreModel: z.string().optional(),
  ranked: z.array(RankedStrategySchema).optional(),
  candidates: z.array(StrategyCandidateSchema.partial().extend({
    structureRewardRisk: z.number().nullable().optional(),
    scoreModel: z.string().optional(),
  })).optional(),
  riskReports: z.array(StrategyRiskReportSchema).optional(),
  evaluations: z.array(z.object({}).catchall(z.unknown())).optional(),
  nameLedger: z.array(z.object({}).catchall(z.unknown())).optional(),
  screenedOut: z.array(z.object({ id: z.string(), reason: z.string() }).catchall(z.unknown())).optional(),
  excluded: z.array(z.object({}).catchall(z.unknown())).optional(),
  screen: OptionsPanelScreenSchema,
  contracts: z.array(z.object({}).catchall(z.unknown())),
  contractRejections: z.array(z.object({}).catchall(z.unknown())).optional(),
  dataSource: z.string(), snapshotError: z.string().optional(),
  pdfKey: z.string().optional(), reportUrl: z.string().optional(),
  xlsxKey: z.string().optional(), xlsxUrl: z.string().optional(),
  csvKey: z.string().optional(), csvUrl: z.string().optional(),
}).catchall(z.unknown());

export const OptionsBestTradeResponseSchema = z.object({
  bestTrade: OptionsBestTradePickSchema,
  evaluations: z.array(z.object({}).catchall(z.unknown())).optional(),
  nameLedger: z.array(z.object({}).catchall(z.unknown())).optional(),
  screen: OptionsPanelScreenSchema,
  contracts: z.array(z.object({}).catchall(z.unknown())),
  contractRejections: z.array(z.object({}).catchall(z.unknown())),
  dataSource: z.string(), snapshotError: z.string().optional(),
  pdfKey: z.string().optional(), reportUrl: z.string().optional(),
  xlsxKey: z.string().optional(), xlsxUrl: z.string().optional(),
  csvKey: z.string().optional(), csvUrl: z.string().optional(),
}).catchall(z.unknown());

export const OptionsScreenerFilterSchema = z.object({
  underlyingSymbols: z.array(z.string()).optional(), maxUnderlyings: z.number().optional(),
  sector: z.string().optional(),
  contractType: z.string().describe("CALL | PUT | BOTH").optional(),
  minVolume: z.number().optional(), minOpenInterest: z.number().optional(),
  maxSpreadPct: z.number().optional(), maxQuoteAgeSeconds: z.number().optional(),
  minDelta: z.number().optional(), maxDelta: z.number().optional(),
  minGamma: z.number().optional(), maxGamma: z.number().optional(),
  minTheta: z.number().optional(), maxTheta: z.number().optional(),
  minVega: z.number().optional(), maxVega: z.number().optional(),
  minRho: z.number().optional(), maxRho: z.number().optional(),
  minPrice: z.number().optional(), maxPrice: z.number().optional(),
  minImpliedVolatility: z.number().optional(), maxImpliedVolatility: z.number().optional(),
  minDte: z.number().optional(), maxDte: z.number().optional(),
  expirationDteBands: z.array(z.object({
    minDte: z.number(), maxDte: z.number(), maxExpirations: z.number().optional(),
  })).optional(),
  moneyness: z.string().describe("ITM | OTM | ATM | ALL").optional(),
  maxStrikeDistancePct: z.number().optional(), limit: z.number().optional(),
  sortBy: z.string().describe("volume | spreadPct | iv | volumeOiRatio | dte | strikeDistance").optional(),
});
export const OptionsScreenBodySchema = OptionsScreenerFilterSchema.extend({
  pushToSlack: z.boolean().optional(), slackChannel: z.string().optional(),
  universe: z.string().optional(), emailTo: z.string().optional(),
});
export const OptionsScreenQuerySchema = z.object({
  sector: z.string().optional(), contractType: z.string().optional(),
  minDelta: z.string().optional(), maxDelta: z.string().optional(),
  minGamma: z.string().optional(), maxGamma: z.string().optional(),
  minTheta: z.string().optional(), maxTheta: z.string().optional(),
  minIv: z.string().optional(), maxIv: z.string().optional(),
  minVolume: z.string().optional(), minOi: z.string().optional(),
  maxSpreadPct: z.string().optional(), maxQuoteAgeSeconds: z.string().optional(),
  minDte: z.string().optional(), maxDte: z.string().optional(),
  moneyness: z.string().optional(), symbols: z.string().optional(),
  maxUnderlyings: z.string().optional(), limit: z.string().optional(),
});
export const OptionsScreenResponseSchema = z.object({
  totalUnderlyingsScanned: z.number(), totalContractsEvaluated: z.number(),
  matchedCount: z.number(), totalMatches: z.number().optional(),
  rejectionCount: z.number().optional(),
  filterApplied: z.object({}).catchall(z.unknown()), filterSummary: z.string(),
  contracts: z.array(z.object({}).catchall(z.unknown())), scannedAt: z.string(),
  dataSource: z.enum(["live", "calibrated-demo"]).optional(),
  quoteQuality: z.object({}).catchall(z.unknown()).optional(),
  status: z.enum(["matches_found", "no_matches", "error"]),
  validationError: z.string().optional(),
  fetchErrors: z.array(z.object({ symbol: z.string(), reason: z.string() }).catchall(z.unknown())).optional(),
  warnings: z.array(z.string()).optional(),
  rejections: z.array(z.object({}).catchall(z.unknown())).optional(),
  putCallRatios: z.record(z.string(), z.object({
    putCallRatio: z.number(), signal: z.string(),
  }).catchall(z.unknown())).optional(),
  pdfKey: z.string().optional(), reportUrl: z.string().optional(),
  xlsxKey: z.string().optional(), xlsxUrl: z.string().optional(),
  csvKey: z.string().optional(), csvUrl: z.string().optional(),
}).catchall(z.unknown());

export const OptionsUnifiedBodySchema = z.object({
  action: z.string().describe("screen | strategies | best_trade | opportunities | recommend | compare | llm_ideas | llm_evaluate | config | catalog | discovery"),
  symbol: z.string().optional(), symbols: z.array(z.string()).optional(),
  maxSymbols: z.number().optional(),
  thesis: z.string().describe("bullish | bearish | range_bound | large_move").optional(),
  targetPrice: z.number().optional(), targetDate: z.string().optional(),
  expectedIvDirection: z.string().describe("rise | unchanged | fall").optional(),
  riskProfile: z.string().describe("conservative | balanced | aggressive").optional(),
  allowedStrategies: z.array(z.string()).optional(),
  maxPlannedLoss: z.number().optional(), minRewardRisk: z.number().optional(),
  optimizationBias: z.number().optional(),
  mode: z.string().describe("strategy_fit | per_name_best").optional(),
  perSymbol: z.record(z.string(), z.object({
    thesis: z.string().optional(),
    target: z.object({
      kind: z.string().describe("absolute | percent | em"),
      price: z.number().optional(), pct: z.number().optional(),
      multiple: z.number().optional(),
    }).optional(),
  })).optional(),
  eventCalendarBySymbol: z.record(z.string(), z.object({}).catchall(z.unknown())).optional(),
  statedTarget: z.object({ price: z.number(), symbol: z.string().optional() }).optional(),
  minDte: z.number().optional(), maxDte: z.number().optional(),
  offset: z.number().optional(), profileId: z.string().optional(),
  profileName: z.string().optional(), filter: OptionsScreenerFilterSchema.optional(),
  channel: z.string().describe("ui | slack | email | voice | webhook | mcp | chat").optional(),
  question: z.string().optional(), limit: z.number().optional(),
  userLogin: z.string().optional(),
  overrideEnv: z.string().describe("paper | live").optional(),
  evaluateAllStrategies: z.boolean().optional(),
  strategyMode: z.string().describe("thesis | all | no-view").optional(),
  farDated: z.boolean().optional(),
  trigger: z.string().describe("scheduled | manual | triggered | copilot | autopilot").optional(),
  candidateLimit: z.union([z.number(), z.literal("all")]).optional(),
  pushToSlack: z.boolean().optional(), slackChannel: z.string().optional(),
});
export const OptionsUnifiedQuerySchema = z.object({
  action: z.string().optional(), symbol: z.string().optional(),
  symbols: z.string().optional(), thesis: z.string().optional(),
  targetPrice: z.string().optional(), riskProfile: z.string().optional(),
  channel: z.string().optional(), limit: z.string().optional(),
});
export const OptionsUnifiedResponseSchema = z.object({
  success: z.boolean().optional(), action: z.string().optional(),
  channel: z.string().optional(), summary: z.string().optional(),
  status: z.string().optional(), error: z.string().optional(),
  meta: z.object({
    symbol: z.string().optional(), underlyingsCount: z.number().optional(),
    contractsCount: z.number().optional(), strategiesCount: z.number().optional(),
    generatedAt: z.string(), environment: z.string(), cached: z.boolean(),
  }).catchall(z.unknown()).optional(),
  result: z.object({}).catchall(z.unknown()).optional(),
  text: z.string().optional(),
  blocks: z.array(z.object({}).catchall(z.unknown())).optional(),
  html: z.string().optional(), spokenText: z.string().optional(),
  displayMarkdown: z.string().optional(),
  content: z.array(z.object({ type: z.string(), text: z.string() }).catchall(z.unknown())).optional(),
  reportUrl: z.string().optional(), xlsxUrl: z.string().optional(),
  csvKey: z.string().optional(), csvUrl: z.string().optional(),
}).catchall(z.unknown());

export const OptionsRegenerateBodySchema = z.object({ reportId: z.string().optional() });
export const OptionsRegenerateResponseSchema = OptionsUnifiedResponseSchema.extend({
  missing: z.array(z.string()).optional(),
});

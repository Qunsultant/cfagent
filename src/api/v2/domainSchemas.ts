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

// --- Auth & public OAuth (src/server/routes/auth.ts,
// src/security/etradeOAuth.ts, src/security/publicOAuth.ts) ---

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

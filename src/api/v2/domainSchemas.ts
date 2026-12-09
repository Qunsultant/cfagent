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

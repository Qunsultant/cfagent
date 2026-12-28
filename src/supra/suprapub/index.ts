/**
 * SupraPub — the one delivery/publishing capability (issue #7165,
 * consolidation program #7579).
 *
 * Public surface: the canonical delivery contract (`deliverOnce`),
 * the channel registry, the claim store behind it, the transport
 * port and channel adapters (slice 1: Slack; slice 2: foundation +
 * webhook; slice 3: email), and the delivery doors. Every consumer delivers through
 * `deliverOnce` — one delivery invocation per run per channel,
 * claimed through the ONE suppressor before sending. Outside code
 * imports this capability only through the @supra/pub barrel.
 *
 * No DO dependency: no Durable Object in this capability's code path,
 * no DO storage, no DO binding.
 */

// Core: contract, channels, destinations, suppression, config.
export {
  deliverOnce,
  type SupraPubDeliveryStatus,
  type SupraPubDeliverRequest,
  type SupraPubDeliverResult,
} from "./core/deliver";
export { SUPRAPUB_CHANNELS, isSupraPubChannel, type SupraPubChannel } from "./core/channels";
export {
  deliveryDestinationFor,
  scopedDeliveryClaimRunId,
  supraPubDestinationResolver,
} from "./core/destinations";
export { createAsyncDeliverySuppressor, createDeliverySuppressor } from "./core/suppression";
export {
  createSupraPubSuppressor,
  createLazySupraPubSuppressor,
  hasDurableClaimStore,
} from "./core/suppressor";
export { createD1DeliverySuppressor } from "./core/suppressor";
export {
  readWebhookEndpoints,
  resolveWebhookEndpoint,
  resolveWebhookEndpointSecret,
  validateWebhookEndpointRegistry,
  type WebhookEndpointConfig,
  type WebhookEndpointRegistry,
  type WebhookEndpointTargetKind,
} from "./core/config";

// Ports: transport, claim store, destination.
export type { DeliverySendResult, DeliveryTransportPort } from "./ports/transportPorts";
export type {
  AsyncDeliverySuppressionStore,
  AsyncDeliverySuppressor,
  DeliverySuppressionStore,
  DeliverySuppressor,
} from "./ports/claimStorePorts";
export type { DestinationResolverPort } from "./ports/destinationPorts";

// Slack channel adapter (#7579 slice 1 — moved from src/services/).
export { deliverGatedSlack, type GatedSlackDelivery } from "./adapters/gatedSlackDelivery";
// Failed-send retry publisher/consumer (#7890, #7859).
export {
  consumeDeliveryRetry,
  publishDeliveryRetry,
  resolveDeliveryRetryPolicy,
  type DeliveryRetryConsumerDeps,
} from "./adapters/deliveryRetry";
export {
  deliverScreenerToSlack,
  deliverScreenerToSlackA2A,
  deliverScreenerToSlackDirect,
  type ScreenerSlackDelivery,
  type ScreenerSlackFile,
  type ScreenerSlackPdf,
} from "./adapters/screenerSlackDelivery";
export {
  postFilesToSlack,
  type SlackFile,
  type SlackFilesEnv,
  type SlackPostResult,
} from "./adapters/slackFiles";
export {
  SLACK_WEBHOOK_MAX_REQUESTS,
  SLACK_WEBHOOK_WINDOW_MS,
  checkSlackWebhookRateLimit,
  isSlackWebhookUrl,
} from "./adapters/slackWebhookRateLimit";
export { createSlackTransport } from "./adapters/slackTransport";

// Webhook channel adapters (#7579 slice 2).
export { ETradeWebhookService } from "./adapters/tradingWebhooks";
export { createWebhookTransport, type WebhookDispatchRequest } from "./adapters/webhookTransport";
export {
  type SettingsChange,
  type SettingsChangeKind,
  type SettingsChangeNotifier,
} from "./core/settingsChange";
export {
  WEBHOOK_RECEIVED_EVENT_TYPE,
  WebhookNoHandlerError,
  buildWebhookEnvelope,
  isWebhookNoHandlerError,
  parseWebhookDelivery,
  type WebhookDelivery,
} from "./adapters/webhookDelivery";

// Email channel adapters (#7579 slice 3 — moved from src/services/).
export type { EmailAttachment, EmailMessage, EmailSender } from "./ports/emailPorts";
export {
  DEFAULT_EMAIL_FROM,
  createEmailSender,
  type EmailSenderEnv,
} from "./adapters/cloudflareEmailSender";
export { createEmailTransport } from "./adapters/emailTransport";
export {
  applyUnsubscribe,
  buildDigestEmail,
  buildWelcomeEmail,
  sendDailyDigest,
  sendWelcomeBestEffort,
  signUnsubscribeToken,
  verifyUnsubscribeToken,
  type DigestSendResult,
  type LifecycleEmailSender,
  type VerifiedUnsubscribeToken,
} from "./adapters/lifecycleEmail";
export {
  createLifecycleEmailSender,
  resolveLifecycleEmailTier,
  sendDueDigests,
  shouldFireDigestPass,
  type DigestPassInput,
  type DigestPassSummary,
  type DigestPassUserReason,
  type DigestPassUserResult,
} from "./adapters/lifecycleDigestPass";
export {
  sendProvisioningWelcome,
  type ProvisioningWelcomeResult,
} from "./adapters/provisioningWelcome";
export {
  buildDigestHighlights,
  createDigestContentProvider,
  digestWindowStartMs,
  formatDigestHighlight,
  type DigestHighlightRow,
  type DigestReportReader,
} from "./adapters/digestContentProvider";
export {
  OPTIONS_PDF_CONTENT_TYPE,
  OPTIONS_XLSX_CONTENT_TYPE,
  resolveOptionsRunEmailRecipient,
  sendOptionsRunEmail,
  type OptionsRunEmailArgs,
  type OptionsRunEmailDeps,
  type OptionsRunEmailFile,
} from "./adapters/optionsRunEmail";
export {
  USER_EMAIL_DESTINATION_KEY_PREFIX,
  createUserEmailDestinationStore,
  getStoredEmailDestination,
  normalizeEmailDestination,
  resolveEmailDestination,
  userEmailDestinationStore,
  type EmailDestinationRecord,
  type NormalizeResult as EmailDestinationNormalizeResult,
  type ResolveEmailDestinationInput,
  type UserEmailDestinationStore,
} from "./adapters/userEmailDestination";

// Doors: catalogue (API v2 + MCP, one schema) and webhook edge doors.
export {
  SUPRAPUB_OPERATION_ACCESS,
  supraPubMcpToolName,
  type SupraPubOperationAccess,
} from "./core/operationAccess";
export {
  SUPRAPUB_DOOR_DEFINITIONS,
  SUPRAPUB_DOOR_OPERATIONS,
  SUPRAPUB_MCP_TOOL_METADATA,
  SUPRAPUB_OPERATION_REGISTRATIONS,
  SUPRAPUB_GENERATED_DEFINITIONS,
  SUPRAPUB_GENERATED_SURFACE,
  SupraPubCatalogueOperationSchema,
  SupraPubDoorCatalogueSchema,
  SupraPubEmailChannelSchema,
  SupraPubEmptyInputSchema,
  SUPRAPUB_SEND_DOOR,
  SUPRAPUB_SEND_TEXT_MAX,
  SupraPubSendInputSchema,
  SupraPubSendOutputSchema,
  registerSupraPubMcpTools,
  supraPubDoorCatalogue,
  supraPubOperationInputJsonSchema,
  supraPubEmailChannel,
  supraPubSend,
  type SupraPubCatalogueOperation,
  type SupraPubOperationCaller,
  type SupraPubDoorCatalogue,
  type SupraPubDoorOperation,
  type SupraPubSendDeps,
  type SupraPubSendInput,
  type SupraPubSendOutput,
  type SupraPubSendSlackDelivery,
  type SupraPubEmailChannel,
  type SupraPubEmailChannelEnv,
} from "./doors/deliveryDoors";
// Webhook edge doors are NOT barrel-exported: they pull the schedules
// handler graph, and barrel consumers (API/MCP/workflow ports) must
// stay light (init cycle, gen:openapi). Edge entry: @supra/pub/edge.

// Social channel (#7579 slice 4 — moved from src/agents/social/).
export {
  KNOWN_SOCIAL_CHANNELS,
  buildSocialEnv,
  canPublish,
  enabledChannels,
  parseSocialConfig,
  resolveChannelDisposition,
  type SocialChannel,
  type SocialConfig,
  type SocialDisposition,
  type SocialEnv,
} from "./core/socialConfig";
export {
  CHANNEL_LIMITS,
  createDraft,
  formatDraftText,
  isBriefDate,
  type CreateDraftResult,
  type FormatResult,
  type SocialApprovalRecord,
  type SocialDraft,
  type SocialDraftStatus,
} from "./core/socialDraft";
export type {
  PendingApprovalRecord,
  PendingApprovalStorePort,
  SocialDraftStorePort,
  SocialTransport,
  SocialTransportResponse,
} from "./ports/socialPorts";
export {
  CHANNEL_PUBLISHERS,
  DryRunPublisher,
  createMemoryDryRunSink,
  extractResponseErrorDetail,
  getPublisherDef,
  publishWithPublisher,
  resolvePostUrl,
  resolvePublishTarget,
  resolveSubmissionEndpoint,
  type ChannelPublisherDef,
  type DryRunRecord,
  type DryRunSink,
  type PublishEnv,
  type PublishResult,
  type PublishTarget,
} from "./adapters/socialPublisher";
export { createFetchSocialTransport, type LiveFetchFn } from "./adapters/socialLiveTransport";
export {
  approvalCardValue,
  buildApprovalCard,
  deliverApprovalCard,
  deliverPendingApprovals,
  fetchSlackPost,
  parseApprovalCardValue,
  postSlackText,
  resolveSocialSlackChannel,
  type ApprovalCardInput,
  type ApprovalDeliveryResult,
  type PendingDeliveryResult,
  type SlackDeliveryEnv,
  type SlackPostFn,
  type SlackTextResult,
} from "./adapters/socialDelivery";
export {
  checkAllTokenHealth,
  checkChannelTokenHealth,
  type ChannelTokenHealth,
  type TokenHealthTransport,
  type TokenPresence,
  type TokenValidity,
} from "./adapters/socialTokenHealth";
export {
  createSocialTransport,
  type SocialPublishRequest,
  type SocialTransportDeps,
} from "./adapters/socialTransport";
export {
  SupraPubSocialChannelSchema,
  supraPubSocialChannel,
  type SupraPubSocialChannel,
  type SupraPubSocialChannelEnv,
} from "./doors/socialDoors";

// Slice 5 (#7579): agent/service-resident delivery remainder moved
// into core/ports/adapters/doors; heavy composition modules export
// through @supra/pub/delivery (edge precedent, init cycle), light
// core identity/publication/config also on this barrel.
export {
  UNRESOLVED_DELIVERY_TENANT,
  scheduledDeliveryIdentity,
  manualDeliveryIdentity,
  deliveryIdentityIsTenantScoped,
} from "./core/deliveryIdentity";
export {
  type ResearchPublication,
  publicationFromGenerateStageOutput,
  failedPublication,
} from "./core/researchPublication";
export {
  type ScreenerEmailTransport,
  type ScreenerDeliveryConfigStatus,
  checkScreenerDeliveryConfig,
} from "./core/screenerDeliveryConfig";

// #8446: moved-home adapters/doors consumed through the barrel only.
export { createD1DeliveryClaims } from "./adapters/d1DeliveryClaimsAdapter";
export {
  D1DeliveryDatasetStore,
  createD1DeliveryDatasetDb,
} from "./adapters/d1DeliveryDatasetAdapter";
export {
  createDeliveryDatasetPorts,
  type DeliveryDatasetPortEnv,
} from "./adapters/createDeliveryDatasetPorts";
export {
  createSocialBriefStoreFromEnv,
  createSocialStoresFromEnv,
  createSocialPipelineStoresFromEnv,
} from "./adapters/d1SocialAdapter";
export {
  handleSlackA2A,
  handleSlackHttpRequest,
  handleSlackTradingIngress,
  createSlackWorkerExecutor,
} from "./doors/slackA2aDispatch";

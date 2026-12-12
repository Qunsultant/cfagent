/**
 * SupraPub — the one delivery/publishing capability (issue #7165,
 * consolidation program #7579).
 *
 * Public surface: the canonical delivery contract (`deliverOnce`),
 * the channel registry, the claim store behind it, the transport
 * port and channel adapters (slice 1: Slack; slice 2: foundation +
 * webhook), and the delivery doors. Every consumer delivers through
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
export {
  SUPRAPUB_CHANNELS,
  isSupraPubChannel,
  type SupraPubChannel,
} from "./core/channels";
export {
  deliveryDestinationFor,
  scopedDeliveryClaimRunId,
  supraPubDestinationResolver,
} from "./core/destinations";
export {
  createAsyncDeliverySuppressor,
  createDeliverySuppressor,
} from "./core/suppression";
export {
  createSupraPubSuppressor,
  hasDurableClaimStore,
} from "./core/suppressor";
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
export type {
  DeliverySendResult,
  DeliveryTransportPort,
} from "./ports/transportPorts";
export type {
  AsyncDeliverySuppressionStore,
  AsyncDeliverySuppressor,
  DeliverySuppressionStore,
  DeliverySuppressor,
} from "./ports/claimStorePorts";
export type { DestinationResolverPort } from "./ports/destinationPorts";

// Slack channel adapter (#7579 slice 1 — moved from src/services/).
export {
  deliverGatedSlack,
  type GatedSlackDelivery,
} from "./adapters/gatedSlackDelivery";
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
export {
  createWebhookTransport,
  type WebhookDispatchRequest,
} from "./adapters/webhookTransport";
export {
  SETTINGS_WEBHOOK_SOURCE,
  SETTINGS_WEBHOOK_TIMEOUT_ENV_VAR,
  createSettingsChangeNotifier,
  deliverSettingsChangeWebhook,
  resolveSettingsWebhookTimeoutMs,
  type SettingsChange,
  type SettingsChangeKind,
  type SettingsChangeNotifier,
  type SettingsWebhookDelivery,
  type SettingsWebhookInstanceStub,
  type SettingsWebhookNamespace,
} from "./adapters/settingsWebhookNotify";
export {
  WEBHOOK_RECEIVED_EVENT_TYPE,
  WebhookNoHandlerError,
  buildWebhookEnvelope,
  isWebhookNoHandlerError,
  parseWebhookDelivery,
  type WebhookDelivery,
} from "./adapters/webhookDelivery";

// Doors: catalogue (API v2 + MCP, one schema) and webhook edge doors.
export {
  SupraPubDoorCatalogueSchema,
  supraPubDoorCatalogue,
  type SupraPubDoorCatalogue,
} from "./doors/deliveryDoors";
// Webhook edge doors are NOT barrel-exported: they pull the schedules
// handler graph, and barrel consumers (API/MCP/workflow ports) must
// stay light (init cycle, gen:openapi). Edge entry: @supra/pub/edge.

/**
 * SupraPub — the one delivery/publishing capability (issue #7165).
 *
 * Public surface: the canonical delivery contract (`deliverOnce`), the
 * channel registry, the claim store behind it, and the channel adapters
 * consolidated under #7579 (slice 1: Slack). Every consumer delivers
 * through `deliverOnce` — one delivery invocation per run per channel,
 * claimed through the ONE suppressor before sending. Outside code
 * imports this capability only through the @supra/pub barrel.
 *
 * No DO dependency: no Durable Object in this capability's code path,
 * no DO storage, no DO binding.
 */

export {
  deliverOnce,
  SUPRAPUB_CHANNELS,
  isSupraPubChannel,
  type SupraPubChannel,
  type SupraPubDeliveryStatus,
  type SupraPubDeliverRequest,
  type SupraPubDeliverResult,
} from "./deliver";
export {
  createSupraPubSuppressor,
  hasDurableClaimStore,
} from "./suppressor";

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

/**
 * SupraPub delivery entry (@supra/pub/delivery) — slice 5 of #7579:
 * core/ports/doors + channel delivery adapters of the remainder.
 * Heavy composition modules export through @supra/pub/jobs,
 * @supra/pub/research, and @supra/pub/screen (the @supra/pub/edge
 * init-cycle precedent: one entry loading every composition
 * graph cycles through the pipeline/feed catalogues).
 */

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
export {
  type TenantChannelGate,
  channelGateFromConfig,
  channelDisabledError,
  mapScreeningChannelToTenantChannel,
  type TenantChannelGateAdapters,
  resolveTenantChannelGate,
  resolveTenantChannelGateForTenant,
} from "./core/tenantChannelGate";
export {
  type ScreenerKind,
  screenerKindLabel,
  followupDeliveryEmailSubject,
  type ScreenerOutcomeOpportunity,
  type ScreenerRunOutcome,
  type ScreenerChannelConfig,
  type ScreenerFollowupConfig,
  resolveScreenerFollowupConfig,
  isEmailAllowed,
  type FollowupReportSubmission,
  type FollowupDeliverySubmission,
  type FollowupReportResult,
  followupChannelLabel,
  followupLedgerLinkage,
  plannedDeliveryChannels,
  type StageChainPlanContext,
  planDeliveryFollowups,
  type FollowupNotifySubmission,
  type FollowupLifecycleEvent,
  planLifecycleNotifications,
  OPTIONS_BROADCAST_COVERAGE_FLOOR,
  optionsCoverageBelowBroadcastFloor,
  formatDegradedCoverageNotice,
  formatLifecycleNotification,
  formatHeldNotification,
  formatUndeliverableNotification,
  formatFollowupDeliveryText,
  screenerOutcomeFromEvent,
  screenerOutcomeFromRunResult,
  planInitialFollowups,
  resolveHttpJobChain,
  screenerKindForPath,
  type HttpOutcomeAdapter,
  registerHttpOutcomeAdapter,
  screenerOutcomeFromHttpJob,
} from "./core/screenerFollowups";
export {
  type OptionsRunAlertContext,
  optionsRunContextLine,
  ensureCodedOutcome,
  optionsFailureAlertText,
  claimNoticeDelivery,
} from "./core/optionsRunAlertFormat";
export {
  type PendingApproval,
  type PendingApprovalStore,
  MemoryPendingApprovalStore,
  type ApprovalResult,
  approveDraft,
  rejectDraft,
} from "./core/socialApprovals";
export {
  SOCIAL_BRIEF_MAX_CHARS,
  briefKey,
  resolveBriefDate,
  type SocialBriefStore,
} from "./ports/socialBriefStore";
export {
  type DeliveryClaimInput,
  type DeliveryClaimResult,
  type DeliveryClaimsDoor,
  createDeliveryClaimsDoor,
  createDoorDeliverySuppressor,
} from "./doors/deliveryClaimsDoor";
export {
  type SlackInteractionPayload,
  type ParsedSocialAction,
  parseSocialAction,
  type SocialInteractionResult,
  handleSocialSlackInteraction,
} from "./doors/socialInteractions";
export {
  type ResearchDeliverDeps,
  type ResearchDeliveryOutcome,
  deliverResearchReport,
} from "./adapters/researchDelivery";
export {
  type FollowupDeliveryDeps,
  type FollowupDeliveryInput,
  followupDeliveryText,
  createFollowupDeliveryPort,
} from "./adapters/screenerFollowupDelivery";
export {
  SCREENING_DRAFT_FOOTER,
  type ScreeningChannel,
  type ScreeningDeliverySenders,
  type ScreeningChannelResult,
  formatDiscoveryDelivery,
  formatGoalScreenDelivery,
  formatBundleDelivery,
  deliverScreeningContent,
  createScreeningDeliverySenders,
  type DiscoveryDirectResult,
  type DiscoveryDirectPort,
  deliverDiscoveryDirect,
} from "./adapters/screeningDelivery";
export {
  type OrderNotificationStatus,
  resetOrderNotificationDedupForTests,
  type ChannelNotificationReceipt,
  type OrderExecutionNotificationResult,
  type OrderExecutionNotificationInput,
  formatOrderNotificationPayload,
  notifyOrderExecution,
} from "./adapters/orderExecutionNotifier";
export {
  type ScreenerPublisherDeps,
  fetchScreenerPdf,
  registerScreenerPublishers,
  generateScreenerDigest,
  publishScreenerCompleted,
  publishScreenerFailed,
} from "./adapters/screenerPublishers";
export {
  type VerifiedDeliveryChannel,
  type ChannelVerificationLayer,
  type ChannelRecipientRunScope,
  type ChannelRecipientBinding,
  type ChannelRecipientRefusalReason,
  type ChannelRecipientAuditPayload,
  type ChannelRecipientVerificationResult,
  type ChannelRecipientAuditFn,
  inferTenantFromDeliveryId,
  resolveEnvChannelRecipientBinding,
  verifyChannelRecipient,
  resolveTenantOwnerEmailBinding,
  verifyEmailRecipientAtDelivery,
  resolveAndVerifySlackRecipientAtDelivery,
  type TenantWebhookUrlConfigEntry,
  resolveAndVerifyWebhookRecipientAtDelivery,
} from "./adapters/channelRecipientVerification";
export {
  type FollowupChainSuppressor,
  type FollowupChainPorts,
  recordKeylessOptionsServeWith,
  runFollowupReport,
  runFollowupDeliver,
  runFollowupNotify,
} from "./adapters/followupChainServices";
export {
  type SagaOutcomeNotice,
  type SagaOutcomeNoticeReceipts,
  buildSagaOutcomeNotice,
  postSlackSagaOutcome,
} from "./adapters/sagaOutcomeNotice";
export {
  type ApprovePublishDeps,
  type ApprovePublishResult,
  approveAndPublish,
  rejectSocialDraft,
} from "./adapters/socialApprovalActions";
export {
  type SocialLedger,
  getOrCreateDraft,
  MemorySocialLedger,
  type DoStorageLike,
  type AsyncSocialLedger,
  isSocialDraft,
  createDoSocialLedger,
} from "./adapters/socialLedger";
export {
  type SocialGoalDeps,
  type SocialGoalResult,
  type CatchUpEntry,
  SOCIAL_CATCH_UP_LOOKBACK_DAYS,
  priorDates,
  executeSocialGoal,
} from "./adapters/socialGoalExecutor";
export {
  SOCIAL_DAILY_PIPELINE_ID,
  SOCIAL_DAILY_PIPELINE_STAGES,
  pipelineRunKey,
  type SocialPipelineDeps,
  createSocialPipelineStages,
  runSocialDailyPipeline,
} from "./adapters/socialPipeline";
export {
  type BuildStatus,
  type ChannelBuildResult,
  type DailyDraftsResult,
  buildDailyDrafts,
  type ChannelPublishResult,
  type PublishDueResult,
  publishDueDrafts,
  publishDraft,
} from "./adapters/socialAgent";
export { isBriefDate } from "./core/socialDraft";

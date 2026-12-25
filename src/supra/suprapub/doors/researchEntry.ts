/**
 * SupraPub research entry (@supra/pub/research) — slice 5 of
 * #7579: report dispatch composition only; research orchestration
 * lives in SupraRes (@supra/res/research-publish) — SupraPub
 * publishes, it never runs research or calls an agent/DO. Separate entry so pipeline
 * consumers do not load this graph (init cycle).
 */

export {
  REPORT_DISPATCH_HITL_KEY,
  type ReportDispatchDeps,
  readSettingRaw,
  writeSetting,
  createReportConfirmation,
  getReportConfirmation,
  decideReportConfirmation,
  storeResearchReportCanonicalAsync,
  confirmationDeliveryMeta,
  deliverStoredReportEmail,
  deliverStoredReportWebhook,
  persistScreenerReportCanonical,
  persistPipelineGenerateReportCanonical,
  persistOptionsServeReport,
  envOnlyReportDispatchContext,
  recordPipelineGenerateReportFromEnv,
  persistScreenerReportCanonicalFromEnv,
  persistOptionsServeReportFromEnv,
  refreshCanonicalPdfFields,
  persistParentScreenReportCanonical,
  sendReportEmail,
  sendReportWebhook,
} from "../adapters/reportDispatch";

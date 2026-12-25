/**
 * SupraPub report entry (@supra/pub/report) — slice 5 of #7579:
 * reportDispatch only, so leaf consumers (optionsCanonicalLeg)
 * do not drag the researchPublish/agent graph into their bundle.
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

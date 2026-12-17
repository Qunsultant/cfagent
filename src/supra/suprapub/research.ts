/**
 * SupraPub research entry (@supra/pub/research) — slice 5 of
 * #7579: research publish/dispatch composition (host-context
 * ports; no agent/DO ownership). Separate entry so pipeline
 * consumers do not load this graph (init cycle).
 */

export {
  type ResearchPublishDeps,
  runResearchAndPublish,
  createScheduledResearchExecute,
  sendResearchSummaryEmail,
} from "./adapters/researchPublish";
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
} from "./adapters/reportDispatch";
export {
  executeResearchScheduleRun,
  type ResearchScheduleRunDeps,
} from "./adapters/researchScheduleRun";

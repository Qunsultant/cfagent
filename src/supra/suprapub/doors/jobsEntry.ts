/**
 * SupraPub jobs entry (@supra/pub/jobs) — slice 5 of #7579:
 * deliver-job registry + pipeline-job composition only, so
 * pipeline consumers do not load the research/social graphs
 * (init cycle through the feed catalogue).
 */

export {
  DELIVER_JOB_CODES,
  type DeliverJobCode,
  DELIVER_JOB_RUN_FAILED,
  DELIVER_GAP_CODES,
  DeliverJobError,
  DELIVER_CHANNELS,
  type DeliverChannel,
  DELIVER_ALL_CHANNELS,
  DELIVER_DEFAULT_CHANNELS,
  validateDeliverChannels,
  type DeliverSenderResult,
  type DeliverChannelSenders,
  createDeliverChannelSenders,
  type DeliverJobDefinition,
  DeliverJobRegistry,
  DELIVER_JOB_DEFAULTS,
  buildDeliverJobRegistry,
  readDeliverJobSettings,
  type DeliverJobSettings,
  type DeliverJobDeps,
  type RunDeliverJobOptions,
  type DeliverRunResult,
  deliverPairKey,
  runDeliverJob,
  type DeliverStatusView,
  buildDeliverStatus,
} from "../adapters/deliverJobs";
export {
  DELIVER_APPLY_STEP,
  type DeliverPipelineCatalogEntry,
  DELIVER_PIPELINE_CATALOG,
  resolveDeliverJob,
  buildDeliverPipelineJobDefinition,
  buildAllDeliverPipelineJobDefinitions,
  ensureDeliverPipelineJobs,
  type DeliverStepDeps,
  DELIVER_NOT_CONFIGURED,
  type ScreenerDeliverOutcome,
  DELIVER_SCREENER_SINK_NOT_CONFIGURED,
  deliverNotConfigured,
  registerDeliverStep,
  type DeliverJobSurfaceView,
  buildDeliverJobSurfaceView,
} from "../adapters/deliverPipelineJobs";
export {
  createDeliveryDatasetPorts,
  type DeliveryDatasetPortEnv,
} from "../adapters/createDeliveryDatasetPorts";

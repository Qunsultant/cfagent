/**
 * SupraSet — the one-configuration capability (#7627, under
 * CAIO #7313; contract: docs/supra/supraset.md).
 *
 * One canonical definition per configurable value, one
 * resolution path (settings > env > recorded default), named
 * refusals, UX-manageable stored+validated settings. Outside
 * code imports this capability only through the @supra/set
 * barrel. No DO dependency: resolution is deterministic code
 * over settings/env/defaults; persistence is the D1 settings
 * store behind the port.
 *
 * Layout:
 *   core/     resolvers, recorded defaults, key lists,
 *             validators, the settings-family contract
 *   ports/    settings store port
 *   adapters/ D1 settings store adapter
 *   doors/    settings read/write door service (REST + MCP)
 */

// Pipeline policy (SupraFlo values, SupraSet resolution).
export {
  DEFAULT_PIPELINE_POLICY,
  resolveFetchTimeoutMs,
  resolvePipelinePolicy,
  shouldNotify,
  type NotificationEvent,
  type NotificationPolicy,
  type PipelinePolicy,
  type RetryPolicy,
} from "./core/pipelinePolicy";
export {
  PIPELINE_POLICY_DEFAULTS,
  PIPELINE_POLICY_SETTING_KEYS,
  RETRY_BUCKET_NAMES,
  isRetryBucketName,
  readPipelineSettings,
  validatePipelinePolicySetting,
} from "./core/pipelinePolicySettings";
// SupraPub deliver-job values (SupraPub values, SupraSet resolution, #7885).
export {
  PUB_DELIVER_JOB_CHANNELS,
  PUB_DELIVER_JOB_DEFAULTS,
  PUB_DELIVER_JOB_SETTING_DEFAULTS,
  PUB_DELIVER_JOB_SETTING_KEYS,
  readPubDeliverJobSettings,
  validatePubDeliverJobSetting,
} from "./core/pubDeliverJobSettings";
// SupraPub delivery configuration resolution.
export {
  resolveManualDelivery,
  type DeliverSkipReason,
  type ManualDeliveryEnvelope,
  type ManualDeliveryResolution,
} from "./core/manualDelivery";
// User request quota policy (SupraSec values, SupraSet resolution).
export {
  DEFAULT_USER_REQUEST_QUOTA,
  QUOTA_POLICY_DEFAULTS,
  QUOTA_POLICY_SETTING_KEYS,
  readUserRequestQuotaSettings,
  readUserRequestQuotaSettingsFromStore,
  validateUserRequestQuotaSetting,
  type QuotaSettingsStore,
} from "./core/quotaPolicy";
// SupraPub failed-send retry policy values (#7890).
export {
  PUB_RETRY_POLICY_DEFAULT,
  PUB_RETRY_SETTING_DEFAULTS,
  PUB_RETRY_SETTING_KEYS,
  readPubRetrySettings,
  resolvePubRetryPolicy,
  validatePubRetrySetting,
  type PubRetryPolicy,
} from "./core/pubRetrySettings";
// Persona surface compositions (SupraExp values, SupraSet family).
export {
  DEFAULT_PERSONA_COMPOSITIONS,
  KNOWN_PERSONA_SURFACE_IDS,
  PERSONA_IDS,
  PERSONA_SETTING_DEFAULTS,
  PERSONA_SETTING_KEYS,
  readPersonaSettings,
  validatePersonaSetting,
  type PersonaId,
} from "./core/personaSettings";
// The settings-family contract + door schemas (supravia-SW-2).
export {
  SUPRASET_SETTING_FAMILIES,
  SUPRASET_SETTING_FAMILY_IDS,
  SupraSetSettingsFamilySchema,
  SupraSetSettingsReadSchema,
  SupraSetSettingsWriteSchema,
  resolveSettingFamily,
  validateSettingWrite,
  type SupraSetSettingFamily,
  type SupraSetSettingsRead,
  type SupraSetSettingsWrite,
} from "./core/settingsContract";
export { parseStartupGateEnabled } from "./core/startupGateSettings";
// Port, adapter, door service.
export type { SupraSetSettingsStore, SettingSeedRow } from "./ports/settingsStore";
export { SUPRASET_GLOBAL_SEED_SETTINGS } from "./seeds/index";
export { createSupraSetSettingsStore } from "./adapters/d1SettingsStore";
export {
  SupraSetDoorRefusal,
  readSupraSetSettings,
  writeSupraSetSettings,
} from "./doors/settingsDoor";

// Seeding configuration surface (#7523, on main before this slice).
export * from "./core/seedingConfig";

// One PlatformContext (#7743).
export * from "./core/platformContext";
// Settings estate (#7577): managed settings, report HITL/TTL,
// stock-copilot keys, research config, change subscriber —
// composed on the one SupraSet home/barrel above.
export {
  ManagedSettingKeySchema,
  ManagedSettingSchema,
  ManagedSettingScopeSchema,
  ManagedSettingWriteSchema,
  ManagedSettingKeyParamsSchema,
  LoginParamsSchema,
  SettingReadSchema,
  SettingWriteResponseSchema,
  LoginIdSchema,
  scopedSettingsKey,
  isLoginScopedKey,
  LOGIN_SCOPE_PREFIX,
  type ManagedSetting,
  type ManagedSettingWrite,
} from "./config/settingsSchemas";
export {
  REPORT_DISPATCH_HITL_KEY,
  REPORT_CONFIRMATION_TTL_KEY,
  REPORT_CONFIRMATION_TTL_MS_DEFAULT,
  ReportDispatchHitlSchema,
  ReportConfirmationTtlSchema,
  ReportConfirmationTtlWriteSchema,
  type ReportDispatchHitl,
  type ReportConfirmationTtl,
} from "./config/reportSchemas";
export {
  STOCK_COPILOT_SETTING_KEYS,
  StockCopilotSettingKeySchema,
  StockCopilotSettingWriteSchema,
  StockCopilotSettingReadSchema,
  CopilotSettingParamsSchema,
  CopilotSettingWriteBodySchema,
  CopilotChatExecutionModeSchema,
  CopilotExecutionModeSchema,
  CopilotRsiModeSchema,
  CopilotSessionIdSchema,
  BrokerEnvironmentSchema,
  CopilotAroundTheClockSchema,
  type StockCopilotSettingKey,
  type StockCopilotSettingWrite,
  type StockCopilotSettingRead,
} from "./config/stockCopilotSchemas";
export {
  SettingsChangeNotificationSchema,
  SettingsChangedAcceptedSchema,
  HeldCopilotSelectionSchema,
  HELD_COPILOT_SELECTION_KEY,
  type SettingsChangeNotification,
  type HeldCopilotSelection,
} from "./config/notificationSchemas";
export {
  ResearchConfigSchema,
  ResearchConfigPatchSchema,
  type ResearchConfigShape,
  type ResearchConfigPatch,
} from "./config/researchSchemas";
export {
  resolveSupraSetSettings,
  loginSettingsPort,
  readManagedSetting,
  readLoginSetting,
  writeManagedSetting,
  writeLoginSetting,
  assertWritableSettingKey,
  assertLoginId,
  type AsyncSettingsPort,
} from "./core/settings/settingsPort";
export { getReportDispatchHitlD1, setReportDispatchHitlD1 } from "./core/settings/hitl";
export {
  getReportConfirmationTtlMsD1,
  setReportConfirmationTtlMsD1,
} from "./core/settings/confirmationTtl";
export {
  readResearchConfigD1,
  writeResearchConfigD1,
} from "./core/researchConfig/researchConfigDoor";
export {
  handleSettingsChangeNotification,
  readHeldCopilotSelectionD1,
  writeHeldCopilotSelectionD1,
  type SettingsChangeSubscriberDeps,
} from "./core/webhook/settingsWebhook";
export {
  createDirectSettingsChangeNotifier,
  readActingLoginSetting,
  writeActingLoginSetting,
  resolveSupraSet,
  resolveSupraSetResearchPorts,
  type SupraSetServices,
  type EnvWithAgentDb,
} from "./service/settingsService";
export { registerSupraSetMcpTools } from "./mcp/settingsTools";
export {
  SUPRASET_DOOR_OPERATIONS,
  SUPRASET_API_ENDPOINTS,
  SUPRASET_MCP_TOOLS,
  SUPRASET_SETTINGS_FAMILY_OPERATIONS,
  SUPRASET_ALL_DOOR_OPERATIONS,
  SUPRASET_MCP_TOOL_METADATA,
  SUPRASET_DOOR_ENTRY,
  supraSetOperation,
  SupraSetDoorCatalogueSchema,
  supraSetDoorCatalogue,
  type SupraSetDoorCatalogue,
  type SupraSetDoorOperation,
} from "./doorCatalogue";
export { SUPRASET_OPERATION_DECLARATIONS, SUPRASET_REGISTRY_ENTRY } from "./doorCatalogue";

// Feature-flag resolution resident in SupraSet (#7665 slice 1):
// flag port/vocabulary, Flagship/env/in-memory adapters (Adapter
// pattern; Flagship via OpenFeature-shaped port), recorded defaults
// and the one factory. Schedule-channel flag values live in
// SupraTik (the capability they gate), not here.
export * from "./ports/featureFlagPorts";
export * from "./adapters/cfFlagshipAdapter";
export * from "./adapters/envFeatureFlagAdapter";
export * from "./adapters/inMemoryFeatureFlagAdapter";
export * from "./core/featureDefaults";
export * from "./core/createFeatureFlagPort";

/**
 * SupraSet public surface (#7577) — the barrel, only importable entry.
 * Consumers import via the @supra/set alias; no deep imports (SW-45).
 */
export {
  ManagedSettingKeySchema,
  ManagedSettingSchema,
  ManagedSettingScopeSchema,
  ManagedSettingWriteSchema,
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
  type ReportDispatchHitl,
  type ReportConfirmationTtl,
} from "./config/reportSchemas";
export {
  STOCK_COPILOT_SETTING_KEYS,
  StockCopilotSettingKeySchema,
  StockCopilotSettingWriteSchema,
  StockCopilotSettingReadSchema,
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
export {
  getReportDispatchHitlD1,
  setReportDispatchHitlD1,
} from "./core/settings/hitl";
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
  SUPRASET_API_ENDPOINTS,
  SUPRASET_MCP_TOOLS,
  SupraSetDoorCatalogueSchema,
  supraSetDoorCatalogue,
  SUPRASET_REGISTRY_ENTRY,
  type SupraSetDoorCatalogue,
} from "./doorCatalogue";
export * from "./core/seedingConfig";

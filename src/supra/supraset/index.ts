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
// Port, adapter, door service.
export type { SupraSetSettingsStore } from "./ports/settingsStore";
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

/**
 * Issue #8328 — the browser-safe public surface of SupraSet.
 * The @supra/set barrel is the server surface (doors, research
 * config); client-reachable code imports pure policy vocabulary from
 * @supra/set/client only, so the server graph (node:async_hooks)
 * stays out of the browser bundle. Pinned by
 * tests/client_graph_no_node_8328.test.ts.
 */
export { DEFAULT_PIPELINE_POLICY, type PipelinePolicy } from "./core/pipelinePolicyDefaults";
export { RETRY_BUCKET_NAMES, isRetryBucketName } from "./core/pipelinePolicySettings";
export { PERSONA_IDS, type PersonaId } from "./core/personaSettings";
export {
  getFeatureFlagParent,
  isKnownFeatureFlag,
  ALL_FEATURE_FLAGS,
  DEFAULT_MONETIZATION_FLAG_VALUE,
  DEFAULT_SCHEDULE_CHAT_FLAG_VALUE,
  DEFAULT_SCHEDULE_NLQ_FLAG_VALUE,
  type FeatureFlag,
  type FeatureFlagPort,
  type FeatureEvaluationContext,
  type FeatureFlagWriteResult,
} from "./ports/featureFlagPorts";

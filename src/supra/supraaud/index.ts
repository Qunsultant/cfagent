/**
 * SupraAud public surface — the ONE capability barrel
 * (one barrel per capability, implementation under src/supra/supraaud/).
 *
 * Owner: GRCHub (CLO) — coordinate before landing adapters. SupraAud:
 * verdicts on outcomes and track records; owns the security-audit store,
 * hash-chain integrity, gate, tamper alert, and audit reporting doors.
 * Consumers import via the @supra/aud barrel alias only; no deep imports
 * into capability internals (#8125 slice 2).
 */
export { SUPRAAUD_IDENTITY } from "./core/identity";
export type { AuditStore, AuditLogPort } from "./ports/auditLogPorts";
export {
  AUDIT_POLICY_BLOCKING_ACTIONS,
  AUDIT_POLICY_NON_BLOCKING_ACTIONS,
  AUDIT_POLICY_PROPOSED_RETENTION_DAYS,
  AUDIT_POLICY_SETTING_ENFORCEMENT_MODE,
  AUDIT_POLICY_SETTING_RETENTION_DAYS,
  AUDIT_POLICY_DEFAULT_MODE,
  AUDIT_CHAIN_PRUNE_DEFAULT_BATCH_SIZE,
  AUDIT_CHAIN_PRUNE_DEFAULT_MAX_PER_RUN,
  AUDIT_CHAIN_GENESIS_PREV_HASH,
  evaluateAuditGate,
  resolveAuditPolicy,
  sha256Hex,
  canonicalJson,
  auditPayloadHash,
  auditChainEntryHash,
  verifyAuditChain,
  pruneAuditChainForTenant,
} from "./ports/auditPolicyPorts";
export type {
  AuditEnforcementMode,
  AuditPolicyActionRow,
  AuditPolicySettingRow,
  AuditChainEntry,
  AuditChainEntryInput,
  AuditPolicy,
  AuditPolicyPort,
  AuditGateDecision,
  AuditChainVerification,
  AuditChainPruneOptions,
  AuditChainPruneReport,
} from "./ports/auditPolicyPorts";
export {
  createD1AuditDb,
  ensureIaaaAuditSchema,
  D1_AUDIT_MAX_APPEND_ATTEMPTS,
  rowToAuditEvent,
  D1AuditStore,
} from "./adapters/d1AuditAdapter";
export type { IaaaAuditDb } from "./adapters/d1AuditAdapter";
export {
  createD1AuditEventDb,
  ensureAuditEventSchema,
  D1AuditEventStore,
} from "./adapters/d1AuditEventAdapter";
export type { AuditEventDb } from "./adapters/d1AuditEventAdapter";
export {
  createD1AuditPolicyDb,
  ensureAuditPolicySchema,
  D1AuditPolicyAdapter,
} from "./adapters/d1AuditPolicyAdapter";
export type { AuditPolicyDb } from "./adapters/d1AuditPolicyAdapter";
export { InMemoryAuditPolicyAdapter } from "./adapters/inMemoryAuditPolicyAdapter";
export {
  createAuditEventAdapter,
  createEnsuredAuditEventAdapter,
  auditEventPort,
} from "./adapters/createAuditEventPorts";
export {
  createAuditPolicyAdapter,
  createEnsuredAuditPolicyAdapter,
} from "./adapters/createAuditPolicyPorts";
export { checkAuditGate, appendAuditChainBestEffort } from "./core/auditGate";
export type { AuditChainFailureAudit } from "./core/auditGate";
export {
  AUDIT_CHAIN_LAST_VERIFICATION_KEY,
  parseAuditChainVerificationRecord,
  verifyStoredAuditChainAndAlertCheckpointedD1Async,
} from "./core/auditChainVerification";
export type {
  AuditChainAnchorKind,
  AuditChainVerificationRecord,
  AuditChainWindowRow,
  CheckpointedTamperAlertResult,
} from "./core/auditChainVerification";
export {
  recordTamperAlertAsync,
  verifyStoredAuditChainAndAlertD1,
  verifyAndAlertD1Chain,
} from "./core/auditTamperAlert";
export type { TamperFinding, TamperAlertResult } from "./core/auditTamperAlert";

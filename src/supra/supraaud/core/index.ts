/** SupraAud core — security-audit residency (#8125 slice 2). Consumers use @supra/aud. */
export { checkAuditGate, appendAuditChainBestEffort } from "./auditGate";
export type { AuditChainFailureAudit } from "./auditGate";
export { AUDIT_CHAIN_LAST_VERIFICATION_KEY, parseAuditChainVerificationRecord, readAuditChainWindow, verifyStoredAuditChainAndAlertCheckpointed, verifyStoredAuditChainAndAlertCheckpointedD1, verifyStoredAuditChainAndAlertCheckpointedD1Async } from "./auditChainVerification";
export type { AuditChainSqlExecutor, AuditChainAnchorKind, AuditChainVerificationRecord, AuditChainWindowRow, CheckpointedTamperAlertResult } from "./auditChainVerification";
export { recordTamperAlert, recordTamperAlertAsync, verifyStoredAuditChainAndAlert, verifyStoredAuditChainAndAlertD1, verifyAndAlertD1Chain } from "./auditTamperAlert";
export type { TamperFinding, TamperAlertResult } from "./auditTamperAlert";
export { SUPRAAUD_IDENTITY } from "./identity";

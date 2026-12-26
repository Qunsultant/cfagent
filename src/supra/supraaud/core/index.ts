/** SupraAud core — security-audit residency (#8125 slice 2). Consumers use @supra/aud. */
export { checkAuditGate, appendAuditChainBestEffort } from "./auditGate";
export type { AuditChainFailureAudit } from "./auditGate";
export { AUDIT_CHAIN_LAST_VERIFICATION_KEY, parseAuditChainVerificationRecord, verifyStoredAuditChainAndAlertCheckpointedD1Async } from "./auditChainVerification";
export type { AuditChainAnchorKind, AuditChainVerificationRecord, AuditChainWindowRow, CheckpointedTamperAlertResult } from "./auditChainVerification";
export { recordTamperAlertAsync, verifyStoredAuditChainAndAlertD1, verifyAndAlertD1Chain } from "./auditTamperAlert";
export type { TamperFinding, TamperAlertResult } from "./auditTamperAlert";
export { SUPRAAUD_IDENTITY } from "./identity";

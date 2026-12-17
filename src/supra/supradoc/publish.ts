/**
 * SupraDoc publish entry (@supra/doc/publish) — #7579 slice 5:
 * document publish/index legs moved from src/services/ into
 * SupraDoc adapters. Exported through this entry rather than the
 * main barrel: the publish adapters compose scheduled-report /
 * corpus services, and barrel consumers (generate pipeline, doors)
 * must stay cycle-free (the @supra/pub/edge precedent).
 */
export {
  type PublishEnv,
  type ReportPublishDocument,
  type CorpusPublishDocument,
  type PublishDocumentInput,
  type PublishTargetId,
  type PublishTargetStatus,
  type PublishTargetOutcome,
  type PublishTargetHandle,
  type PublishOutcome,
  type PublishHandle,
  type PublishDeps,
  type PublishOptions,
  reportBodyR2Key,
  vectorizeTargetAttempted,
  publishDocument,
  type CanonicalReportReference,
  publishDocumentByReference,
} from "./adapters/documentPublish";
export {
  type DiscoveryReportStorage,
  generateAndStoreDiscoveryReport,
  buildDiscoveryCanonicalBody,
} from "./adapters/discoveryReportPublish";

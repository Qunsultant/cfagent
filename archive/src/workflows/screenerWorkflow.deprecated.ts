/** @deprecated Archived path-mirrored per gitops §22 (deprecated-archive-all, domain C). Superseded by src/workflows/jobPipelineWorkflow.ts (job:screener on the one engine). Zero live consumers; frozen record, do not import. */
/**
 * DEPRECATED — retired 2026-11-29 (#6836); renamed to
 * screenerWorkflow.deprecated.ts 2026-12-03 (#7131) so the
 * retirement is visible in the tree (the no-deletion rule retires
 * code by rename, never by deletion).
 * Superseded by src/supra/supraflo/adapters/jobPipelineWorkflow.ts
 * (job:screener on the one engine, #7131).
 *
 * The bespoke screener workflow host that lived here is
 * superseded by src/workflows/screenDispatch.ts (dispatch:
 * ND admission/head, per-run job definition, command
 * artifact) and src/workflows/jobPipelineWorkflowFlow.ts
 * (the generic host's announce + engine run + collation
 * tail on JobPipelineWorkflow). Screens dispatch through
 * the generic host; nothing imports this file, and it is
 * kept only because the no-deletion rule retires code by
 * deprecation in place. Do not extend this file; do not
 * re-enable it.
 */
export {};

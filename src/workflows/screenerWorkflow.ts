/**
 * DEPRECATED — retired 2026-11-29 (#6836).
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

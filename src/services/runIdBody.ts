/** Run/stage id body extraction (leaf). */

/**
 * The body of a run id: the part after the `run:` type prefix.
 * Lenient by design — an id without the prefix (an injected test id
 * such as `run-1`, or a legacy `rsr_*` research run id) is returned
 * unchanged, so callers that mint their own ids keep working and the
 * legacy research format stays resolvable until #5175 migrates it.
 */
export function runIdBody(runId: string): string {
  return runId.startsWith("run:") ? runId.slice("run:".length) : runId;
}

/**
 * The body of a stage / node id: the part after the `job:` type
 * prefix (`job:feed` → `feed`). Stage ids and node paths share the
 * `job:<nodePath>` namespace; composite ids embed the body, never the
 * qualified id — that is what keeps every id's arity fixed. Lenient
 * like `runIdBody`: a bare name passes through unchanged.
 */
export function stageIdBody(stageId: string): string {
  return stageId.startsWith("job:") ? stageId.slice("job:".length) : stageId;
}

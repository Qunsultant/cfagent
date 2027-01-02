/** Options stage checkpoint artifact key (leaf): `options:<runId>:<stageId>`. */
export function optionsArtifactKey(runId: string, stageId: string): string {
  return `options:${runId}:${stageId}`;
}

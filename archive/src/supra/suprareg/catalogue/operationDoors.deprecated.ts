// @deprecated superseded-by: src/supra/suprakit/generators/operations/generate-operations.mjs (superseded delta from #8005 preserved path-mirrored zero-live, #7793)
/**
 * #7793 — generated-door application: the OpenAPI document's
 * operationIds for migrated operations derive from the one
 * operation definitions (via the generated manifest), never from
 * a hand list. A served operationId that disagrees with the
 * definition is left untouched here and fails the parity pin /
 * generator check by name — generation never masks divergence.
 */
import { GENERATED_OPERATION_DOORS } from "./operations.generated";

interface OpenApiOperationLike {
  operationId?: string;
  [key: string]: unknown;
}

export function applyGeneratedOperationIds<T extends { paths?: unknown }>(
  doc: T,
): T {
  const paths = (doc.paths ?? {}) as Record<
    string,
    Record<string, OpenApiOperationLike>
  >;
  for (const door of GENERATED_OPERATION_DOORS) {
    const operation = paths[door.api.path]?.[door.api.method.toLowerCase()];
    if (operation && !operation.operationId) {
      operation.operationId = door.api.name;
    }
  }
  return doc;
}

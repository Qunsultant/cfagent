// @deprecated superseded-by: scripts/generate/operations/generate-operations.mjs (superseded delta from #8005 preserved path-mirrored zero-live, #7793)
/**
 * #7793 — generated-gateway application: the OpenAPI document's
 * operationIds for migrated operations derive from the one
 * operation definitions (via the generated manifest), never from
 * a hand list. A served operationId that disagrees with the
 * definition is left untouched here and fails the parity pin /
 * generator check by name — generation never masks divergence.
 */
import { GENERATED_OPERATION_GATEWAYS } from "./operations.generated";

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
  for (const gateway of GENERATED_OPERATION_GATEWAYS) {
    const operation = paths[gateway.api.path]?.[gateway.api.method.toLowerCase()];
    if (operation && !operation.operationId) {
      operation.operationId = gateway.api.name;
    }
  }
  return doc;
}

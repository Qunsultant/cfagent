/**
 * Issue #7793 — OPERATION_CATALOGUE: the ONE platform registry of
 * MCP/API operations, owned by SupraReg.
 *
 * CTO model (#7949): ONE operation definition + ONE Zod schema per
 * capability generates the API door, MCP door, OpenAPI operation,
 * typed client and SupraReg registration. Each capability derives
 * its OperationDeclaration[] in its own home
 * (*_OPERATION_DECLARATIONS beside its one definition); the
 * aggregator itself is GENERATED
 * (./operationCatalogue.generated.ts, by
 * scripts/generate-operations.mjs scanning those exports) — there
 * is no hand-maintained catalogue and no per-family adapter here.
 * Adding a capability family = exporting *_OPERATION_DECLARATIONS
 * in its door home and running `npm run gen:operations` (build and
 * preflight run/check it automatically); the census pin fails if a
 * declared family is not aggregated.
 *
 * Server-only behind `@supra/reg/operations`: aggregating imports
 * capability doors, so this module is deliberately NOT re-exported
 * from catalogue/index.ts (client) or the @supra/reg server barrel.
 */
import { OPERATION_CATALOGUE } from "./operationCatalogue.generated";
import type { OperationDeclaration } from "./operations";

export { OPERATION_CATALOGUE };
export type { OperationDeclaration } from "./operations";
export {
  canonicalApiNameFor,
  canonicalMcpNameFor,
  defineOperation,
  type OperationDeclarationInput,
  type OperationMethod,
  type OperationScope,
} from "./operations";

/** Picker-style read: all operations, or one capability slug's. */
export function operationEntries(slug?: string): OperationDeclaration[] {
  return slug
    ? OPERATION_CATALOGUE.filter((op) => op.slug === slug)
    : [...OPERATION_CATALOGUE];
}

/** Look up by actual or canonical api/mcp name; null when absent. */
export function operationEntry(name: string): OperationDeclaration | null {
  return (
    OPERATION_CATALOGUE.find(
      (op) =>
        op.apiName === name ||
        op.mcpName === name ||
        op.canonicalApiName === name ||
        op.canonicalMcpName === name,
    ) ?? null
  );
}

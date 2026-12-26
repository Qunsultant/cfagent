// @deprecated superseded-by: src/supra/suprareg/seeds/index.ts (superseded delta from #8072 preserved path-mirrored zero-live, #7793)
/**
 * #7793 — SupraReg operation seed set: the generated operation
 * seed rows (kind "operation", derived from the one operation
 * definitions by scripts/generate-operations.mjs) registered as a
 * seed set in the generated SupraReg seed index (#7827). Rows are
 * generated data, never hand-listed; regenerating after a
 * definition change updates the seed.
 */
import {
  OPERATION_SEED_ROWS,
  type OperationSeedRow,
} from "../operations.generated";

export { OPERATION_SEED_ROWS, type OperationSeedRow };

/** #7827 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "suprareg-operation-seeds",
  owner: "suprareg",
  dependencies: [],
  version: 1,
} as const;

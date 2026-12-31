/**
 * superseded-by: src/supra/suprakit/generators/operations/census.mjs
 *
 * DEPRECATED — archived under #9170 (generator extraction,
 * solution 16.12 step 3). Successor consumed in the same PR;
 * zero callers both ways verified by grep. Frozen archive
 * copy — never imported, never built.
 *
 * @deprecated Superseded by src/supra/suprakit/generators/operations/census.mjs.
 */
// Legacy census check (#7793, #8758 slice 5): extracted from generate-operations.mjs.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fail } from "./registries.mjs";
export function checkLegacyCensus({ pruneLegacy, legacyPath, legacyCurrent }) {
  // 3. Legacy census: exact and shrink-only.
  const censusNote =
    "Exact census of unmigrated legacy operations (#7793/#7949). Shrink-only: " +
    "migrate an operation to one definition and prune with " +
    "`node scripts/generate/operations/generate-operations.mjs --prune-legacy` (removes only). " +
    "A new legacy operation fails generation; growing this census is a " +
    "reviewed hand edit, never a generator action.";
  const censusSource = (api, mcp) => `${JSON.stringify({ note: censusNote, api, mcp }, null, 2)}\n`;
  if (pruneLegacy) {
    const existing = existsSync(legacyPath)
      ? JSON.parse(readFileSync(legacyPath, "utf8"))
      : legacyCurrent;
    const api = legacyCurrent.api.filter((k) => existing.api.includes(k));
    const mcp = legacyCurrent.mcp.filter((k) => existing.mcp.includes(k));
    mkdirSync(path.dirname(legacyPath), { recursive: true });
    writeFileSync(legacyPath, censusSource(api, mcp), "utf8");
    console.log(`legacy census pruned to ${api.length} api + ${mcp.length} mcp.`);
  } else if (!existsSync(legacyPath)) {
    fail(
      "OPERATION_LEGACY_CENSUS_MISSING — run `node scripts/generate/operations/generate-operations.mjs --prune-legacy` to bootstrap the census.",
    );
  } else {
    const census = JSON.parse(readFileSync(legacyPath, "utf8"));
    const newApi = legacyCurrent.api.filter((k) => !census.api.includes(k));
    const newMcp = legacyCurrent.mcp.filter((k) => !census.mcp.includes(k));
    const staleApi = census.api.filter((k) => !legacyCurrent.api.includes(k));
    const staleMcp = census.mcp.filter((k) => !legacyCurrent.mcp.includes(k));
    if (newApi.length || newMcp.length) {
      fail(
        `OPERATION_LEGACY_GREW — new unmigrated operations are not registrable by indexing; ` +
          `define them once in their capability home (#7949): ${[...newApi, ...newMcp].slice(0, 20).join(", ")}`,
      );
    }
    if (staleApi.length || staleMcp.length) {
      fail(
        `OPERATION_LEGACY_CENSUS_STALE — migrated/removed legacy entries must be pruned ` +
          `(--prune-legacy): ${[...staleApi, ...staleMcp].slice(0, 20).join(", ")}`,
      );
    }
    console.log(
      `legacy census exact: ${census.api.length} api + ${census.mcp.length} mcp unmigrated.`,
    );
  }
}

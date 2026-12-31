/**
 * superseded-by: src/supra/suprakit/generators/operations/registries.mjs
 *
 * DEPRECATED — archived under #9170 (generator extraction,
 * solution 16.12 step 3). Successor consumed in the same PR;
 * zero callers both ways verified by grep. Frozen archive
 * copy — never imported, never built.
 *
 * @deprecated Superseded by src/supra/suprakit/generators/operations/registries.mjs.
 */
// Operation registries scan (#7793/#7949, #8758 slice 5): extracted from generate-operations.mjs.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
export const fail = (message) => {
  console.error(message);
  process.exit(1);
};

/**
 * Scan capability definition homes for *_OPERATIONS registries:
 * the gateway-era home src/supra/<capability>/operations.ts and,
 * shrink-only, legacy src/supra/<capability>/doors/ homes. A registry is a generation source when its entries
 * carry uniform definition fields whose `source` names this
 * exact file:export; subset registries composed into a door
 * registry (source naming the parent) and bare name lists are
 * not generation sources.
 */
export function scanDefinitionRegistries(root) {
  const supraRoot = path.join(root, "src", "supra");
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (entry.endsWith(".ts")) {
        const rel = path.relative(path.join(root, "src"), full);
        const text = readFileSync(full, "utf8");
        // Definitions may live in capability core (screener #8578:
        // core/screenerOperations.ts SCREENER_DOOR_DEFINITIONS) —
        // scan *_DOOR_DEFINITIONS anywhere under supra, *_OPERATIONS
        // in door homes. Source field must still name file:export.
        for (const match of text.matchAll(
          /export const ([A-Z][A-Z0-9_]*(?:_OPERATIONS|_DOOR_DEFINITIONS))\b/g,
        )) {
          if (
            !rel.includes("/doors/") &&
            !/^supra\/[^/]+\/operations\.ts$/.test(rel) &&
            !match[1].endsWith("_DOOR_DEFINITIONS")
          )
            continue;
          found.push({
            file: full,
            exportName: match[1],
            source: `${rel.replace(/^supra\//, "")}:${match[1]}`,
          });
        }
      }
    }
  };
  walk(supraRoot);
  found.sort((a, b) => a.file.localeCompare(b.file) || a.exportName.localeCompare(b.exportName));
  if (found.length === 0)
    fail(
      "OPERATION_GENERATION_NO_DEFINITIONS — no *_OPERATIONS registry found in any capability definition home.",
    );
  return found;
}

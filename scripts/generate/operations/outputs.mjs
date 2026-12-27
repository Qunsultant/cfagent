// Generated outputs emit/check (#8758 slice 5): extracted from generate-operations.mjs.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { generatedOutputMatches } from "../generated-output-compare.mjs";
export function emitOutputs(outputs, check) {
  let stale = false;
  for (const [target, source, label] of outputs) {
    if (check) {
      const current = existsSync(target) ? readFileSync(target, "utf8") : "";
      if (!generatedOutputMatches(current, source)) {
        console.error(`${label} is stale — run \`npm run gen:operations\` to regenerate it.`);
        stale = true;
      } else {
        console.log(`${label} is up to date.`);
      }
    } else {
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, source, "utf8");
      console.log(`Regenerated ${label}.`);
    }
  }
  return stale;
}

import { execFileSync } from "node:child_process";
// Generated output is committed and format-checked, so emit it
// Prettier-formatted (gen:check compares the same formatted text).
function formatWithPrettier(target, source) {
  try {
    return execFileSync("npx", ["prettier", "--stdin-filepath", target], {
      input: source,
      encoding: "utf8",
      maxBuffer: 67108864,
    });
  } catch {
    return source;
  }
}
// Generated outputs emit/check (#8758 slice 5): extracted from generate-operations.mjs.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { generatedOutputMatches } from "../generated-output-compare.mjs";
export function emitOutputs(outputs, check) {
  let stale = false;
  for (const [target, rawSource, label] of outputs) {
    const source = formatWithPrettier(target, rawSource);
    if (check) {
      const current = existsSync(target) ? readFileSync(target, "utf8") : "";
      if (!generatedOutputMatches(current, source)) {
        process.stderr.write(
          `${label} is stale — run \`npm run gen:operations\` to regenerate it.\n`,
        );
        stale = true;
      } else {
        process.stdout.write(`${label} is up to date.\n`);
      }
    } else {
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, source, "utf8");
      process.stdout.write(`Regenerated ${label}.\n`);
    }
  }
  return stale;
}

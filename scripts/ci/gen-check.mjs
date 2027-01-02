#!/usr/bin/env node
// Restored live (#7827 PR-zero): SupraOps QA workflow and
// config/full-verification.json call this named gate; archiving it
// without updating those callers broke CI on main. One definition:
// generator set derived from package.json gen:all at run time.
/**
 * Named gen:check CI gate (#8116/#8823 blueprint §2/§17).
 *
 * One definition: the generator set is derived from package.json
 * `gen:all` at run time — never a hand-copied list here. Each
 * generator runs in --check mode; every result is named
 * (GEN_CHECK_PASS/GEN_CHECK_FAIL <generator>), all generators run
 * even after a failure, and the gate exits 1 if any generator
 * drifts, errors, or the derived set is empty (fail closed).
 * Fix is always regenerate (`npm run gen:all`) and commit the
 * output in the same PR — never hand-patch generated files.
 *
 * Usage: node scripts/ci/gen-check.mjs [--root <dir>] [--list]
 * --root exists for the generated contract fixture (planted drift).
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const rootArg = args.indexOf("--root");
const root =
  rootArg >= 0
    ? path.resolve(args[rootArg + 1])
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const listOnly = args.includes("--list");

export function deriveGenerators(pkg) {
  return (pkg?.scripts?.["gen:all"] ?? "")
    .split("&&")
    .map(
      (segment) =>
        segment.trim().match(/(?:scripts|src\/supra\/suprakit\/generators)\/[\w./-]+\.mjs/)?.[0],
    )
    .filter(Boolean);
}

function main() {
  let pkg;
  try {
    pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  } catch (error) {
    console.error(`GEN_CHECK_FAIL package.json unreadable: ${error.message}`);
    process.exit(1);
  }
  const generators = deriveGenerators(pkg);
  if (generators.length === 0) {
    console.error("GEN_CHECK_FAIL no generators derived from package.json gen:all (fail closed)");
    process.exit(1);
  }
  if (listOnly) {
    for (const generator of generators) console.log(generator);
    return;
  }
  const failures = [];
  for (const generator of generators) {
    const result = spawnSync(process.execPath, [generator, "--check"], {
      cwd: root,
      encoding: "utf8",
    });
    if (result.status === 0) {
      console.log(`GEN_CHECK_PASS ${generator}`);
    } else {
      failures.push(generator);
      console.error(`GEN_CHECK_FAIL ${generator} exit=${result.status ?? "spawn-error"}`);
      const detail = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
      if (detail) console.error(detail);
      if (result.error) console.error(String(result.error));
    }
  }
  if (failures.length > 0) {
    console.error(
      `gen:check FAILED: ${failures.length}/${generators.length} generator(s) drifted: ${failures.join(", ")} — run npm run gen:all and commit generated output same PR`,
    );
    process.exit(1);
  }
  console.log(`gen:check PASSED: ${generators.length}/${generators.length} generators current`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();

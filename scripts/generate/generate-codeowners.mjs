#!/usr/bin/env node
/**
 * Issue #9007 — review-owner artifacts in the one gen:all/gen:check set.
 *
 * The registered codeowners generator (SupraKit generators,
 * #9170) derives `.github/CODEOWNERS` and
 * `config/ci/owner-reviews.json` from the one review-owner
 * definition (src/supra/supraops/generation/reviewOwners.ts).
 * This script is only its file entrypoint: regenerate, or --check
 * fail closed on drift (hand-edited generated artifact
 * included). Wired into `npm run gen:all` / `npm run gen:check`.
 *
 * Usage:
 *   node scripts/generate/generate-codeowners.mjs          # regenerate
 *   node scripts/generate/generate-codeowners.mjs --check  # fail on drift
 */
import { build } from "esbuild";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { generatedOutputMatches } from "../../src/supra/suprakit/generators/generated-output-compare.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const check = process.argv.includes("--check");
// Bundle under node_modules/.cache like generate-operation-contract-tests.mjs:
// packages external resolve from the repo, and no transient bundle
// lands in scripts/ where censuses walk.
const bundle = path.join(root, "node_modules", ".cache", `codeowners-generator-${process.pid}.mjs`);
mkdirSync(path.dirname(bundle), { recursive: true });
try {
  await build({
    stdin: {
      contents: [
        'import { DUTY_ROSTER, MANUAL_APPROVAL_ENABLED, REVIEW_OWNERS } from "./src/supra/supraops/generation/reviewOwners.ts";',
        'import { codeownersGenerator } from "./src/supra/suprakit/generators/codeownersGenerator.ts";',
        "export const artifacts = codeownersGenerator.generate({",
        "  definitions: [],",
        "  reviewOwners: REVIEW_OWNERS,",
        "  dutyRoster: DUTY_ROSTER,",
        "  manualApprovalEnabled: MANUAL_APPROVAL_ENABLED,",
        "  options: { seed: 9007, validCasesPerOperation: 0, strictSecurityMetadata: false },",
        "});",
      ].join("\n"),
      resolveDir: root,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    packages: "external",
    loader: { ".sql": "text" },
    outfile: bundle,
    logLevel: "error",
  });
  const { artifacts } = await import(pathToFileURL(bundle).href);
  let drift = false;
  for (const artifact of artifacts) {
    const target = path.join(root, artifact.path);
    if (check) {
      const current = existsSync(target) ? readFileSync(target, "utf8") : null;
      if (!generatedOutputMatches(current, artifact.content)) {
        console.error(
          `${artifact.path}: drift from definition — regenerate with npm run gen:all, never hand-edit`,
        );
        drift = true;
      } else {
        console.log(`${artifact.path} is up to date.`);
      }
    } else {
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, artifact.content);
      console.log(`generated ${artifact.path}`);
    }
  }
  if (drift) process.exit(1);
} finally {
  rmSync(bundle, { force: true });
}

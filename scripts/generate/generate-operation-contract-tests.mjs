#!/usr/bin/env node
/**
 * Issue #8645 / pipeline #8163 — operation-contract test generation
 * in the one gen:all/gen:check set.
 *
 * The one GenerationRunner (#8612/#8631) derives the generated
 * operation-contract artifact from the one operation definition
 * (src/supra/supraops/generation/operationContractDefinitions.ts —
 * the same context the generated suite consumes). This script is
 * only its file door: regenerate, or --check fail closed on drift
 * (hand-edited generated artifact included). Wired into
 * `npm run gen:all` / `npm run gen:check`; the required CI build
 * runs gen:check before bundling, so drift fails Fast gates.
 *
 * Usage:
 *   node scripts/generate/generate-operation-contract-tests.mjs          # regenerate
 *   node scripts/generate/generate-operation-contract-tests.mjs --check  # fail on drift
 */
import { build } from "esbuild";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { registerHooks } from "node:module";
import { generatedOutputMatches } from "./generated-output-compare.mjs";

// Same cloudflare: stub as generate-operations.mjs — definition
// registries transitively import worker modules; generation reads
// definitions only, never executes worker code.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("cloudflare:")) {
      return {
        shortCircuit: true,
        url: "data:text/javascript,export class DurableObject{};export class WorkflowEntrypoint{};export class WorkerEntrypoint{};export class RpcTarget{};export class EmailMessage{};export const env={};export const exports={};",
      };
    }
    return nextResolve(specifier, context);
  },
});

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
const check = process.argv.includes("--check");
// Bundle under node_modules/.cache like generate-operations.mjs:
// packages external resolve from the repo, and no transient bundle
// lands in scripts/ where censuses walk.
const bundle = path.join(
  root,
  "node_modules",
  ".cache",
  `operation-contract-generator-${process.pid}.mjs`,
);
mkdirSync(path.dirname(bundle), { recursive: true });
try {
  await build({
    stdin: {
      contents: [
        'import { SUPRATAP_DOOR_OPERATIONS } from "./src/supra/supratap/doors/indexListDoors.ts";',
        'import { SCREENER_DOOR_OPERATIONS } from "./src/supra/suprares/doors/screenerRoutes.ts";',
        'import { operationContractArtifacts } from "./src/supra/supraops/generation/operationContractDefinitions.ts";',
        "export const artifacts = operationContractArtifacts([...SUPRATAP_DOOR_OPERATIONS, ...SCREENER_DOOR_OPERATIONS]);",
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

#!/usr/bin/env node
/**
 * Issue #9170 — capability catalogue projection in the one
 * gen:all/gen:check set. The registered capability-catalogue
 * generator (SupraKit projections/catalogue) derives
 * src/generated/capability-catalogue.generated.json from the
 * one capability definition; Stock Screener v2 is the reference
 * instance (definitions 2/35; further definitions inject here
 * as they land). This script is only its file entrypoint:
 * regenerate, or --check fail closed on drift.
 *
 * Usage:
 *   node src/supra/suprakit/generators/generate-capability-projection.mjs [--check]
 */
import { build } from "esbuild";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { generatedOutputMatches } from "./generated-output-compare.mjs";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);
const check = process.argv.includes("--check");
const bundle = path.join(
  root,
  "node_modules",
  ".cache",
  `capability-catalogue-generator-${process.pid}.mjs`,
);
mkdirSync(path.dirname(bundle), { recursive: true });
try {
  await build({
    stdin: {
      contents: [
        'import { STOCK_SCREENER_DEFINITION } from "./src/supra/suprares/core/stockScreenerDefinition.ts";',
        'import { capabilityCatalogueGenerator } from "./src/supra/suprakit/projections/capabilityProjection.ts";',
        "export const artifacts = capabilityCatalogueGenerator.generate({",
        "  definitions: [],",
        "  capabilityDefinitions: [STOCK_SCREENER_DEFINITION],",
        "  options: { seed: 9170, validCasesPerOperation: 0, strictSecurityMetadata: false },",
        "});",
      ].join("\n"),
      resolveDir: root,
      loader: "ts",
      sourcefile: "capability-catalogue-entry.ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    packages: "external",
    alias: { "@supra/kit": path.join(root, "src/supra/suprakit/index.ts") },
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
        process.stderr.write(
          `${artifact.path}: drift from definition — regenerate with npm run gen:all, never hand-edit\n`,
        );
        drift = true;
      } else {
        process.stdout.write(`${artifact.path} is up to date.\n`);
      }
    } else {
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, artifact.content);
      process.stdout.write(`generated ${artifact.path}\n`);
    }
  }
  if (drift) process.exit(1);
} finally {
  rmSync(bundle, { force: true });
}

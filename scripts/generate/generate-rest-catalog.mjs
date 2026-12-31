#!/usr/bin/env node
/**
 * Generates the REST explorer catalogue in src/client/restEndpointsData.ts
 * from the served OpenAPI spec joined with the presentation overlay
 * (issue #7056, G2).
 *
 * Usage:
 *   node scripts/generate/generate-rest-catalog.mjs          # regenerate restEndpointsData.ts
 *   node scripts/generate/generate-rest-catalog.mjs --check  # exit 1 if it is stale
 *
 * The catalogue is generated, not hand-written: the overlay
 * (src/client/restEndpointOverlay.ts) curates which routes the
 * explorer shows and their presentation; method, path and
 * authRequired come from the spec + the API endpoint catalog via
 * src/supra/supraexp/restCatalogGenerator.ts. Never hand-edit the generated
 * file; edit the overlay (or the route inventory) and re-run this
 * script. The pin test tests/supra/supraexp/component/rest-catalog-generated.generated.contract.small.i2.test.ts
 * fails the build if the checked-in file drifts from the generator.
 */
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { generatedOutputMatches } from "../../src/supra/suprakit/generators/generated-output-compare.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const outPath = path.join(root, "src", "client", "restEndpointsData.ts");
// The bundle lives inside the repo (not os.tmpdir()): with
// `packages: "external"` its bare node_modules imports resolve from
// here, next to the repo's node_modules. Deleted after the import.
const bundle = path.join(
  root,
  "scripts",
  `.rest-catalog-generator-${process.pid}.mjs`,
);
const check = process.argv.includes("--check");

await build({
  entryPoints: [path.join(root, "src", "supra", "supraexp", "restCatalogGenerator.ts")],
  bundle: true,
  format: "esm",
  platform: "node",
  // Leave node_modules external (like vitest does): several CJS
  // dependencies of the spec-builder graph (e.g. @vercel/oidc via
  // the AI SDK) use dynamic require, which breaks inside an ESM
  // bundle but works as a plain node import.
  packages: "external",
  // #7706: platform document graph reaches .sql imports (data layer).
  loader: { ".sql": "text" },
  outfile: bundle,
  logLevel: "error",
});
// #7706: agent-runtime deps import cloudflare: protocol modules at
// load; stub them — the generator only reads route registrations.
import { register } from "node:module";
register(
  "data:text/javascript," +
    encodeURIComponent(`
      export async function resolve(spec, ctx, next) {
        if (spec.startsWith("cloudflare:")) return { url: "data:text/javascript,export class DurableObject {} export class WorkerEntrypoint {} export class WorkflowEntrypoint {} export class RpcTarget {} export const env = {}; export class EmailMessage {} export class Socket {} export const connect = () => {}; export class exports {} export default {};", shortCircuit: true };
        return next(spec, ctx);
      }`),
);
const { generateRestCatalogSource } = await import(pathToFileURL(bundle).href);
await rm(bundle, { force: true });

const source = generateRestCatalogSource();
if (check) {
  const current = readFileSync(outPath, "utf8");
  if (!generatedOutputMatches(current, source)) {
    console.error(
      "src/client/restEndpointsData.ts is stale — run `npm run rest-catalog:gen` to regenerate it.",
    );
    process.exit(1);
  }
  console.log("src/client/restEndpointsData.ts is up to date.");
} else {
  writeFileSync(outPath, source);
  console.log("Regenerated src/client/restEndpointsData.ts.");
}

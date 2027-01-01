/**
 * superseded-by: src/supra/suprakit/generators/operations/bundle.mjs
 *
 * DEPRECATED — archived under #9170 (generator extraction,
 * solution 16.12 step 3). Successor consumed in the same PR;
 * zero callers both ways verified by grep. Frozen archive
 * copy — never imported, never built.
 *
 * @deprecated Superseded by src/supra/suprakit/generators/operations/bundle.mjs.
 */
// Operation definitions bundle (#7793, #8758 slice 5): extracted from generate-operations.mjs.
import { mkdirSync } from "node:fs";
import path from "node:path";
import { build } from "esbuild";
export async function buildDefinitionsBundle(root, bundle, registries) {
  const registryImports = registries.map(({ file, exportName }, i) => {
    const rel = `./${path.relative(root, file).replace(/\.ts$/, ".ts")}`;
    return `import { ${exportName} as registry${i} } from "${rel}";`;
  });
  const registryTable = registries
    .map(({ source }, i) => `  { source: ${JSON.stringify(source)}, value: registry${i} },`)
    .join("\n");

  // 2. Bundle the definitions (read directly from their homes) +
  //    served surfaces (parity proof only).
  mkdirSync(path.dirname(bundle), { recursive: true });
  await build({
    stdin: {
      contents: [
        'import { getPlatformOpenApiDocument } from "./src/api/v2/platformApp.ts";',
        'import { buildUnifiedV2McpCatalog } from "./src/mcps/v2/server.ts";',
        ...registryImports,
        `export const DEFINITION_REGISTRIES = [\n${registryTable}\n];`,
        "export { getPlatformOpenApiDocument, buildUnifiedV2McpCatalog };",
      ].join("\n"),
      resolveDir: root,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    packages: "external",
    loader: { ".sql": "text" },
    plugins: [
      {
        name: "cloudflare-virtual-stub",
        setup(b) {
          b.onResolve({ filter: /^cloudflare:/ }, (args) => ({
            path: args.path,
            namespace: "cf-stub",
          }));
          b.onLoad({ filter: /.*/, namespace: "cf-stub" }, () => ({
            contents:
              "export class DurableObject {}; export class WorkflowEntrypoint {}; export const env = {};",
            loader: "js",
          }));
        },
      },
    ],
    outfile: bundle,
    logLevel: "error",
  });
}

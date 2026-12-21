#!/usr/bin/env node
/**
 * Issue #7793 — the ONE API/MCP generation step.
 *
 * Owner ruling: no commands/interaction layer; one platform registry
 * = SupraReg; every API operation and MCP tool is automatically
 * registered there. Generation was manual-only (gen:openapi /
 * rest-catalog:gen run by hand, CI drift-failing after the fact, no
 * MCP generator at all). This script is the automated mechanism:
 *
 *   one Zod-schema surface (OpenAPI document derived from the route
 *   schemas + the unified MCP catalogue derived from the tool
 *   registries)
 *     -> src/supra/suprareg/catalogue/operations.generated.ts
 *        (the SupraReg generated operation index: every API
 *        operation and MCP tool, derived, never hand-listed)
 *     -> generated/openapi/platformV2.ts (OpenAPI types, same bundle)
 *
 * Wired into: `npm run gen` (all generators), `npm run build`
 * (regenerates before vite), preflight + CI fast gates
 * (`npm run gen:check` fails closed on drift). Adding a route or a
 * tool and running build/gen auto-registers it in SupraReg; adding
 * one without regenerating fails CI by name.
 *
 * Usage:
 *   node scripts/generate-operations.mjs           # regenerate both outputs
 *   node scripts/generate-operations.mjs --check   # exit 1 if either is stale
 */
import { build } from "esbuild";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import openapiTS, { astToString } from "openapi-typescript";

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

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");
const indexPath = path.join(root, "src", "supra", "suprareg", "catalogue", "operations.generated.ts");
const openapiPath = path.join(root, "generated", "openapi", "platformV2.ts");
const bundle = path.join(root, "scripts", `.operations-generator-${process.pid}.mjs`);

await build({
  stdin: {
    contents: [
      'import { getPlatformOpenApiDocument } from "./src/api/v2/platformApp.ts";',
      'import { buildUnifiedV2McpCatalog } from "./src/mcps/v2/server.ts";',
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
        b.onResolve({ filter: /^cloudflare:/ }, (args) => ({ path: args.path, namespace: "cf-stub" }));
        b.onLoad({ filter: /.*/, namespace: "cf-stub" }, () => ({
          contents: "export class DurableObject {}; export class WorkflowEntrypoint {}; export const env = {};",
          loader: "js",
        }));
      },
    },
  ],
  outfile: bundle,
  logLevel: "error",
});

const HTTP_METHODS = ["get", "post", "put", "patch", "delete"];
const slugOf = (name, routePath) => {
  const fromName = /^(?:api|mcp)_([a-z0-9]+)_/.exec(name ?? "");
  if (fromName) return fromName[1];
  const fromPath = /^\/api\/v2\/([a-z0-9-]+)/.exec(routePath ?? "");
  if (fromPath) return fromPath[1];
  return (name ?? "platform").split("_")[0];
};

let indexSource;
let openapiSource;
try {
  const mod = await import(pathToFileURL(bundle).href);
  const doc = mod.getPlatformOpenApiDocument();
  const catalog = await mod.buildUnifiedV2McpCatalog();

  const entries = [];
  for (const [routePath, pathItem] of Object.entries(doc.paths ?? {})) {
    for (const method of HTTP_METHODS) {
      const op = pathItem?.[method];
      if (!op) continue;
      const name = op.operationId ?? `${method}_${routePath}`;
      entries.push({
        id: `api:${method.toUpperCase()} ${routePath}`,
        surface: "api",
        name,
        slug: slugOf(name, routePath),
        method: method.toUpperCase(),
        path: routePath,
        description: String(op.summary ?? op.description ?? ""),
      });
    }
  }
  // MCP tools: native v2 first, then platform, then scanner; first
  // registration of a name wins (the served registry dedupes the same
  // way via NATIVE_V2_TOOL_NAMES).
  const seenTools = new Set();
  const toolGroups = [
    ["/mcp/v2", catalog.v2Tools ?? []],
    ["/mcp/v2", catalog.platformTools ?? []],
    ["/mcp/scanner", catalog.scannerTools ?? []],
  ];
  for (const [endpoint, tools] of toolGroups) {
    for (const tool of tools) {
      if (!tool?.name || seenTools.has(tool.name)) continue;
      seenTools.add(tool.name);
      entries.push({
        id: `mcp:${tool.name}`,
        surface: "mcp",
        name: tool.name,
        slug: slugOf(tool.name, null),
        endpoint,
        scope: tool.scope ?? null,
        description: String(tool.description ?? ""),
      });
    }
  }

  const apiCount = entries.filter((e) => e.surface === "api").length;
  const mcpCount = entries.filter((e) => e.surface === "mcp").length;
  if (apiCount === 0 || mcpCount === 0) {
    console.error(`OPERATION_GENERATION_EMPTY api=${apiCount} mcp=${mcpCount} — refusing to write an empty SupraReg index.`);
    process.exit(1);
  }
  const ids = new Set();
  for (const entry of entries) {
    if (ids.has(entry.id)) {
      console.error(`OPERATION_GENERATION_DUPLICATE ${entry.id}`);
      process.exit(1);
    }
    ids.add(entry.id);
  }
  entries.sort((a, b) => a.id.localeCompare(b.id));

  indexSource =
    "/**\n" +
    " * GENERATED by `scripts/generate-operations.mjs` (#7793). Do not hand-edit.\n" +
    " * The SupraReg generated operation index: every API operation (from the\n" +
    " * OpenAPI document derived from the one Zod schema surface) and every MCP\n" +
    " * tool (from the unified MCP catalogue), auto-registered by generation.\n" +
    " * Regenerate with `npm run gen:operations` (build/preflight/CI run it or\n" +
    " * check it automatically); a route/tool added without regenerating fails\n" +
    " * `npm run gen:check` in CI by name.\n" +
    " */\n\n" +
    "export interface OperationIndexEntry {\n" +
    "  id: string;\n" +
    '  surface: "api" | "mcp";\n' +
    "  name: string;\n" +
    "  slug: string;\n" +
    "  method?: string;\n" +
    "  path?: string;\n" +
    "  endpoint?: string;\n" +
    "  scope?: string | null;\n" +
    "  description: string;\n" +
    "}\n\n" +
    `export const OPERATION_INDEX: readonly OperationIndexEntry[] = ${JSON.stringify(entries, null, 2)};\n\n` +
    "export function operationIndexEntries(surface?: \"api\" | \"mcp\"): OperationIndexEntry[] {\n" +
    "  return OPERATION_INDEX.filter((entry) => !surface || entry.surface === surface);\n" +
    "}\n";

  const ast = await openapiTS(doc, { emptyObjectsUnknown: true });
  openapiSource =
    "/**\n" +
    " * Auto-generated by `scripts/generate-operations.mjs` via `openapi-typescript`.\n" +
    " * Do not hand-edit; run `npm run gen:operations` after modifying routes/schemas.\n" +
    " */\n\n" +
    astToString(ast);

  console.log(`operations: ${apiCount} api + ${mcpCount} mcp = ${entries.length} registered in SupraReg index`);
} finally {
  await rm(bundle, { force: true }).catch(() => {});
}

const outputs = [
  [indexPath, indexSource, "src/supra/suprareg/catalogue/operations.generated.ts"],
  [openapiPath, openapiSource, "generated/openapi/platformV2.ts"],
];
let stale = false;
for (const [target, source, label] of outputs) {
  if (check) {
    const current = existsSync(target) ? readFileSync(target, "utf8") : "";
    if (current !== source) {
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
if (stale) process.exit(1);

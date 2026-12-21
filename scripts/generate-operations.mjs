#!/usr/bin/env node
/**
 * Issue #7793 / programme #7949 — operation generation, CTO model.
 *
 * ONE operation definition + ONE Zod schema per capability
 * (declared in the capability home, derived in-home into
 * *_OPERATION_DECLARATIONS) generates every door and registration:
 *
 *   definitions (OPERATION_CATALOGUE, itself generated below)
 *     -> src/supra/suprareg/catalogue/operationCatalogue.generated.ts
 *        (aggregator scanned from *_OPERATION_DECLARATIONS exports;
 *        no hand-maintained catalogue, no per-family adapter)
 *     -> src/supra/suprareg/catalogue/operations.generated.ts
 *        (generated doors manifest + SupraReg operation seed rows,
 *        kind "operation")
 *     -> src/client/v2/operationClient.generated.ts
 *        (typed client: one callable per migrated operation)
 *     -> generated/openapi/platformV2.ts
 *        (OpenAPI types; operationIds for migrated operations are
 *        derived from the definitions at document build)
 *
 * The served API/MCP surfaces are read ONLY to prove parity for
 * migrated operations (every definition's API door served at its
 * method+path with its operationId, every MCP tool served with its
 * scope) and to census the unmigrated legacy remainder. Legacy is
 * NOT indexed as registration: it is named in
 * generated/operations/legacy-census.json, an exact shrink-only
 * census — a new legacy operation fails generation, a migrated
 * one must be pruned (`--prune-legacy`, which can only remove
 * entries, never add). Platform parity is claimed only for the
 * migrated set; the legacy census is the honest remainder.
 *
 * Wired into `npm run gen`, `npm run build` (regenerates first),
 * preflight and CI (`npm run gen:check` fails closed on drift).
 *
 * Usage:
 *   node scripts/generate-operations.mjs               # regenerate
 *   node scripts/generate-operations.mjs --check       # fail on drift
 *   node scripts/generate-operations.mjs --prune-legacy
 */
import { build } from "esbuild";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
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
const pruneLegacy = process.argv.includes("--prune-legacy");
const catalogueDir = path.join(root, "src", "supra", "suprareg", "catalogue");
const aggregatorPath = path.join(catalogueDir, "operationCatalogue.generated.ts");
const manifestPath = path.join(catalogueDir, "operations.generated.ts");
const clientPath = path.join(root, "src", "client", "v2", "operationClient.generated.ts");
const openapiPath = path.join(root, "generated", "openapi", "platformV2.ts");
const legacyPath = path.join(root, "generated", "operations", "legacy-census.json");
const bundle = path.join(root, "scripts", `.operations-generator-${process.pid}.mjs`);

const fail = (message) => {
  console.error(message);
  rmSync(bundle, { force: true });
  process.exit(1);
};

/** Scan capability homes for *_OPERATION_DECLARATIONS exports. */
function scanDeclarationExports() {
  const supraRoot = path.join(root, "src", "supra");
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (entry.endsWith(".ts")) {
        const rel = path.relative(path.join(root, "src"), full);
        if (!rel.includes("/doors/") && !rel.endsWith("/doorCatalogue.ts")) continue;
        const text = readFileSync(full, "utf8");
        for (const match of text.matchAll(/export const ([A-Z][A-Z0-9_]*_OPERATION_DECLARATIONS)\b/g)) {
          found.push({ file: full, exportName: match[1] });
        }
      }
    }
  };
  walk(supraRoot);
  found.sort((a, b) => a.file.localeCompare(b.file) || a.exportName.localeCompare(b.exportName));
  if (found.length === 0) fail("OPERATION_GENERATION_NO_DECLARATIONS — no *_OPERATION_DECLARATIONS export found in any capability home.");
  return found;
}

function aggregatorSource(exportsFound) {
  const imports = exportsFound.map(({ file, exportName }) => {
    let rel = path.relative(catalogueDir, file).replace(/\.ts$/, "");
    if (!rel.startsWith(".")) rel = `./${rel}`;
    return `import { ${exportName} } from "${rel}";`;
  });
  const spreads = exportsFound.map(({ exportName }) => `  ...${exportName},`);
  return (
    "/**\n" +
    " * GENERATED by `scripts/generate-operations.mjs` (#7793). Do not hand-edit.\n" +
    " * The SupraReg operation aggregator: every capability home's\n" +
    " * *_OPERATION_DECLARATIONS export, scanned and concatenated. One\n" +
    " * definition per operation in its home; no hand catalogue, no\n" +
    " * per-family adapter. Regenerate with `npm run gen:operations`.\n" +
    " */\n" +
    imports.join("\n") +
    '\nimport type { OperationDeclaration } from "./operations";\n\n' +
    "export const OPERATION_CATALOGUE: readonly OperationDeclaration[] = [\n" +
    spreads.join("\n") +
    "\n];\n"
  );
}

const outputs = [];
const emit = (target, source, label) => outputs.push([target, source, label]);

// 1. Aggregator first: the bundle below imports the catalogue, so a
//    new family must be aggregated before its definitions are read.
const aggregator = aggregatorSource(scanDeclarationExports());
if (check) {
  emit(aggregatorPath, aggregator, "src/supra/suprareg/catalogue/operationCatalogue.generated.ts");
} else {
  writeFileSync(aggregatorPath, aggregator, "utf8");
  console.log("Regenerated src/supra/suprareg/catalogue/operationCatalogue.generated.ts.");
}

// 2. Bundle the definitions + served surfaces (parity proof only).
await build({
  stdin: {
    contents: [
      'import { getPlatformOpenApiDocument } from "./src/api/v2/platformApp.ts";',
      'import { buildUnifiedV2McpCatalog } from "./src/mcps/v2/server.ts";',
      'import { OPERATION_CATALOGUE } from "./src/supra/suprareg/catalogue/operationCatalogue.ts";',
      "export { getPlatformOpenApiDocument, buildUnifiedV2McpCatalog, OPERATION_CATALOGUE };",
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

const camel = (name) =>
  name.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase()).replace(/[^a-zA-Z0-9]/g, "");

let manifestSource;
let clientSource;
let openapiSource;
let legacyCurrent;
try {
  const mod = await import(pathToFileURL(bundle).href);
  const definitions = mod.OPERATION_CATALOGUE;
  const doc = mod.getPlatformOpenApiDocument();
  const catalog = await mod.buildUnifiedV2McpCatalog();
  if (!definitions.length) fail("OPERATION_GENERATION_EMPTY — OPERATION_CATALOGUE has no definitions.");

  // Derive operationIds from the definitions (same rule the runtime
  // applies from the generated manifest) so first generation and
  // regeneration agree; a disagreeing served id still fails below.
  for (const def of definitions) {
    const operation = doc.paths?.[def.path]?.[def.method];
    if (operation && !operation.operationId) operation.operationId = def.apiName;
  }
  const apiServed = new Map();
  for (const [routePath, pathItem] of Object.entries(doc.paths ?? {})) {
    for (const method of ["get", "post", "put", "patch", "delete"]) {
      const op = pathItem?.[method];
      if (op) apiServed.set(`${method.toUpperCase()} ${routePath}`, op.operationId ?? null);
    }
  }
  const mcpServed = new Map();
  for (const tools of [catalog.v2Tools ?? [], catalog.platformTools ?? [], catalog.scannerTools ?? []]) {
    for (const tool of tools) {
      if (tool?.name && !mcpServed.has(tool.name)) mcpServed.set(tool.name, tool.scope ?? null);
    }
  }
  if (!apiServed.size || !mcpServed.size) {
    fail(`OPERATION_GENERATION_EMPTY_SURFACE api=${apiServed.size} mcp=${mcpServed.size}`);
  }

  // Parity: every migrated definition's doors are served as defined.
  const seen = { id: new Set(), api: new Set(), mcp: new Set(), route: new Set(), client: new Set() };
  const doors = [];
  for (const def of definitions) {
    const id = `${def.slug}:${def.operation}`;
    const keys = {
      id,
      api: def.apiName,
      mcp: def.mcpName,
      route: `${def.method.toUpperCase()} ${def.path}`,
      client: camel(def.apiName),
    };
    for (const [namespace, key] of Object.entries(keys)) {
      if (seen[namespace].has(key)) fail(`OPERATION_GENERATION_DUPLICATE ${namespace}:${key} (${def.source})`);
      seen[namespace].add(key);
    }
    const routeKey = `${def.method.toUpperCase()} ${def.path}`;
    if (!apiServed.has(routeKey)) {
      fail(`OPERATION_PARITY_API_MISSING ${def.apiName} ${routeKey} (${def.source}) — definition has no served API door.`);
    }
    if (apiServed.get(routeKey) !== def.apiName) {
      fail(`OPERATION_PARITY_OPERATION_ID ${routeKey} served=${apiServed.get(routeKey)} defined=${def.apiName} (${def.source})`);
    }
    if (!mcpServed.has(def.mcpName)) {
      fail(`OPERATION_PARITY_MCP_MISSING ${def.mcpName} (${def.source}) — definition has no served MCP tool.`);
    }
    const servedScope = mcpServed.get(def.mcpName);
    if (servedScope && !servedScope.includes(def.scope)) {
      fail(`OPERATION_PARITY_SCOPE ${def.mcpName} served=${servedScope} defined=${def.scope} (${def.source})`);
    }
    doors.push({
      id,
      capability: def.capability,
      slug: def.slug,
      operation: def.operation,
      operationId: def.operationId ?? null,
      api: { name: def.apiName, method: def.method.toUpperCase(), path: def.path },
      mcp: { name: def.mcpName, scope: def.scope },
      canonicalApiName: def.canonicalApiName,
      canonicalMcpName: def.canonicalMcpName,
      clientFunction: camel(def.apiName),
      hasInputSchema: Boolean(def.inputSchema),
      hasOutputSchema: Boolean(def.outputSchema),
      source: def.source,
    });
  }
  doors.sort((a, b) => a.id.localeCompare(b.id));
  const canonical = doors.filter((d) => d.api.name === d.canonicalApiName && d.mcp.name === d.canonicalMcpName).length;

  const seedRows = doors.map((d) => ({
    kind: "operation",
    id: `operation:${d.id}`,
    capability: d.capability,
    slug: d.slug,
    operation: d.operation,
    apiName: d.api.name,
    mcpName: d.mcp.name,
    method: d.api.method,
    path: d.api.path,
    scope: d.mcp.scope,
    source: d.source,
  }));

  manifestSource =
    "/**\n" +
    " * GENERATED by `scripts/generate-operations.mjs` (#7793). Do not hand-edit.\n" +
    " * Generated doors + SupraReg operation seed rows, derived from the one\n" +
    " * operation definitions (OPERATION_CATALOGUE). Parity with the served\n" +
    " * API/MCP surfaces is proven by the generator and the pin suite;\n" +
    " * unmigrated legacy operations are censused separately in\n" +
    " * generated/operations/legacy-census.json (shrink-only) and are NOT\n" +
    " * registered here. Regenerate with `npm run gen:operations`.\n" +
    " */\n\n" +
    "export interface GeneratedOperationDoor {\n" +
    "  id: string;\n  capability: string;\n  slug: string;\n  operation: string;\n" +
    "  operationId: string | null;\n" +
    "  api: { name: string; method: string; path: string };\n" +
    '  mcp: { name: string; scope: "read" | "write" };\n' +
    "  canonicalApiName: string;\n  canonicalMcpName: string;\n  clientFunction: string;\n" +
    "  hasInputSchema: boolean;\n  hasOutputSchema: boolean;\n  source: string;\n}\n\n" +
    "export interface OperationSeedRow {\n" +
    '  kind: "operation";\n  id: string;\n  capability: string;\n  slug: string;\n  operation: string;\n' +
    "  apiName: string;\n  mcpName: string;\n  method: string;\n  path: string;\n" +
    '  scope: "read" | "write";\n  source: string;\n}\n\n' +
    `export const GENERATED_OPERATION_DOORS: readonly GeneratedOperationDoor[] = ${JSON.stringify(doors, null, 2)};\n\n` +
    `export const OPERATION_SEED_ROWS: readonly OperationSeedRow[] = ${JSON.stringify(seedRows, null, 2)};\n`;

  const clientFns = [...doors]
    .sort((a, b) => a.clientFunction.localeCompare(b.clientFunction))
    .map(
      (d) =>
        `/** ${d.api.method} ${d.api.path} — ${d.api.name} / ${d.mcp.name}. */\n` +
        `export function ${d.clientFunction}(\n` +
        `  init: OperationCallInit<"${d.api.name}"> = {},\n` +
        "  client: OperationApiClient = platformApiClient,\n" +
        ") {\n" +
        `  return client.${d.api.method}("${d.api.path}", {\n` +
        "    params: { path: init.params, query: init.query },\n" +
        "    body: init.body,\n    headers: init.headers,\n" +
        `  } as never) as Promise<OperationResult<"${d.api.name}">>;\n}`,
    )
    .join("\n\n");
  clientSource =
    "/**\n" +
    " * GENERATED by `scripts/generate-operations.mjs` (#7793). Do not hand-edit.\n" +
    " * Typed client for migrated operations: one callable per operation\n" +
    " * definition, request/response types from the generated OpenAPI\n" +
    " * operations (operationId = the definition's API door name).\n" +
    " * Regenerate with `npm run gen:operations`.\n" +
    " */\n" +
    'import { platformApiClient } from "./apiClient";\n' +
    'import type { operations as GeneratedOperations } from "../../../generated/openapi/platformV2";\n\n' +
    "export type OperationApiClient = typeof platformApiClient;\n\n" +
    "type OperationBody<Op extends keyof GeneratedOperations> =\n" +
    '  GeneratedOperations[Op] extends { requestBody: { content: { "application/json": infer B } } }\n' +
    "    ? B\n    : unknown;\n\n" +
    "type OperationData<Op extends keyof GeneratedOperations> =\n" +
    "  GeneratedOperations[Op][\"responses\"] extends {\n" +
    '    200: { content: { "application/json": infer D } };\n  }\n    ? D\n    : unknown;\n\n' +
    "export interface OperationCallInit<Op extends keyof GeneratedOperations> {\n" +
    "  params?: Record<string, string | number>;\n" +
    "  query?: Record<string, string | number | boolean | undefined>;\n" +
    "  body?: OperationBody<Op>;\n" +
    "  headers?: Record<string, string>;\n}\n\n" +
    "export interface OperationResult<Op extends keyof GeneratedOperations> {\n" +
    "  data: OperationData<Op> | undefined;\n  error: unknown;\n  response: Response;\n}\n\n" +
    clientFns +
    "\n";

  const ast = await openapiTS(doc, { emptyObjectsUnknown: true });
  openapiSource =
    "/**\n" +
    " * Auto-generated by `scripts/generate-operations.mjs` via `openapi-typescript`.\n" +
    " * Do not hand-edit; run `npm run gen:operations` after modifying routes/schemas.\n" +
    " */\n\n" +
    astToString(ast);

  const migratedRoutes = new Set(doors.map((d) => `${d.api.method} ${d.api.path}`));
  const migratedTools = new Set(doors.map((d) => d.mcp.name));
  legacyCurrent = {
    api: [...apiServed.keys()].filter((k) => !migratedRoutes.has(k)).sort(),
    mcp: [...mcpServed.keys()].filter((k) => !migratedTools.has(k)).sort(),
  };
  console.log(
    `operations: ${doors.length} migrated definitions (${canonical} canonical names, ${doors.length - canonical} legacy-named) ` +
      `with API+MCP+OpenAPI+client+SupraReg seed parity; legacy remainder ${legacyCurrent.api.length} api + ${legacyCurrent.mcp.length} mcp (shrink-only census)`,
  );
} finally {
  await rm(bundle, { force: true }).catch(() => {});
}

// 3. Legacy census: exact and shrink-only.
const censusNote =
  "Exact census of unmigrated legacy operations (#7793/#7949). Shrink-only: " +
  "migrate an operation to one definition and prune with " +
  "`node scripts/generate-operations.mjs --prune-legacy` (removes only). " +
  "A new legacy operation fails generation; growing this census is a " +
  "reviewed hand edit, never a generator action.";
const censusSource = (api, mcp) =>
  `${JSON.stringify({ note: censusNote, api, mcp }, null, 2)}\n`;
if (pruneLegacy) {
  const existing = existsSync(legacyPath)
    ? JSON.parse(readFileSync(legacyPath, "utf8"))
    : legacyCurrent;
  const api = legacyCurrent.api.filter((k) => existing.api.includes(k));
  const mcp = legacyCurrent.mcp.filter((k) => existing.mcp.includes(k));
  mkdirSync(path.dirname(legacyPath), { recursive: true });
  writeFileSync(legacyPath, censusSource(api, mcp), "utf8");
  console.log(`legacy census pruned to ${api.length} api + ${mcp.length} mcp.`);
} else if (!existsSync(legacyPath)) {
  fail("OPERATION_LEGACY_CENSUS_MISSING — run `node scripts/generate-operations.mjs --prune-legacy` to bootstrap the census.");
} else {
  const census = JSON.parse(readFileSync(legacyPath, "utf8"));
  const newApi = legacyCurrent.api.filter((k) => !census.api.includes(k));
  const newMcp = legacyCurrent.mcp.filter((k) => !census.mcp.includes(k));
  const staleApi = census.api.filter((k) => !legacyCurrent.api.includes(k));
  const staleMcp = census.mcp.filter((k) => !legacyCurrent.mcp.includes(k));
  if (newApi.length || newMcp.length) {
    fail(
      `OPERATION_LEGACY_GREW — new unmigrated operations are not registrable by indexing; ` +
        `define them once in their capability home (#7949): ${[...newApi, ...newMcp].slice(0, 20).join(", ")}`,
    );
  }
  if (staleApi.length || staleMcp.length) {
    fail(
      `OPERATION_LEGACY_CENSUS_STALE — migrated/removed legacy entries must be pruned ` +
        `(--prune-legacy): ${[...staleApi, ...staleMcp].slice(0, 20).join(", ")}`,
    );
  }
  console.log(`legacy census exact: ${census.api.length} api + ${census.mcp.length} mcp unmigrated.`);
}

emit(manifestPath, manifestSource, "src/supra/suprareg/catalogue/operations.generated.ts");
emit(clientPath, clientSource, "src/client/v2/operationClient.generated.ts");
emit(openapiPath, openapiSource, "generated/openapi/platformV2.ts");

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

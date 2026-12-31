#!/usr/bin/env node
/**
 * superseded-by: src/supra/suprakit/generators/operations/generate-operations.mjs
 *
 * DEPRECATED — archived under #9170 (generator extraction,
 * solution 16.12 step 3). Successor consumed in the same PR;
 * zero callers both ways verified by grep. Frozen archive
 * copy — never imported, never built.
 *
 * @deprecated Superseded by src/supra/suprakit/generators/operations/generate-operations.mjs.
 */
// Operation generation (#7793/#7949, #8758 slice 5): one definition + one
// Zod schema per capability generates API+MCP+OpenAPI+client+SupraReg seed
// with parity; legacy census exact/shrink-only. Full rationale in the
// archived original + registries/bundle/census/outputs modules.
import { build } from "esbuild";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { rm } from "node:fs/promises";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import openapiTS, { astToString } from "openapi-typescript";
import { generatedOutputMatches } from "../generated-output-compare.mjs";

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

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const check = process.argv.includes("--check");
const pruneLegacy = process.argv.includes("--prune-legacy");
const manifestPath = path.join(root, "src", "supra", "suprareg", "operations.generated.ts");
const clientPath = path.join(root, "src", "client", "v2", "operationClient.generated.ts");
const openapiPath = path.join(root, "src", "generated", "openapi", "platformV2.ts");
const openapiJsonPath = path.join(root, "src", "generated", "openapi", "platformV2.json");
const legacyPath = path.join(root, "src", "generated", "operations", "legacy-census.json");
// The bundle lives under node_modules/.cache, never scripts/:
// with `packages: "external"` its bare imports resolve from the
// repo's node_modules (os.tmpdir() would not), and a bundle file
// inside scripts/ races the pin censuses that walk scripts/
// while this generator runs inside test:pins — the census then
// counts the transient bundle's resolvers as production code.
const bundle = path.join(root, "node_modules", ".cache", `operations-generator-${process.pid}.mjs`);

import { fail, scanDefinitionRegistries } from "./registries.mjs";
import { buildDefinitionsBundle } from "./bundle.mjs";
import { checkLegacyCensus } from "./census.mjs";
import { emitOutputs } from "./outputs.mjs";
import { buildManifestSource, buildClientFns } from "./sources.mjs";
const outputs = [];
const emit = (target, source, label) => outputs.push([target, source, label]);

// 1. Scan the door homes; the bundle imports each registry
//    directly from its capability home.
const registries = scanDefinitionRegistries(root);
await buildDefinitionsBundle(root, bundle, registries);
const camel = (name) =>
  name.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase()).replace(/[^a-zA-Z0-9]/g, "");

let manifestSource;
let clientSource;
let openapiSource;
let openapiJsonSource;
let legacyCurrent;
try {
  const mod = await import(pathToFileURL(bundle).href);
  // Definitions read directly from the capability door homes.
  // Uniform-field validation replaces any declaration helper:
  // a malformed definition fails generation by name.
  const scannedSources = new Set(registries.map((r) => r.source));
  const definitions = [];
  for (const { source, value } of mod.DEFINITION_REGISTRIES) {
    const entries = Array.isArray(value) ? value : Object.values(value ?? {});
    const objects = entries.filter((e) => e && typeof e === "object");
    const matching = objects.filter((e) => e.source === source);
    if (matching.length === 0) {
      const uniform = objects.filter((e) => e.capability && e.slug && e.operation);
      const orphan = uniform.filter((e) => !scannedSources.has(e.source));
      if (orphan.length) {
        fail(
          `OPERATION_DEFINITION_SOURCE_MISMATCH ${source} — entries claim ` +
            `${[...new Set(orphan.map((e) => e.source))].join(", ")}; a definition ` +
            `registry's source must name its own file:export.`,
        );
      }
      continue; // subset registry or bare name list, not a generation source
    }
    if (matching.length !== objects.length) {
      fail(
        `OPERATION_DEFINITION_SOURCE_PARTIAL ${source} — ${matching.length}/${objects.length} ` +
          `entries carry this source; every definition in a registry must.`,
      );
    }
    // Clone: defineDoor definitions are frozen; generator annotates.
    definitions.push(...matching.map((d) => ({ ...d })));
  }
  const SLUG = /^[a-z][a-z0-9]*$/;
  const OPERATION = /^[a-z][a-z0-9_]*$/;
  for (const def of definitions) {
    const bad = (field) =>
      fail(
        `OPERATION_DEFINITION_INVALID ${def.source} ${def.slug}:${def.operation} — bad ${field}.`,
      );
    if (!SLUG.test(def.slug ?? "")) bad("slug");
    if (!OPERATION.test(def.operation ?? "")) bad("operation");
    // Names are generated, never authored: derive canonical when
    // absent (object-form definitions), reject non-canonical authored.
    def.apiName ??= `api_${def.slug}_${def.operation}`;
    def.mcpName ??= `mcp_${def.slug}_${def.operation}`;
    if (
      def.apiName !== `api_${def.slug}_${def.operation}` ||
      def.mcpName !== `mcp_${def.slug}_${def.operation}`
    )
      bad("apiName/mcpName");
    // Served scope semantics are preserved end-to-end: a definition
    // may declare the served mcp:-prefixed scope (SupraPub
    // mcp:read|mcp:write|mcp:trade); normalize the prefix only —
    // `trade` is never downgraded to `write` (COO, 2026-12-24).
    def.scope = String(def.scope ?? "").replace(/^mcp:/, "");
    if (!["read", "write", "trade"].includes(def.scope)) bad("scope");
    if (!["get", "post", "put", "patch", "delete"].includes(def.method)) bad("method");
    if (!def.path?.startsWith("/api/v2/")) bad("path (supravia-SW-10)");
    if (!def.description?.trim()) bad("description");
    def.canonicalApiName = `api_${def.slug}_${def.operation}`;
    def.canonicalMcpName = `mcp_${def.slug}_${def.operation}`;
  }
  const doc = mod.getPlatformOpenApiDocument();
  const catalog = await mod.buildUnifiedV2McpCatalog();
  if (!definitions.length)
    fail(
      "OPERATION_GENERATION_EMPTY — no uniform operation definitions found in any capability door home.",
    );

  // Derive operationIds from the definitions (same rule the runtime
  // applies from the generated manifest) so first generation and
  // regeneration agree; a disagreeing served id still fails below.
  for (const def of definitions) {
    const operation = doc.paths?.[def.path]?.[def.method];
    if (operation && !operation.operationId) operation.operationId = def.apiName;
    if (operation && !operation.description) operation.description = def.description;
    if (operation && !operation.tags?.length) operation.tags = [def.capability ?? def.slug];
    doc.tags ??= [];
    if (operation && !doc.tags.some((t) => t.name === (def.capability ?? def.slug)))
      doc.tags.push({
        name: def.capability ?? def.slug,
        description: `${def.capability ?? def.slug} operations`,
      });
  }
  const apiServed = new Map();
  for (const [routePath, pathItem] of Object.entries(doc.paths ?? {})) {
    for (const method of ["get", "post", "put", "patch", "delete"]) {
      const op = pathItem?.[method];
      if (op) apiServed.set(`${method.toUpperCase()} ${routePath}`, op.operationId ?? null);
    }
  }
  const mcpServed = new Map();
  // Served catalogue is ONE generated shape (server/tools/resources/
  // prompts, #7800 amendment): parity reads catalog.tools. The legacy
  // per-surface arrays are read only as a superset so a branch that
  // has not yet retired them (#8072) still generates; the endpoint
  // itself never serves both shapes.
  for (const tools of [
    catalog.tools ?? [],
    catalog.v2Tools ?? [],
    catalog.platformTools ?? [],
    catalog.scannerTools ?? [],
  ]) {
    for (const tool of tools) {
      if (tool?.name && !mcpServed.has(tool.name)) mcpServed.set(tool.name, tool.scope ?? null);
    }
  }
  if (!apiServed.size || !mcpServed.size) {
    fail(`OPERATION_GENERATION_EMPTY_SURFACE api=${apiServed.size} mcp=${mcpServed.size}`);
  }

  // Parity: every migrated definition's doors are served as defined.
  const seen = {
    id: new Set(),
    api: new Set(),
    mcp: new Set(),
    route: new Set(),
    client: new Set(),
  };
  const doors = [];
  for (const def of definitions) {
    const id = `${def.slug}:${def.operation}`;
    // View operations share a collection route, distinguished by
    // the declared ?view= query (screener runs?view=latest vs
    // history): route identity includes the view, never path alone.
    const view = def.resource?.view ?? def.definition?.resource?.view;
    const keys = {
      id,
      api: def.apiName,
      mcp: def.mcpName,
      route: `${def.method.toUpperCase()} ${def.path}${view ? `?view=${view}` : ""}`,
      client: camel(def.apiName),
    };
    for (const [namespace, key] of Object.entries(keys)) {
      if (seen[namespace].has(key))
        fail(`OPERATION_GENERATION_DUPLICATE ${namespace}:${key} (${def.source})`);
      seen[namespace].add(key);
    }
    const routeKey = `${def.method.toUpperCase()} ${def.path}`;
    if (!apiServed.has(routeKey)) {
      fail(
        `OPERATION_PARITY_API_MISSING ${def.apiName} ${routeKey} (${def.source}) — definition has no served API door.`,
      );
    }
    // View operations share one served route (screener latest/history
    // GET /runs?view=latest): served operationId is the non-view
    // sibling; parity holds when served id is a definition on route.
    const routeSiblings = definitions
      .filter((d) => `${d.method.toUpperCase()} ${d.path}` === routeKey)
      .map((d) => d.apiName);
    if (!routeSiblings.includes(apiServed.get(routeKey))) {
      fail(
        `OPERATION_PARITY_OPERATION_ID ${routeKey} served=${apiServed.get(routeKey)} defined=${def.apiName} (${def.source})`,
      );
    }
    if (!mcpServed.has(def.mcpName)) {
      fail(
        `OPERATION_PARITY_MCP_MISSING ${def.mcpName} (${def.source}) — definition has no served MCP tool.`,
      );
    }
    const servedScope = mcpServed.get(def.mcpName);
    if (servedScope && !servedScope.includes(def.scope)) {
      fail(
        `OPERATION_PARITY_SCOPE ${def.mcpName} served=${servedScope} defined=${def.scope} (${def.source})`,
      );
    }
    doors.push({
      id,
      capability: def.capability,
      slug: def.slug,
      operation: def.operation,
      operationId: def.operationId ?? null,
      // Served OpenAPI operationId for this route: view operations
      // share the non-view sibling's served id (types derive from it).
      servedOperationId: apiServed.get(routeKey),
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
  const canonical = doors.filter(
    (d) => d.api.name === d.canonicalApiName && d.mcp.name === d.canonicalMcpName,
  ).length;

  manifestSource = buildManifestSource(doors);
  const clientFns = buildClientFns(doors);
  clientSource =
    "/**\n" +
    " * GENERATED by `scripts/generate/operations/generate-operations.mjs` (#7793). Do not hand-edit.\n" +
    " * Typed client for migrated operations: one callable per operation\n" +
    " * definition, request/response types from the generated OpenAPI\n" +
    " * operations (operationId = the definition's API door name).\n" +
    " * Regenerate with `npm run gen:operations`.\n" +
    " */\n" +
    'import { platformApiClient } from "./apiClient";\n' +
    // The emitted path is relative to the generated client's home
    // (src/client/v2), not to this script: src/generated/ is the
    // .dockerignore-allowlisted tree (#7474).
    `import type { operations as GeneratedOperations } from "${["..", "..", "generated", "openapi", "platformV2"].join("/")}";\n\n` +
    "export type OperationApiClient = typeof platformApiClient;\n\n" +
    "type OperationBody<Op extends keyof GeneratedOperations> =\n" +
    '  GeneratedOperations[Op] extends { requestBody: { content: { "application/json": infer B } } }\n' +
    "    ? B\n    : unknown;\n\n" +
    "type OperationData<Op extends keyof GeneratedOperations> =\n" +
    '  GeneratedOperations[Op]["responses"] extends {\n' +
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

  openapiJsonSource =
    JSON.stringify(
      {
        "x-generated":
          "generated by `scripts/generate/operations/generate-operations.mjs` DO NOT EDIT",
        ...doc,
      },
      null,
      2,
    ) + "\n";
  const ast = await openapiTS(doc, { emptyObjectsUnknown: true });
  // openapi-typescript emits 4-space indent; the repository format
  // is 2-space (main, #8609). Normalize leading indent only, so
  // regeneration never churns the whole generated file.
  const openapiBody = astToString(ast).replace(/^( +)/gm, (indent) =>
    " ".repeat(Math.ceil(indent.length / 2)),
  );
  openapiSource =
    "/**\n" +
    " * Auto-generated by `scripts/generate/operations/generate-operations.mjs` via `openapi-typescript`.\n" +
    " * Do not hand-edit; run `npm run gen:operations` after modifying routes/schemas.\n" +
    " */\n\n" +
    openapiBody;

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

checkLegacyCensus({ pruneLegacy, legacyPath, legacyCurrent });

emit(manifestPath, manifestSource, "src/supra/suprareg/operations.generated.ts");
emit(clientPath, clientSource, "src/client/v2/operationClient.generated.ts");
emit(openapiPath, openapiSource, "src/generated/openapi/platformV2.ts");
emit(openapiJsonPath, openapiJsonSource, "src/generated/openapi/platformV2.json");
if (emitOutputs(outputs, check)) process.exit(1);

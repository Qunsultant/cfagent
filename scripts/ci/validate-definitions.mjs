#!/usr/bin/env node
/**
 * Definition validator (#8823 blueprint stage 1; consumable shape
 * #8578) — the validate stage before generate. One authored
 * definition per capability (identity, audience/personas, routes,
 * monetization, operations with field-level Zod, sections
 * denominator, Ctrl+K) is checked fail-closed with exact coded
 * errors; generation/consumption/proof never run on an invalid
 * definition. Vocabulary is externalized in
 * config/definition-validator.json — nothing is hardcoded here.
 *
 * Discovery: every `*Definition.ts` under the configured roots is
 * bundled with esbuild (the generate-operations loader pattern) and
 * each exported `*_DEFINITION` object is validated. Zero discovered
 * definitions is a failure (DEF_NO_DEFINITIONS_FOUND), never a
 * silent pass. `--file <path>` (repeatable, .ts or .json) validates
 * named definitions instead; `--json` emits the machine verdict.
 *
 * SupraKit definitions (issue #9162, definitionKind
 * "suprakit-capability") dispatch to the SupraKit validator
 * (src/supra/suprakit/validator) with vocabulary from
 * config.suprakit, and the committed canonical JSON Schema is
 * drift-checked against the Zod-generated schema in the same run.
 * Legacy blueprint definitions keep the shape checks below. One
 * CI path, no parallel validator script.
 *
 * Usage:
 *   node scripts/ci/validate-definitions.mjs [--json]
 *   node scripts/ci/validate-definitions.mjs --file <definition.ts>
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const configPath = path.join(root, "config", "definition-validator.json");

export function loadValidatorConfig(file = configPath) {
  return JSON.parse(readFileSync(file, "utf8"));
}

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isNonEmptyString = (v) => typeof v === "string" && v.trim().length > 0;

/** Zod duck-type: safeParse + shape (object schema) or _def. */
export function isZodSchema(v) {
  return isObject(v) && typeof v.safeParse === "function" && ("shape" in v || "_def" in v);
}

function zodFields(schema) {
  const shape = isObject(schema?.shape) ? schema.shape : null;
  return shape ? Object.keys(shape) : [];
}

/**
 * Validate one authored definition. Returns exact coded errors
 * [{code, path, message}] sorted by code+path; empty = valid.
 * `options.expectedSectionRows` (derived denominator rows from the
 * composition registry) is enforced when the caller supplies it.
 */
export function validateDefinition(definition, config, options = {}) {
  const errors = [];
  const fail = (code, at, message) => errors.push({ code, path: at, message });
  if (!isObject(definition)) {
    fail("DEF_NOT_OBJECT", "$", "definition must be an authored object");
    return errors;
  }

  // Identity.
  const identity = definition.identity;
  if (!isObject(identity)) {
    fail("DEF_IDENTITY_MISSING", "identity", "identity block is required");
  } else {
    if (!isNonEmptyString(identity.slug) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(identity.slug))
      fail("DEF_IDENTITY_SLUG_INVALID", "identity.slug", "slug must be kebab-case");
    for (const field of ["name", "hub", "capability", "ownerLane"])
      if (!isNonEmptyString(identity[field]))
        fail("DEF_IDENTITY_FIELD_MISSING", `identity.${field}`, `${field} is required`);
    if (!Number.isInteger(identity.issue) || identity.issue <= 0)
      fail("DEF_IDENTITY_ISSUE_INVALID", "identity.issue", "issue must be a positive integer");
  }

  // Audience / personas (role profile, nothing stored).
  const personas = Array.isArray(definition.personas) ? definition.personas : [];
  if (!config.audiences.includes(definition.audience))
    fail(
      "DEF_AUDIENCE_INVALID",
      "audience",
      `audience must be one of ${config.audiences.join(", ")}`,
    );
  if (personas.length === 0)
    fail("DEF_PERSONAS_EMPTY", "personas", "personas must name at least one role");
  for (const persona of personas)
    if (!config.personas.includes(persona))
      fail("DEF_PERSONA_INVALID", "personas", `unknown persona ${String(persona)}`);
  if (new Set(personas).size !== personas.length)
    fail("DEF_PERSONAS_DUPLICATE", "personas", "personas must be unique");
  if (personas.length > 0 && !personas.includes(definition.audience))
    fail("DEF_AUDIENCE_NOT_IN_PERSONAS", "audience", "audience must be one of personas");

  // Routes: original identity preserved, generated surface separate.
  const routes = definition.routes;
  if (!isObject(routes) || !isNonEmptyString(routes.original))
    fail("DEF_ROUTES_ORIGINAL_MISSING", "routes.original", "original route is required");
  else if (!routes.original.startsWith("?tab=") && !routes.original.startsWith("/"))
    fail("DEF_ROUTES_ORIGINAL_INVALID", "routes.original", "original route must be ?tab=… or /…");
  if (isObject(routes) && routes.generatedV2 !== undefined) {
    if (!isNonEmptyString(routes.generatedV2))
      fail("DEF_ROUTES_V2_INVALID", "routes.generatedV2", "generatedV2 route must be a string");
    else if (routes.generatedV2 === routes.original)
      fail(
        "DEF_ROUTES_V2_NOT_SEPARATE",
        "routes.generatedV2",
        "generated surface must not reuse the original route",
      );
  }
  if (isObject(routes) && !isNonEmptyString(routes.defaultView))
    fail("DEF_ROUTES_DEFAULT_VIEW_MISSING", "routes.defaultView", "defaultView is required");

  // Monetization: no bypass for anyone.
  const monetization = definition.monetization;
  if (!isObject(monetization) || !isNonEmptyString(monetization.bypass))
    fail(
      "DEF_MONETIZATION_MISSING",
      "monetization.bypass",
      "monetization bypass declaration is required",
    );
  else if (!monetization.bypass.startsWith(config.monetizationBypassPrefix))
    fail(
      "DEF_MONETIZATION_BYPASS",
      "monetization.bypass",
      "bypass must be none — payment credits/subscription, Run consumes",
    );

  // Operations: field-level Zod, permission, payment, published path.
  const operations = Array.isArray(definition.operations) ? definition.operations : [];
  if (operations.length === 0)
    fail("DEF_OPERATIONS_EMPTY", "operations", "at least one operation is required");
  const seenOperationIds = new Set();
  operations.forEach((operation, index) => {
    const at = `operations[${index}]`;
    if (!isObject(operation)) {
      fail("DEF_OPERATION_NOT_OBJECT", at, "operation must be an object");
      return;
    }
    if (!isNonEmptyString(operation.id) || !/^[a-z0-9]+(?:[.-][a-z0-9-]+)+$/.test(operation.id))
      fail("DEF_OPERATION_ID_INVALID", `${at}.id`, "operation id must be dotted kebab-case");
    else if (seenOperationIds.has(operation.id))
      fail("DEF_OPERATION_ID_DUPLICATE", `${at}.id`, `duplicate operation id ${operation.id}`);
    else seenOperationIds.add(operation.id);
    if (!config.methods.includes(operation.method))
      fail(
        "DEF_OPERATION_METHOD_INVALID",
        `${at}.method`,
        `method must be one of ${config.methods.join(", ")}`,
      );
    const published = operation.published !== false;
    if (published && !isNonEmptyString(operation.path))
      fail("DEF_OPERATION_PATH_MISSING", `${at}.path`, "published operation must name its path");
    if (published && isNonEmptyString(operation.path) && !operation.path.startsWith("/api/"))
      fail("DEF_OPERATION_PATH_INVALID", `${at}.path`, "published path must be under /api/");
    if (!published && operation.path !== null && operation.path !== undefined)
      fail(
        "DEF_OPERATION_UNPUBLISHED_PATH",
        `${at}.path`,
        "unpublished operation must not claim a path",
      );
    if (!config.personas.includes(operation.permission))
      fail(
        "DEF_OPERATION_PERMISSION_INVALID",
        `${at}.permission`,
        "permission must name a persona",
      );
    if (!config.payments.includes(operation.payment))
      fail(
        "DEF_OPERATION_PAYMENT_INVALID",
        `${at}.payment`,
        `payment must be one of ${config.payments.join(", ")}`,
      );
    if (operation.payment === config.paidPayment && !isObject(monetization))
      fail(
        "DEF_OPERATION_PAID_WITHOUT_MONETIZATION",
        `${at}.payment`,
        "paid operation requires the monetization block",
      );
    // Published mutating operations carry field-level Zod in+out.
    if (published && operation.method !== "get") {
      if (!isZodSchema(operation.input))
        fail(
          "DEF_OPERATION_INPUT_NOT_ZOD",
          `${at}.input`,
          "published mutating operation input must be a Zod schema",
        );
      else if (zodFields(operation.input).length === 0)
        fail(
          "DEF_OPERATION_INPUT_NO_FIELDS",
          `${at}.input`,
          "input Zod schema must declare fields",
        );
      if (!isZodSchema(operation.output))
        fail(
          "DEF_OPERATION_OUTPUT_NOT_ZOD",
          `${at}.output`,
          "published mutating operation output must be a Zod schema",
        );
    }
    if (operation.input !== undefined && !isZodSchema(operation.input))
      fail(
        "DEF_OPERATION_INPUT_NOT_ZOD",
        `${at}.input`,
        "input must be a Zod schema when declared",
      );
    if (operation.output !== undefined && !isZodSchema(operation.output))
      fail(
        "DEF_OPERATION_OUTPUT_NOT_ZOD",
        `${at}.output`,
        "output must be a Zod schema when declared",
      );
    // Journey asserting scanned>0 needs the exact coded error field.
    const assert = operation.journey?.assert;
    if (isNonEmptyString(assert) && assert.includes("scanned")) {
      const fields = zodFields(operation.output);
      if (!fields.includes("scanned") || !fields.includes("codedError"))
        fail(
          "DEF_OPERATION_JOURNEY_OUTPUT_FIELDS",
          `${at}.output`,
          "scanned journey requires output fields scanned + codedError",
        );
    }
  });

  // Sections denominator: contiguous unique rows, kind, audience.
  const sections = Array.isArray(definition.sections) ? definition.sections : [];
  if (sections.length === 0)
    fail("DEF_SECTIONS_EMPTY", "sections", "sections denominator must not be empty");
  const rows = sections.map((s) => s?.row);
  if (new Set(rows).size !== rows.length)
    fail("DEF_SECTIONS_ROW_DUPLICATE", "sections", "section rows must be unique");
  const sortedRows = [...rows].sort((a, b) => a - b);
  if (sections.length > 0 && sortedRows.some((row, i) => row !== i + 1))
    fail(
      "DEF_SECTIONS_DENOMINATOR_GAP",
      "sections",
      "section rows must be contiguous from 1 — the denominator has a gap",
    );
  if (Array.isArray(options.expectedSectionRows)) {
    const expected = new Set(options.expectedSectionRows);
    if (expected.size !== rows.length || rows.some((row) => !expected.has(row)))
      fail(
        "DEF_SECTIONS_DENOMINATOR_MISMATCH",
        "sections",
        "sections must cover the derived denominator exactly once",
      );
  }
  sections.forEach((section, index) => {
    const at = `sections[${index}]`;
    if (!isObject(section)) {
      fail("DEF_SECTION_NOT_OBJECT", at, "section must be an object");
      return;
    }
    for (const field of ["capability", "surface", "tab"])
      if (!isNonEmptyString(section[field]))
        fail("DEF_SECTION_FIELD_MISSING", `${at}.${field}`, `${field} is required`);
    if (!config.sectionKinds.includes(section.kind))
      fail(
        "DEF_SECTION_KIND_INVALID",
        `${at}.kind`,
        `kind must be one of ${config.sectionKinds.join(", ")}`,
      );
    if (!config.audiences.includes(section.audience))
      fail(
        "DEF_SECTION_AUDIENCE_INVALID",
        `${at}.audience`,
        "section audience must be a known audience",
      );
  });

  // Ctrl+K derived entries: unique, routed, audience-valid.
  if (definition.ctrlK !== undefined) {
    const ctrlK = Array.isArray(definition.ctrlK) ? definition.ctrlK : [];
    if (ctrlK.length === 0)
      fail("DEF_CTRLK_EMPTY", "ctrlK", "ctrlK must derive at least one entry when declared");
    const seenCtrlK = new Set();
    ctrlK.forEach((entry, index) => {
      const at = `ctrlK[${index}]`;
      if (!isNonEmptyString(entry?.id) || seenCtrlK.has(entry.id))
        fail("DEF_CTRLK_ID_INVALID", `${at}.id`, "ctrlK ids must be unique strings");
      else seenCtrlK.add(entry.id);
      if (!isNonEmptyString(entry?.route))
        fail("DEF_CTRLK_ROUTE_MISSING", `${at}.route`, "ctrlK entry must name its route");
      if (!config.audiences.includes(entry?.audience))
        fail(
          "DEF_CTRLK_AUDIENCE_INVALID",
          `${at}.audience`,
          "ctrlK audience must be a known audience",
        );
    });
    if (isObject(routes) && isNonEmptyString(routes.defaultView) && ctrlK.length > 0) {
      const viewParam = isNonEmptyString(routes.viewParam) ? routes.viewParam : "view";
      if (!ctrlK.some((entry) => entry?.route?.includes(`${viewParam}=${routes.defaultView}`)))
        fail(
          "DEF_ROUTES_DEFAULT_VIEW_UNROUTED",
          "routes.defaultView",
          "defaultView must be reachable from a Ctrl+K route",
        );
    }
  }

  return errors.sort((a, b) => `${a.code} ${a.path}`.localeCompare(`${b.code} ${b.path}`));
}

function discoverDefinitionFiles(config) {
  const files = [];
  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (
        entry.endsWith(config.discoverySuffix) &&
        // Authored capability definitions export *_DEFINITION; other
        // *Definition.ts modules (job seeding etc.) are not blueprints.
        new RegExp(`export\\s+const\\s+\\w+${config.exportSuffix}\\b`).test(
          readFileSync(full, "utf8"),
        )
      )
        files.push(full);
    }
  };
  for (const rel of config.discoveryRoots) walk(path.join(root, rel));
  return files.sort();
}

async function loadDefinitionsFromFile(file, config) {
  if (file.endsWith(".json")) {
    return [{ name: path.basename(file), definition: JSON.parse(readFileSync(file, "utf8")) }];
  }
  const { build } = await import("esbuild");
  const cacheDir = path.join(root, "node_modules", ".cache");
  mkdirSync(cacheDir, { recursive: true });
  const bundle = path.join(
    cacheDir,
    `definition-validator-${process.pid}-${path.basename(file)}.mjs`,
  );
  try {
    await build({
      entryPoints: [file],
      bundle: true,
      platform: "node",
      format: "esm",
      packages: "external",
      alias: { "@supra/kit": path.join(root, "src/supra/suprakit/index.ts") },
      outfile: bundle,
      logLevel: "silent",
    });
    const mod = await import(pathToFileURL(bundle).href);
    return Object.entries(mod)
      .filter(([name, value]) => name.endsWith(config.exportSuffix) && isObject(value))
      .map(([name, definition]) => ({ name, definition }));
  } finally {
    rmSync(bundle, { force: true });
  }
}

/**
 * Load the SupraKit validator + canonical schema generator from
 * source (esbuild bundle, same loader pattern as definitions).
 * Returns null when the kit home is absent; a suprakit-capability
 * definition then fails closed instead of passing unvalidated.
 */
async function loadSupraKit() {
  const entry = path.join(root, "src/supra/suprakit/index.ts");
  if (!existsSync(entry)) return null;
  const { build } = await import("esbuild");
  const cacheDir = path.join(root, "node_modules", ".cache");
  mkdirSync(cacheDir, { recursive: true });
  const bundle = path.join(cacheDir, `suprakit-validator-${process.pid}.mjs`);
  try {
    await build({
      entryPoints: [entry],
      bundle: true,
      platform: "node",
      format: "esm",
      packages: "external",
      outfile: bundle,
      logLevel: "silent",
    });
    return await import(pathToFileURL(bundle).href);
  } finally {
    rmSync(bundle, { force: true });
  }
}

async function main(argv) {
  const config = loadValidatorConfig();
  const asJson = argv.includes("--json");
  const named = [];
  for (let i = 0; i < argv.length; i += 1)
    if (argv[i] === "--file" && argv[i + 1]) named.push(path.resolve(argv[i + 1]));
  const files = named.length > 0 ? named : discoverDefinitionFiles(config);

  const results = [];
  const errors = [];
  let kit = null;
  for (const file of files) {
    const rel = path.relative(root, file);
    let loaded;
    try {
      loaded = await loadDefinitionsFromFile(file, config);
    } catch (error) {
      errors.push({
        code: "DEF_DEFINITION_LOAD_FAILED",
        path: rel,
        message: String(error?.message ?? error),
      });
      continue;
    }
    if (loaded.length === 0) {
      errors.push({
        code: "DEF_DEFINITION_EXPORT_MISSING",
        path: rel,
        message: `no exported *${config.exportSuffix} definition`,
      });
      continue;
    }
    for (const { name, definition } of loaded) {
      let found;
      if (definition?.definitionKind === "suprakit-capability") {
        kit ??= await loadSupraKit();
        found = kit
          ? kit.validateCapabilityDefinition(definition, config.suprakit)
          : [
              {
                code: "CAP_VALIDATOR_MISSING",
                path: "$",
                message: "SupraKit validator home missing — fail closed, never silent pass",
              },
            ];
      } else {
        found = validateDefinition(definition, config);
      }
      results.push({
        file: rel,
        export: name,
        slug: definition?.identity?.slug ?? null,
        operations: Array.isArray(definition?.operations) ? definition.operations.length : 0,
        sections: Array.isArray(definition?.sections)
          ? definition.sections.length
          : Array.isArray(definition?.classification)
            ? definition.classification.length
            : 0,
        valid: found.length === 0,
      });
      for (const error of found) errors.push({ ...error, path: `${rel}:${name}.${error.path}` });
    }
  }
  if (results.length === 0 && errors.length === 0)
    errors.push({
      code: "DEF_NO_DEFINITIONS_FOUND",
      path: config.discoveryRoots.join(","),
      message: "no authored definitions discovered — fail closed, never silent pass",
    });

  // Canonical JSON Schema drift (solution 16.8): committed schema
  // must equal the Zod-generated schema, checked in this CI step.
  kit ??= await loadSupraKit();
  if (kit) {
    const schemaPath = path.join(
      root,
      "src/supra/suprakit/definition/capability-definition.schema.generated.json",
    );
    try {
      const committed = JSON.parse(readFileSync(schemaPath, "utf8"));
      if (JSON.stringify(committed) !== JSON.stringify(kit.capabilityDefinitionJsonSchema()))
        errors.push({
          code: "CAP_SCHEMA_DRIFT",
          path: "src/supra/suprakit/definition/capability-definition.schema.generated.json",
          message: "committed JSON Schema drifts from the Zod definition schema; regenerate it",
        });
    } catch (error) {
      errors.push({
        code: "CAP_SCHEMA_DRIFT",
        path: "src/supra/suprakit/definition/capability-definition.schema.generated.json",
        message: `canonical JSON Schema unreadable: ${String(error?.message ?? error)}`,
      });
    }
  }

  const verdict = { valid: errors.length === 0, definitions: results, errors };
  if (asJson) console.log(JSON.stringify(verdict, null, 2));
  else if (verdict.valid)
    for (const r of results)
      console.log(
        `VALID ${r.file} ${r.export} slug=${r.slug} operations=${r.operations} sections=${r.sections}`,
      );
  else for (const e of errors) console.error(`${e.code} ${e.path}: ${e.message}`);
  if (!verdict.valid) process.exitCode = 1;
  return verdict;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  await main(process.argv.slice(2));
}

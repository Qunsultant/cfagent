/**
 * Issue #8612 (SupraOps #8109 -> generation pipeline #8163;
 * CTO-mbshr single owner #8116, CDO-mha7 pipeline collaborator,
 * CBO-mlops builds this module, CISO-bhdm security proof).
 *
 * The ONE generated operation-contract test component. Owner
 * direction 2026-12-25: build it once, plug it into the
 * CDO-designed generation pipeline, every lane consumes and
 * optimizes/enhances this same component in place — no parallel
 * or private test generator, no hand pins where generation
 * covers, generated output is never hand-edited, manual tests
 * retire only on equivalence proof.
 *
 * Input is the one operation definition (#8578 contract):
 * operation + field-level zod schema + permission + service.
 * There is no second test schema and no hand list: cases are
 * derived from the same schema object the gateway validates
 * with, via its JSON Schema projection.
 *
 * Definition fields consumed today: method, path, description,
 * inputSchema, outputSchema, and where present operation,
 * apiName, mcpName, scope. Fields the #8578 definition does
 * not carry yet — persona/audience, tenant binding, HITL
 * proposer/approver, audit declaration, immutable operationId,
 * credential audience/TTL — are named by
 * `missingSecurityMetadata` and, in strict mode, fail closed:
 * a definition without security metadata generates a refusal,
 * never a silently weaker test (CISO proof fold-in).
 *
 * Patterns: GoF Strategy (each Generator is one interchangeable
 * generation strategy), Template Method (fixed
 * generate/check pipeline in GenerationRunner), Registry
 * (GeneratorRegistry, one catalogue of generators). SOLID: SRP
 * (this module generates cases/invariants only), OCP (new
 * families supply definitions; new generators register), DIP
 * (definitions and options injected; no capability imports).
 * GRASP: Information Expert (the definition owns its schema),
 * Low Coupling / High Cohesion, Protected Variations (schema
 * shape variation is absorbed here, once).
 */
import { z } from "zod";

/** One operation definition, as a capability registry declares it. */
export interface OperationDefinition {
  method: string;
  path: string;
  description?: string;
  /** Field-level zod contract, by reference — one schema, API + MCP. */
  inputSchema: z.ZodTypeAny;
  outputSchema: z.ZodTypeAny;
  operation?: string;
  apiName?: string;
  mcpName?: string;
  /** Permission scope declared today; persona/audience wait for #8578. */
  scope?: string;
  /** Declared in the #8578 contract; absent on today's registries. */
  persona?: string;
  audience?: string;
  tenantBound?: boolean;
  hitl?: { proposerRole: string; approverRole: string };
  audit?: boolean;
  operationId?: string;
}

export interface GeneratedContractCase {
  /** Stable key: `${method} ${path}`. */
  operationKey: string;
  kind: "valid" | "invalid";
  name: string;
  input: Record<string, unknown>;
}

export type PermissionPersona =
  "anonymous" | "wrong-scope" | "exact-scope" | "wrong-tenant" | "expired-credential";

export interface GeneratedPermissionCase {
  operationKey: string;
  persona: PermissionPersona;
  /** Default deny: only the exact-scope persona may proceed. */
  expected: "allow" | "deny";
}

export interface GenerationOptions {
  /** Deterministic seed; same seed + definition = same cases. */
  seed: number;
  validCasesPerOperation: number;
  /**
   * Fail closed when security metadata is missing. Families
   * whose definition predates #8578 run non-strict and get the
   * missing fields named as partials instead of silence.
   */
  strictSecurityMetadata: boolean;
}

export class GenerationError extends Error {}

/** Security-metadata fields the one definition must carry (#8578). */
const SECURITY_FIELDS = [
  "scope",
  "persona",
  "audience",
  "tenantBound",
  "hitl",
  "audit",
  "operationId",
] as const;

/** Name every missing security-metadata field, per operation. */
export function missingSecurityMetadata(definitions: readonly OperationDefinition[]): string[] {
  const missing: string[] = [];
  for (const def of definitions) {
    for (const field of SECURITY_FIELDS) {
      if (def[field] === undefined) {
        missing.push(`${def.method} ${def.path}: missing ${field}`);
      }
    }
    if (def.hitl && def.hitl.proposerRole === def.hitl.approverRole) {
      missing.push(`${def.method} ${def.path}: HITL proposer must differ from approver`);
    }
  }
  return missing;
}

/**
 * Definition invariants, derived — never a hand list:
 * unique method+path, REST/MCP alias parity (identical
 * remainder), declared scope, gateway path shape.
 * Declared = registered = gated = audited is proven by the
 * consuming suite against the live registry; here the
 * definition side of that equality is generated.
 */
export function generatedOperationInvariants(
  definitions: readonly OperationDefinition[],
): string[] {
  const violations: string[] = [];
  const seen = new Set<string>();
  for (const def of definitions) {
    const key = `${def.method} ${def.path}`;
    if (seen.has(key)) violations.push(`${key}: duplicate declaration`);
    seen.add(key);
    if (!def.path.startsWith("/api/v2/")) {
      violations.push(`${key}: path outside the one gateway surface`);
    }
    if (def.apiName && def.mcpName) {
      const apiRemainder = def.apiName.replace(/^api_[a-z]+_/, "");
      const mcpRemainder = def.mcpName.replace(/^mcp_[a-z]+_/, "");
      if (apiRemainder !== mcpRemainder) {
        violations.push(`${key}: REST/MCP alias drift ${def.apiName} vs ${def.mcpName}`);
      }
    }
    if (def.scope !== undefined && def.scope !== "read" && def.scope !== "write") {
      violations.push(`${key}: undeclared scope ${def.scope}`);
    }
  }
  return violations;
}

/** Catalogue parity: generated catalogue must equal the definition set. */
export function catalogueParityViolations(
  definitions: readonly OperationDefinition[],
  catalogue: readonly { method: string; path: string }[],
): string[] {
  const defined = new Set(definitions.map((d) => `${d.method} ${d.path}`));
  const catalogued = new Set(catalogue.map((c) => `${c.method} ${c.path}`));
  const violations: string[] = [];
  for (const key of defined) {
    if (!catalogued.has(key)) violations.push(`${key}: defined, not catalogued`);
  }
  for (const key of catalogued) {
    if (!defined.has(key)) violations.push(`${key}: catalogued, not defined`);
  }
  return violations;
}

/** Permission matrix, generated per operation. Default deny. */
export function generatePermissionCases(
  definitions: readonly OperationDefinition[],
): GeneratedPermissionCase[] {
  const personas: PermissionPersona[] = [
    "anonymous",
    "wrong-scope",
    "exact-scope",
    "wrong-tenant",
    "expired-credential",
  ];
  return definitions.flatMap((def) =>
    personas.map((persona) => ({
      operationKey: `${def.method} ${def.path}`,
      persona,
      expected: persona === "exact-scope" ? ("allow" as const) : ("deny" as const),
    })),
  );
}

/** Deterministic PRNG (mulberry32) — seeded property generation. */
function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type JsonSchema = Record<string, unknown>;

/**
 * Generate one value satisfying a JSON Schema projection of
 * the one zod schema. Unsupported constructs fail closed
 * named — extend this component, never fork a private one.
 */
function generateValue(schema: JsonSchema, rand: () => number, at: string): unknown {
  if (Array.isArray(schema.enum)) {
    return schema.enum[Math.floor(rand() * schema.enum.length)];
  }
  if ("const" in schema) return schema.const;
  if ("default" in schema && rand() < 0.5) return schema.default;
  if (Array.isArray(schema.type)) {
    const types = schema.type as string[];
    const picked = types[Math.floor(rand() * types.length)];
    return generateValue({ ...schema, type: picked }, rand, at);
  }
  const variants = (schema.anyOf ?? schema.oneOf) as JsonSchema[] | undefined;
  if (variants?.length) {
    return generateValue(variants[Math.floor(rand() * variants.length)], rand, at);
  }
  switch (schema.type) {
    case "object": {
      const properties = (schema.properties ?? {}) as Record<string, JsonSchema>;
      const required = new Set((schema.required ?? []) as string[]);
      const out: Record<string, unknown> = {};
      for (const [name, prop] of Object.entries(properties)) {
        if (required.has(name) || rand() < 0.5) {
          out[name] = generateValue(prop, rand, `${at}.${name}`);
        }
      }
      return out;
    }
    case "array": {
      const min = typeof schema.minItems === "number" ? schema.minItems : 0;
      const length = min + Math.floor(rand() * 2);
      return Array.from({ length }, (_, i) =>
        generateValue(schema.items as JsonSchema, rand, `${at}[${i}]`),
      );
    }
    case "string": {
      const min = typeof schema.minLength === "number" ? schema.minLength : 0;
      const base = "generated";
      return base.length >= min ? base : base.padEnd(min, "x");
    }
    case "integer":
    case "number": {
      // exclusiveMinimum/exclusiveMaximum (zod positive()/negative())
      // bound the generated value strictly inside the schema range.
      const step = schema.type === "integer" ? 1 : Number.EPSILON;
      const min =
        typeof schema.minimum === "number"
          ? schema.minimum
          : typeof schema.exclusiveMinimum === "number"
            ? schema.exclusiveMinimum + step
            : 0;
      const max =
        typeof schema.maximum === "number"
          ? schema.maximum
          : typeof schema.exclusiveMaximum === "number"
            ? schema.exclusiveMaximum - step
            : min + 100;
      const value = min + rand() * Math.min(max - min, 100);
      return schema.type === "integer" ? Math.floor(value) : value;
    }
    case "boolean":
      return rand() < 0.5;
    case "null":
      return null;
    default:
      if (schema.type === undefined && !schema.properties) return "generated";
      throw new GenerationError(
        `unsupported schema construct at ${at}: ${JSON.stringify(schema.type)} — extend the one generation component (#8612), do not fork it`,
      );
  }
}

/** Invalid mutations derived from the same schema projection. */
function invalidCases(
  def: OperationDefinition,
  schema: JsonSchema,
  valid: Record<string, unknown>,
): GeneratedContractCase[] {
  const key = `${def.method} ${def.path}`;
  const cases: GeneratedContractCase[] = [];
  const required = (schema.required ?? []) as string[];
  const requiredProps = (schema.properties ?? {}) as Record<string, JsonSchema>;
  for (const field of required) {
    if (requiredProps[field] && "default" in requiredProps[field]) continue;
    const input = { ...valid };
    delete input[field];
    cases.push({
      operationKey: key,
      kind: "invalid",
      name: `missing required ${field}`,
      input,
    });
  }
  if (
    schema.additionalProperties === false &&
    !def.inputSchema.safeParse({ ...valid, __undeclared: true }).success
  ) {
    cases.push({
      operationKey: key,
      kind: "invalid",
      name: "undeclared property refused (strict definition)",
      input: { ...valid, __undeclared: true },
    });
  }
  const properties = (schema.properties ?? {}) as Record<string, JsonSchema>;
  for (const [field, prop] of Object.entries(properties)) {
    if (Array.isArray(prop.enum)) {
      cases.push({
        operationKey: key,
        kind: "invalid",
        name: `${field} outside declared enum`,
        input: { ...valid, [field]: "__outside_enum__" },
      });
    }
  }
  return cases;
}

/**
 * Generate the contract cases for a definition registry.
 * Deterministic for a given seed; strict mode fails closed on
 * missing security metadata before generating anything.
 */
export function generateOperationContractCases(
  definitions: readonly OperationDefinition[],
  options: GenerationOptions,
): GeneratedContractCase[] {
  if (options.strictSecurityMetadata) {
    const missing = missingSecurityMetadata(definitions);
    if (missing.length > 0) {
      throw new GenerationError(`fail closed — missing security metadata:\n${missing.join("\n")}`);
    }
  }
  const cases: GeneratedContractCase[] = [];
  definitions.forEach((def, index) => {
    const schema = z.toJSONSchema(def.inputSchema) as JsonSchema;
    const rand = rng(options.seed + index);
    let firstValid: Record<string, unknown> | undefined;
    for (let i = 0; i < options.validCasesPerOperation; i++) {
      const input = generateValue(schema, rand, def.path) as Record<string, unknown>;
      firstValid ??= input;
      cases.push({
        operationKey: `${def.method} ${def.path}`,
        kind: "valid",
        name: `generated valid case ${i}`,
        input,
      });
    }
    if (firstValid) cases.push(...invalidCases(def, schema, firstValid));
  });
  return cases;
}

/**
 * Zod form of the capability definition contract and its generated
 * canonical JSON Schema (issue #9162; solution sections 16.8/16.9,
 * standard section 2.9). Authored form is the typed TypeScript
 * object; the canonical interchange form is the JSON Schema
 * generated from this Zod schema with Zod v4 native conversion
 * (no new dependency, FOSS stack already in the repo). The
 * committed capability-definition.schema.generated.json beside this file is
 * that generated artifact: the definition-validator CI step and
 * the generated contract test both fail on drift, so the typed
 * contract and the canonical schema can never diverge silently.
 */
import { z } from "zod";
import { CAPABILITY_SECTION_KEYS } from "./capabilityDefinition";

const noneDeclaration = z.strictObject({
  none: z.literal(true),
  reason: z.string().min(1),
});
const declaredOrNone = <T extends z.ZodTypeAny>(inner: T) => z.union([inner, noneDeclaration]);
const nonEmpty = z.string().min(1);
const sectionDeclaration = z.strictObject({
  summary: nonEmpty,
  refs: z.array(nonEmpty),
});

export const capabilityDefinitionSchema = z.strictObject({
  definitionKind: z.literal("suprakit-capability"),
  identity: z.strictObject({
    slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    name: nonEmpty,
    hub: nonEmpty,
    capability: nonEmpty,
    supraOneId: declaredOrNone(nonEmpty),
    issue: z.number().int().positive(),
    definitionVersion: nonEmpty,
    capabilityVersion: nonEmpty,
    executionKind: z.enum(["deterministic", "agentic", "hybrid"]),
  }),
  ownership: z.strictObject({
    product: declaredOrNone(
      z.strictObject({
        id: nonEmpty,
        name: nonEmpty,
        ownerLane: nonEmpty,
        lifecycle: z.enum(["proposed", "active", "retiring", "retired"]),
      }),
    ),
    feature: declaredOrNone(z.strictObject({ id: nonEmpty, name: nonEmpty, ownerLane: nonEmpty })),
    capability: z.strictObject({
      id: nonEmpty,
      ownerLane: nonEmpty,
      collaboratorLanes: z.array(nonEmpty),
      hub: nonEmpty,
    }),
    reviewDomain: nonEmpty,
    generationOwnerLane: nonEmpty,
    dataOwnerLane: declaredOrNone(nonEmpty),
    securityOwnerLane: declaredOrNone(nonEmpty),
    operationsOwnerLane: nonEmpty,
    issue: declaredOrNone(z.number().int().positive()),
    supraOneId: declaredOrNone(nonEmpty),
  }),
  operations: declaredOrNone(
    z.array(
      z.strictObject({
        operationId: nonEmpty,
        capability: nonEmpty,
        slug: nonEmpty,
        operation: nonEmpty,
        method: z.enum(["get", "post", "put", "patch", "delete"]),
        path: nonEmpty,
        description: nonEmpty,
        permission: z.union([
          z.looseObject({
            scope: nonEmpty,
            mode: z.literal("session"),
            hitl: z.enum(["none", "confirm", "approval"]),
          }),
          z.looseObject({
            public: z.literal(true),
            reason: nonEmpty,
            hitl: z.enum(["none", "confirm", "approval"]),
          }),
        ]),
        service: z.strictObject({ name: nonEmpty }),
        schema: z.strictObject({
          input: z.strictObject({
            params: nonEmpty.optional(),
            query: nonEmpty.optional(),
            body: nonEmpty.optional(),
            tool: nonEmpty.optional(),
          }),
          output: nonEmpty.optional(),
        }),
        execution: z.enum(["sync", "supraflo"]),
        executionKind: z.enum(["deterministic", "agentic", "hybrid"]),
        audit: z.strictObject({ event: nonEmpty }),
        source: nonEmpty,
        payment: z.enum(["free", "credits-or-subscription"]),
      }),
    ),
  ),
  businessRules: declaredOrNone(
    z.array(
      z.strictObject({
        id: nonEmpty,
        kind: z.enum(["declarative-predicate", "parameter-set", "invariant", "custom-service"]),
        summary: nonEmpty,
        ownerLane: nonEmpty,
        configKeys: z.array(nonEmpty),
      }),
    ),
  ),
  workflows: declaredOrNone(sectionDeclaration),
  data: declaredOrNone(sectionDeclaration),
  surfaces: declaredOrNone(sectionDeclaration),
  configuration: declaredOrNone(sectionDeclaration),
  schedules: declaredOrNone(sectionDeclaration),
  events: declaredOrNone(sectionDeclaration),
  security: sectionDeclaration,
  tests: sectionDeclaration,
  documentation: sectionDeclaration,
  operationsRunbook: sectionDeclaration,
  classification: z.array(
    z.strictObject({
      aspectId: nonEmpty,
      classification: z.enum(["generated", "manual-custom", "hybrid", "none"]),
      noneReason: nonEmpty.optional(),
      generatedPart: declaredOrNone(nonEmpty),
      manualPart: declaredOrNone(nonEmpty),
      enhancementSeam: z
        .strictObject({
          name: nonEmpty,
          contract: nonEmpty,
          widens: z.array(nonEmpty).optional(),
        })
        .optional(),
      generatorId: nonEmpty.optional(),
      generatorVersion: nonEmpty.optional(),
      driftProof: nonEmpty.optional(),
      manualHome: nonEmpty.optional(),
      manualOwnerLane: nonEmpty.optional(),
      rationale: nonEmpty,
      proofStatus: z.enum(["proven", "residue", "unproven"]),
      migrationTarget: nonEmpty,
      residueOwnerLane: nonEmpty.optional(),
      residueSuccessor: nonEmpty.optional(),
    }),
  ),
});

/** Section keys the Zod schema must cover exactly (drift guard). */
export const DEFINITION_SCHEMA_SECTION_KEYS = CAPABILITY_SECTION_KEYS;

/**
 * Canonical JSON Schema generated from the Zod definition schema.
 * Deterministic: same contract, same bytes (sorted by construction
 * order of the Zod schema, never hand-edited).
 */
export function capabilityDefinitionJsonSchema(): Record<string, unknown> {
  return {
    _generated:
      "@generated by src/supra/suprakit/definition/definitionSchema.ts (Zod native z.toJSONSchema) DO NOT EDIT (#9162)",
    $id: "suprakit/capability-definition.schema.generated.json",
    title: "SupraKit capability definition",
    ...(z.toJSONSchema(capabilityDefinitionSchema) as Record<string, unknown>),
  };
}

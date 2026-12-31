/**
 * SupraKit validator (issue #9162; solution sections 16.4/16.12,
 * standard sections 2.6 rule 3, 2.8.5, 2.8.6). Coded, fail-closed
 * verdicts: missing/invalid ownership, classification, permission,
 * section or proof denies with an exact code; no permissive
 * default, no silent fallback, no grandfathered pass presented as
 * proof. Vocabulary (lanes, review domains, hubs) is externalized
 * in config/definition-validator.json and passed in; this module
 * hardcodes no lane or domain list.
 *
 * Wired into CI through the existing definition-validator path:
 * scripts/ci/validate-definitions.mjs dispatches suprakit-capability
 * definitions here, and the SupraOps QA workflow step
 * "definition validator" runs that script on every PR.
 */
import {
  CAPABILITY_SECTION_KEYS,
  REQUIRED_CLASSIFICATION_ASPECTS,
  isNoneDeclaration,
  type CapabilityDefinition,
  type ClassificationEntry,
} from "../definition/capabilityDefinition";

export interface ValidatorVocabulary {
  readonly lanes: readonly string[];
  readonly reviewDomains: readonly string[];
  readonly hubs: readonly string[];
}

export interface DefinitionDiagnostic {
  readonly code: string;
  readonly path: string;
  readonly message: string;
}

export interface ValidateOptions {
  /** Previous definition version, for downgrade detection. */
  readonly previous?: unknown;
  /** Declared census roll-up to check against entries. */
  readonly censusRollup?: Readonly<Record<string, number>>;
  /** Aspect ids whose generated output was hand-edited (scan). */
  readonly generatedOutputEdits?: readonly string[];
}

export interface ClassificationCensus {
  readonly generated: number;
  readonly manualCustom: number;
  readonly hybrid: number;
  readonly none: number;
  readonly unclassified: number;
  readonly provenGenerated: number;
  readonly residue: number;
}

/** Generated census from classification entries only (2.8.5). */
export function classificationCensus(
  definition: Pick<CapabilityDefinition, "classification">,
): ClassificationCensus {
  const entries = Array.isArray(definition.classification) ? definition.classification : [];
  const seen = new Set(entries.map((entry) => entry.aspectId));
  return {
    generated: entries.filter((e) => e.classification === "generated").length,
    manualCustom: entries.filter((e) => e.classification === "manual-custom").length,
    hybrid: entries.filter((e) => e.classification === "hybrid").length,
    none: entries.filter((e) => e.classification === "none").length,
    unclassified: REQUIRED_CLASSIFICATION_ASPECTS.filter((a) => !seen.has(a.aspectId)).length,
    provenGenerated: entries.filter(
      (e) => e.classification === "generated" && e.proofStatus === "proven",
    ).length,
    residue: entries.filter((e) => e.proofStatus === "residue").length,
  };
}

const isObject = (v: unknown): v is Record<string, any> =>
  v !== null && typeof v === "object" && !Array.isArray(v);
const isNonEmptyString = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const CLASS_RANK: Record<string, number> = {
  generated: 3,
  hybrid: 2,
  "manual-custom": 1,
  none: 0,
};

/**
 * Validate one capability definition. Returns exact coded
 * diagnostics sorted by code+path; empty means valid. Unknown
 * shapes fail closed: a non-object, a missing section or an
 * unclassified aspect is a diagnostic, never a pass.
 */
export function validateCapabilityDefinition(
  definition: unknown,
  vocab: ValidatorVocabulary,
  options: ValidateOptions = {},
): DefinitionDiagnostic[] {
  const errors: DefinitionDiagnostic[] = [];
  const fail = (code: string, path: string, message: string) =>
    errors.push({ code, path, message });
  if (!isObject(definition)) {
    fail("CAP_NOT_OBJECT", "$", "capability definition must be an authored object");
    return errors;
  }
  if (definition.definitionKind !== "suprakit-capability")
    fail(
      "CAP_KIND_INVALID",
      "definitionKind",
      'definitionKind must be "suprakit-capability" (one authoring entry, standard 2.9)',
    );

  // Sections: declared or explicit none; silence is an error (2.1).
  for (const section of CAPABILITY_SECTION_KEYS) {
    if (!(section in definition) || definition[section] === undefined)
      fail("CAP_SECTION_MISSING", section, `section ${section} must be declared or explicit none`);
    else if (
      isNoneDeclaration(definition[section]) &&
      !isNonEmptyString(definition[section].reason)
    )
      fail("CAP_SECTION_NONE_NO_REASON", section, `section ${section} none requires a reason`);
  }

  // Identity.
  const identity = definition.identity;
  if (isObject(identity)) {
    if (!isNonEmptyString(identity.slug) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(identity.slug))
      fail("CAP_IDENTITY_SLUG_INVALID", "identity.slug", "slug must be kebab-case");
    for (const field of ["name", "hub", "capability", "definitionVersion", "capabilityVersion"])
      if (!isNonEmptyString(identity[field]))
        fail("CAP_IDENTITY_FIELD_MISSING", `identity.${field}`, `${field} is required`);
    if (isNonEmptyString(identity.hub) && !vocab.hubs.includes(identity.hub))
      fail("CAP_IDENTITY_HUB_UNKNOWN", "identity.hub", `unknown hub ${identity.hub}`);
    if (!["deterministic", "agentic", "hybrid"].includes(identity.executionKind))
      fail(
        "CAP_EXECUTION_KIND_MISSING",
        "identity.executionKind",
        "executionKind must be deterministic/agentic/hybrid, declared never silent (2.5)",
      );
    if (!Number.isInteger(identity.issue) || identity.issue <= 0)
      fail("CAP_IDENTITY_ISSUE_INVALID", "identity.issue", "issue must be a positive integer");
  }

  // Ownership (2.6): every field declared or none-with-reason,
  // lanes known, reviewDomain resolves in the registry vocabulary.
  const ownership = definition.ownership;
  if (isObject(ownership)) {
    const lane = (value: unknown, path: string) => {
      if (!isNonEmptyString(value)) fail("OWN_FIELD_MISSING", path, `${path} is required`);
      else if (!vocab.lanes.includes(value))
        fail("OWN_LANE_UNKNOWN", path, `unknown lane ${value}`);
    };
    const declaredOrNoneLane = (value: unknown, path: string) => {
      if (value === undefined)
        fail("OWN_FIELD_MISSING", path, `${path} must be declared or explicit none`);
      else if (isNoneDeclaration(value)) {
        if (!isNonEmptyString(value.reason))
          fail("OWN_NONE_NO_REASON", path, `${path} none requires a reason`);
      } else lane(value, path);
    };
    for (const field of ["product", "feature"] as const) {
      const value = ownership[field];
      if (value === undefined)
        fail(
          "OWN_FIELD_MISSING",
          `ownership.${field}`,
          `ownership.${field} must be declared or explicit none`,
        );
      else if (isNoneDeclaration(value)) {
        if (!isNonEmptyString(value.reason))
          fail(
            "OWN_NONE_NO_REASON",
            `ownership.${field}`,
            `ownership.${field} none requires a reason`,
          );
      } else if (isObject(value)) {
        if (!isNonEmptyString(value.id) || !isNonEmptyString(value.name))
          fail(
            "OWN_FIELD_MISSING",
            `ownership.${field}`,
            `ownership.${field} requires id and name`,
          );
        lane(value.ownerLane, `ownership.${field}.ownerLane`);
      } else
        fail(
          "OWN_FIELD_MISSING",
          `ownership.${field}`,
          `ownership.${field} must be an object or explicit none`,
        );
    }
    if (!isObject(ownership.capability))
      fail("OWN_FIELD_MISSING", "ownership.capability", "capability ownership is required");
    else {
      if (!isNonEmptyString(ownership.capability.id))
        fail("OWN_FIELD_MISSING", "ownership.capability.id", "capability id is required");
      else if (isObject(identity) && ownership.capability.id !== identity.capability)
        fail(
          "OWN_CAPABILITY_MISMATCH",
          "ownership.capability.id",
          "ownership capability must match identity capability",
        );
      lane(ownership.capability.ownerLane, "ownership.capability.ownerLane");
      for (const collaborator of ownership.capability.collaboratorLanes ?? [])
        lane(collaborator, "ownership.capability.collaboratorLanes");
    }
    if (!isNonEmptyString(ownership.reviewDomain))
      fail("OWN_FIELD_MISSING", "ownership.reviewDomain", "reviewDomain is required");
    else if (!vocab.reviewDomains.includes(ownership.reviewDomain))
      fail(
        "OWN_REVIEW_DOMAIN_UNRESOLVED",
        "ownership.reviewDomain",
        `reviewDomain ${ownership.reviewDomain} does not resolve in the review-owner registry`,
      );
    lane(ownership.generationOwnerLane, "ownership.generationOwnerLane");
    lane(ownership.operationsOwnerLane, "ownership.operationsOwnerLane");
    declaredOrNoneLane(ownership.dataOwnerLane, "ownership.dataOwnerLane");
    declaredOrNoneLane(ownership.securityOwnerLane, "ownership.securityOwnerLane");
    for (const field of ["issue", "supraOneId"] as const) {
      const value = ownership[field];
      if (value === undefined)
        fail(
          "OWN_FIELD_MISSING",
          `ownership.${field}`,
          `ownership.${field} must be declared or explicit none`,
        );
      else if (isNoneDeclaration(value) && !isNonEmptyString(value.reason))
        fail(
          "OWN_NONE_NO_REASON",
          `ownership.${field}`,
          `ownership.${field} none requires a reason`,
        );
    }
  }

  // Operations subsection: canonical identity, permission with no
  // default, named service, named schemas (defineOperation rules).
  const operations = definition.operations;
  if (Array.isArray(operations)) {
    if (operations.length === 0)
      fail(
        "OP_OPERATIONS_EMPTY",
        "operations",
        "declared operations must not be empty; declare none with reason instead",
      );
    const seen = new Set<string>();
    operations.forEach((operation, index) => {
      const at = `operations[${index}]`;
      if (!isObject(operation)) {
        fail("OP_NOT_OBJECT", at, "operation reference must be an object");
        return;
      }
      const canonical = `api_${operation.slug}_${operation.operation}`;
      if (operation.operationId !== canonical)
        fail(
          "OP_ID_NONCANONICAL",
          `${at}.operationId`,
          `operationId must be generated ${canonical}`,
        );
      else if (seen.has(operation.operationId))
        fail("OP_DUPLICATE", `${at}.operationId`, `duplicate operation ${operation.operationId}`);
      else seen.add(operation.operationId);
      if (!["get", "post", "put", "patch", "delete"].includes(operation.method))
        fail("OP_METHOD_INVALID", `${at}.method`, "method must be get/post/put/patch/delete");
      if (!isNonEmptyString(operation.path) || !operation.path.startsWith("/api/v2/"))
        fail("OP_PATH_INVALID", `${at}.path`, "path must be under /api/v2/");
      if (!isObject(operation.permission))
        fail(
          "OP_PERMISSION_MISSING",
          `${at}.permission`,
          "permission is required with no default (fail-closed)",
        );
      else if ("public" in operation.permission) {
        if (!isNonEmptyString(operation.permission.reason))
          fail(
            "OP_PERMISSION_MISSING",
            `${at}.permission.reason`,
            "public operation requires a reviewable reason",
          );
      } else if (!isNonEmptyString(operation.permission.scope))
        fail("OP_PERMISSION_MISSING", `${at}.permission.scope`, "permission.scope is required");
      if (!isNonEmptyString(operation.service?.name))
        fail(
          "OP_SERVICE_UNNAMED",
          `${at}.service.name`,
          "named service is required, never anonymous",
        );
      const input = operation.schema?.input;
      const inputNamed =
        isObject(input) &&
        ["params", "query", "body", "tool"].some((part) => isNonEmptyString(input[part]));
      if (!inputNamed && !isNonEmptyString(operation.schema?.output))
        fail(
          "OP_SCHEMA_UNNAMED",
          `${at}.schema`,
          "operation must name its input and/or output schema",
        );
      if (!["sync", "supraflo"].includes(operation.execution))
        fail("OP_EXECUTION_INVALID", `${at}.execution`, "execution must be sync/supraflo");
      if (!["deterministic", "agentic", "hybrid"].includes(operation.executionKind))
        fail(
          "OP_EXECUTION_KIND_MISSING",
          `${at}.executionKind`,
          "executionKind must be declared (2.5)",
        );
      if (!["free", "credits-or-subscription"].includes(operation.payment))
        fail("OP_PAYMENT_MISSING", `${at}.payment`, "payment or explicit free is required");
      if (!isNonEmptyString(operation.audit?.event))
        fail("OP_AUDIT_MISSING", `${at}.audit.event`, "audit event is required");
      if (!isNonEmptyString(operation.source))
        fail("OP_SOURCE_MISSING", `${at}.source`, "source traceability is required");
    });
  }

  // Classification (2.8): every required aspect classified once,
  // class rules enforced with CLASS_* codes (2.8.6).
  const classification: ClassificationEntry[] = Array.isArray(definition.classification)
    ? definition.classification
    : [];
  const byAspect = new Map<string, ClassificationEntry>();
  for (const entry of classification) {
    if (!isObject(entry) || !isNonEmptyString(entry.aspectId)) {
      fail("CLASS_UNCLASSIFIED", "classification", "classification entry requires an aspectId");
      continue;
    }
    if (byAspect.has(entry.aspectId))
      fail(
        "CLASS_UNCLASSIFIED",
        `classification.${entry.aspectId}`,
        "aspect classified more than once",
      );
    byAspect.set(entry.aspectId, entry);
  }
  for (const aspect of REQUIRED_CLASSIFICATION_ASPECTS)
    if (!byAspect.has(aspect.aspectId))
      fail(
        "CLASS_UNCLASSIFIED",
        `classification.${aspect.aspectId}`,
        `aspect ${aspect.aspectId} is unclassified; silence fails validation`,
      );
  for (const entry of classification) {
    if (!isObject(entry) || !isNonEmptyString(entry.aspectId)) continue;
    const at = `classification.${entry.aspectId}`;
    if (entry.classification === "none") {
      if (!isNonEmptyString(entry.noneReason))
        fail(
          "CLASS_UNCLASSIFIED",
          at,
          "none classification requires a reason (applicability, 2.8.1)",
        );
      continue;
    }
    if (!isNonEmptyString(entry.rationale))
      fail(
        entry.classification === "manual-custom"
          ? "CLASS_MANUAL_NO_RATIONALE"
          : "CLASS_UNCLASSIFIED",
        `${at}.rationale`,
        "classification rationale against 2.8.3 criteria is required",
      );
    if (!isNonEmptyString(entry.migrationTarget))
      fail(
        "CLASS_UNCLASSIFIED",
        `${at}.migrationTarget`,
        "migration target or terminal reason is required",
      );
    if (entry.classification === "generated" || entry.classification === "hybrid") {
      if (!isNonEmptyString(entry.generatorId) || !isNonEmptyString(entry.generatorVersion))
        fail(
          "CLASS_GENERATED_NO_GENERATOR",
          at,
          "generated/hybrid aspect requires generatorId and generatorVersion",
        );
      if (entry.proofStatus === "proven" && !isNonEmptyString(entry.driftProof))
        fail(
          "CLASS_GENERATED_DRIFT_UNPROVEN",
          at,
          "claimed proven without planted-drift evidence; residue is named, never claimed",
        );
      if (entry.proofStatus === "residue" && !isNonEmptyString(entry.residueSuccessor))
        fail("CLASS_GENERATED_DRIFT_UNPROVEN", at, "residue requires a named successor slice");
    }
    if (entry.classification === "manual-custom" || entry.classification === "hybrid") {
      if (!isNonEmptyString(entry.manualHome) || !isNonEmptyString(entry.manualOwnerLane))
        fail("CLASS_MANUAL_NO_OWNER_HOME", at, "manual part requires manualHome and owner lane");
      else if (!vocab.lanes.includes(entry.manualOwnerLane))
        fail("OWN_LANE_UNKNOWN", `${at}.manualOwnerLane`, `unknown lane ${entry.manualOwnerLane}`);
    }
    if (entry.classification === "hybrid") {
      if (
        !isNonEmptyString(entry.enhancementSeam?.name) ||
        !isNonEmptyString(entry.enhancementSeam?.contract)
      )
        fail(
          "CLASS_HYBRID_NO_SEAM",
          at,
          "hybrid requires a named enhancement seam and its contract",
        );
      else if (
        Array.isArray(entry.enhancementSeam.widens) &&
        entry.enhancementSeam.widens.length > 0
      )
        fail(
          "CLASS_HYBRID_WIDENS_DEFINITION",
          at,
          `seam widens ${entry.enhancementSeam.widens.join(", ")} beyond the definition`,
        );
    }
  }
  for (const aspectId of options.generatedOutputEdits ?? [])
    fail(
      "CLASS_HYBRID_MANUAL_EDITS_GENERATED",
      `classification.${aspectId}`,
      "manual enhancement found inside generated output; enhancement lives only in its declared home",
    );
  if (isObject(options.previous) && Array.isArray(options.previous.classification)) {
    const previousByAspect = new Map(
      options.previous.classification.map((e: any) => [e.aspectId, e]),
    );
    for (const entry of classification) {
      const before = previousByAspect.get(entry.aspectId);
      if (
        before &&
        (CLASS_RANK[entry.classification] ?? 0) < (CLASS_RANK[before.classification] ?? 0) &&
        !/downgrade approved:/i.test(entry.migrationTarget ?? "")
      )
        fail(
          "CLASS_DOWNGRADE_UNAPPROVED",
          `classification.${entry.aspectId}`,
          `class moved ${before.classification} -> ${entry.classification} without recorded "downgrade approved: <reason/owner>" in migrationTarget`,
        );
    }
  }
  if (options.censusRollup) {
    const census = classificationCensus(definition as CapabilityDefinition);
    for (const [key, value] of Object.entries(options.censusRollup))
      if ((census as unknown as Record<string, number>)[key] !== value)
        fail(
          "CLASS_CENSUS_STALE",
          "classification",
          `census roll-up ${key}=${value} disagrees with entries (${(census as unknown as Record<string, number>)[key]})`,
        );
  }

  return errors.sort((a, b) => `${a.code} ${a.path}`.localeCompare(`${b.code} ${b.path}`));
}

/** Coded refusal for an invalid definition (fail at load/CI). */
export class CapabilityDefinitionError extends Error {
  readonly diagnostics: readonly DefinitionDiagnostic[];
  constructor(diagnostics: readonly DefinitionDiagnostic[]) {
    super(
      `capability definition invalid: ${diagnostics.map((d) => `${d.code} ${d.path}`).join("; ")}`,
    );
    this.name = "CapabilityDefinitionError";
    this.diagnostics = diagnostics;
  }
}

export function assertValidCapabilityDefinition(
  definition: unknown,
  vocab: ValidatorVocabulary,
  options: ValidateOptions = {},
): asserts definition is CapabilityDefinition {
  const diagnostics = validateCapabilityDefinition(definition, vocab, options);
  if (diagnostics.length > 0) throw new CapabilityDefinitionError(diagnostics);
}

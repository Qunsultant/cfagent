/**
 * SupraKit definition contract (issue #9162; solution section 16,
 * capability-definition standard sections 2.1/2.5/2.6/2.7/2.8/2.9).
 *
 * One authoring entry: `defineCapability` (creator/). A capability
 * definition is a plain typed object with every section declared
 * or explicit none-with-reason; silence is a validator error, never
 * "not applicable". The operations subsection reuses the
 * defineOperation contract types (SupraVia gateway, extracted to
 * SupraKit in the generator slice, solution section 16.3) without
 * changing any existing callsite: an operation reference carries
 * the same identity/method/path/permission/service/schema-name
 * fields the live defineOperation definition declares, and a drift
 * pin proves reference == door definition field-for-field until
 * the operations subsection subsumes defineOperation authoring.
 *
 * This module is types + the required-aspect catalogue only. It
 * imports no framework, ORM, runtime or vendor type (standard
 * section 2.3); the one schema technology is Zod (section 2.9),
 * used in definitionSchema.ts to generate the canonical JSON
 * Schema. Vocabulary that changes by configuration (lanes, review
 * domains, hubs) is externalized in
 * config/definition-validator.json, never hardcoded here.
 */
import type {
  OperationExecution,
  OperationHitl,
  OperationMethod,
  OperationPermission,
} from "@supra/via/gateway";

export type { OperationExecution, OperationHitl, OperationMethod, OperationPermission };

/** Explicit not-applicable: applicability, not a class (2.8.1). */
export interface NoneDeclaration {
  readonly none: true;
  readonly reason: string;
}

/** Every section/field is declared or explicit none (2.1, 2.6). */
export type DeclaredOrNone<T> = T | NoneDeclaration;

export const isNoneDeclaration = (value: unknown): value is NoneDeclaration =>
  typeof value === "object" && value !== null && (value as { none?: unknown }).none === true;

/** Section keys every definition must declare (standard 2.1). */
export const CAPABILITY_SECTION_KEYS = [
  "identity",
  "ownership",
  "operations",
  "businessRules",
  "workflows",
  "data",
  "surfaces",
  "configuration",
  "schedules",
  "events",
  "security",
  "tests",
  "documentation",
  "operationsRunbook",
  "classification",
] as const;
export type CapabilitySectionKey = (typeof CAPABILITY_SECTION_KEYS)[number];

/** Deterministic / agentic / hybrid, declared never silent (2.5). */
export type ExecutionKind = "deterministic" | "agentic" | "hybrid";

export interface CapabilityIdentity {
  /** Kebab-case definition slug, e.g. "stock-screener-v2". */
  readonly slug: string;
  readonly name: string;
  /** Hub classification metadata, never coupling (2.3). */
  readonly hub: string;
  /** Owning capability home slug, e.g. "suprares". */
  readonly capability: string;
  readonly supraOneId: DeclaredOrNone<string>;
  readonly issue: number;
  /** Version of this definition contract shape (SemVer). */
  readonly definitionVersion: string;
  /** Version of the capability definition instance (SemVer). */
  readonly capabilityVersion: string;
  readonly executionKind: ExecutionKind;
}

/**
 * Ownership metadata (standard 2.6): product/feature/capability
 * owners are distinct types, each declared or explicit none with
 * reason; one lane may hold several, each holding declared.
 */
export interface CapabilityOwnership {
  readonly product: DeclaredOrNone<{
    readonly id: string;
    readonly name: string;
    readonly ownerLane: string;
    readonly lifecycle: "proposed" | "active" | "retiring" | "retired";
  }>;
  readonly feature: DeclaredOrNone<{
    readonly id: string;
    readonly name: string;
    readonly ownerLane: string;
  }>;
  readonly capability: {
    readonly id: string;
    readonly ownerLane: string;
    readonly collaboratorLanes: readonly string[];
    readonly hub: string;
  };
  /** Must resolve in the review-owner registry (2.6 rule 3). */
  readonly reviewDomain: string;
  readonly generationOwnerLane: string;
  readonly dataOwnerLane: DeclaredOrNone<string>;
  readonly securityOwnerLane: DeclaredOrNone<string>;
  readonly operationsOwnerLane: string;
  readonly issue: DeclaredOrNone<number>;
  readonly supraOneId: DeclaredOrNone<string>;
}

/**
 * One operation in the operations subsection. Field names and
 * types are the defineOperation contract's (identity generated
 * api_<slug>_<operation>, permission with no default, named
 * service, one schema writing per direction named here by its
 * schema export until the subsection subsumes authoring).
 */
export interface CapabilityOperationReference {
  readonly operationId: string;
  readonly capability: string;
  readonly slug: string;
  readonly operation: string;
  readonly method: OperationMethod;
  readonly path: string;
  readonly description: string;
  readonly permission: OperationPermission;
  readonly service: { readonly name: string };
  readonly schema: {
    readonly input: {
      readonly params?: string;
      readonly query?: string;
      readonly body?: string;
      readonly tool?: string;
    };
    readonly output?: string;
  };
  readonly execution: OperationExecution;
  readonly executionKind: ExecutionKind;
  readonly audit: { readonly event: string };
  readonly source: string;
  readonly payment: "free" | "credits-or-subscription";
}

export interface BusinessRuleDeclaration {
  readonly id: string;
  readonly kind: "declarative-predicate" | "parameter-set" | "invariant" | "custom-service";
  readonly summary: string;
  readonly ownerLane: string;
  readonly configKeys: readonly string[];
}

/** Declared section content: summary + named references (2.7). */
export interface SectionDeclaration {
  readonly summary: string;
  readonly refs: readonly string[];
}

export type AspectClassification = "generated" | "manual-custom" | "hybrid" | "none";
export type ProofStatus = "proven" | "residue" | "unproven";

/**
 * Classification per aspect/sub-aspect (standard 2.8.2). Target
 * class and proven state are separate fields, never blended:
 * `generated` with proofStatus `residue` is a plan, not a claim.
 */
export interface ClassificationEntry {
  readonly aspectId: string;
  readonly classification: AspectClassification;
  readonly noneReason?: string;
  readonly generatedPart: DeclaredOrNone<string>;
  readonly manualPart: DeclaredOrNone<string>;
  readonly enhancementSeam?: {
    readonly name: string;
    readonly contract: string;
    /** Seam must never widen the definition (2.8.3 rule 4). */
    readonly widens?: readonly string[];
  };
  readonly generatorId?: string;
  readonly generatorVersion?: string;
  /** Planted-drift evidence reference; required when proven. */
  readonly driftProof?: string;
  readonly manualHome?: string;
  readonly manualOwnerLane?: string;
  readonly rationale: string;
  readonly proofStatus: ProofStatus;
  /** Next class + successor slice, or `terminal: <reason>` (2.8.7). */
  readonly migrationTarget: string;
  readonly residueOwnerLane?: string;
  readonly residueSuccessor?: string;
}

export interface RequiredClassificationAspect {
  readonly aspectId: string;
  readonly domain: string;
  readonly defaultClassification: Exclude<AspectClassification, "none">;
  readonly generatedPart: string;
  readonly manualPart: string;
}

/**
 * Required aspects: standard 2.8.4 delineation defaults, one row
 * per sub-aspect. Every definition classifies every row (declared,
 * explicit none, or incomplete). This catalogue is the contract;
 * instances inherit defaults unless rationale records otherwise.
 */
export const REQUIRED_CLASSIFICATION_ASPECTS: readonly RequiredClassificationAspect[] = [
  {
    aspectId: "api.operation-identity-schemas",
    domain: "api",
    defaultClassification: "generated",
    generatedPart: "Identity, schema projections, coded errors",
    manualPart: "Declared values are data, not authored code",
  },
  {
    aspectId: "api.surfaces",
    domain: "api",
    defaultClassification: "generated",
    generatedPart:
      "REST, OpenAPI, MCP tools, A2A agent cards, typed client, catalogue from one operation identity",
    manualPart: "None",
  },
  {
    aspectId: "api.examples-guides",
    domain: "api",
    defaultClassification: "hybrid",
    generatedPart: "Reference examples from schemas/fixtures",
    manualPart: "Narrative purpose/how-to",
  },
  {
    aspectId: "services.ports-wiring",
    domain: "services",
    defaultClassification: "generated",
    generatedPart: "Port/adapter contracts, wiring, catalogue dependency view",
    manualPart: "None",
  },
  {
    aspectId: "services.business-algorithm",
    domain: "services",
    defaultClassification: "manual-custom",
    generatedPart: "None",
    manualPart: "Algorithm behind declared port",
  },
  {
    aspectId: "services.provider-adapter",
    domain: "services",
    defaultClassification: "hybrid",
    generatedPart: "Contract, wiring, retry/limit/audit scaffolding",
    manualPart: "Provider mapping and quirks behind the port",
  },
  {
    aspectId: "services.dependency-choice",
    domain: "services",
    defaultClassification: "manual-custom",
    generatedPart: "Dependency graph/catalogue from declaration",
    manualPart: "Choice itself, declared by immutable ID",
  },
  {
    aspectId: "data.schemas-tables-migrations",
    domain: "data",
    defaultClassification: "generated",
    generatedPart: "Canonical schemas, tables, Zod/Drizzle bindings, migrations",
    manualPart: "None",
  },
  {
    aspectId: "data.entity-modelling-lineage",
    domain: "data",
    defaultClassification: "hybrid",
    generatedPart: "Lineage records, data catalogue",
    manualPart: "Modelling judgment, derivation meaning",
  },
  {
    aspectId: "data.retention-residency-policy",
    domain: "data",
    defaultClassification: "hybrid",
    generatedPart: "Retention/residency enforcement, expiry, census",
    manualPart: "Policy values and legal judgment, declared",
  },
  {
    aspectId: "data.seed-reference",
    domain: "data",
    defaultClassification: "hybrid",
    generatedPart: "Seed loading, validation, versioning",
    manualPart: "Curated seed content",
  },
  {
    aspectId: "identity.permission-matrix-audit",
    domain: "identity",
    defaultClassification: "generated",
    generatedPart:
      "Permission matrix, scope catalogue, tenant isolation checks, audit records; default-deny",
    manualPart: "None",
  },
  {
    aspectId: "identity.roles-auth-flows",
    domain: "identity",
    defaultClassification: "hybrid",
    generatedPart: "Auth-flow wiring, role/scope catalogue",
    manualPart: "Role/flow design judgment, declared",
  },
  {
    aspectId: "identity.approval-judgment",
    domain: "identity",
    defaultClassification: "manual-custom",
    generatedPart: "Approval routing, attestation, audit",
    manualPart: "Human decision itself; proposer is not approver",
  },
  {
    aspectId: "identity.provisioning",
    domain: "identity",
    defaultClassification: "hybrid",
    generatedPart: "Provisioning wiring and records",
    manualPart: "Onboarding judgment/exceptions",
  },
  {
    aspectId: "events.registration-sla",
    domain: "events",
    defaultClassification: "generated",
    generatedPart: "Event schemas, queue/topic/schedule registration, SLA monitors/alerts",
    manualPart: "None",
  },
  {
    aspectId: "events.workflow-scaffolding",
    domain: "events",
    defaultClassification: "generated",
    generatedPart: "Stage wiring, retry/timeout/cancel, approval gates, generated tests",
    manualPart: "None",
  },
  {
    aspectId: "events.workflow-stage-logic",
    domain: "events",
    defaultClassification: "hybrid",
    generatedPart: "Workflow scaffolding and contracts",
    manualPart: "Stage services, non-declarative predicates, compensation",
  },
  {
    aspectId: "events.sla-targets-triggers",
    domain: "events",
    defaultClassification: "hybrid",
    generatedPart: "SLA monitors from declared targets",
    manualPart: "Target/trigger judgment, declared as data",
  },
  {
    aspectId: "config.env-docker-health-links",
    domain: "config",
    defaultClassification: "generated",
    generatedPart:
      "Env schema/example, Docker services, health endpoints, links, effective-config view",
    manualPart: "None",
  },
  {
    aspectId: "config.values-defaults-topology",
    domain: "config",
    defaultClassification: "hybrid",
    generatedPart: "Config schema, validation, effective view",
    manualPart: "Values/defaults/topology judgment, externalized",
  },
  {
    aspectId: "config.secret-values",
    domain: "config",
    defaultClassification: "manual-custom",
    generatedPart: "Secret reference and rotation wiring",
    manualPart: "Secret value itself, never in definition or repo",
  },
  {
    aspectId: "config.runbook",
    domain: "config",
    defaultClassification: "hybrid",
    generatedPart: "Runbook links, health/proof checks",
    manualPart: "Narrative procedure",
  },
  {
    aspectId: "ui.routes-nav-forms",
    domain: "ui",
    defaultClassification: "generated",
    generatedPart:
      "Routes, deep links, nav/Ctrl+K, forms, schema components from surfaces and operation schemas",
    manualPart: "None",
  },
  {
    aspectId: "ui.experience-journeys",
    domain: "ui",
    defaultClassification: "hybrid",
    generatedPart: "Generated components/contracts, journey tests",
    manualPart: "Experience design consuming generated contracts",
  },
  {
    aspectId: "ui.bespoke-visualization",
    domain: "ui",
    defaultClassification: "manual-custom",
    generatedPart: "Data/contract generated",
    manualPart: "Bespoke component behind declared seam",
  },
  {
    aspectId: "ui.copy-guides",
    domain: "ui",
    defaultClassification: "hybrid",
    generatedPart: "Labels/reference from definition",
    manualPart: "Narrative copy",
  },
  {
    aspectId: "governance.catalogue-codeowners-census",
    domain: "governance",
    defaultClassification: "generated",
    generatedPart:
      "Catalogue, CODEOWNERS/owner-reviews, conformance census, deprecation checks from ownership",
    manualPart: "None",
  },
  {
    aspectId: "governance.ownership-decisions",
    domain: "governance",
    defaultClassification: "manual-custom",
    generatedPart: "Ownership census/routing from declaration",
    manualPart: "Ownership/hub/conformance decision itself, declared metadata",
  },
  {
    aspectId: "governance.deprecation-migration",
    domain: "governance",
    defaultClassification: "hybrid",
    generatedPart: "Deprecation notices, sunset/migration checks",
    manualPart: "Successor/sunset judgment",
  },
] as const;

/** The one capability definition (standard 2.1 sections). */
export interface CapabilityDefinition {
  readonly definitionKind: "suprakit-capability";
  readonly identity: CapabilityIdentity;
  readonly ownership: CapabilityOwnership;
  readonly operations: DeclaredOrNone<readonly CapabilityOperationReference[]>;
  readonly businessRules: DeclaredOrNone<readonly BusinessRuleDeclaration[]>;
  readonly workflows: DeclaredOrNone<SectionDeclaration>;
  readonly data: DeclaredOrNone<SectionDeclaration>;
  readonly surfaces: DeclaredOrNone<SectionDeclaration>;
  readonly configuration: DeclaredOrNone<SectionDeclaration>;
  readonly schedules: DeclaredOrNone<SectionDeclaration>;
  readonly events: DeclaredOrNone<SectionDeclaration>;
  readonly security: SectionDeclaration;
  readonly tests: SectionDeclaration;
  readonly documentation: SectionDeclaration;
  readonly operationsRunbook: SectionDeclaration;
  readonly classification: readonly ClassificationEntry[];
}

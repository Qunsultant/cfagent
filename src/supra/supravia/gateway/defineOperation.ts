/**
 * Issue #8578 (SupraVia #7677) — the ONE operation definition.
 *
 * Evolves Declared Operations (#8167) into the single definition the
 * Hono gateway (#8575), MCP registration (registerMcpOperations), the
 * SupraReg catalogue, OpenAPI and the typed client all derive
 * from — not a fourth shape beside ScreenerOperation /
 * OperationDeclaration / per-family registries. A capability
 * declares each operation ONCE:
 *
 *   defineOperation({
 *     capability, slug, operation,   // identity; operationId +
 *                                    // api_/mcp_ names GENERATED
 *     resource?, method, path, description,
 *     schema: {                      // one zod writing per direction
 *       input: { params?, query?, body?, tool? },
 *       output?, successStatus?, binary?,
 *     },
 *     permission: {                  // declared once, enforced once
 *       scope | { public, reason },  // SupraSec scope, no default
 *       hitl, persona?, audience?, surface?,
 *     },
 *     service: { name, execute },    // named service entry, never
 *                                    // a bare anonymous handler
 *     execution, audit, source,
 *     limits?,                       // rate limit / input size,
 *                                    // enforced by gateway middleware
 *     context?,                      // tenant/broker requirement,
 *                                    // checked by gateway middleware
 *   })
 *
 * `schema.input.tool` is the MCP tool envelope ONLY where it
 * genuinely differs from the REST parts (e.g. screener
 * screen_run's filters envelope); otherwise the MCP input schema
 * is derived from params/query/body — never a second writing.
 * Table-touching operations derive input/output from the Drizzle
 * table via drizzle-zod in their schema module; raw row fields
 * are never the wire shape.
 *
 * The returned definition is deeply frozen (definition, schema,
 * schema.input, permission, service, audit, resource):
 * operationId is immutable, consumers derive, nobody mutates.
 * Derived projections (apiName/mcpName/catalogue scope/auth/
 * hitl/inputSchema/outputSchema/handler) are computed here once
 * from the one definition so existing consumers (registerMcpOperations,
 * gateway registrar, catalogue) keep working unchanged —
 * generation never widens or narrows permission, HITL or
 * execution because they are copied from the declaration exactly.
 * The retired parallel spellings (top-level inputSchema/auth/
 * handler/scope/mcpInputSchema, caller-supplied operationId) are
 * refused at module load: one definition, no parallel shape.
 *
 * Names are generated, never authored: apiName is exactly
 * api_<slug>_<operation> and mcpName exactly
 * mcp_<slug>_<operation> (#7843). An explicit apiName/mcpName that
 * differs is refused at module load — no grandfathered names, no
 * exception list. Consumers reroute in the same PR that renames.
 *
 * This is NOT a registry and NOT a platform command: the
 * definition is data. Credentials stay SupraSec — the definition
 * names a scope, never a secret, token, or session.
 */
import { z } from "zod";
import type { McpScope } from "@supra/sec/authz/mcpPermissionPorts";
import type { McpToolContext } from "../../../patterns/interfaces";
import type { ResourceDecl } from "./pathGrammar";

export type { ResourceDecl };

/** Catalogue read/write axis (SupraReg OperationScope), derived. */
export type OperationCatalogueScope = "read" | "write";
export type OperationMethod = "get" | "post" | "put" | "patch" | "delete";
/** Human-in-the-loop mode, preserved verbatim by generation. */
export type OperationHitl = "none" | "confirm" | "approval";
/** Dispatch mode: synchronous, or queued through SupraFlo. */
export type OperationExecution = "sync" | "supraflo";

/** One zod writing per direction; MCP input derives from it. */
export interface OperationSchema<I = unknown, O = unknown> {
  input: {
    params?: z.ZodTypeAny;
    query?: z.ZodTypeAny;
    body?: z.ZodTypeAny;
    /** MCP envelope only where it genuinely differs from REST. */
    tool?: z.ZodType<I>;
  };
  output?: z.ZodType<O>;
  /** Extra documented success status (201 create, 202 async). */
  successStatus?: 201 | 202;
  /** Binary answer: projection never touches the body. */
  binary?: boolean;
}

/**
 * Required permission, no default. `scope` is the SupraSec MCP
 * scope the gate enforces; registration refuses when it
 * disagrees with SupraSec's static declaration, so a operation can
 * never widen its own gate. A public operation must say so explicitly
 * with a reviewable reason. persona is the minimum persona for
 * the surface (fail-closed), audience the principal kinds
 * admitted — declared here once, enforced at both operations.
 */
export type OperationPermission = (
  { scope: McpScope; mode: "session" } | { public: true; reason: string }
) & {
  hitl: OperationHitl;
  persona?: string;
  audience?: readonly string[];
  surface?: string;
};

/** Back-compat name for the permission's auth axis (derived). */
export type OperationAuth = { scope: McpScope; mode: "session" } | { public: true; reason: string };

/**
 * Gateway limits declared once, enforced once by the Hono
 * middleware chain (#8769): a per-caller fixed-window rate limit
 * and a maximum serialized input size. Absent means the gateway
 * default applies; a definition may only tighten, never disable.
 */
export interface OperationLimits {
  rateLimit?: { max: number; windowMs: number };
  maxInputBytes?: number;
}

/**
 * Caller-context requirement declared once, checked once by the
 * gateway middleware (#8769): whether the operation needs a
 * resolved tenant and/or broker selection on the caller context.
 * The gateway never trusts client-supplied identity — tenant and
 * broker come from the verified caller/session resolution ports.
 */
/** A2A projection declared once on the one definition (#9100). */
export interface OperationA2aProjection {
  /** A2A surface name, e.g. "aisearch" — POST /a2a/<agent>. */
  agent: string;
  /** Served A2A operation name, e.g. "aisearch.search". */
  operation: string;
}

export interface OperationContextRequirement {
  tenant?: "required" | "optional";
  broker?: "required" | "optional";
}

/** Named service entry the gateway dispatches to. */
export interface OperationService<I = unknown, O = unknown, C = McpToolContext> {
  /** e.g. "screenerService.screenRun" — named, never anonymous. */
  name: string;
  execute: (input: I, context: C) => Promise<O>;
}

/** What a capability writes: the one definition input. */
export interface OperationDefinitionInput<I = unknown, O = unknown, C = McpToolContext> {
  /** Owning capability home, e.g. "suprares". */
  capability: string;
  /** Short capability slug used in generated names, e.g. "screener". */
  slug: string;
  /** Operation remainder, e.g. "screen_run". */
  operation: string;
  /** Generated api_<slug>_<operation>; explicit non-canonical refused. */
  apiName?: string;
  /** Generated mcp_<slug>_<operation>; explicit non-canonical refused. */
  mcpName?: string;
  /** Typed resource declaration the path is generated from. */
  resource?: ResourceDecl;
  method: OperationMethod;
  /** API path under /api/v2/ (generated from resource where declared). */
  path: string;
  description: string;
  schema: OperationSchema<I, O>;
  permission: OperationPermission;
  service: OperationService<I, O, C>;
  /** Required dispatch mode; generation cannot make a queued op sync. */
  execution: OperationExecution;
  /** The audit event emitted for this operation, exactly once. */
  audit: { event: string };
  /** Declaration home: "<capability>/...:<EXPORT>" for census traceability. */
  source: string;
  /** Gateway limits enforced by middleware; absent = gateway default. */
  limits?: OperationLimits;
  /** Tenant/broker context requirement checked by middleware. */
  context?: OperationContextRequirement;
  /** A2A projection; absent = not served on A2A. */
  a2a?: OperationA2aProjection;
}

/**
 * The frozen one definition plus its derived projections.
 * operationId/apiName/mcpName/scope/auth/hitl/inputSchema/
 * outputSchema/handler are computed by defineOperation from the
 * declaration — consumers read them, nobody writes them.
 */
export interface OperationDefinition<
  I = unknown,
  O = unknown,
  C = McpToolContext,
> extends OperationDefinitionInput<I, O, C> {
  /** Immutable generated identity: api_<slug>_<operation>. */
  readonly operationId: string;
  readonly apiName: string;
  readonly mcpName: string;
  /** Catalogue read/write axis derived from permission.scope. */
  readonly scope: OperationCatalogueScope;
  /** Auth axis derived from permission. */
  readonly auth: OperationAuth;
  readonly hitl: OperationHitl;
  /** MCP input schema derived from schema.input (tool ?? body ?? query ?? params ?? empty). */
  readonly inputSchema: z.ZodTypeAny;
  readonly outputSchema?: z.ZodType<O>;
  /** Service execute, projected for registerMcpOperations/gateway. */
  readonly handler: (input: I, context: C) => Promise<O>;
}

/** Erased existential for heterogeneous operation lists (no any/never). */
export interface AnyOperationDeclaration extends Omit<
  OperationDefinition<unknown, unknown, McpToolContext>,
  "schema" | "service" | "handler" | "inputSchema" | "outputSchema"
> {
  schema: OperationSchema;
  service: OperationService<never, unknown, McpToolContext>;
  inputSchema: z.ZodTypeAny;
  outputSchema?: z.ZodTypeAny;
  handler: (input: never, context: McpToolContext) => Promise<unknown>;
}

/** Coded refusal for a malformed definition (fail at load, not read). */
export class OperationDefinitionError extends Error {
  readonly code = "OPERATION_DECLARATION_INVALID";
  constructor(message: string) {
    super(message);
    this.name = "OperationDefinitionError";
  }
}

// Validation patterns live inside defineOperation, not module scope:
// bundlers may evaluate a operation declaration through an import cycle
// before this module's top-level constants initialize (TDZ), and a
// declaration must validate identically under every import order.

const RETIRED_SPELLINGS = [
  "operationId",
  "inputSchema",
  "outputSchema",
  "mcpInputSchema",
  "auth",
  "handler",
  "scope",
  "hitl",
] as const;

/**
 * Declare one operation — the one definition. Shape validation
 * lives here once, so a malformed definition fails at module
 * load. The definition is frozen: consumers derive from it,
 * nobody mutates it.
 */
export function defineOperation<I, O, C = McpToolContext>(
  declaration: OperationDefinitionInput<I, O, C>,
): Readonly<OperationDefinition<I, O, C>> {
  const where = declaration.source || declaration.operation || "<unnamed operation>";
  for (const field of RETIRED_SPELLINGS) {
    if (field in declaration) {
      throw new OperationDefinitionError(
        `operation declaration: "${field}" is a retired parallel spelling — declare schema/permission/service in the one definition (${where})`,
      );
    }
  }
  if (!/^[a-z][a-z0-9]*$/.test(declaration.slug)) {
    throw new OperationDefinitionError(
      `operation declaration: bad slug "${declaration.slug}" (${where})`,
    );
  }
  if (!/^[a-z][a-z0-9_]*$/.test(declaration.operation)) {
    throw new OperationDefinitionError(
      `operation declaration: bad operation "${declaration.operation}" (${where})`,
    );
  }
  if (!declaration.path.startsWith("/api/v2/")) {
    throw new OperationDefinitionError(
      `operation declaration: path must be under /api/v2/, got "${declaration.path}" (${where})`,
    );
  }
  if (!declaration.description.trim()) {
    throw new OperationDefinitionError(`operation declaration: empty description (${where})`);
  }
  if (!declaration.schema?.input) {
    throw new OperationDefinitionError(
      `operation declaration: schema.input is required in the one definition (${where})`,
    );
  }
  // Permission has no default — absent is a refusal, never open.
  if (!declaration.permission) {
    throw new OperationDefinitionError(
      `operation declaration: permission is required with no default (auth is required) (${where})`,
    );
  }
  if ("public" in declaration.permission) {
    if (!declaration.permission.reason?.trim()) {
      throw new OperationDefinitionError(
        `operation declaration: public operation requires a reviewable reason (${where})`,
      );
    }
  } else if (!declaration.permission.scope) {
    throw new OperationDefinitionError(
      `operation declaration: permission.scope is required (${where})`,
    );
  }
  if (!["none", "confirm", "approval"].includes(declaration.permission.hitl)) {
    throw new OperationDefinitionError(
      `operation declaration: permission.hitl must be one of none/confirm/approval (${where})`,
    );
  }
  if (!declaration.service?.name?.trim() || typeof declaration.service.execute !== "function") {
    throw new OperationDefinitionError(
      `operation declaration: service { name, execute } is required in the one definition (${where})`,
    );
  }
  if (!["sync", "supraflo"].includes(declaration.execution)) {
    throw new OperationDefinitionError(
      `operation declaration: execution must be one of sync/supraflo (${where})`,
    );
  }
  if (declaration.limits?.rateLimit) {
    const { max, windowMs } = declaration.limits.rateLimit;
    if (!Number.isInteger(max) || max < 1 || !Number.isInteger(windowMs) || windowMs < 1) {
      throw new OperationDefinitionError(
        `operation declaration: limits.rateLimit needs integer max >= 1 and windowMs >= 1 (${where})`,
      );
    }
  }
  if (
    declaration.limits?.maxInputBytes !== undefined &&
    (!Number.isInteger(declaration.limits.maxInputBytes) || declaration.limits.maxInputBytes < 1)
  ) {
    throw new OperationDefinitionError(
      `operation declaration: limits.maxInputBytes must be an integer >= 1 (${where})`,
    );
  }
  for (const axis of ["tenant", "broker"] as const) {
    const value = declaration.context?.[axis];
    if (value !== undefined && value !== "required" && value !== "optional") {
      throw new OperationDefinitionError(
        `operation declaration: context.${axis} must be required/optional (${where})`,
      );
    }
  }
  if (declaration.a2a !== undefined) {
    if (!/^[a-z][a-z0-9-]*$/.test(declaration.a2a.agent)) {
      throw new OperationDefinitionError(
        `operation declaration: a2a.agent must be a surface name, got "${declaration.a2a.agent}" (${where})`,
      );
    }
    if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(declaration.a2a.operation)) {
      throw new OperationDefinitionError(
        `operation declaration: a2a.operation must be dotted, got "${declaration.a2a.operation}" (${where})`,
      );
    }
  }
  if (!declaration.audit?.event?.trim()) {
    throw new OperationDefinitionError(`operation declaration: audit.event is required (${where})`);
  }

  const apiName = `api_${declaration.slug}_${declaration.operation}`;
  const mcpName = `mcp_${declaration.slug}_${declaration.operation}`;
  if (declaration.apiName !== undefined && declaration.apiName !== apiName) {
    throw new OperationDefinitionError(
      `operation declaration: apiName "${declaration.apiName}" is not canonical "${apiName}" — names are generated api_<slug>_<operation>, no grandfathered names (${where})`,
    );
  }
  if (declaration.mcpName !== undefined && declaration.mcpName !== mcpName) {
    throw new OperationDefinitionError(
      `operation declaration: mcpName "${declaration.mcpName}" is not canonical "${mcpName}" — names are generated mcp_<slug>_<operation>, no grandfathered names (${where})`,
    );
  }
  const permission = declaration.permission;
  const auth: OperationAuth =
    "public" in permission
      ? { public: true, reason: permission.reason }
      : { scope: permission.scope, mode: permission.mode };
  const scope: OperationCatalogueScope =
    "public" in permission || permission.scope === "mcp:read" ? "read" : "write";
  const input = declaration.schema.input;
  const inputSchema = input.tool ?? input.body ?? input.query ?? input.params ?? z.strictObject({});

  const definition: OperationDefinition<I, O, C> = {
    ...declaration,
    operationId: apiName,
    apiName,
    mcpName,
    scope,
    auth: Object.freeze(auth),
    hitl: permission.hitl,
    inputSchema,
    ...(declaration.schema.output ? { outputSchema: declaration.schema.output } : {}),
    handler: declaration.service.execute,
  };
  Object.freeze(definition.schema.input);
  Object.freeze(definition.schema);
  if (definition.permission.audience) Object.freeze(definition.permission.audience);
  Object.freeze(definition.permission);
  Object.freeze(definition.service);
  Object.freeze(definition.audit);
  if (definition.limits?.rateLimit) Object.freeze(definition.limits.rateLimit);
  if (definition.limits) Object.freeze(definition.limits);
  if (definition.context) Object.freeze(definition.context);
  if (definition.a2a) Object.freeze(definition.a2a);
  if (definition.resource) Object.freeze(definition.resource);
  return Object.freeze(definition);
}

/**
 * Project the one definition onto the SupraReg catalogue input
 * shape (OperationDeclarationInput, field-for-field). The
 * catalogue is a generated projection of the definition, so it
 * can never claim a scope/HITL/execution the operation does not
 * declare. Structural return — no import of the catalogue
 * module, so generation can replace the aggregator without
 * touching operations.
 */
export function operationCatalogueDeclaration(operation: AnyOperationDeclaration) {
  return {
    capability: operation.capability,
    slug: operation.slug,
    operation: operation.operation,
    apiName: operation.apiName,
    mcpName: operation.mcpName,
    scope: operation.scope,
    method: operation.method,
    path: operation.path,
    description: operation.description,
    inputSchema: operation.inputSchema,
    ...(operation.outputSchema ? { outputSchema: operation.outputSchema } : {}),
    source: operation.source,
  };
}

/**
 * V2 MCP tool metadata derived from definitions — the hand-built
 * per-operation metadata maps retire onto this. Metadata scope is the
 * v2 read/write axis derived from the catalogue scope (an
 * mcp:admin-gated operation still records "mcp:write" here, exactly as
 * the hand-built maps did); the gate scope itself lives in
 * permission.scope and is enforced by the wrapper, never metadata.
 */
export function operationMcpToolMetadata(operations: readonly AnyOperationDeclaration[]): {
  name: string;
  scope: "mcp:read" | "mcp:write";
  executionMode: OperationExecution;
  description: string;
}[] {
  return operations.map((operation) => ({
    name: operation.mcpName,
    scope: operation.scope === "read" ? ("mcp:read" as const) : ("mcp:write" as const),
    executionMode: operation.execution,
    description: operation.description,
  }));
}

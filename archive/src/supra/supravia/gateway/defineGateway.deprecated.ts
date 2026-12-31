/**
 * @deprecated Superseded by the one Hono middleware gateway
 * (src/supra/supravia/gateway/, #8769): defineOperation +
 * registerApiOperations/registerMcpOperations. Archived
 * path-mirrored with content preserved (gitops §22).
 * superseded-by: src/supra/supravia/gateway/defineOperation.ts
 */
/**
 * Issue #8578 (SupraVia #7677) — the ONE operation definition.
 *
 * Evolves Declared Gateways (#8167) into the single definition the
 * Hono gateway (#8575), MCP registration (registerGateways), the
 * SupraReg catalogue, OpenAPI and the typed client all derive
 * from — not a fourth shape beside ScreenerOperation /
 * OperationDeclaration / per-family registries. A capability
 * declares each operation ONCE:
 *
 *   defineGateway({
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
 * from the one definition so existing consumers (registerGateways,
 * gateway registrar, catalogue) keep working unchanged —
 * generation never widens or narrows permission, HITL or
 * execution because they are copied from the declaration exactly.
 * The retired parallel spellings (top-level inputSchema/auth/
 * handler/scope/mcpInputSchema, caller-supplied operationId) are
 * refused at module load: one definition, no parallel shape.
 *
 * Grandfathered gateway may record their existing apiName/mcpName
 * once in the definition (renaming a live tool is a separate
 * slice); operationId then equals that recorded apiName. New
 * operations omit both and get api_<slug>_<operation> /
 * mcp_<slug>_<operation> (#7843).
 *
 * This is NOT a registry and NOT a platform command: the
 * definition is data. Credentials stay SupraSec — the definition
 * names a scope, never a secret, token, or session.
 */
import { z } from "zod";
import type { McpScope } from "@supra/sec/authz/mcpPermissionPorts";
import type { McpToolContext } from "../../../patterns/interfaces";
import type { ResourceDecl } from "../core/pathGrammar";

export type { ResourceDecl };

/** Catalogue read/write axis (SupraReg OperationScope), derived. */
export type GatewayCatalogueScope = "read" | "write";
export type GatewayMethod = "get" | "post" | "put" | "patch" | "delete";
/** Human-in-the-loop mode, preserved verbatim by generation. */
export type GatewayHitl = "none" | "confirm" | "approval";
/** Dispatch mode: synchronous, or queued through SupraFlo. */
export type GatewayExecution = "sync" | "supraflo";

/** One zod writing per direction; MCP input derives from it. */
export interface GatewaySchema<I = unknown, O = unknown> {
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
 * disagrees with SupraSec's static declaration, so a gateway can
 * never widen its own gate. A public gateway must say so explicitly
 * with a reviewable reason. persona is the minimum persona for
 * the surface (fail-closed), audience the principal kinds
 * admitted — declared here once, enforced at both gateway.
 */
export type GatewayPermission = (
  { scope: McpScope; mode: "session" } | { public: true; reason: string }
) & {
  hitl: GatewayHitl;
  persona?: string;
  audience?: readonly string[];
  surface?: string;
};

/** Back-compat name for the permission's auth axis (derived). */
export type GatewayAuth = { scope: McpScope; mode: "session" } | { public: true; reason: string };

/** Named service entry the gateway dispatches to. */
export interface GatewayService<I = unknown, O = unknown, C = McpToolContext> {
  /** e.g. "screenerService.screenRun" — named, never anonymous. */
  name: string;
  execute: (input: I, context: C) => Promise<O>;
}

/** What a capability writes: the one definition input. */
export interface GatewayDefinitionInput<I = unknown, O = unknown, C = McpToolContext> {
  /** Owning capability home, e.g. "suprares". */
  capability: string;
  /** Short capability slug used in generated names, e.g. "screener". */
  slug: string;
  /** Operation remainder, e.g. "screen_run". */
  operation: string;
  /** Grandfathered API name recorded once; omit to generate. */
  apiName?: string;
  /** Grandfathered MCP tool name recorded once; omit to generate. */
  mcpName?: string;
  /** Typed resource declaration the path is generated from. */
  resource?: ResourceDecl;
  method: GatewayMethod;
  /** API path under /api/v2/ (generated from resource where declared). */
  path: string;
  description: string;
  schema: GatewaySchema<I, O>;
  permission: GatewayPermission;
  service: GatewayService<I, O, C>;
  /** Required dispatch mode; generation cannot make a queued op sync. */
  execution: GatewayExecution;
  /** The audit event emitted for this operation, exactly once. */
  audit: { event: string };
  /** Declaration home: "<capability>/...:<EXPORT>" for census traceability. */
  source: string;
}

/**
 * The frozen one definition plus its derived projections.
 * operationId/apiName/mcpName/scope/auth/hitl/inputSchema/
 * outputSchema/handler are computed by defineGateway from the
 * declaration — consumers read them, nobody writes them.
 */
export interface GatewayDeclaration<
  I = unknown,
  O = unknown,
  C = McpToolContext,
> extends GatewayDefinitionInput<I, O, C> {
  /** Immutable generated identity: api_<slug>_<operation>. */
  readonly operationId: string;
  readonly apiName: string;
  readonly mcpName: string;
  /** Catalogue read/write axis derived from permission.scope. */
  readonly scope: GatewayCatalogueScope;
  /** Auth axis derived from permission. */
  readonly auth: GatewayAuth;
  readonly hitl: GatewayHitl;
  /** MCP input schema derived from schema.input (tool ?? body ?? query ?? params ?? empty). */
  readonly inputSchema: z.ZodTypeAny;
  readonly outputSchema?: z.ZodType<O>;
  /** Service execute, projected for registerGateways/gateway. */
  readonly handler: (input: I, context: C) => Promise<O>;
}

/** Erased existential for heterogeneous gateway lists (no any/never). */
export interface AnyGatewayDeclaration extends Omit<
  GatewayDeclaration<unknown, unknown, McpToolContext>,
  "schema" | "service" | "handler" | "inputSchema" | "outputSchema"
> {
  schema: GatewaySchema;
  service: GatewayService<never, unknown, McpToolContext>;
  inputSchema: z.ZodTypeAny;
  outputSchema?: z.ZodTypeAny;
  handler: (input: never, context: McpToolContext) => Promise<unknown>;
}

/** Coded refusal for a malformed definition (fail at load, not read). */
export class GatewayDeclarationError extends Error {
  readonly code = "GATEWAY_DECLARATION_INVALID";
  constructor(message: string) {
    super(message);
    this.name = "GatewayDeclarationError";
  }
}

// Validation patterns live inside defineGateway, not module scope:
// bundlers may evaluate a gateway declaration through an import cycle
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
export function defineGateway<I, O, C = McpToolContext>(
  declaration: GatewayDefinitionInput<I, O, C>,
): Readonly<GatewayDeclaration<I, O, C>> {
  const where = declaration.source || declaration.operation || "<unnamed gateway>";
  for (const field of RETIRED_SPELLINGS) {
    if (field in declaration) {
      throw new GatewayDeclarationError(
        `gateway declaration: "${field}" is a retired parallel spelling — declare schema/permission/service in the one definition (${where})`,
      );
    }
  }
  if (!/^[a-z][a-z0-9]*$/.test(declaration.slug)) {
    throw new GatewayDeclarationError(`gateway declaration: bad slug "${declaration.slug}" (${where})`);
  }
  if (!/^[a-z][a-z0-9_]*$/.test(declaration.operation)) {
    throw new GatewayDeclarationError(
      `gateway declaration: bad operation "${declaration.operation}" (${where})`,
    );
  }
  if (!declaration.path.startsWith("/api/v2/")) {
    throw new GatewayDeclarationError(
      `gateway declaration: path must be under /api/v2/, got "${declaration.path}" (${where})`,
    );
  }
  if (!declaration.description.trim()) {
    throw new GatewayDeclarationError(`gateway declaration: empty description (${where})`);
  }
  if (!declaration.schema?.input) {
    throw new GatewayDeclarationError(
      `gateway declaration: schema.input is required in the one definition (${where})`,
    );
  }
  // Permission has no default — absent is a refusal, never open.
  if (!declaration.permission) {
    throw new GatewayDeclarationError(
      `gateway declaration: permission is required with no default (auth is required) (${where})`,
    );
  }
  if ("public" in declaration.permission) {
    if (!declaration.permission.reason?.trim()) {
      throw new GatewayDeclarationError(
        `gateway declaration: public gateway requires a reviewable reason (${where})`,
      );
    }
  } else if (!declaration.permission.scope) {
    throw new GatewayDeclarationError(`gateway declaration: permission.scope is required (${where})`);
  }
  if (!["none", "confirm", "approval"].includes(declaration.permission.hitl)) {
    throw new GatewayDeclarationError(
      `gateway declaration: permission.hitl must be one of none/confirm/approval (${where})`,
    );
  }
  if (!declaration.service?.name?.trim() || typeof declaration.service.execute !== "function") {
    throw new GatewayDeclarationError(
      `gateway declaration: service { name, execute } is required in the one definition (${where})`,
    );
  }
  if (!["sync", "supraflo"].includes(declaration.execution)) {
    throw new GatewayDeclarationError(
      `gateway declaration: execution must be one of sync/supraflo (${where})`,
    );
  }
  if (!declaration.audit?.event?.trim()) {
    throw new GatewayDeclarationError(`gateway declaration: audit.event is required (${where})`);
  }

  const apiName = declaration.apiName ?? `api_${declaration.slug}_${declaration.operation}`;
  const mcpName = declaration.mcpName ?? `mcp_${declaration.slug}_${declaration.operation}`;
  const permission = declaration.permission;
  const auth: GatewayAuth =
    "public" in permission
      ? { public: true, reason: permission.reason }
      : { scope: permission.scope, mode: permission.mode };
  const scope: GatewayCatalogueScope =
    "public" in permission || permission.scope === "mcp:read" ? "read" : "write";
  const input = declaration.schema.input;
  const inputSchema = input.tool ?? input.body ?? input.query ?? input.params ?? z.strictObject({});

  const definition: GatewayDeclaration<I, O, C> = {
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
  if (definition.resource) Object.freeze(definition.resource);
  return Object.freeze(definition);
}

/**
 * Project the one definition onto the SupraReg catalogue input
 * shape (OperationDeclarationInput, field-for-field). The
 * catalogue is a generated projection of the definition, so it
 * can never claim a scope/HITL/execution the gateway does not
 * declare. Structural return — no import of the catalogue
 * module, so generation can replace the aggregator without
 * touching gateway.
 */
export function gatewayOperationDeclaration(gateway: AnyGatewayDeclaration) {
  return {
    capability: gateway.capability,
    slug: gateway.slug,
    operation: gateway.operation,
    apiName: gateway.apiName,
    mcpName: gateway.mcpName,
    scope: gateway.scope,
    method: gateway.method,
    path: gateway.path,
    description: gateway.description,
    inputSchema: gateway.inputSchema,
    ...(gateway.outputSchema ? { outputSchema: gateway.outputSchema } : {}),
    source: gateway.source,
  };
}

/**
 * V2 MCP tool metadata derived from definitions — the hand-built
 * per-gateway metadata maps retire onto this. Metadata scope is the
 * v2 read/write axis derived from the catalogue scope (an
 * mcp:admin-gated gateway still records "mcp:write" here, exactly as
 * the hand-built maps did); the gate scope itself lives in
 * permission.scope and is enforced by the wrapper, never metadata.
 */
export function gatewayMcpToolMetadata(gateway: readonly AnyGatewayDeclaration[]): {
  name: string;
  scope: "mcp:read" | "mcp:write";
  executionMode: GatewayExecution;
  description: string;
}[] {
  return gateway.map((gateway) => ({
    name: gateway.mcpName,
    scope: gateway.scope === "read" ? ("mcp:read" as const) : ("mcp:write" as const),
    executionMode: gateway.execution,
    description: gateway.description,
  }));
}

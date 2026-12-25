/**
 * Issue #8167 (SupraVia #7677) — the ONE door declaration.
 *
 * Mars ruling: door gate/audit/trace/validation middleware must be
 * framework-based (Hono + @hono/mcp + zod + OTEL), never hand-rolled
 * per door. A capability declares each operation ONCE with
 * defineDoor(); the framework wrapper in ./registerDoors consumes
 * the declaration and owns registration, the SupraSec gate, zod
 * parsing, the OTEL span, audit forwarding, and queued-vs-sync
 * dispatch. Doors keep only declaration + handler.
 *
 * This is NOT a registry and NOT a platform command (Mars
 * 2026-12-21): the declaration is data. Its catalogue fields
 * (capability/slug/operation/apiName/mcpName/scope/method/path/
 * description/inputSchema/outputSchema/source) are field-for-field
 * the SupraReg OperationDeclarationInput shape
 * (src/supra/suprareg/catalogue/operations.ts), so the SupraReg
 * generated catalogue (#8116 generation, #8168 hand-registry
 * retirement) consumes this declaration directly — see
 * doorOperationDeclaration() below. No parallel catalogue is built
 * here; generation never widens auth scope, HITL, or execution
 * mode because those are copied from the declaration exactly.
 *
 * Auth is required with NO default: a missing declaration is a
 * type error, and defineDoor throws at module load if a caller
 * bypasses the types. A public door must say so explicitly with a
 * reviewable reason that lands in the catalogue projection.
 * Credentials stay SupraSec: the declaration names a scope, never
 * a secret, token, or session.
 */
import type { z } from "zod";
import type { McpScope } from "@supra/sec/authz/mcpPermissionPorts";
import type { McpToolContext } from "../../../patterns/interfaces";

/** Catalogue read/write axis (SupraReg OperationScope). */
export type DoorCatalogueScope = "read" | "write";
export type DoorMethod = "get" | "post" | "put" | "patch" | "delete";
/** Human-in-the-loop mode, preserved verbatim by the wrapper. */
export type DoorHitl = "none" | "confirm" | "approval";
/** Dispatch mode: synchronous, or queued through SupraFlo. */
export type DoorExecution = "sync" | "supraflo";

/**
 * Required auth declaration, no default. `scope` is the SupraSec
 * MCP scope the gate enforces; the wrapper refuses registration
 * when it disagrees with SupraSec's static declaration for the
 * tool name, so a door can never widen its own gate.
 */
export type DoorAuth =
  | { scope: McpScope; mode: "session" }
  | { public: true; reason: string };

export interface DoorDeclaration<I = unknown, O = unknown> {
  /** Owning capability home, e.g. "suprares". */
  capability: string;
  /** Short capability slug used in derived names, e.g. "res". */
  slug: string;
  /** Operation remainder, e.g. "run_options_strategy_screen". */
  operation: string;
  /** Actual API door name; omit to derive `api_<slug>_<operation>`. */
  apiName?: string;
  /** Actual MCP tool name (the registerTool name). */
  mcpName: string;
  /** Catalogue read/write axis; metadata scope derives from it. */
  scope: DoorCatalogueScope;
  method: DoorMethod;
  /** API path under /api/v2/ (recorded as-is for grandfathered doors). */
  path: string;
  description: string;
  /** Field-level zod contract, by reference — one schema, API + MCP. */
  inputSchema: z.ZodType<I>;
  /** Field-level zod output contract where the door declares one. */
  outputSchema?: z.ZodType<O>;
  /** Declaration home: "<capability>/...:<EXPORT>" for census traceability. */
  source: string;
  /** Required, no default. See DoorAuth. */
  auth: DoorAuth;
  /** Required, preserved verbatim; generation cannot drop it. */
  hitl: DoorHitl;
  /** Required dispatch mode; generation cannot make a queued op sync. */
  execution: DoorExecution;
  /**
   * The audit event the handler emits for this door. The wrapper
   * forwards gate + handler audit events exactly once and never
   * emits a second generic event of its own.
   */
  audit: { event: string };
  /** Handler: parsed input + call context in, result out. */
  handler: (input: I, context: McpToolContext) => Promise<O>;
}

/** Erased existential for heterogeneous door lists (no any/never). */
export interface AnyDoorDeclaration extends Omit<DoorDeclaration<unknown, unknown>, "inputSchema" | "outputSchema" | "handler"> {
  inputSchema: z.ZodType;
  outputSchema?: z.ZodType;
  handler: (input: never, context: McpToolContext) => Promise<unknown>;
}

/** Coded refusal for a malformed declaration (fail at load, not read). */
export class DoorDeclarationError extends Error {
  readonly code = "DOOR_DECLARATION_INVALID";
  constructor(message: string) {
    super(message);
    this.name = "DoorDeclarationError";
  }
}

// Validation patterns live inside defineDoor, not module scope:
// bundlers may evaluate a door declaration through an import cycle
// before this module's top-level constants initialize (TDZ), and a
// declaration must validate identically under every import order.

/**
 * Declare one door. Shape validation lives here once, mirroring
 * SupraReg defineOperation, so a malformed declaration fails at
 * module load. The declaration is frozen: consumers derive from
 * it, nobody mutates it.
 */
export function defineDoor<I, O>(
  declaration: DoorDeclaration<I, O>,
): Readonly<DoorDeclaration<I, O>> {
  const where = declaration.source || declaration.mcpName || "<unnamed door>";
  if (!/^[a-z][a-z0-9]*$/.test(declaration.slug)) {
    throw new DoorDeclarationError(`door declaration: bad slug "${declaration.slug}" (${where})`);
  }
  if (!/^[a-z][a-z0-9_]*$/.test(declaration.operation)) {
    throw new DoorDeclarationError(
      `door declaration: bad operation "${declaration.operation}" (${where})`,
    );
  }
  if (!declaration.mcpName.trim()) {
    throw new DoorDeclarationError(`door declaration: empty mcpName (${where})`);
  }
  if (!declaration.path.startsWith("/api/v2/")) {
    throw new DoorDeclarationError(
      `door declaration: path must be under /api/v2/, got "${declaration.path}" (${where})`,
    );
  }
  if (!declaration.description.trim()) {
    throw new DoorDeclarationError(`door declaration: empty description (${where})`);
  }
  if (!declaration.inputSchema) {
    throw new DoorDeclarationError(`door declaration: missing inputSchema (${where})`);
  }
  // Auth has no default — absent is a refusal, never an open door.
  if (!declaration.auth) {
    throw new DoorDeclarationError(
      `door declaration: auth is required with no default (${where})`,
    );
  }
  if ("public" in declaration.auth) {
    if (!declaration.auth.reason?.trim()) {
      throw new DoorDeclarationError(
        `door declaration: public door requires a reviewable reason (${where})`,
      );
    }
  } else if (!declaration.auth.scope) {
    throw new DoorDeclarationError(`door declaration: auth.scope is required (${where})`);
  }
  if (!["none", "confirm", "approval"].includes(declaration.hitl)) {
    throw new DoorDeclarationError(
      `door declaration: hitl must be one of none/confirm/approval (${where})`,
    );
  }
  if (!["sync", "supraflo"].includes(declaration.execution)) {
    throw new DoorDeclarationError(
      `door declaration: execution must be one of sync/supraflo (${where})`,
    );
  }
  if (!declaration.audit?.event?.trim()) {
    throw new DoorDeclarationError(`door declaration: audit.event is required (${where})`);
  }
  if (typeof declaration.handler !== "function") {
    throw new DoorDeclarationError(`door declaration: handler is required (${where})`);
  }
  return Object.freeze(declaration);
}

/**
 * Project a door declaration onto the SupraReg catalogue input
 * shape (OperationDeclarationInput, field-for-field). This is the
 * agree-shape seam for #8116/#8168 generation: the generator
 * consumes the same declaration the wrapper executes, so the
 * catalogue can never claim a scope/HITL/execution the door does
 * not declare. Structural return — no import of the catalogue
 * module, so generation can replace the aggregator without
 * touching doors.
 */
export function doorOperationDeclaration(door: AnyDoorDeclaration) {
  return {
    capability: door.capability,
    slug: door.slug,
    operation: door.operation,
    ...(door.apiName ? { apiName: door.apiName } : {}),
    mcpName: door.mcpName,
    scope: door.scope,
    method: door.method,
    path: door.path,
    description: door.description,
    inputSchema: door.inputSchema as z.ZodType,
    ...(door.outputSchema
      ? { outputSchema: door.outputSchema as z.ZodType }
      : {}),
    source: door.source,
  };
}

/**
 * V2 MCP tool metadata derived from declarations — the hand-built
 * per-door metadata maps retire onto this. Metadata scope is the
 * v2 read/write axis derived from the catalogue scope (an
 * mcp:admin-gated door still records "mcp:write" here, exactly as
 * the hand-built maps did); the gate scope itself lives in
 * auth.scope and is enforced by the wrapper, never from metadata.
 */
export function doorMcpToolMetadata(
  doors: readonly AnyDoorDeclaration[],
): { name: string; scope: "mcp:read" | "mcp:write"; executionMode: DoorExecution; description: string }[] {
  return doors.map((door) => ({
    name: door.mcpName,
    scope: door.scope === "read" ? ("mcp:read" as const) : ("mcp:write" as const),
    executionMode: door.execution,
    description: door.description,
  }));
}

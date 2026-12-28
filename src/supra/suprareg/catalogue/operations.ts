/**
 * Issue #7793 (foundation slice) — the ONE operation declaration
 * shape for the platform registry (SupraReg).
 *
 * Owner ruling: no commands/interaction layer; one platform
 * registry = SupraReg; every new MCP/API operation is
 * automatically added to the SupraReg catalogue. A capability
 * declares each operation ONCE in its own home (its
 * *_DOOR_OPERATIONS / *_OPERATIONS registry); the server-side
 * aggregator in ./operationCatalogue.ts imports one declaration
 * list per capability and derives OPERATION_CATALOGUE from it —
 * adding an operation to a capability registry adds it to the
 * catalogue with no per-operation list edit anywhere else.
 *
 * This module is pure declaration data + derivation (no handler,
 * no capability import), so it stays client-bundle safe beside
 * the picker catalogue (#7743). The aggregator that imports the
 * capability doors is server-only and lives behind the
 * `@supra/reg/operations` subpath, never in this barrel.
 *
 * Naming: the canonical surface names derive from slug +
 * operation — `api_<slug>_<operation>` / `mcp_<slug>_<operation>`
 * (identical remainder, #7843). Families that predate the
 * standard (pub_*, set_*, lin_*, SupraDoc keys) record their
 * ACTUAL surface names in apiName/mcpName; the canonical derived
 * names ride along so a later rename slice has its target
 * without the catalogue ever claiming a name that does not
 * exist today. Paths follow the resource grammar
 * (supravia-SW-10): `/api/v2/<slug>/...`, method carries the
 * verb; grandfathered paths are recorded as-is, never respelled
 * here.
 */
import type { z } from "zod";

export type OperationScope = "read" | "write" | "trade";
export type OperationMethod = "get" | "post" | "put" | "patch" | "delete";

/** One declared MCP/API operation, as catalogued by SupraReg. */
export interface OperationDeclaration {
  /** Owning capability home, e.g. "supratik". */
  capability: string;
  /** Short capability slug used in derived names, e.g. "tik". */
  slug: string;
  /** Operation remainder, e.g. "schedule_create". */
  operation: string;
  /** Immutable consumer binding where the capability declares one. */
  operationId?: string;
  /** Actual API door name (OpenAPI operationId where set). */
  apiName: string;
  /** Actual MCP tool name. */
  mcpName: string;
  /** Canonical derived names (#7843): rename targets, always present. */
  canonicalApiName: string;
  canonicalMcpName: string;
  scope: OperationScope;
  method: OperationMethod;
  /** API path (supravia-SW-10 resource grammar; recorded as-is). */
  path: string;
  description: string;
  /** Field-level Zod contracts, by reference — never copied. */
  inputSchema?: z.ZodTypeAny;
  outputSchema?: z.ZodTypeAny;
  /** Declaration home: "<capability>/...:<EXPORT>" for census traceability. */
  source: string;
}

export interface OperationDeclarationInput {
  capability: string;
  slug: string;
  operation: string;
  operationId?: string;
  /** Omit to derive `api_<slug>_<operation>`; pass the actual name for legacy families. */
  apiName?: string;
  /** Omit to derive `mcp_<slug>_<operation>`; pass the actual name for legacy families. */
  mcpName?: string;
  scope: OperationScope;
  method: OperationMethod;
  path: string;
  description: string;
  inputSchema?: z.ZodTypeAny;
  outputSchema?: z.ZodTypeAny;
  source: string;
}

/** Coded refusal for a malformed declaration (fail at load, not read). */
export class OperationDeclarationError extends Error {
  readonly code = "OPERATION_DECLARATION_INVALID";
  constructor(message: string) {
    super(message);
    this.name = "OperationDeclarationError";
  }
}

const SLUG = /^[a-z][a-z0-9]*$/;
const OPERATION = /^[a-z][a-z0-9_]*$/;

export const canonicalApiNameFor = (slug: string, operation: string): string =>
  `api_${slug}_${operation}`;
export const canonicalMcpNameFor = (slug: string, operation: string): string =>
  `mcp_${slug}_${operation}`;

/**
 * Project one served operation into the SupraReg catalogue.
 * This is a projection, not a definition: the one definition is
 * gateway defineOperation, which generates canonical
 * api_<slug>_<operation>/mcp_<slug>_<operation> names and refuses
 * authored names (no grandfather). Legacy served names recorded
 * here are census remainder until their family migrates; the
 * canonical fields carry the generated target.
 */
export function projectOperation(input: OperationDeclarationInput): OperationDeclaration {
  if (!SLUG.test(input.slug)) {
    throw new OperationDeclarationError(
      `operation declaration: bad slug "${input.slug}" (${input.source})`,
    );
  }
  if (!OPERATION.test(input.operation)) {
    throw new OperationDeclarationError(
      `operation declaration: bad operation "${input.operation}" (${input.source})`,
    );
  }
  if (!input.path.startsWith("/api/v2/")) {
    throw new OperationDeclarationError(
      `operation declaration: path must be under /api/v2/ (supravia-SW-10), got "${input.path}" (${input.source})`,
    );
  }
  if (!input.description.trim()) {
    throw new OperationDeclarationError(
      `operation declaration: empty description (${input.source})`,
    );
  }
  const canonicalApiName = canonicalApiNameFor(input.slug, input.operation);
  const canonicalMcpName = canonicalMcpNameFor(input.slug, input.operation);
  return {
    capability: input.capability,
    slug: input.slug,
    operation: input.operation,
    ...(input.operationId ? { operationId: input.operationId } : {}),
    apiName: input.apiName ?? canonicalApiName,
    mcpName: input.mcpName ?? canonicalMcpName,
    canonicalApiName,
    canonicalMcpName,
    scope: input.scope,
    method: input.method,
    path: input.path,
    description: input.description,
    ...(input.inputSchema ? { inputSchema: input.inputSchema } : {}),
    ...(input.outputSchema ? { outputSchema: input.outputSchema } : {}),
    source: input.source,
  };
}

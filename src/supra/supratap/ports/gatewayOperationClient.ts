/**
 * SupraTap slice D — the one gateway operation client port.
 *
 * Every cross-capability call SupraTap makes is a generated
 * operation invoked by its generated name through the one gateway
 * (SupraVia): api_<slug>_<operation> over REST, mcp_<slug>_<operation>
 * over MCP, identical remainder. No direct imports of another
 * capability, no in-process composition, no private tables.
 *
 * An OperationRef is contract data (capability, slug, operation,
 * generated names, method, path) — the same fields the SupraReg
 * generated operation catalogue publishes. Where a capability's
 * served surface predates generated naming (SupraSet set_*,
 * SupraLin lin_*), the ref records the actual served name and path
 * and marks `generated: false`; it never claims a generated name
 * that does not exist.
 */
import type { ValidatedClaims } from "./validatedClaims";

export interface OperationRef {
  capability: string;
  slug: string;
  operation: string;
  apiName: string;
  mcpName: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Gateway path; `{name}` segments are substituted from input. */
  path: string;
  /** True when the names are generated api_/mcp_ canonical names. */
  generated: boolean;
}

/** Generated operation ref: names and path derived, never authored. */
export function generatedOperationRef(input: {
  capability: string;
  slug: string;
  operation: string;
  method?: OperationRef["method"];
  path?: string;
}): OperationRef {
  const apiName = `api_${input.slug}_${input.operation}`;
  return Object.freeze({
    capability: input.capability,
    slug: input.slug,
    operation: input.operation,
    apiName,
    mcpName: `mcp_${input.slug}_${input.operation}`,
    method: input.method ?? "POST",
    path: input.path ?? `/api/v2/${input.slug}/${apiName}`,
    generated: true,
  });
}

/**
 * Served-but-not-yet-generated operation ref (legacy set_*/lin_*
 * surfaces): records the actual name/path verbatim so the boundary
 * is honest until that capability's definition generates it.
 */
export function servedOperationRef(input: {
  capability: string;
  slug: string;
  operation: string;
  servedName: string;
  method: OperationRef["method"];
  path: string;
}): OperationRef {
  return Object.freeze({
    capability: input.capability,
    slug: input.slug,
    operation: input.operation,
    apiName: input.servedName,
    mcpName: input.servedName,
    method: input.method,
    path: input.path,
    generated: false,
  });
}

export interface GatewayOperationRequest {
  ref: OperationRef;
  input: unknown;
  claims: ValidatedClaims;
  /** Run-state identifiers: operation parameters, never claims. */
  run?: {
    runId?: string;
    jobId?: string;
    scheduleId?: string;
    traceId?: string;
  };
}

export interface GatewayOperationResult<T = unknown> {
  ref: OperationRef;
  status: number;
  data: T;
}

/**
 * The transport port. The host binds one adapter (HTTP to the
 * gateway, MCP client, or an in-host gateway dispatch in tests);
 * SupraTap core depends only on this port.
 */
export interface GatewayOperationClient {
  invoke<T = unknown>(
    request: GatewayOperationRequest,
  ): Promise<GatewayOperationResult<T>>;
}

export class GatewayOperationError extends Error {
  readonly code: string;
  readonly ref: OperationRef;
  readonly status?: number;
  constructor(
    code: string,
    ref: OperationRef,
    message: string,
    status?: number,
  ) {
    super(`${code}: ${ref.apiName} ${message}`);
    this.name = "GatewayOperationError";
    this.code = code;
    this.ref = ref;
    this.status = status;
  }
}

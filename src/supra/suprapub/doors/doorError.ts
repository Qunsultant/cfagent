/**
 * SupraPub door error (#7884, #7579 registry completion slice
 * A): the one coded refusal a registry operation handler
 * throws. The REST generator renders it with its HTTP status;
 * the MCP generator renders it as an error result. Handlers
 * never build a Response — status semantics live here, once,
 * so REST and MCP cannot drift.
 */
export class SupraPubDoorError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "SupraPubDoorError";
    this.status = status;
    this.code = code;
  }
}

/**
 * Per-invocation context only a surface can supply: the
 * ingress throttle and test-injected webhook dependencies for
 * the thin HMAC ingress adapter. Generated REST/MCP calls pass
 * none — HMAC verification and replay protection still run
 * inside the operation handler.
 */
export interface SupraPubDoorContext {
  throttle?: (
    route: string,
    maxRequests: number,
    windowMs: number,
  ) => Response | null;
  webhookDeps?: unknown;
}

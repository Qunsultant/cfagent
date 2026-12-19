/**
 * Issue #7838 — the SupraRes screener service's coded refusal.
 * The service throws; the door (REST or MCP) renders
 * `{ error, code?, ...details }` with `status`. Transport never
 * enters the service: no Request, no path, no header — identity
 * is the resolved userLogin parameter on every method.
 */
export class ScreenerServiceError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    message: string,
    options?: { code?: string; details?: Record<string, unknown> },
  ) {
    super(message);
    this.name = "ScreenerServiceError";
    this.status = status;
    this.code = options?.code;
    this.details = options?.details;
  }

  /** The wire body every door renders for this refusal. */
  toBody(): Record<string, unknown> {
    return {
      error: this.message,
      ...(this.code ? { code: this.code } : {}),
      ...(this.details ?? {}),
    };
  }
}

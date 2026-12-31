/**
 * Issue #1024 P2 — the handler contract (ports & adapters).
 *
 * A handler is a framework-free function: ApiRequest in, ApiResponse
 * out. It imports no framework (`hono`, `chanfana`, `@scalar/*`) — a
 * pin test fails the build if any file under `src/api/handlers/`
 * imports one. The adapter (`src/api/honoAdapter.ts`) is the only
 * framework touchpoint: it mounts contract routes on the one Hono app,
 * resolves the auth context once per request, validates JSON bodies
 * from zod, and maps errors to the one coded shape.
 */
import type { Env } from "../types";
import type { ApiCaller } from "@supra/sec/gateway/resolveApiCaller";

/**
 * The auth context, resolved once per request by the adapter with
 * `resolveApiCaller` — session first, then a tenant-bound service
 * token, exactly the order the `/api/*` fallthrough uses. The caller
 * carries the wired session (`session`) when it is a session, and
 * null for a service-token caller. Handlers read identity from here
 * and never re-resolve auth: a second `requireAuth` would repeat the
 * session touch.
 */
export interface ApiAuthContext {
  caller: ApiCaller | null;
}

/**
 * The framework-independent request. `body` is the parsed + zod
 * validated JSON body when the route declares a request schema, and
 * undefined otherwise. `env` is the Worker's bindings, passed through
 * unchanged — Durable Object bindings are `env` properties; the
 * adapter never reads, wraps, or forwards them.
 */
export interface ApiRequest {
  method: string;
  path: string;
  /** Hono path params (`:id` segments). */
  params: Record<string, string>;
  query: URLSearchParams;
  headers: Headers;
  /** The incoming request, untouched. */
  raw: Request;
  body: unknown;
  auth: ApiAuthContext;
  env: Env;
  waitUntil?: (promise: Promise<unknown>) => void;
}

/** The framework-independent response: JSON body + status + headers. */
export interface ApiResponse {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

export type ApiHandler = (req: ApiRequest) => Promise<ApiResponse>;

/** Build an ApiResponse without a constructor. */
export function apiJson(
  status: number,
  body: unknown,
  headers?: Record<string, string>,
): ApiResponse {
  return { status, body, headers };
}

/**
 * A coded failure: the adapter maps it to
 * `{ ok: false, code, error }` with this status. Handlers throw it
 * instead of writing their own error envelope.
 */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

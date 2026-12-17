/**
 * Shared stateless Worker API dispatch utilities (#6854, Epic #6853).
 *
 * Replaces the `/api/*` Durable Object catch-all forwarder's request
 * normalization, caller authentication, and best-effort D1 audit sink
 * so extracted `/api/*` domain routers execute 100% in the Worker + D1
 * (`AGENT_DB`) with zero Durable Object dependency.
 */
import type { Env } from "../../types";
import { resolveApiCaller } from "@supra/sec/doors/resolveApiCaller";
import { unauthorizedJson } from "./apiRefusals";
import { auditEventPort } from "../../data/createAuditEventPorts";
import { createObservabilitySink } from "../../observability/createObservabilityPorts";
import { createStructuredLogger } from "../../observability/structuredLogger";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "server/routes/workerApiDispatch",
});

export interface AuthenticatedWorkerApiCall {
  ok: true;
  userLogin: string;
  principalKind: "session" | "api-key" | "service-token";
  subPath: string;
  normalizedRequest: Request;
}

export type WorkerApiAuthResult =
  | AuthenticatedWorkerApiCall
  | { ok: false; response: Response };

/**
 * Authenticates an `/api/*` Worker request via `resolveApiCaller` and
 * returns a normalized `Request` whose URL path has `/api` stripped and
 * whose `x-user-login` / `x-principal-kind` headers are server-set.
 */
export async function authenticateWorkerApiRequest(
  request: Request,
  env: Env,
  url: URL,
  path: string,
): Promise<WorkerApiAuthResult> {
  const caller = await resolveApiCaller(request, env);
  if (!caller) {
    return { ok: false, response: unauthorizedJson() };
  }
  const subPath = path.replace(/^\/api/, "") || "/";
  const targetUrl = new URL(subPath + url.search, "https://worker.internal");
  // #7523: OpenAPI routes validate (and so consume) the JSON body
  // before the handler authenticates. Building the normalized
  // request from that disturbed stream throws ("This ReadableStream
  // is disturbed..."), refusing Run Now. When the body is already
  // read, the handler owns it via c.req.valid — normalize headers
  // and URL only. An unread body still carries through.
  const normalizedRequest = request.bodyUsed
    ? new Request(targetUrl, { method: request.method, headers: request.headers })
    : new Request(targetUrl, request);
  normalizedRequest.headers.delete("x-user-login");
  normalizedRequest.headers.delete("x-principal-kind");
  normalizedRequest.headers.set("x-user-login", caller.userLogin);
  normalizedRequest.headers.set("x-principal-kind", caller.principalKind);

  return {
    ok: true,
    userLogin: caller.userLogin,
    principalKind: caller.principalKind as "session" | "api-key" | "service-token",
    subPath,
    normalizedRequest,
  };
}

/**
 * Creates a best-effort D1 audit writer (`auditEventPort(env)`) for
 * Worker-hosted `/api/*` handlers, scheduled via `executionWaiter`
 * (`ctx.waitUntil`) when provided.
 */
export function createWorkerAuditFn(
  env: Env,
  sessionId: string,
  executionWaiter?: (promise: Promise<unknown>) => void,
): (type: string, agent: string, payload?: Record<string, unknown>) => void {
  return (type: string, agent: string, payload?: Record<string, unknown>) => {
    const work = (async () => {
      try {
        const port = await auditEventPort(
          env as unknown as { AGENT_DB?: unknown },
        );
        if (!port) return;
        await port.create({
          id: crypto.randomUUID(),
          sessionId,
          type,
          agent: agent as any,
          payload: payload ?? {},
          createdAt: new Date().toISOString(),
        });
      } catch (err) {
        structuredLog.warn("worker_api.audit_failed", {
          type,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();
    if (executionWaiter) {
      executionWaiter(work);
    }
  };
}

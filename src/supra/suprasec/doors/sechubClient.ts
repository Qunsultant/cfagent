/**
 * SecHub standalone client port (#7781): the one door through
 * which SupraHub consumes the independently deployable SecHub
 * service when SECHUB_MODE=standalone.
 *
 * Fail-closed throughout: unconfigured (no base URL / internal
 * token) or unreachable SecHub refuses 503 with a named code —
 * never a silent fallback to the in-process doors, which would
 * split session/membership state across two D1 databases.
 * In-process mode (the default) returns null and SupraHub
 * dispatches the doors itself, unchanged.
 */
import {
  sechubConfig,
  sechubUnconfigured,
  type SechubConfig,
} from "../../../config/sechubModes";

/** Security paths owned by SecHub in standalone mode. */
export const SECHUB_PATH_PREFIXES = [
  "/login",
  "/auth/",
  "/.well-known/oauth-client-id-metadata-document",
  "/api/v2/sec/",
  "/api/v2/me",
  "/api/v2/tokens/",
  "/api/v2/auth/",
] as const;

export function isSechubPath(path: string): boolean {
  return SECHUB_PATH_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(prefix),
  );
}

function refuse(code: string): Response {
  return Response.json({ ok: false, code, error: code }, { status: 503 });
}

/**
 * Proxy one security request to standalone SecHub, injecting the
 * internal token. Returns null in in-process mode (caller
 * dispatches locally); a 503 refusal when standalone is
 * unconfigured or SecHub is unreachable.
 */
export async function proxyToSechub(
  request: Request,
  env: Record<string, string | undefined>,
  fetchFn: typeof fetch = fetch,
): Promise<Response | null> {
  const cfg = sechubConfig(env);
  if (cfg.mode !== "standalone") return null;
  if (sechubUnconfigured(cfg)) return refuse("SECHUB_UNCONFIGURED");
  const url = new URL(request.url);
  const target = new URL(url.pathname + url.search, cfg.baseUrl);
  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.set("x-sechub-internal-token", cfg.internalToken!);
  try {
    return await fetchFn(target, {
      method: request.method,
      headers,
      body: ["GET", "HEAD"].includes(request.method)
        ? undefined
        : await request.arrayBuffer(),
      signal: AbortSignal.timeout(cfg.timeoutMs),
      redirect: "manual",
    });
  } catch {
    return refuse("SECHUB_UNAVAILABLE");
  }
}

/**
 * SupraHub ingress hook: in standalone mode, security paths proxy
 * to SecHub (fail-closed 503); every other path, and every path
 * in in-process mode, returns null for local dispatch.
 */
export async function proxySechubPathIfStandalone(
  request: Request,
  env: Record<string, string | undefined>,
  fetchFn: typeof fetch = fetch,
): Promise<Response | null> {
  if (!isSechubPath(new URL(request.url).pathname)) return null;
  return proxyToSechub(request, env, fetchFn);
}

export interface RemoteSessionResolution {
  ok: true;
  authenticated: boolean;
  userLogin: string | null;
  principalKind: string | null;
  /** #8463: the cookie candidate that actually resolved (internal
   * door only; the caller re-issues that cookie). Null when no
   * session resolved. */
  sessionId: string | null;
  session: {
    githubLogin: string;
    githubName: string;
    githubAvatar: string;
    /** #8463: real SessionData fields carried verbatim so the
     * consumer maps the verdict without inventing values. */
    createdAt: number;
    firstCreatedAt?: number;
    internalUserId?: string;
    providerIssuer?: string;
    providerSubject?: string;
    authTimeMs?: number;
    lastActivityMs?: number;
    sessionVersion?: number;
  } | null;
}

/**
 * Length-checked constant-time comparison for the internal
 * token — the one implementation, shared by the SecHub entry
 * gate and the authority-side check in doors/auth.ts (#8463).
 */
export function sechubInternalTokenMatches(
  presented: string | null,
  expected: string | undefined,
): boolean {
  if (!presented || !expected || presented.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= presented.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Resolve a caller's session against standalone SecHub
 * (POST /api/v2/sec/session/resolve) without SupraHub ever
 * reading SecHub's session store. Throws a coded error
 * (SECHUB_UNCONFIGURED / SECHUB_UNAVAILABLE) — fail-closed,
 * never an unauthenticated verdict on transport failure.
 */
export async function sessionRemoteVerdict(
  headers: Headers,
  env: Record<string, string | undefined>,
  fetchFn: typeof fetch = fetch,
): Promise<RemoteSessionResolution> {
  const cfg: SechubConfig = sechubConfig(env);
  if (sechubUnconfigured(cfg)) {
    throw Object.assign(new Error("SECHUB_UNCONFIGURED"), {
      code: "SECHUB_UNCONFIGURED",
    });
  }
  let res: Response;
  try {
    res = await fetchFn(new URL("/api/v2/sec/session/resolve", cfg.baseUrl), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-sechub-internal-token": cfg.internalToken!,
      },
      body: JSON.stringify({
        cookie: headers.get("cookie") ?? "",
        authorization: headers.get("authorization") ?? "",
      }),
      signal: AbortSignal.timeout(cfg.timeoutMs),
    });
  } catch {
    throw Object.assign(new Error("SECHUB_UNAVAILABLE"), {
      code: "SECHUB_UNAVAILABLE",
    });
  }
  if (!res.ok) {
    throw Object.assign(new Error("SECHUB_UNAVAILABLE"), {
      code: "SECHUB_UNAVAILABLE",
    });
  }
  return (await res.json()) as RemoteSessionResolution;
}

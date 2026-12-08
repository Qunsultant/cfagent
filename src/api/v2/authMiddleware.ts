/**
 * Single auth & error-envelope helpers for the unified v2 Hono composition root
 * (#7347 / #7348). Resolves session cookie, `cfk_` API key, OR `jose` JWT once
 * per request.
 */
import type { MiddlewareHandler } from "hono";
import type { Env } from "../../types";
import { resolveApiCaller } from "../../server/resolveApiCaller";
import { verifyV2Jwt } from "../../security/v2/tokenService";

type ResolvedCaller = NonNullable<Awaited<ReturnType<typeof resolveApiCaller>>>;

export interface V2CallerState {
  userLogin: string;
  principalKind: "session" | "service-token" | "api-key" | "bearer-jwt";
  session: ResolvedCaller["session"];
}

export type V2HonoEnv = {
  Bindings: Env;
  Variables: {
    caller: V2CallerState | null;
  };
};

export function getV2SigningSecret(env: Env | undefined): string | undefined {
  const raw = env as unknown as Record<string, unknown> | undefined;
  const candidate =
    (typeof raw?.V2_TOKEN_SECRET === "string" && raw.V2_TOKEN_SECRET) ||
    (typeof raw?.SESSION_SECRET === "string" && raw.SESSION_SECRET) ||
    undefined;
  return candidate;
}

/** Resolve caller identity once per request; leaves `caller` null when unauthenticated. */
export const attachV2CallerMiddleware: MiddlewareHandler<V2HonoEnv> = async (c, next) => {
  const resolved = await resolveApiCaller(c.req.raw, c.env).catch(() => null);
  if (resolved) {
    c.set("caller", {
      userLogin: resolved.userLogin,
      principalKind: resolved.principalKind,
      session: resolved.session,
    });
    return next();
  }

  const authHeader = c.req.header("authorization") || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    const secret = getV2SigningSecret(c.env);
    if (token && secret) {
      try {
        const verified = await verifyV2Jwt({ secret, token });
        if (verified.subject) {
          c.set("caller", {
            userLogin: verified.subject,
            principalKind: "bearer-jwt",
            session: null,
          });
          return next();
        }
      } catch {
        // Invalid/expired bearer token leaves caller unauthenticated (fail-closed).
      }
    }
  }

  c.set("caller", null);
  return next();
};

export const UNAUTHENTICATED_V2_BODY = {
  ok: false as const,
  code: "unauthenticated",
  error: "Authentication is required.",
};

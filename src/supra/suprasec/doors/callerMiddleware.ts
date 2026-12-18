/**
 * Single auth & error-envelope helpers for the unified v2 Hono composition root
 * (#7347 / #7348). Resolves session cookie, `cfk_` API key, OR `jose` JWT once
 * per request.
 */
import type { MiddlewareHandler } from "hono";
import type { Env } from "../../../types";
import { verifyApiKey } from "@supra/sec/identity/apiKeys";
import { resolveApiCaller } from "./resolveApiCaller";
import { verifyV2Jwt } from "@supra/sec/crypto/tokenService";
import { buildAdminOverview } from "./iaaaAdminOverview";
import { createWiredAuditStore } from "@supra/sec/audit/iaaaAuditStore";
import { createD1FamilyKvForEnv } from "@supra/sec/adapters/d1GenesisMarkerKv";
import { resolveIaaaTenant } from "./iaaaGithubEndToEnd";
import { wiredMembershipStore } from "@supra/sec/sessions/session";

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
    // #7865: cfk_ API keys resolve on unified /mcp/v2 (legacy /mcp removed).
    if (token.startsWith("cfk_")) {
      const verified = await verifyApiKey(c.env, token).catch(() => null);
      if (verified) {
        c.set("caller", { userLogin: verified.login, principalKind: "api-key", session: null, scopes: ["mcp:read", "mcp:write"] });
        await next();
        return;
      }
    }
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

/**
 * #7577 (Thin Orchestrator slice 3, #7456) — platform-admin
 * membership for v2 callers, live-checked, fail-closed. Shared by
 * the SupraSet/SupraSec v2 routes and MCP tools (one implementation).
 * Ported from src/api/v2/authMiddleware.ts in the #7780 rebase.
 */
export async function isV2PlatformAdmin(
  env: Env,
  internalUserId: string | undefined,
): Promise<boolean> {
  if (!internalUserId) return false;
  try {
    const overview = await buildAdminOverview(
      {
        membershipStore: wiredMembershipStore(env),
        auditStore: createWiredAuditStore(env),
        kv: createD1FamilyKvForEnv(env),
        tenantId: resolveIaaaTenant(env),
        nowMs: Date.now(),
      },
      { callerInternalUserId: internalUserId },
    );
    return overview.allowed;
  } catch {
    return false;
  }
}

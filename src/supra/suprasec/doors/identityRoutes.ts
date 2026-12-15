/**
 * Identity & `jose` JWT signing/verification routes on the unified v2 OpenAPIHono
 * app (#7348 / #7349).
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { getProviderByIssuer } from "@supra/sec/identity/providers";
import { signV2Jwt, verifyV2Jwt } from "@supra/sec/crypto/tokenService";
import {
  getV2SigningSecret,
  UNAUTHENTICATED_V2_BODY,
  type V2HonoEnv,
} from "./callerMiddleware";
import {
  V2ErrorSchema,
  V2MeResponseSchema,
  V2TokenSignRequestSchema,
  V2TokenSignResponseSchema,
  V2TokenVerifyRequestSchema,
  V2TokenVerifyResponseSchema,
} from "../../../api/v2/schemas";

export function registerV2IdentityRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  app.openapi(
    createRoute({
      method: "get",
      path: "/api/v2/me",
      tags: ["Identity"],
      summary: "Get resolved v2 caller status",
      description: "Returns caller identity resolved via session cookie, cfk_ API key, or jose Bearer JWT.",
      responses: {
        200: {
          description: "Resolved caller state",
          content: { "application/json": { schema: V2MeResponseSchema } },
        },
      },
    }),
    (c) => {
      const caller = c.get("caller");
      if (!caller) {
        return c.json(
          {
            authenticated: false,
            userLogin: null,
            principalKind: null,
            provider: null,
          },
          200,
        );
      }
      const p = caller.session?.internalUserId
        ? getProviderByIssuer(caller.session.providerIssuer)
        : null;
      return c.json(
        {
          authenticated: true,
          userLogin: caller.userLogin,
          login: caller.session?.githubLogin ?? caller.userLogin,
          name: caller.session?.githubName ?? null,
          avatar: caller.session?.githubAvatar ?? null,
          ...(caller.session?.internalUserId
            ? { internalUserId: caller.session.internalUserId }
            : {}),
          principalKind: caller.principalKind,
          provider: p
            ? { id: p.providerId, name: p.displayName ?? p.providerId, issuer: p.issuer }
            : null,
        },
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/api/v2/tokens/sign",
      tags: ["Identity"],
      summary: "Mint a short-lived HS256 JWT with jose",
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: V2TokenSignRequestSchema } },
        },
      },
      responses: {
        200: {
          description: "Signed JWT",
          content: { "application/json": { schema: V2TokenSignResponseSchema } },
        },
        401: { description: "Unauthenticated", content: { "application/json": { schema: V2ErrorSchema } } },
        503: { description: "Signing secret not configured", content: { "application/json": { schema: V2ErrorSchema } } },
      },
    }),
    async (c) => {
      const caller = c.get("caller");
      if (!caller) return c.json(UNAUTHENTICATED_V2_BODY, 401);
      const secret = getV2SigningSecret(c.env);
      if (!secret) {
        return c.json(
          { ok: false as const, code: "token_secret_unconfigured", error: "V2_TOKEN_SECRET / SESSION_SECRET is not configured." },
          503,
        );
      }
      const body = c.req.valid("json");
      const signed = await signV2Jwt({
        secret,
        subject: body.subject,
        ttlSeconds: body.ttlSeconds,
        claims: { ...(body.claims ?? {}), mintedBy: caller.userLogin },
      });
      return c.json({ ok: true as const, ...signed }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/api/v2/tokens/verify",
      tags: ["Identity"],
      summary: "Verify an HS256 JWT with jose",
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: V2TokenVerifyRequestSchema } },
        },
      },
      responses: {
        200: {
          description: "Verified JWT claims",
          content: { "application/json": { schema: V2TokenVerifyResponseSchema } },
        },
        401: { description: "Invalid or expired token", content: { "application/json": { schema: V2ErrorSchema } } },
        503: { description: "Signing secret not configured", content: { "application/json": { schema: V2ErrorSchema } } },
      },
    }),
    async (c) => {
      const secret = getV2SigningSecret(c.env);
      if (!secret) {
        return c.json(
          { ok: false as const, code: "token_secret_unconfigured", error: "V2_TOKEN_SECRET / SESSION_SECRET is not configured." },
          503,
        );
      }
      const body = c.req.valid("json");
      try {
        const verified = await verifyV2Jwt({ secret, token: body.token });
        return c.json(
          {
            ok: true as const,
            subject: verified.subject,
            issuer: verified.issuer,
            expiresAtIso: verified.expiresAtIso,
            claims: verified.claims,
          },
          200,
        );
      } catch {
        return c.json(
          { ok: false as const, code: "invalid_token", error: "Token signature or claims invalid." },
          401,
        );
      }
    },
  );
}

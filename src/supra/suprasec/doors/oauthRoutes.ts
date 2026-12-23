/**
 * OAuth 2.0 / OIDC PKCE start route backed by `oauth4webapi` + `jose` (#7348 / #7349).
 */
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { buildOAuthPkceStart } from "@supra/sec/identity/oauthClient";
import { getV2SigningSecret, type V2HonoEnv } from "./callerMiddleware";
import {
  V2ErrorSchema,
  V2OAuthStartBodySchema,
  V2OAuthStartParamsSchema,
  V2OAuthStartResponseSchema,
} from "../../../api/v2/schemas";

function getProviderClientId(env: unknown, provider: "github" | "google"): string | undefined {
  const rec = (env ?? {}) as Record<string, unknown>;
  const key = provider === "github" ? "GITHUB_CLIENT_ID" : "GOOGLE_CLIENT_ID";
  const val = rec[key];
  return typeof val === "string" && val.trim().length > 0 ? val.trim() : undefined;
}

export function registerV2OAuthRoutes(app: OpenAPIHono<V2HonoEnv>): void {
  app.openapi(
    createRoute({
      method: "post",
      path: "/api/v2/auth/oauth/{provider}/start",
      tags: ["Auth"],
      summary: "Start an OAuth 2.0 PKCE flow via oauth4webapi + jose",
      description:
        "Builds a PKCE S256 authorization URL and jose-signed state JWT for GitHub or Google OAuth 2.0 without touching legacy auth.ts routes.",
      request: {
        params: V2OAuthStartParamsSchema,
        body: {
          required: true,
          content: { "application/json": { schema: V2OAuthStartBodySchema } },
        },
      },
      responses: {
        200: {
          description: "Authorization URL & signed state created",
          content: { "application/json": { schema: V2OAuthStartResponseSchema } },
        },
        400: { description: "Invalid request", content: { "application/json": { schema: V2ErrorSchema } } },
        503: { description: "OAuth provider or state secret unconfigured", content: { "application/json": { schema: V2ErrorSchema } } },
      },
    }),
    async (c) => {
      const { provider } = c.req.valid("param");
      const body = c.req.valid("json");
      const clientId = getProviderClientId(c.env, provider);
      const stateSecret = getV2SigningSecret(c.env);
      if (!clientId || !stateSecret) {
        return c.json(
          {
            ok: false as const,
            code: "oauth_unconfigured",
            error: `OAuth provider "${provider}" client id or signing secret is not configured.`,
          },
          503,
        );
      }

      const started = await buildOAuthPkceStart({
        provider,
        clientId,
        redirectUri: body.redirectUri,
        stateSecret,
        scope: body.scope,
      });
      return c.json({ ok: true as const, ...started }, 200);
    },
  );
}

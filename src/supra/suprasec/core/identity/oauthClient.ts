/**
 * OAuth 2.0 / OIDC PKCE helper backed by `oauth4webapi` (`panva`, MIT, zero deps)
 * and `jose`-signed stateless PKCE `state` tokens (#7348).
 * Replaces deprecated `arctic` while keeping legacy OAuth 1.0a broker flows out of scope.
 */
import * as oauth from "oauth4webapi";
import { getV2FoundationConfig } from "../../../../config/v2Config";
import { signV2Jwt } from "../crypto/tokenService";

export type SupportedV2OAuthProvider = "github" | "google";

interface ProviderEndpoints {
  issuer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  defaultScope: string;
}

const PROVIDER_ENDPOINTS: Record<SupportedV2OAuthProvider, ProviderEndpoints> = {
  github: {
    issuer: "https://github.com/login/oauth",
    authorizationEndpoint: "https://github.com/login/oauth/authorize",
    tokenEndpoint: "https://github.com/login/oauth/access_token",
    defaultScope: "read:user user:email",
  },
  google: {
    issuer: "https://accounts.google.com",
    authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: "https://oauth2.googleapis.com/token",
    defaultScope: "openid email profile",
  },
};

export interface BuildOAuthStartInput {
  provider: SupportedV2OAuthProvider;
  clientId: string;
  redirectUri: string;
  stateSecret: string;
  scope?: string;
}

export interface BuildOAuthStartResult {
  provider: SupportedV2OAuthProvider;
  authorizationUrl: string;
  stateToken: string;
  codeChallengeMethod: "S256";
  expiresAtIso: string;
}

/**
 * Build a PKCE S256 authorization URL with `oauth4webapi` and bind the PKCE
 * `code_verifier` + `provider` inside a short-lived `jose` JWT `state`.
 */
export async function buildOAuthPkceStart(
  input: BuildOAuthStartInput,
): Promise<BuildOAuthStartResult> {
  const cfg = getV2FoundationConfig();
  const meta = PROVIDER_ENDPOINTS[input.provider];
  const codeVerifier = oauth.generateRandomCodeVerifier();
  const codeChallenge = await oauth.calculatePKCECodeChallenge(codeVerifier);

  const signedState = await signV2Jwt({
    secret: input.stateSecret,
    subject: `oauth_pkce:${input.provider}`,
    ttlSeconds: cfg.oauthStateTtlSeconds,
    claims: {
      provider: input.provider,
      redirectUri: input.redirectUri,
      codeVerifier,
    },
  });

  const authUrl = new URL(meta.authorizationEndpoint);
  authUrl.searchParams.set("client_id", input.clientId);
  authUrl.searchParams.set("redirect_uri", input.redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", input.scope?.trim() || meta.defaultScope);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("state", signedState.token);

  return {
    provider: input.provider,
    authorizationUrl: authUrl.toString(),
    stateToken: signedState.token,
    codeChallengeMethod: "S256",
    expiresAtIso: signedState.expiresAtIso,
  };
}

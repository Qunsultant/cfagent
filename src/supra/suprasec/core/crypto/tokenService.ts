/**
 * Portable `jose`-backed token signing, verification, and HMAC webhook port
 * for the v2 foundation (#7348). Fails closed when secret material is missing.
 */
import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import { getV2FoundationConfig } from "../../../../config/v2Config";

export interface V2SignedTokenResult {
  token: string;
  issuer: string;
  audience: string;
  expiresAtIso: string;
}

export interface V2VerifiedTokenResult {
  subject: string;
  issuer: string;
  audience: string | string[];
  claims: Record<string, unknown>;
  expiresAtIso: string | null;
}

function encodeSecretKey(secret: string | undefined): Uint8Array<ArrayBuffer> {
  if (!secret || secret.trim().length < 16) {
    throw new Error("v2_token_secret_unconfigured: signing secret must be at least 16 characters.");
  }
  const src = new TextEncoder().encode(secret.trim());
  const copy = new Uint8Array(new ArrayBuffer(src.byteLength));
  copy.set(src);
  return copy;
}

/** Sign a short-lived HS256 JWT using `jose` (`SignJWT`). */
export async function signV2Jwt(params: {
  secret: string | undefined;
  subject: string;
  claims?: Record<string, unknown>;
  ttlSeconds?: number;
  issuer?: string;
  audience?: string;
}): Promise<V2SignedTokenResult> {
  const cfg = getV2FoundationConfig();
  const key = encodeSecretKey(params.secret);
  const ttl = params.ttlSeconds ?? cfg.tokenTtlSeconds;
  const issuer = params.issuer ?? cfg.tokenIssuer;
  const audience = params.audience ?? cfg.tokenAudience;
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + ttl;

  const token = await new SignJWT({ ...(params.claims ?? {}) })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(params.subject)
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt(nowSec)
    .setExpirationTime(expSec)
    .sign(key);

  return {
    token,
    issuer,
    audience,
    expiresAtIso: new Date(expSec * 1000).toISOString(),
  };
}

/** Verify an HS256 JWT using `jose` (`jwtVerify`), enforcing issuer & audience. */
export async function verifyV2Jwt(params: {
  secret: string | undefined;
  token: string;
  issuer?: string;
  audience?: string;
}): Promise<V2VerifiedTokenResult> {
  const cfg = getV2FoundationConfig();
  const key = encodeSecretKey(params.secret);
  const issuer = params.issuer ?? cfg.tokenIssuer;
  const audience = params.audience ?? cfg.tokenAudience;

  const verified = await jwtVerify(params.token, key, { issuer, audience });
  const payload: JWTPayload = verified.payload;
  const reserved = new Set(["iss", "sub", "aud", "exp", "nbf", "iat", "jti"]);
  const claims: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (!reserved.has(k)) claims[k] = v;
  }

  return {
    subject: String(payload.sub ?? ""),
    issuer: String(payload.iss ?? issuer),
    audience: (payload.aud as string | string[]) ?? audience,
    claims,
    expiresAtIso: typeof payload.exp === "number" ? new Date(payload.exp * 1000).toISOString() : null,
  };
}

/** Compute an HMAC-SHA256 hex digest using standard Web Crypto (`jose` sibling). */
export async function signWebhookHmacHex(secret: string | undefined, rawBody: string): Promise<string> {
  const keyBytes = encodeSecretKey(secret);
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(rawBody));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

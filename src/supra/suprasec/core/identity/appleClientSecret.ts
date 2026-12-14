/**
 * #2686 / #7352 — Sign in with Apple's client-secret JWT (ES256 via `jose`).
 *
 * Apple requires an ES256-signed client-secret JWT minted on demand from the
 * owner-set `.p8` key (`APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`,
 * `APPLE_CLIENT_ID`). Delegated to `jose` (`importPKCS8`, `SignJWT`, `decodeJwt`)
 * instead of custom WebCrypto PEM/DER/base64url helpers.
 */
import { decodeJwt, importPKCS8, SignJWT } from "jose";

export const APPLE_AUDIENCE = "https://appleid.apple.com";
export const APPLE_CLIENT_SECRET_MAX_TTL_SECONDS = 6 * 30 * 24 * 60 * 60;
export const APPLE_CLIENT_SECRET_DEFAULT_TTL_SECONDS = 24 * 60 * 60;
export const APPLE_CLIENT_SECRET_EXPIRING_SOON_DAYS = 30;

export interface MintAppleClientSecretInput {
  teamId: string;
  keyId: string;
  /** PEM-encoded PKCS#8 .p8 private key (owner-set secret). */
  privateKeyPem: string;
  /** Service ID — the OAuth client_id. */
  clientId: string;
  nowMs: number;
  /** Seconds until expiry. Default 1 day; clamped to Apple's 6-month maximum. */
  ttlSeconds?: number;
}

/**
 * Mint an Apple client-secret JWT using `jose`. Throws on missing inputs or
 * an unimportable key so callers fail closed.
 */
export async function mintAppleClientSecret(input: MintAppleClientSecretInput): Promise<string> {
  const { teamId, keyId, privateKeyPem, clientId, nowMs } = input;
  if (!teamId || !keyId || !privateKeyPem || !clientId) {
    throw new Error("Apple client-secret inputs are incomplete");
  }
  const ttl = Math.min(
    Math.max(Math.floor(input.ttlSeconds ?? APPLE_CLIENT_SECRET_DEFAULT_TTL_SECONDS), 1),
    APPLE_CLIENT_SECRET_MAX_TTL_SECONDS,
  );
  const key = await importPKCS8(privateKeyPem, "ES256");
  const iat = Math.floor(nowMs / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: keyId, typ: "JWT" })
    .setIssuer(teamId)
    .setIssuedAt(iat)
    .setExpirationTime(iat + ttl)
    .setAudience(APPLE_AUDIENCE)
    .setSubject(clientId)
    .sign(key);
}

export type AppleClientSecretExpiryStatus = "ok" | "expiring-soon" | "expired" | "invalid";

export interface AppleClientSecretExpiry {
  status: AppleClientSecretExpiryStatus;
  expiresAtMs?: number;
  daysRemaining?: number;
}

/**
 * Classify a (possibly operator-minted) Apple client-secret JWT by
 * expiry: "expiring-soon" under 30 days, "expired" at or past exp,
 * "invalid" when the token has no parseable numeric exp.
 */
export function getAppleClientSecretExpiry(jwt: string, nowMs: number): AppleClientSecretExpiry {
  let exp: unknown;
  try {
    exp = decodeJwt(jwt).exp;
  } catch {
    return { status: "invalid" };
  }
  if (typeof exp !== "number" || !Number.isFinite(exp)) {
    return { status: "invalid" };
  }
  const expiresAtMs = exp * 1000;
  const daysRemaining = (expiresAtMs - nowMs) / (24 * 60 * 60 * 1000);
  if (daysRemaining <= 0) return { status: "expired", expiresAtMs, daysRemaining };
  if (daysRemaining < APPLE_CLIENT_SECRET_EXPIRING_SOON_DAYS) {
    return { status: "expiring-soon", expiresAtMs, daysRemaining };
  }
  return { status: "ok", expiresAtMs, daysRemaining };
}

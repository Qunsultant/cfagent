/**
 * Issue #7126 (#6803 Credentials family) — field-level
 * encryption for security state at rest, the #6819 seam
 * applied to the broker `token_set_json` field.
 *
 * One encryption service, one key-management path:
 *  - The key comes from a Cloudflare secret — never
 *    hardcoded, never in code or config files. The secret
 *    name is IAAA_FIELD_ENCRYPTION_KEY (the owner sets it:
 *    `wrangler secret put IAAA_FIELD_ENCRYPTION_KEY`); the
 *    value is base64 or base64url of 32 random bytes
 *    (AES-256-GCM).
 *  - Encryption/decryption run in the Worker (stateless,
 *    per-request, WebCrypto AES-GCM) — never in a DO.
 *  - The envelope is versioned (`v`, `kid`, `iv`, `ct`) so
 *    keys rotate without a data migration: `kid` is the
 *    fingerprint of the key that encrypted the row (the
 *    first 8 bytes of its SHA-256, base64url) — an absolute
 *    identifier, never a relative slot name (a relative
 *    "current" would go stale the moment the key rotates).
 *    A retired key is kept as
 *    IAAA_FIELD_ENCRYPTION_KEY_PREVIOUS for decrypt only;
 *    decrypt matches the row's fingerprint against the
 *    configured keys, so old rows keep decrypting and
 *    re-encrypt under the current key on their next write;
 *    no bulk rewrite, no row migration.
 *
 * Fail-closed, never silent: a missing or malformed current
 * key makes encrypt() throw CREDENTIAL_ENCRYPTION_KEY_MISSING
 * (broker-token writes refuse rather than store plaintext);
 * a missing previous key makes decrypt of a "previous" row
 * throw CREDENTIAL_ENCRYPTION_KEY_UNAVAILABLE. There is no
 * fallback key and no plaintext path. Decrypt of a malformed
 * envelope or a failed authentication throws
 * CREDENTIAL_DECRYPT_FAILED — the caller treats the row as
 * absent/corrupt (the broker adapters return null so a
 * corrupt candidate never blocks a healthy fallback), never
 * as a readable token.
 *
 * Scope: this seam encrypts the broker token set ONLY.
 * Service tokens and API keys need NO encryption (SHA-256
 * hash only — the secret itself is never stored). Agent
 * grants/delegations need NO encryption (authorization data,
 * not secrets).
 */

export const FIELD_ENCRYPTION_KEY_SECRET_NAME =
  "IAAA_FIELD_ENCRYPTION_KEY";
export const FIELD_ENCRYPTION_PREVIOUS_KEY_SECRET_NAME =
  "IAAA_FIELD_ENCRYPTION_KEY_PREVIOUS";

/** Named failure: no usable current key for encryption. */
export const CREDENTIAL_ENCRYPTION_KEY_MISSING =
  "CREDENTIAL_ENCRYPTION_KEY_MISSING";
/** Named failure: the row's key (previous) is not configured. */
export const CREDENTIAL_ENCRYPTION_KEY_UNAVAILABLE =
  "CREDENTIAL_ENCRYPTION_KEY_UNAVAILABLE";
/** Named failure: the envelope is malformed or unauthentic. */
export const CREDENTIAL_DECRYPT_FAILED = "CREDENTIAL_DECRYPT_FAILED";

export const FIELD_ENCRYPTION_VERSION = 1;

const AES_GCM_IV_BYTES = 12;
const AES_GCM_KEY_BYTES = 32;

interface FieldEncryptionEnvelope {
  v: number;
  /** Fingerprint of the encrypting key (first 8 bytes of its SHA-256, base64url). */
  kid: string;
  iv: string;
  ct: string;
}

function base64Encode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64Decode(value: string): Uint8Array | null {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

function keyMissingError(): Error {
  return new Error(
    `${CREDENTIAL_ENCRYPTION_KEY_MISSING}: ${FIELD_ENCRYPTION_KEY_SECRET_NAME} is not configured; ` +
      `broker token writes fail closed — set the secret with \`wrangler secret put ${FIELD_ENCRYPTION_KEY_SECRET_NAME}\``,
  );
}

function previousKeyUnavailableError(): Error {
  return new Error(
    `${CREDENTIAL_ENCRYPTION_KEY_UNAVAILABLE}: a broker token encrypted under a retired key cannot be decrypted because ` +
      `no configured key matches its fingerprint; set ${FIELD_ENCRYPTION_PREVIOUS_KEY_SECRET_NAME} to the retired key value to restore those rows`,
  );
}

function decryptFailedError(): Error {
  return new Error(
    `${CREDENTIAL_DECRYPT_FAILED}: the broker token envelope could not be decrypted (malformed envelope or authentication failure)`,
  );
}

async function importKey(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw.buffer as ArrayBuffer, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

function parseKeyMaterial(secret: string | undefined): Uint8Array | null {
  if (typeof secret !== "string" || secret.trim() === "") return null;
  const raw = base64Decode(secret.trim());
  if (!raw || raw.length !== AES_GCM_KEY_BYTES) return null;
  return raw;
}

/**
 * The field-encryption service for one env. Key material is
 * parsed lazily per operation (the env object is the live
 * source — a rotated secret takes effect on the next call
 * without a restart). The imported CryptoKey is cached per
 * kind and re-imported when the env's secret value changes;
 * the cache holds only the derived CryptoKey handle plus the
 * env string it was derived from (the env already holds that
 * string — no new copy of the secret is made). The key
 * fingerprint (first 8 bytes of the key's SHA-256, base64url)
 * is cached the same way: it is the envelope's `kid`, and
 * decrypt matches a row's `kid` against the configured keys'
 * fingerprints, so rotation never orphans a row.
 */
export class FieldEncryptionService {
  private cachedCurrent: {
    raw: string;
    key: Promise<CryptoKey>;
    fingerprint: Promise<string>;
  } | null = null;
  private cachedPrevious: {
    raw: string;
    key: Promise<CryptoKey>;
    fingerprint: Promise<string>;
  } | null = null;

  constructor(
    private readonly env: {
      IAAA_FIELD_ENCRYPTION_KEY?: string;
      IAAA_FIELD_ENCRYPTION_KEY_PREVIOUS?: string;
    },
  ) {}

  /** True when a well-formed current key is configured. */
  hasCurrentKey(): boolean {
    return parseKeyMaterial(this.env.IAAA_FIELD_ENCRYPTION_KEY) !== null;
  }

  private importCached(
    kind: "current" | "previous",
    secret: string,
    raw: Uint8Array,
  ): { key: Promise<CryptoKey>; fingerprint: Promise<string> } {
    const slot = kind === "current" ? this.cachedCurrent : this.cachedPrevious;
    if (slot && slot.raw === secret) return slot;
    const key = importKey(raw);
    const fingerprint = keyFingerprint(raw);
    const entry = { raw: secret, key, fingerprint };
    if (kind === "current") {
      this.cachedCurrent = entry;
    } else {
      this.cachedPrevious = entry;
    }
    return entry;
  }

  private currentKey(): {
    key: Promise<CryptoKey>;
    fingerprint: Promise<string>;
  } {
    const secret = this.env.IAAA_FIELD_ENCRYPTION_KEY;
    const raw = parseKeyMaterial(secret);
    if (!raw || typeof secret !== "string") throw keyMissingError();
    return this.importCached("current", secret, raw);
  }

  private previousKey(): {
    key: Promise<CryptoKey>;
    fingerprint: Promise<string>;
  } | null {
    const secret = this.env.IAAA_FIELD_ENCRYPTION_KEY_PREVIOUS;
    const raw = parseKeyMaterial(secret);
    if (!raw || typeof secret !== "string") return null;
    return this.importCached("previous", secret, raw);
  }

  /**
   * Encrypt one plaintext value. Returns the versioned
   * envelope JSON (kid = the current key's fingerprint).
   * Throws CREDENTIAL_ENCRYPTION_KEY_MISSING (named,
   * fail-closed) when the current key is absent or
   * malformed — the caller must not store the plaintext.
   */
  async encrypt(plaintext: string): Promise<string> {
    const { key, fingerprint } = this.currentKey();
    const cryptoKey = await key;
    const kid = await fingerprint;
    const iv = new Uint8Array(AES_GCM_IV_BYTES);
    crypto.getRandomValues(iv);
    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
      cryptoKey,
      new TextEncoder().encode(plaintext),
    );
    const envelope: FieldEncryptionEnvelope = {
      v: FIELD_ENCRYPTION_VERSION,
      kid,
      iv: base64Encode(iv),
      ct: base64Encode(new Uint8Array(ciphertext)),
    };
    return JSON.stringify(envelope);
  }

  /**
   * Decrypt one envelope JSON back to its plaintext. The
   * row's kid fingerprint selects the key (current or
   * previous); a kid matching NO configured key throws
   * CREDENTIAL_ENCRYPTION_KEY_UNAVAILABLE (the row's key is
   * not configured — set the retired key as PREVIOUS to
   * restore it), and a malformed envelope or a failed
   * authentication throws CREDENTIAL_DECRYPT_FAILED. A caller
   * that reads several candidate rows treats a throw as
   * "this candidate is absent" — never as a readable token.
   */
  async decrypt(envelopeJson: string): Promise<string> {
    let envelope: unknown;
    try {
      envelope = JSON.parse(envelopeJson) as unknown;
    } catch {
      throw decryptFailedError();
    }
    if (
      typeof envelope !== "object" ||
      envelope === null ||
      (envelope as FieldEncryptionEnvelope).v !== FIELD_ENCRYPTION_VERSION ||
      typeof (envelope as FieldEncryptionEnvelope).kid !== "string" ||
      (envelope as FieldEncryptionEnvelope).kid === "" ||
      typeof (envelope as FieldEncryptionEnvelope).iv !== "string" ||
      typeof (envelope as FieldEncryptionEnvelope).ct !== "string"
    ) {
      throw decryptFailedError();
    }
    const { kid, iv, ct } = envelope as FieldEncryptionEnvelope;
    const ivBytes = base64Decode(iv);
    const ctBytes = base64Decode(ct);
    if (!ivBytes || ivBytes.length !== AES_GCM_IV_BYTES || !ctBytes) {
      throw decryptFailedError();
    }
    // The kid is absolute: match it against the configured
    // keys' fingerprints (current first, then previous).
    const current = this.currentKeyOrNull();
    const previous = this.previousKey();
    let cryptoKey: CryptoKey | null = null;
    if (current && (await current.fingerprint) === kid) {
      cryptoKey = await current.key;
    } else if (previous && (await previous.fingerprint) === kid) {
      cryptoKey = await previous.key;
    }
    if (!cryptoKey) throw previousKeyUnavailableError();
    let plaintext: ArrayBuffer;
    try {
      plaintext = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: ivBytes.buffer as ArrayBuffer },
        cryptoKey,
        ctBytes.buffer as ArrayBuffer,
      );
    } catch {
      throw decryptFailedError();
    }
    return new TextDecoder().decode(plaintext);
  }

  private currentKeyOrNull(): {
    key: Promise<CryptoKey>;
    fingerprint: Promise<string>;
  } | null {
    const secret = this.env.IAAA_FIELD_ENCRYPTION_KEY;
    const raw = parseKeyMaterial(secret);
    if (!raw || typeof secret !== "string") return null;
    return this.importCached("current", secret, raw);
  }
}

/** First 8 bytes of a key's SHA-256, base64url — the envelope kid. */
async function keyFingerprint(raw: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    raw.buffer as ArrayBuffer,
  );
  const bytes = new Uint8Array(digest).slice(0, 8);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Build the field-encryption service for one env. */
export function createFieldEncryptionService(env: {
  IAAA_FIELD_ENCRYPTION_KEY?: string;
  IAAA_FIELD_ENCRYPTION_KEY_PREVIOUS?: string;
}): FieldEncryptionService {
  return new FieldEncryptionService(env);
}

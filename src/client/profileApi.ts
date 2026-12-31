/**
 * Issue #3261 — user profile client API (display name + phone + contact email).
 *
 * Client-only: this module calls the #3261 self-only routes and
 * creates none.
 * - Profile read/save: GET/POST /api/platform/accounts/profile
 *   (self-only, session-scoped). The browser sends the session
 *   cookie; this module NEVER sends an identity header and NEVER
 *   reads a login from a header or a claim — identity is the
 *   session, and the server is the authority.
 * - Error contract (AOP, #1969 program): every failure surfaces
 *   as ProfileApiError carrying the server's coded body ({code,
 *   message, field?}) — the panel renders the catalog
 *   businessMessage verbatim, never a hand-written variant and
 *   never the raw error field. An uncoded body (or a network
 *   failure) falls back to one fixed generic string per operation
 *   (the #2573 ACCOUNT_PANEL_FALLBACK_MESSAGE precedent).
 * - Idempotent Receiver (standards §7.2): every save carries an
 *   idempotencyKey the caller generates per save attempt. A 409
 *   FAILURE_PROFILE_DUPLICATE means the save already landed, so
 *   this module refetches the profile and returns it with the
 *   duplicate message instead of surfacing an error.
 * - Email is a CONTACT email: it never changes the login and is
 *   never used for sign-in. Added owner-directed 2026-11-16
 *   (CISO-review deferral lifted by explicit owner direction).
 */
import { asyncJobErrorCode } from "./apiFetch";
import { PLATFORM_API_BASE } from "../data/platformUrlCatalog";
import { codedMessage } from "../outcomes/outcomeAspects";
import { platformApiClient } from "./v2/apiClient";

/** One user profile, as the #3261 self-only routes return it. */
export interface UserProfileView {
  userLogin: string;
  displayName: string | null;
  phone: string | null;
  email: string | null;
  updatedAtMs: number | null;
  /** #5160 — the operating tenant this row belongs to. */
  tenantId: string | null;
  /** #5160 — the provider-sourced value for each field (null when the provider sent none). */
  idpDisplayName: string | null;
  idpPhone: string | null;
  idpEmail: string | null;
  /** #5160 — fields the user edited away from the provider value. */
  diverged: string[];
  /** #5160 — per-field provenance ({source: 'idp'|'user', updatedAtMs}). */
  provenance: Record<string, { source: string; updatedAtMs: number }>;
}

/** Caller-supplied save fields: null clears, absent leaves unchanged. */
export interface SaveProfileInput {
  displayName?: string | null;
  phone?: string | null;
  email?: string | null;
}

/** A saved profile plus the server's coded outcome message. */
export interface SaveProfileResult {
  profile: UserProfileView;
  /** Coded businessMessage from the response (saved, or duplicate). */
  message: string;
  /** True when the save had already landed (409 replay). */
  duplicate: boolean;
}

/**
 * Display name for a profile (PROPOSED default, owner direction
 * 2026-11-06): an unset display name shows as the login.
 * Display-only — the fallback is never stored.
 */
export function displayNameFor(profile: UserProfileView): string {
  return profile.displayName ?? profile.userLogin;
}

/** One idempotency key per save attempt (standards §7.2). */
export function newIdempotencyKey(): string {
  try {
    if (typeof globalThis.crypto?.randomUUID === "function") {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    // Fall through to the Math.random fallback below.
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

/** A coded profile failure: the server's code + message, verbatim. */
export class ProfileApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly field?: "displayName" | "phone" | "email" | "idempotencyKey";

  constructor(message: string, code: string, status: number, field?: ProfileApiError["field"]) {
    super(message);
    this.name = "ProfileApiError";
    this.code = code;
    this.status = status;
    this.field = field;
  }
}

const LOAD_FALLBACK = "Your profile could not be loaded. Check your connection and try again.";
const SAVE_FALLBACK = "Your profile could not be saved. Try again later.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseCodedError(data: unknown): { code: string; message: string; field?: ProfileApiError["field"] } | null {
  if (!isRecord(data)) return null;
  if (typeof data.code !== "string" || data.code.length === 0) return null;
  if (typeof data.message !== "string" || data.message.length === 0) return null;
  const field =
    data.field === "displayName" ||
    data.field === "phone" ||
    data.field === "email" ||
    data.field === "idempotencyKey"
      ? data.field
      : undefined;
  return { code: data.code, message: data.message, field };
}

function toProfileApiError(data: unknown, status: number, fallback: string): ProfileApiError {
  const coded = parseCodedError(data);
  if (coded) return new ProfileApiError(coded.message, coded.code, status, coded.field);
  // #3309: a polled async-job outcome (408 still processing / 500 job
  // failed) carries {error, jobId, ...} — the error string is transport
  // detail, never rendered; the coded catalog message is.
  const jobCode = asyncJobErrorCode(status, data);
  if (jobCode) return new ProfileApiError(codedMessage(jobCode), jobCode, status);
  return new ProfileApiError(fallback, "", status);
}

type ProfileCallResult = { status: number; data: unknown };

/**
 * The typed-client equivalent of the old callRaw: returns the
 * status and the success body (or the error body) without
 * throwing, so the callers keep their status-based contract
 * (409 duplicate refetch, coded errors, fallbacks).
 *
 * #3309 note (#7390 slice 3): the old comment claimed the
 * profile POST is queued by the HTTP-entry gateway, so a raw fetch
 * "deterministically throws on every load". That is stale: the
 * production path executes directly in the Worker — POST
 * /api/platform/accounts/setup and /profile answer 200/503 with
 * zero DO forwards (the immediate-flow Worker-direct pin, #6855/#3309). The #3309 test pins the gateway mechanism, not the
 * production path for these routes, and the Nov 6 live proof
 * predates the #6853/#6855 Worker+D1 migration. The typed client
 * returns the response body as data; a 202 (never produced on
 * this path) would surface as a 202 status here, handled by the
 * callers' status checks.
 */
async function callProfile(
  method: "GET" | "POST",
  body: { idempotencyKey?: string; displayName?: string | null; phone?: string | null; email?: string | null; syncFromProvider?: boolean } | undefined,
  fallback: string,
): Promise<ProfileCallResult> {
  try {
    if (method === "GET") {
      const { data, error, response } = await platformApiClient.GET(`${PLATFORM_API_BASE}/accounts/profile`);
      return { status: response.status, data: response.ok ? data : error };
    }
    const { data, error, response } = await platformApiClient.POST(`${PLATFORM_API_BASE}/accounts/profile`, {
      body: body ?? {},
    });
    return { status: response.status, data: response.ok ? data : error };
  } catch {
    throw new ProfileApiError(fallback, "", 0);
  }
}

function parseUserProfile(value: unknown): UserProfileView {
  if (!isRecord(value)) throw new ProfileApiError(LOAD_FALLBACK, "", 0);
  if (
    typeof value.userLogin !== "string" ||
    value.userLogin.length === 0 ||
    (value.displayName !== null &&
      value.displayName !== undefined &&
      typeof value.displayName !== "string") ||
    (value.phone !== null &&
      value.phone !== undefined &&
      typeof value.phone !== "string") ||
    (value.email !== null &&
      value.email !== undefined &&
      typeof value.email !== "string") ||
    (value.updatedAtMs !== null &&
      value.updatedAtMs !== undefined &&
      typeof value.updatedAtMs !== "number")
  ) {
    throw new ProfileApiError(LOAD_FALLBACK, "", 0);
  }
  const diverged = Array.isArray(value.diverged)
    ? value.diverged.filter((d): d is string => typeof d === "string")
    : [];
  return {
    userLogin: value.userLogin,
    displayName: (value.displayName ?? null) as string | null,
    phone: (value.phone ?? null) as string | null,
    email: (value.email ?? null) as string | null,
    updatedAtMs: (value.updatedAtMs ?? null) as number | null,
    tenantId: (value.tenantId ?? null) as string | null,
    idpDisplayName: (value.idpDisplayName ?? null) as string | null,
    idpPhone: (value.idpPhone ?? null) as string | null,
    idpEmail: (value.idpEmail ?? null) as string | null,
    diverged,
    provenance: isRecord(value.provenance) ? (value.provenance as UserProfileView["provenance"]) : {},
  };
}

/** Read the caller's profile; nulls when no profile was ever set. */
export async function fetchProfile(): Promise<UserProfileView> {
  const { status, data } = await callProfile("GET", undefined, LOAD_FALLBACK);
  if (status !== 200) throw toProfileApiError(data, status, LOAD_FALLBACK);
  return parseUserProfile(data);
}

/**
 * Save profile fields. Only the keys sent change; null clears.
 * The idempotency key identifies this save attempt: the caller
 * reuses the same key when retrying the same attempt, and passes
 * a fresh key for a new attempt. A 409 replay refetches the
 * profile (the save already landed) instead of erroring.
 */
export async function saveProfile(
  input: SaveProfileInput,
  idempotencyKey: string,
): Promise<SaveProfileResult> {
  const body: {
    idempotencyKey?: string;
    displayName?: string | null;
    phone?: string | null;
    email?: string | null;
  } = { idempotencyKey };
  if (input.displayName !== undefined) body.displayName = input.displayName;
  if (input.phone !== undefined) body.phone = input.phone;
  if (input.email !== undefined) body.email = input.email;
  const { status, data } = await callProfile("POST", body, SAVE_FALLBACK);
  if (status === 409) {
    const coded = parseCodedError(data);
    if (coded?.code === "FAILURE_PROFILE_DUPLICATE") {
      try {
        return { profile: await fetchProfile(), message: coded.message, duplicate: true };
      } catch {
        throw new ProfileApiError(coded.message, coded.code, status);
      }
    }
    throw toProfileApiError(data, status, SAVE_FALLBACK);
  }
  if (status !== 200) throw toProfileApiError(data, status, SAVE_FALLBACK);
  const message =
    isRecord(data) && typeof data.message === "string" && data.message.length > 0
      ? data.message
      : SAVE_FALLBACK;
  return { profile: parseUserProfile(data), message, duplicate: false };
}

/**
 * #5160 — reset user-edited fields to their provider values
 * ("Sync from provider"). The POST carries no profile fields and
 * no idempotency key: the sync is naturally idempotent (a re-run
 * converges). Returns the synced profile plus the server's coded
 * outcome message.
 */
export async function syncProfileFromProvider(): Promise<SaveProfileResult> {
  const { status, data } = await callProfile("POST", { syncFromProvider: true }, SAVE_FALLBACK);
  if (status !== 200) throw toProfileApiError(data, status, SAVE_FALLBACK);
  const message =
    isRecord(data) && typeof data.message === "string" && data.message.length > 0
      ? data.message
      : SAVE_FALLBACK;
  return { profile: parseUserProfile(data), message, duplicate: false };
}

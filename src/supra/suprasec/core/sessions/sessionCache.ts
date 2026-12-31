import type { Env, SessionData } from "../../../../types";
import { SESSION_LIMITS } from "../../config/sessionLimits";
import { getSession } from "./session";
import type {
  ResourceAttribution,
  ResourceUsagePort,
} from "../../../supraobs/ports/resourceUsagePorts";

/**
 * In-isolate cache in front of `getSession` (issue #329).
 *
 * Why this exists: `requireAuth` runs on every `/api/*` request and each call
 * performed one backing-store read — in the KV era a Workers KV read, charged
 * against the free tier (100,000/day) — and `requireAuth` is the first store
 * call in the request path,
 * so UI polling alone could exhaust the day's budget — at which point every
 * authenticated route returns 401 rather than merely losing writes.
 *
 * This absorbs the polling traffic without changing the auth model: the
 * SessionQuota DO stays the source of truth (#604), and the staleness bound
 * is the TTL below. #411 raised the positive TTL to 60s and the cap to 2000
 * entries to cut backing-store reads further; explicit invalidation remains
 * the immediate path for revocations, so the longer TTL only governs how
 * long an un-invalidated stale copy can linger.
 *
 * Properties that matter for review:
 * - Per-isolate and best-effort. A cold or recycled isolate simply misses, so
 *   the cache can never become a correctness dependency.
 * - Bounded. Oldest entry is evicted at the cap; entries expire on read.
 * - Misses are cached too, but for much less time, so a session that does not
 *   exist cannot be pinned as absent.
 * - Any path that invalidates a session must call `invalidateSessionCache`.
 *   Other isolates keep their stale copy until TTL — which is why the TTL is
 *   short and why sensitive routes are not meant to rely on it.
 */
/**
 * Positive TTL for cached sessions, in ms (#1750: this is also the
 * cross-isolate session-revocation propagation bound — see
 * src/supra/suprasec/core/authz/revocationTargets.ts, which the proving tests pin to
 * this exact constant so the two cannot drift apart).
 */
export const SESSION_CACHE_POSITIVE_TTL_MS = SESSION_LIMITS.cachePositiveTtlMs;
const NEGATIVE_TTL_MS = SESSION_LIMITS.cacheNegativeTtlMs;
const MAX_ENTRIES = SESSION_LIMITS.cacheMaxEntries;

interface CacheEntry {
  data: SessionData | null;
  expiresAt: number;
  /**
   * Issue #2444: ms since epoch when this entry was fetched from the
   * backing store. The wired freshness gate uses it to decide whether
   * a fresh store read is needed at all; it is never a session field
   * and never leaves this isolate.
   */
  fetchedAtMs: number;
}

const cache = new Map<string, CacheEntry>();

function readEntry(sessionId: string): CacheEntry | undefined {
  const entry = cache.get(sessionId);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(sessionId);
    return undefined;
  }
  return entry;
}

function writeEntry(sessionId: string, data: SessionData | null): void {
  if (cache.size >= MAX_ENTRIES && !cache.has(sessionId)) {
    // Map preserves insertion order, so the first key is the oldest write.
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
  cache.set(sessionId, {
    data,
    expiresAt: Date.now() + (data ? SESSION_CACHE_POSITIVE_TTL_MS : NEGATIVE_TTL_MS),
    fetchedAtMs: Date.now(),
  });
}

/**
 * Returns the session, serving it from the isolate cache when possible.
 * Semantically equivalent to `getSession`, so callers can swap it in directly.
 * A cache hit performs no store op and therefore emits no resource event —
 * correctly: no rows were read. The optional resource opts are forwarded only
 * on the miss path, where the backing read happens (#1819).
 */
export async function getSessionCached(
  env: Env,
  sessionId: string,
  resource?: { attribution?: ResourceAttribution; resourceSink?: ResourceUsagePort }
): Promise<SessionData | null> {
  const cached = readEntry(sessionId);
  if (cached) return cached.data;

  const session = await getSession(env, sessionId, resource);
  // A corrupt payload comes back as null from getSession; caching that for the
  // negative TTL is acceptable because the session is unusable either way.
  writeEntry(sessionId, session);
  return session;
}

/**
 * Issue #2444: when the live cache entry for a session was fetched from
 * the backing store, in ms since epoch — or null when no live entry
 * exists. Pure cache inspection: never performs a store read and emits
 * no resource event. The wired freshness gate calls this after
 * getSessionCached, so the entry is live whenever the caller holds a
 * cached session; a null here means the gate must not apply.
 */
export function getSessionCachedFetchedAt(sessionId: string): number | null {
  const entry = readEntry(sessionId);
  return entry ? entry.fetchedAtMs : null;
}

/**
 * Drops a session from this isolate's cache. Call from anything that revokes a
 * session, otherwise the stale copy survives here until TTL.
 */
export function invalidateSessionCache(sessionId: string): void {
  cache.delete(sessionId);
}

/** Test seam: the cache is module-level and must be resettable per test. */
export function __resetSessionCache(): void {
  cache.clear();
}
